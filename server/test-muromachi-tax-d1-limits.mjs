import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';

// Exercise the actual levy and response SQL under D1's expanded expression
// depth, argument and size limits; Node's default SQLite limits are looser.
const h=harness(),statements=new Map(),operations=[],expected=[];
let maxBindings=0,levyBatches=0;
const quote=name=>'"'+name.replaceAll('"','""')+'"';
const capture=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100);statements.set(sql,{sql,params});};
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Muromachi D1 tests must not contact production');};
let tables,calls;
try{
 const admin=await fixture(h,'徴税制約検証の運営',{admin:true}),actor=await fixture(h,'徴税制約検証の上皇'),target=await fixture(h,'徴税制約検証の領主');
 const appointment=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{action:'appoint',targetPlayerId:actor.user.id,requestId:crypto.randomUUID(),expectedRevision:appointment.revision}));
 await h.api('/sync/lease',post(actor,{deviceId:actor.deviceId}));h.sql.prepare('UPDATE world_clock SET running=0').run();
 updateSave(h,target,state=>{state.resources={gold:1234,rice:2345,wood:3456,stone:4567};state.magatama=5678;});
 const original=row(h,target),raw=JSON.stringify(save(h,target));
 for(let i=0;i<150;i++){
  const id='tax-d1-offline-'+i;
  h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)').run(id,'検証領主'+i,id,'織田家','local-hash-'+id,h.now,h.now-9000000);
  h.sql.prepare('INSERT INTO player_saves(user_id,save_json,revision,updated_at,writer_device_id,lease_expires_at,cycle_index,cycle_home) VALUES(?,?,?,?,?,?,?,?)').run(id,raw,1,h.now,'offline-'+i,0,original.cycle_index,original.cycle_home);
 }
 tables=h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>({name,columns:h.sql.prepare('PRAGMA table_info('+quote(name)+')').all().map(column=>column.name),rows:h.sql.prepare('SELECT * FROM '+quote(name)).all().map(value=>Object.values(value))}));
 h.beforeStatement=(sql,params)=>{capture(sql,params);operations.push({batch:false,statements:[{sql,params}]});};
 h.beforeBatch=items=>{if(items.some(item=>item.sql.startsWith('INSERT INTO insei_tax_requests')))levyBatches++;for(const item of items)capture(item.sql,item.params);operations.push({batch:true,statements:items.map(item=>({sql:item.sql,params:item.params}))});};
 const preview=(await h.api('/insei/tax?ratePercent=10&resource=all',{token:actor.token})).data.tax;
 assert.equal(preview.available,true);assert.equal(preview.targetCount,152);
 const body={contractVersion:1,ratePercent:10,resource:'all',quoteToken:preview.quoteToken,successionId:preview.holder.successionId,requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision,confirmed:true};
 const result=(await h.api('/insei/tax',post(actor,body))).data;assert.equal(result.idempotent,false);assert.deepEqual(result.receipt.totals,preview.totals);assert.equal(result.receipt.targetCount,152);
 const actorAfter=row(h,actor);assert.equal((await h.api('/insei/tax',post(actor,body))).data.idempotent,true);assert.deepEqual(row(h,actor),actorAfter);assert.equal(levyBatches,1);
 for(const sql of ['SELECT * FROM insei_tax_requests ORDER BY actor_id,request_id','SELECT * FROM player_saves ORDER BY user_id','SELECT * FROM achievement_events ORDER BY id','SELECT * FROM secondary_operator_state'])expected.push({sql,params:[],rows:h.sql.prepare(sql).all()});
 calls=h.calls;
}finally{h.close();globalThis.fetch=network;}
const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const replay=spawnSync('python3',['-c',`
import json, sqlite3, sys
payload=json.load(sys.stdin)
limits={'SQLITE_LIMIT_SQL_LENGTH':100000,'SQLITE_LIMIT_VARIABLE_NUMBER':100,
 'SQLITE_LIMIT_COMPOUND_SELECT':5,'SQLITE_LIMIT_FUNCTION_ARG':32,
 'SQLITE_LIMIT_COLUMN':100,'SQLITE_LIMIT_LENGTH':2000000,
 'SQLITE_LIMIT_LIKE_PATTERN_LENGTH':50,'SQLITE_LIMIT_EXPR_DEPTH':100,
 'SQLITE_LIMIT_TRIGGER_DEPTH':10}
db=sqlite3.connect(':memory:',cached_statements=0)
db.row_factory=sqlite3.Row
for migration in payload['migrations']: db.executescript(migration)
quote=lambda name: '"'+name.replace('"','""')+'"'
triggers=db.execute("SELECT name,sql FROM sqlite_master WHERE type='trigger'").fetchall()
for name, sql in triggers: db.execute('DROP TRIGGER '+quote(name))
for table in payload['tables']:
 db.execute('DELETE FROM '+quote(table['name']))
 if table['rows']: db.executemany('INSERT INTO '+quote(table['name'])+' ('+','.join(map(quote,table['columns']))+') VALUES ('+','.join('?' for column in table['columns'])+')',table['rows'])
for name, sql in triggers: db.execute(sql)
db.commit()
db.execute('PRAGMA foreign_keys=ON')
for name, maximum in limits.items():
 db.setlimit(getattr(sqlite3,name),maximum)
 assert db.getlimit(getattr(sqlite3,name))==maximum
try: db.execute('SELECT 1 WHERE '+' AND '.join(['1']*101))
except sqlite3.OperationalError as error: assert 'Expression tree is too large' in str(error)
else: raise AssertionError('Expression depth 100 was not enforced')
for index, statement in enumerate(payload['statements']):
 try: db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
 except sqlite3.Error as error: raise AssertionError('Tax statement '+str(index)+' violates D1 limits: '+str(error)+'; '+statement['sql'][:160]) from error
for index, operation in enumerate(payload['operations']):
 try:
  if operation['batch']: db.execute('BEGIN IMMEDIATE')
  for statement in operation['statements']: db.execute(statement['sql'],statement['params']).fetchall()
  db.commit()
 except sqlite3.Error as error: raise AssertionError('Tax operation '+str(index)+' violates D1 execution limits: '+str(error)) from error
for expected in payload['expected']:
 actual=[dict(row) for row in db.execute(expected['sql'],expected['params']).fetchall()]
 assert actual==expected['rows'], 'Tax replay changed a guarded result: '+expected['sql']
assert not db.execute('PRAGMA foreign_key_check').fetchall()
print(json.dumps({'preparedStatements':len(payload['statements']),'executedOperations':len(payload['operations']),'expressionDepthLimit':100,'boundParameterLimit':100,'taxTargets':152}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()],tables,operations,expected}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(replay.status,0,replay.error?.message||replay.stderr);
console.log('PASS nationwide Muromachi levy, canonical response and receipt replay under actual D1 limits '+replay.stdout.trim());
console.log(JSON.stringify({ok:true,calls,maxBindings,levyBatches,productionRequests:0}));
