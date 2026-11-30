import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {harness,settleFieldMarch} from './test-support.mjs';
import {fixture,post,row,save,makeImperial,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';
import {GameEngine} from './game-runtime.js';

// Compile the real request SQL under the documented D1 limits, including
// nested schema views. Node's default SQLite limits are much more permissive.
// https://developers.cloudflare.com/d1/platform/limits/
// Expression/trigger depth also follow the runtime's SQLite security limits:
// https://github.com/cloudflare/workerd/blob/main/src/workerd/util/sqlite.c%2B%2B
const statements=new Map(),scenarios=[],resources=['gold','rice','wood','stone'];
let checks=0,calls=0,maxBindings=0,departures=0,arrivals=0;
function capture(sql,params){
 maxBindings=Math.max(maxBindings,params.length);
 assert(params.length<=100,'Field statement exceeds D1 bound-parameter limit');
 assert(Buffer.byteLength(sql,'utf8')<=100000,'Field statement exceeds D1 SQL-length limit');
 statements.set(sql,{sql,params});
}
function snapshotTables(h){
 return h.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>{
  const quote='"'+name.replaceAll('"','""')+'"';
  return{name,columns:h.sql.prepare('PRAGMA table_info('+quote+')').all().map(column=>column.name),rows:h.sql.prepare('SELECT * FROM '+quote).all().map(value=>Object.values(value))};
 });
}
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
async function sovereign(h,{deputy=false,secondary=false}={}){
 const admin=await fixture(h,'出陣通信検証の太政大臣',{admin:true});
 const actor=await fixture(h,secondary?'出陣通信検証の上皇':'出陣通信検証の法皇',{startCastle:'inuyama',...(deputy?{score:35000}:{})});
 if(secondary){
  const current=await get(h,admin,'/admin/secondary-operator');
  await h.api('/admin/secondary-operator',post(admin,{targetPlayerId:actor.user.id,action:'appoint',expectedRevision:current.revision,requestId:crypto.randomUUID()}));
  const appointed=await lease(h,actor);assert.equal(appointed.user.isSecondaryOperator,true);assert.equal(appointed.user.isSento,false);assert.equal(appointed.save.state.home,'muromachi_dono');
  const field=await get(h,actor,'/field/me');assert.equal(field.attack.unitType,'kuge');assert.equal(field.attack.unitName,'公家');assert.equal(field.attack.attackMultiplier,2);
  return{admin,actor};
 }
 if(deputy){
  const current=await get(h,admin,'/admin/deputy');
  await h.api('/admin/deputy',post(admin,{targetPlayerId:actor.user.id,action:'appoint',expectedRevision:current.revision,requestId:crypto.randomUUID()}));
  await lease(h,actor);
  const membership=(await get(h,actor,'/court/membership')).membership;
  assert.equal(membership.joinMode,'retained-base');
  await h.api('/court/membership',post(actor,{requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:membership.expectedRevision,expectedHomeCastleId:membership.homeCastleId,expectedJoinMode:membership.joinMode,expectedOfficeToken:membership.officeAppointmentToken,houseId:'kujo',confirmed:true}));
  makeImperial(h,actor);
  const accession=(await get(h,actor,'/court/accession')).accession;
  await h.api('/court/accession',post(actor,{requestId:crypto.randomUUID(),expectedTermId:accession.termId,confirmed:true}));
 }else{
  await h.api('/admin/staff',post(admin,{targetPlayerId:actor.user.id,action:'appoint',requestId:crypto.randomUUID()}));
  await lease(h,actor);makeImperial(h,actor);
  await h.api('/admin/court/leader',post(admin,{targetPlayerId:actor.user.id,requestId:crypto.randomUUID()}));
 }
 const successor=await fixture(h,'出陣通信検証の後継天皇',{staff:true,startCastle:'himeji'});
 const nomination=await nominateSuccessor(h,actor,successor);await certifySuccessor(h,admin,nomination.nomination);
 const retirement=(await get(h,actor,'/court/retirement')).retirement;
 await h.api('/court/retirement/ordain',post(actor,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));
 const current=await lease(h,actor);
 assert.equal(current.user.isSento,true);assert.equal(current.save.state.home,'sento_gosho');
 if(deputy){assert.equal(current.user.isDeputy,true);assert.equal(current.save.state.castles.kagoshima.owner,current.save.state.clan);}
 return{admin,actor};
}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Field D1 regression tests must not contact production');};
const originalRandom=crypto.getRandomValues;
crypto.getRandomValues=function(value){return value instanceof Uint32Array&&value.length===1?value.fill(0):originalRandom.call(crypto,value);};
try{
 for(const role of [{name:'cloistered'},{name:'cloistered-deputy',deputy:true},{name:'muromachi-secondary',secondary:true}]){
  const h=harness();
  try{
   const{deputy=false,secondary=false}=role,{admin,actor}=await sovereign(h,role);
   const region=globalThis.SENGOKU_DATA.regionConquest.regions.find(item=>item.region==='東海');
   const defender=await fixture(h,'統一地域を守る任命中納言',{startCastle:'kiyosu',holdings:region.castleIds});
   h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at) VALUES(?,?,?,?,?)').run('chunagon',defender.user.id,crypto.randomUUID(),admin.user.id,h.now);
   const target=(await get(h,actor,'/field?limit=100')).targets.find(item=>item.playerId===defender.user.id&&item.targetCastleId==='okazaki');
   assert(target);assert.equal(target.attackable,true);assert.equal(target.regionProtected,true);assert.equal(target.capturable,true);assert.equal(target.battleMode,'capture');
   assert.equal((await get(h,actor,'/court/retirement')).retirement.kind,secondary?'retired-emperor':'cloistered-emperor');
   const body={targetPlayerId:defender.user.id,targetCastleId:'okazaki',troops:3000,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision};
   const scenario={name:role.name,tables:snapshotTables(h),operations:[]};scenarios.push(scenario);
   h.beforeStatement=(sql,params)=>{capture(sql,params);scenario.operations.push({batch:false,statements:[{sql,params}]});};
   h.beforeBatch=items=>{
    if(items.some(item=>item.sql.startsWith('INSERT INTO battle_marches')))departures++;
    if(items.some(item=>item.sql.startsWith('INSERT INTO field_requests')))arrivals++;
    for(const item of items)capture(item.sql,item.params);
    scenario.operations.push({batch:true,statements:items.map(item=>({sql:item.sql,params:item.params}))});
   };
   const before=save(h,actor).state,departure=(await h.api('/field/attack',post(actor,body))).data;
   assert.equal(departure.marching,true);assert.equal(departure.battle,null);
   const reserved=save(h,actor).state,record=h.sql.prepare('SELECT * FROM battle_marches WHERE id=?').get(departure.march.id);
   assert.equal(reserved.troops,before.troops-body.troops);assert.equal(reserved.command,before.command-1);assert.equal(reserved.resources.rice,before.resources.rice-record.food_cost);
   const reservedRow=row(h,actor),retry=(await h.api('/field/attack',post(actor,body))).data;
   assert.equal(retry.idempotent,true);assert.equal(retry.march.id,departure.march.id);assert.deepEqual(row(h,actor),reservedRow,'Departure replay cannot reserve troops or charge food twice');
   const battle=await settleFieldMarch(h,actor,departure);
   assert.equal(battle.won,true);assert.equal(battle.battleMode,'capture');assert.equal(battle.capture.captured,true);assert.equal(battle.capture.kind,'territory');assert(battle.defenderLost.troops>0);assert(battle.durability);assert(battle.loot.gold>0);
   if(secondary){
    const profile=JSON.parse(record.payload_json).attackProfile,ranks=[.9,.95,1,1.08,1.16,1.25,1.35,1.5],names=['D','C','B','A','S','SS','SSS','U'];
    assert.equal(profile.kugeMultiplier,2);
    const scores=profile.army.map(id=>(Math.max(...names.map((rank,i)=>profile.officerVariants.includes(id+':'+rank)?ranks[i]:0))||1)*GameEngine.officerCombatFactor(profile,id)),rankPower=profile.army.length?Math.round(scores.reduce((total,power)=>total+power,0)/profile.army.length*1000)/1000:.75;
    const ordinary=body.troops*(.7+.5*profile.morale/100)*(1+profile.tech.discipline*.06+profile.tech.gunnery*.05)*rankPower*(1+(profile.palaceCombatEffects?.military||0));
    assert.equal(battle.analysis.attackPower,Math.max(1,Math.round(ordinary*2)),'Muromachi nobles apply exactly twice the otherwise identical soldier power');
   }
   const defended=save(h,defender).state;
   assert.equal(defended.home,'kiyosu');assert.deepEqual(defended.cycle.protectedRegions,['東海']);
   assert(defended.cycle.releasedCastles.includes('okazaki'));assert.equal(save(h,actor).state.castles.okazaki.owner,save(h,actor).state.clan);
   for(const id of region.castleIds)assert.equal(defended.castles[id].owner===defended.clan,id!=='okazaki',id+' transfers only if it is the actual captured territory');
   for(const key of resources)assert.equal(battle.loot[key],Math.floor((defended.resources[key]+battle.loot[key])/2),key+' is debited from the defender exactly once');
   const actorReceipt=row(h,actor),defenderReceipt=row(h,defender),receipt=(await h.api('/field/attack',post(actor,body))).data;
   assert.equal(receipt.idempotent,true);assert.equal(receipt.battle.id,battle.id);assert.deepEqual(row(h,actor),actorReceipt);assert.deepEqual(row(h,defender),defenderReceipt);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM field_requests WHERE actor_id=? AND request_id=?').get(actor.user.id,body.requestId).n,1);
   assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM field_battles WHERE id=?').get(battle.id).n,1);
   assert.equal(save(h,actor).state.home,secondary?'muromachi_dono':'sento_gosho');if(deputy)assert.equal(save(h,actor).state.castles.kagoshima.owner,save(h,actor).state.clan);
   scenario.expected=[
    {sql:'SELECT * FROM player_saves WHERE user_id IN (?,?) ORDER BY user_id',params:[actor.user.id,defender.user.id]},
    {sql:'SELECT * FROM battle_marches WHERE id=?',params:[departure.march.id]},
    {sql:'SELECT * FROM field_battles WHERE id=?',params:[battle.id]},
    {sql:'SELECT * FROM field_requests WHERE actor_id=? AND request_id=?',params:[actor.user.id,body.requestId]}
   ].map(query=>({...query,rows:h.sql.prepare(query.sql).all(...query.params)}));
   checks++;console.log('PASS '+(secondary?'Muromachi sovereign with double-power nobles':deputy?'Kagoshima-retaining cloistered sovereign':'cloistered sovereign')+' captures a unified office-holder territory and replays without duplicate transfers or charges');
  }finally{calls+=h.calls;h.close();}
 }
}finally{globalThis.fetch=originalFetch;crypto.getRandomValues=originalRandom;}

