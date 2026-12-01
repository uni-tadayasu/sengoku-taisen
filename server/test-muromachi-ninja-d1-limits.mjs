import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';

// D1 enforces smaller expanded SQL-expression limits than Node's SQLite.
// Replay the real command, response and immutable receipt under those limits.
const h=harness(),statements=new Map(),operations=[],expected=[];
const quote=name=>'"'+name.replaceAll('"','""')+'"';
let tables,calls,maxBindings=0,transferBatches=0;
const capture=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 parameter limit');statements.set(sql,{sql,params});};
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Ninja D1 tests must not contact production');};
try{
 const admin=await fixture(h,'忍者制約検証の運営',{admin:true}),actor=await fixture(h,'忍者制約検証の上皇'),target=await fixture(h,'忍者制約検証の領主',{startCastle:'inuyama'});
 const appointment=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{action:'appoint',targetPlayerId:actor.user.id,requestId:crypto.randomUUID(),expectedRevision:appointment.revision}));
 await h.api('/sync/lease',post(actor,{deviceId:actor.deviceId}));h.sql.prepare('UPDATE world_clock SET running=0').run();
 updateSave(h,target,state=>{state.resources={gold:1234,rice:2345,wood:3456,stone:4567};});
 const termId=(await h.api('/muromachi',{token:actor.token})).data.muromachi.termId;
 tables=h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>({name,columns:h.sql.prepare('PRAGMA table_info('+quote(name)+')').all().map(column=>column.name),rows:h.sql.prepare('SELECT * FROM '+quote(name)).all().map(value=>Object.values(value))}));
 h.beforeStatement=(sql,params)=>{capture(sql,params);operations.push({batch:false,statements:[{sql,params}]});};
 h.beforeBatch=items=>{if(items.some(item=>item.sql.startsWith('INSERT INTO muromachi_requests')))transferBatches++;for(const item of items)capture(item.sql,item.params);operations.push({batch:true,statements:items.map(item=>({sql:item.sql,params:item.params}))});};
 const amounts={gold:123,rice:234,wood:345,stone:456},before=[save(h,actor),save(h,target)];
 const body={action:'ninja',targetPlayerId:target.user.id,amounts,termId,requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision,confirmed:true};
 const result=(await h.api('/muromachi/action',post(actor,body))).data;assert.equal(result.idempotent,false);assert.deepEqual(result.receipt.amounts,amounts);
 for(const key of Object.keys(amounts)){assert.equal(save(h,actor).state.resources[key],before[0].state.resources[key]+amounts[key]);assert.equal(save(h,target).state.resources[key],before[1].state.resources[key]-amounts[key]);}
 const accepted=[row(h,actor),row(h,target)];assert((await h.api('/muromachi/action',post(actor,body))).data.idempotent);assert.deepEqual([row(h,actor),row(h,target)],accepted);assert.equal(transferBatches,1);
 for(const sql of ['SELECT * FROM muromachi_requests ORDER BY actor_id,request_id','SELECT * FROM player_saves ORDER BY user_id','SELECT * FROM secondary_operator_state'])expected.push({sql,params:[],rows:h.sql.prepare(sql).all()});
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
 except sqlite3.Error as error: raise AssertionError('Ninja statement '+str(index)+' violates D1 limits: '+str(error)+'; '+statement['sql'][:160]) from error
for index, operation in enumerate(payload['operations']):
 try:
  if operation['batch']: db.execute('BEGIN IMMEDIATE')
  for statement in operation['statements']: db.execute(statement['sql'],statement['params']).fetchall()
  db.commit()
 except sqlite3.Error as error: raise AssertionError('Ninja operation '+str(index)+' violates D1 execution limits: '+str(error)) from error
for expected in payload['expected']:
 actual=[dict(row) for row in db.execute(expected['sql'],expected['params']).fetchall()]
 assert actual==expected['rows'], 'Ninja replay changed a guarded result: '+expected['sql']
assert not db.execute('PRAGMA foreign_key_check').fetchall()
print(json.dumps({'preparedStatements':len(payload['statements']),'executedOperations':len(payload['operations']),'expressionDepthLimit':100,'boundParameterLimit':100}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()],tables,operations,expected}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(replay.status,0,replay.error?.message||replay.stderr);
console.log('PASS ninja transfer, canonical response and receipt replay under D1 limits '+replay.stdout.trim());
console.log(JSON.stringify({ok:true,calls,maxBindings,transferBatches,productionRequests:0}));
