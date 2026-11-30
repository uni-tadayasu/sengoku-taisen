import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {fixture,post,row,save} from './test-court-support.mjs';

// Test the actual appointment requests against D1's expanded expression-depth
// limit. Native Node SQLite alone accepted the nested proof that failed live.
const statements=new Map(),scenarios=[];
let calls=0,maxBindings=0,appointmentBatches=0;
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const changes=items=>items.some(item=>item.sql.startsWith('INSERT INTO secondary_role_requests'));
function capture(sql,params){
 maxBindings=Math.max(maxBindings,params.length);
 assert(params.length<=100,'Appointment statement exceeds D1 bound-parameter limit');
 statements.set(sql,{sql,params});
}
function snapshotTables(h){
 const quote=name=>'"'+name.replaceAll('"','""')+'"';
 return h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>({
  name,columns:h.sql.prepare('PRAGMA table_info('+quote(name)+')').all().map(column=>column.name),
  rows:h.sql.prepare('SELECT * FROM '+quote(name)).all().map(value=>Object.values(value))
 }));
}
function startRecording(h,name){
 const scenario={name,tables:snapshotTables(h),operations:[],expected:[]};scenarios.push(scenario);
 h.beforeStatement=(sql,params)=>{capture(sql,params);scenario.operations.push({batch:false,statements:[{sql,params}]});};
 h.beforeBatch=items=>{
  if(changes(items))appointmentBatches++;
  for(const item of items)capture(item.sql,item.params);
  scenario.operations.push({batch:true,statements:items.map(item=>({sql:item.sql,params:item.params}))});
 };
 return scenario;
}
function finishRecording(h,scenario,candidate){
 for(const [sql,params] of [
  ['SELECT * FROM secondary_operator_state',[]],
  ['SELECT * FROM secondary_role_requests ORDER BY actor_id,request_id',[]],
  ['SELECT * FROM secondary_campaign_backups ORDER BY user_id',[]],
  ['SELECT * FROM player_saves WHERE user_id=?',[candidate.user.id]],
  ['SELECT * FROM castle_residents ORDER BY user_id',[]],
  ['SELECT * FROM castle_seats ORDER BY castle_id',[]],
  ['SELECT * FROM court_office_appointments ORDER BY office_id',[]],
  ['SELECT * FROM player_bans ORDER BY user_id',[]],
  ["SELECT * FROM settings WHERE key='adminUserId'",[]]
 ])scenario.expected.push({sql,params,rows:h.sql.prepare(sql).all(...params)});
}
const body=(candidate,revision,action='appoint')=>({targetPlayerId:candidate.user.id,action,expectedRevision:revision,requestId:crypto.randomUUID()});
async function setup(h){
 const admin=await fixture(h,'任免検証の運営',{admin:true});
 const candidate=await fixture(h,'室町殿の任命候補',{startCastle:'inuyama'});
 const outsider=await fixture(h,'任免検証の一般領主',{startCastle:'himeji'});
 return{admin,candidate,outsider};
}
const network=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Secondary operator D1 tests must not contact production');};
try{
 for(const courtOfficer of [false,true]){
  const h=harness();
  try{
   const {admin,candidate,outsider}=await setup(h);
   if(courtOfficer)h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at) VALUES(?,?,?,?,?)').run('chunagon',candidate.user.id,crypto.randomUUID(),admin.user.id,h.now);
   const before=save(h,candidate).state;
   const state=await get(h,admin,'/admin/secondary-operator');
   const scenario=startRecording(h,courtOfficer?'appointed court officer':'ordinary castle lord');
   const appoint=body(candidate,state.revision);
   await h.api('/admin/secondary-operator',post(outsider,appoint,403));
   const accepted=(await h.api('/admin/secondary-operator',post(admin,appoint))).data;
   assert.equal(accepted.secondaryOperator.id,candidate.user.id);
   assert.equal(save(h,candidate).state.home,'muromachi_dono');
   assert.deepEqual(save(h,candidate).state.resources,before.resources);
   assert.equal(save(h,candidate).state.troops,before.troops);
   const acceptedSave=row(h,candidate);
   assert.equal((await h.api('/admin/secondary-operator',post(admin,appoint))).data.idempotent,true);
   assert.deepEqual(row(h,candidate),acceptedSave,'Appointment replay cannot apply the campaign twice');
   await h.api('/admin/secondary-operator',post(admin,{...appoint,targetPlayerId:outsider.user.id},409));
   await h.api('/admin/secondary-operator',post(admin,body(outsider,accepted.revision),409));
   assert.equal(h.sql.prepare('SELECT user_id FROM secondary_operator_state WHERE id=1').get().user_id,candidate.user.id,'One occupied slot cannot appoint a second holder');
   const dismiss=body(candidate,accepted.revision,'dismiss');
   const removed=(await h.api('/admin/secondary-operator',post(admin,dismiss))).data;
   assert.equal(removed.secondaryOperator,null);
   assert.equal(save(h,candidate).state.home,'inuyama');
   assert.deepEqual(save(h,candidate).state.resources,before.resources);
   assert.equal(save(h,candidate).state.troops,before.troops);
   const removedSave=row(h,candidate);
   assert.equal((await h.api('/admin/secondary-operator',post(admin,dismiss))).data.idempotent,true);
   assert.deepEqual(row(h,candidate),removedSave,'Dismissal replay cannot restore a campaign twice');
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_role_requests').get().n,2);
   assert.equal(h.sql.prepare('SELECT active FROM secondary_campaign_backups WHERE user_id=?').get(candidate.user.id).active,0);
   if(courtOfficer)assert.equal(h.sql.prepare("SELECT user_id FROM court_office_appointments WHERE office_id='chunagon'").get().user_id,candidate.user.id,'A separately appointed court office remains intact');
   finishRecording(h,scenario,candidate);
  }finally{calls+=h.calls;h.close();}
 }

 for(const leased of [false,true]){
  const h=harness();try{
   const admin=await fixture(h,'独立開始のD1運営',{admin:true});
   const candidate=await h.session('拠点未選択のD1候補');
   if(leased)await h.api('/sync/lease',post(candidate,{deviceId:'empty-muromachi-d1'}));
   const state=await get(h,admin,'/admin/secondary-operator');
   const scenario=startRecording(h,leased?'independent start with empty lease':'independent start without save row');
   const accepted=(await h.api('/admin/secondary-operator',post(admin,body(candidate,state.revision)))).data;
   assert.equal(save(h,candidate).state.home,'muromachi_dono');
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM castle_residents WHERE user_id=?').get(candidate.user.id).n,0);
   await h.api('/admin/secondary-operator',post(admin,body(candidate,accepted.revision,'dismiss')));
   finishRecording(h,scenario,candidate);
  }finally{calls+=h.calls;h.close();}
 }

 for(const change of ['primary operator','target BAN','campaign revision','world clock']){
  const h=harness();
  try{
   const {admin,candidate,outsider}=await setup(h),current=await get(h,admin,'/admin/secondary-operator');
   const scenario=startRecording(h,'commit race: '+change),record=h.beforeBatch,prior=row(h,candidate);
   let raced=false;
   h.beforeBatch=items=>{
    if(!raced&&changes(items)){
     raced=true;
     const mutation=change==='primary operator'?{sql:"UPDATE settings SET value=? WHERE key='adminUserId'",params:[outsider.user.id]}:
      change==='target BAN'?{sql:'INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)',params:[candidate.user.id,admin.user.id,h.now,h.now]}:
      change==='campaign revision'?{sql:'UPDATE player_saves SET revision=revision+1 WHERE user_id=?',params:[candidate.user.id]}:
      {sql:"UPDATE world_clock SET revision=revision+1 WHERE id='world-v1'",params:[]};
     capture(mutation.sql,mutation.params);
     scenario.operations.push({batch:false,statements:[mutation]});
     h.sql.prepare(mutation.sql).run(...mutation.params);
    }
    record(items);
   };
   await h.api('/admin/secondary-operator',post(admin,body(candidate,current.revision),change==='primary operator'?403:409));
   assert(raced);
   assert.equal(h.sql.prepare('SELECT user_id FROM secondary_operator_state WHERE id=1').get().user_id,null);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_role_requests').get().n,0);
   assert.equal(row(h,candidate).save_json,prior.save_json,'A failed fence cannot move the player or replace the campaign');
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_campaign_backups').get().n,0);
   finishRecording(h,scenario,candidate);
  }finally{calls+=h.calls;h.close();}
 }

 // A late statement failure must roll back both the receipt and the move.
 {
  const h=harness();
  try{
   const {admin,candidate}=await setup(h),state=await get(h,admin,'/admin/secondary-operator'),prior=row(h,candidate),attempt=body(candidate,state.revision);
   h.beforeBatch=items=>{if(changes(items)){h.beforeBatch=null;items.push(h.db.prepare('UPDATE nonexistent_secondary_test_table SET n=1'));}};
   await h.api('/admin/secondary-operator',post(admin,attempt,500));
   assert.deepEqual(row(h,candidate),prior);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_role_requests').get().n,0);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM secondary_campaign_backups').get().n,0);
   assert.equal(h.sql.prepare('SELECT user_id FROM secondary_operator_state WHERE id=1').get().user_id,null);
   assert.equal((await h.api('/admin/secondary-operator',post(admin,attempt))).data.secondaryOperator.id,candidate.user.id,'The same request can succeed after an atomic rollback');
  }finally{calls+=h.calls;h.close();}
 }
}finally{globalThis.fetch=network;}