assert.equal(departures,3);assert.equal(arrivals,3);
const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const python=spawnSync('python3',['-c',`
import json, sqlite3, sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in payload['migrations']:
    db.executescript(migration)
limits={
 'SQLITE_LIMIT_SQL_LENGTH':100000,
 'SQLITE_LIMIT_VARIABLE_NUMBER':100,
 'SQLITE_LIMIT_COMPOUND_SELECT':5,
 'SQLITE_LIMIT_FUNCTION_ARG':32,
 'SQLITE_LIMIT_COLUMN':100,
 'SQLITE_LIMIT_LENGTH':2000000,
 'SQLITE_LIMIT_LIKE_PATTERN_LENGTH':50,
 'SQLITE_LIMIT_EXPR_DEPTH':100,
 'SQLITE_LIMIT_TRIGGER_DEPTH':10,
}
for name, maximum in limits.items():
    category=getattr(sqlite3,name)
    db.setlimit(category,maximum)
    assert db.getlimit(category)==maximum
for query in [' UNION '.join('SELECT '+str(i) for i in range(6)), 'SELECT json_array('+','.join('1' for i in range(33))+')', 'SELECT ?101']:
    try:
        db.execute(query)
    except sqlite3.Error:
        pass
    else:
        raise AssertionError('The production SQL limits were not enforced')
max_ops=0
for index, statement in enumerate(payload['statements']):
    assert len(statement['sql'].encode('utf8'))<=100000
    try:
        instructions=db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
        max_ops=max(max_ops,len(instructions))
    except sqlite3.Error as error:
        raise AssertionError('Field statement '+str(index)+' ('+statement['sql'][:80]+') violates a D1 limit: '+str(error)) from error
print(json.dumps({'preparedStatements':len(payload['statements']),'limits':limits,'maximumVmInstructions':max_ops}))
for scenario in payload['scenarios']:
    replay=sqlite3.connect(':memory:',cached_statements=0)
    replay.row_factory=sqlite3.Row
    for migration in payload['migrations']:
        replay.executescript(migration)
    triggers=replay.execute("SELECT name,sql FROM sqlite_master WHERE type='trigger'").fetchall()
    quote=lambda name: '"'+name.replace('"','""')+'"'
    for name, sql in triggers:
        replay.execute('DROP TRIGGER '+quote(name))
    for table in scenario['tables']:
        replay.execute('DELETE FROM '+quote(table['name']))
        if table['rows']:
            replay.executemany('INSERT INTO '+quote(table['name'])+' ('+','.join(map(quote,table['columns']))+') VALUES ('+','.join('?' for column in table['columns'])+')',table['rows'])
    for name, sql in triggers:
        replay.execute(sql)
    replay.commit()
    replay.execute('PRAGMA foreign_keys=ON')
    for name, maximum in limits.items():
        replay.setlimit(getattr(sqlite3,name),maximum)
    for index, operation in enumerate(scenario['operations']):
        try:
            if operation['batch']:
                replay.execute('BEGIN IMMEDIATE')
            for statement in operation['statements']:
                replay.execute(statement['sql'],statement['params']).fetchall()
            replay.commit()
        except sqlite3.Error as error:
            raise AssertionError(scenario['name']+' operation '+str(index)+' violates D1 execution limits: '+str(error)) from error
    for expected in scenario['expected']:
        actual=[dict(row) for row in replay.execute(expected['sql'],expected['params']).fetchall()]
        assert actual==expected['rows'], scenario['name']+' changed a guarded result under D1 limits: '+expected['sql']
    replay.close()
print(json.dumps({'replayedScenarios':len(payload['scenarios']),'executedOperations':sum(len(item['operations']) for item in payload['scenarios'])}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()],scenarios}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(python.status,0,python.error?.message||python.stderr);
console.log('PASS actual departure, arrival and replay SQL prepares within D1 limits '+python.stdout.trim());
console.log(JSON.stringify({ok:true,checks:checks+1,localHttpRequests:calls,maxBindings,departures,arrivals,productionRequests:0}));