const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const replay=spawnSync('python3',['-c',`
import json, sqlite3, sys
payload=json.load(sys.stdin)
limits={'SQLITE_LIMIT_SQL_LENGTH':100000,'SQLITE_LIMIT_VARIABLE_NUMBER':100,
        'SQLITE_LIMIT_COMPOUND_SELECT':5,'SQLITE_LIMIT_FUNCTION_ARG':32,
        'SQLITE_LIMIT_COLUMN':100,'SQLITE_LIMIT_LENGTH':2000000,
        'SQLITE_LIMIT_LIKE_PATTERN_LENGTH':50,'SQLITE_LIMIT_EXPR_DEPTH':100,
        'SQLITE_LIMIT_TRIGGER_DEPTH':10}
def apply_limits(db):
    for name, maximum in limits.items():
        db.setlimit(getattr(sqlite3,name),maximum)
        assert db.getlimit(getattr(sqlite3,name))==maximum
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in payload['migrations']:
    db.executescript(migration)
apply_limits(db)
try:
    db.execute('SELECT 1 WHERE '+' AND '.join(['1']*101))
except sqlite3.OperationalError as error:
    assert 'Expression tree is too large' in str(error)
else:
    raise AssertionError('The production expression-depth limit was not enforced')
for index, statement in enumerate(payload['statements']):
    try:
        db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
    except sqlite3.Error as error:
        raise AssertionError('Appointment statement '+str(index)+' violates D1 limits: '+str(error)+'; '+statement['sql'][:120]) from error
db.close()
quote=lambda name: '"'+name.replace('"','""')+'"'
for scenario in payload['scenarios']:
    db=sqlite3.connect(':memory:',cached_statements=0)
    db.row_factory=sqlite3.Row
    for migration in payload['migrations']:
        db.executescript(migration)
    triggers=db.execute("SELECT name,sql FROM sqlite_master WHERE type='trigger'").fetchall()
    for name, sql in triggers:
        db.execute('DROP TRIGGER '+quote(name))
    for table in scenario['tables']:
        db.execute('DELETE FROM '+quote(table['name']))
        if table['rows']:
            db.executemany('INSERT INTO '+quote(table['name'])+' ('+','.join(map(quote,table['columns']))+') VALUES ('+','.join('?' for column in table['columns'])+')',table['rows'])
    for name, sql in triggers:
        db.execute(sql)
    db.commit()
    db.execute('PRAGMA foreign_keys=ON')
    apply_limits(db)
    for index, operation in enumerate(scenario['operations']):
        try:
            if operation['batch']:
                db.execute('BEGIN IMMEDIATE')
            for statement in operation['statements']:
                db.execute(statement['sql'],statement['params']).fetchall()
            db.commit()
        except sqlite3.Error as error:
            raise AssertionError(scenario['name']+' operation '+str(index)+' violates D1 execution limits: '+str(error)) from error
    for expected in scenario['expected']:
        actual=[dict(row) for row in db.execute(expected['sql'],expected['params']).fetchall()]
        assert actual==expected['rows'], scenario['name']+' changed a guarded result: '+expected['sql']
    assert not db.execute('PRAGMA foreign_key_check').fetchall()
    db.close()
print(json.dumps({'preparedStatements':len(payload['statements']),'replayedScenarios':len(payload['scenarios']),
                 'executedOperations':sum(len(item['operations']) for item in payload['scenarios']),
                 'expressionDepthLimit':100,'boundParameterLimit':100}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()],scenarios}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(replay.status,0,replay.error?.message||replay.stderr);
console.log('PASS secondary appointment/dismissal, retries, capacity, concurrent authorization/save changes and rollback');
console.log('PASS actual appointment SQL compiles and executes under production D1 limits '+replay.stdout.trim());
console.log(JSON.stringify({ok:true,localHttpRequests:calls,maxBindings,appointmentBatches,productionRequests:0}));
