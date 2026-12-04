import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const route='/edo/salvo',clone=value=>structuredClone(value);
const read=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const engine=s=>GameEngine.fromSave(s.save,GAME_OFFICERS,{isAdmin:s.user.isAdmin,isStaff:s.user.isStaff,isDeputy:s.user.isDeputy,isSecondaryOperator:s.user.isSecondaryOperator,isSento:s.user.isSento,isMilitaryOfficer:s.user.isMilitaryOfficer,staffBase:s.staffBase,maintenanceAuthority:s.maintenanceAuthority,courtEstateProjection:s.courtEstateProjection});
const records=(h,p)=>h.sql.prepare('SELECT * FROM battle_marches WHERE actor_id=? ORDER BY created_at,id').all(p.user.id);
const receipts=(h,p)=>h.sql.prepare("SELECT * FROM reward_requests WHERE actor_id=? AND kind='edo_salvo' ORDER BY request_id").all(p.user.id);
const stable=(h,p)=>clone({saved:row(h,p),marches:records(h,p),receipts:receipts(h,p)});
const send=async(h,p,body,expected=200)=>(await h.api(route,post(p,body,expected))).data;
async function edo(h,name){const p=await fixture(h,name,{admin:true});updateSave(h,p,s=>{s.command=35;s.troops=50000;s.resources.rice=10000000;});return p;}
async function request(h,p,{count=5,troops=count*1000,targets,tactic='balanced'}={}){
 const s=await read(h,p),g=engine(s);
 targets=targets||g.edoSalvoTargets().filter(target=>target.ok).slice(0,count).map(({kind,targetId})=>({kind,targetId}));
 const quote=g.edoSalvoQuote(targets,{troops,tactic});
 return{body:{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:s.revision,campaignId:s.save.state.walking.campaignId,targets,troops,tactic,confirmationKey:quote.confirmationKey||'invalid-review'},quote,snapshot:s};
}
let scenarios=0,calls=0,maxBindings=0;const compiled=new Map();
async function scope(name,run,options){const h=harness(options),batch=h.db.batch.bind(h.db);h.db.batch=statements=>{for(const statement of statements){maxBindings=Math.max(maxBindings,statement.params.length);assert(statement.params.length<=100,'D1 binding count exceeded');}return batch(statements);};try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Edo salvo checks must stay local');};
try{
 await scope('five targets depart atomically with one finite troop pool, distinct commanders and one command per target',async h=>{
  const p=await edo(h,'江戸の五方向出陣'),{body,quote}=await request(h,p),before=save(h,p),result=await send(h,p,body);
  assert(quote.ok,quote.message);assert.equal(result.salvo.requestId,body.requestId);assert.equal(result.marches.length,5);assert.equal(records(h,p).length,5);assert.equal(receipts(h,p).length,1);
  assert.equal(result.salvo.troops,5000);assert.equal(result.salvo.commandCost,5);assert.equal(result.salvo.foodCost,quote.foodCost);
  assert.equal(result.save.state.troops,before.state.troops-5000);assert.equal(result.save.state.command,before.state.command-5);assert.equal(result.save.state.resources.rice,before.state.resources.rice-quote.foodCost);
  assert.equal(result.marches.reduce((sum,march)=>sum+march.troops,0),5000);assert.equal(new Set(result.marches.map(march=>march.departedAtMs)).size,1);
  assert(result.marches.every(march=>march.sourceCastleId==='edo'&&march.edoSalvoId===result.salvo.edoSalvoId));
  const active=GameEngine.activeMarches(result.save.state),army=active.flatMap(march=>march.army||[]);assert.equal(new Set(army).size,army.length);assert.equal(active.length,5);
  assert.deepEqual(new Set(active.map(march=>march.id)),new Set(result.salvo.marchIds));assert.equal(GameEngine.fromSave(result.save,GAME_OFFICERS,{isAdmin:true}).getMarchStatuses().length,5);
  const committed=stable(h,p),replay=await send(h,p,{...body,expectedRevision:0,deviceId:'old-device'});assert(replay.idempotent);assert.deepEqual(stable(h,p),committed);
  assert.equal((await send(h,p,{...body,troops:5001},409)).error.code,'REQUEST_ID_REUSED');assert.deepEqual(stable(h,p),committed);
  const original=records(h,p)[0],columns=Object.keys(original),forged={...original,id:'unlisted-salvo-member',request_id:'unlisted-salvo-member'};
  assert.throws(()=>h.sql.prepare('INSERT INTO battle_marches('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')').run(...columns.map(key=>forged[key])),/battle_marches_limit/);assert.deepEqual(stable(h,p),committed);
 });

 await scope('all available Edo commands may launch a 35-target wave without exceeding D1 bindings',async h=>{
  const p=await edo(h,'江戸の三十五方向'),{body,quote}=await request(h,p,{count:35});assert(quote.ok,quote.message);
  h.beforeStatement=(sql,params)=>{compiled.set(sql,{sql,params});};
  h.beforeBatch=statements=>{for(const {sql,params}of statements)compiled.set(sql,{sql,params});};
  const before=save(h,p),result=await send(h,p,body);assert.equal(result.marches.length,35);assert.equal(result.save.state.command,0);
  assert.equal(result.save.state.troops,before.state.troops-35000);assert.equal(result.save.state.resources.rice,before.state.resources.rice-quote.foodCost);assert.equal(receipts(h,p).length,1);
  const snapshot=await read(h,p);assert.equal(GameEngine.activeMarches(snapshot.save.state).length,35);
  const stale=clone(before);await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:stale},expected:409});assert.equal(records(h,p).length,35);
 });

 await scope('ordinary lords cannot use salvo and their ordinary three-march limit remains in force',async h=>{
  const p=await fixture(h,'通常領主の一斉攻撃禁止'),s=await read(h,p),targets=['inabayama','inuyama','okazaki'].map(targetId=>({kind:'castle',targetId}));
  const forged={requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:s.revision,campaignId:s.save.state.walking.campaignId,targets,troops:3000,tactic:'balanced',confirmationKey:'forged-edo'};
  const before=stable(h,p);assert.equal((await send(h,p,forged,403)).error.code,'EDO_SALVO_REQUIRED');assert.deepEqual(stable(h,p),before);
  updateSave(h,p,state=>{state.command=5;state.army=[];});
  for(const target of targets)await h.api('/marches/campaign',post(p,{kind:'castle',targetId:target.targetId,troops:1000,tactic:'balanced',campaignId:save(h,p).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision}));
  assert.equal(records(h,p).length,3);
  const fourth=await h.api('/marches/campaign',post(p,{kind:'castle',targetId:'odani',troops:1000,tactic:'balanced',campaignId:save(h,p).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision},409));assert.equal(fourth.data.error.code,'ARMY_MARCHING');
  const original=records(h,p)[0],columns=Object.keys(original),forgedRow={...original,id:'forged-fourth',request_id:'forged-fourth'};
  assert.throws(()=>h.sql.prepare('INSERT INTO battle_marches('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')').run(...columns.map(key=>forgedRow[key])),/battle_marches_limit/);assert.equal(records(h,p).length,3);
 });

 await scope('invalid selections, changed reviews, resource shortages and protected targets never launch a partial wave',async h=>{
  const p=await edo(h,'江戸の出陣条件'),{body}=await request(h,p),before=stable(h,p);
  for(const extra of [{targets:[]},{targets:[body.targets[0],body.targets[0]]},{targets:Array.from({length:36},()=>body.targets[0])},{targets:[{kind:'field',targetId:'inuyama'}]},{troops:1},{troops:1500.5},{troops:5000001},{tactic:'forged'},{confirmationKey:''},{refund:{rice:1}}])await send(h,p,{...body,...extra},400);
  for(const extra of [{confirmationKey:'changed'},{deviceId:'another-device'},{expectedRevision:body.expectedRevision-1},{campaignId:'wrong-campaign'}])await send(h,p,{...body,...extra},409);
  assert.deepEqual(stable(h,p),before);
  const protectedWave=await request(h,p,{targets:[body.targets[0],{kind:'castle',targetId:'edo'}],troops:2000});assert.equal(protectedWave.quote.ok,false);await send(h,p,protectedWave.body,409);assert.deepEqual(stable(h,p),before);
  updateSave(h,p,s=>{s.command=2;});const shortCommands=await request(h,p,{targets:body.targets,troops:5000}),beforeCommands=stable(h,p);await send(h,p,shortCommands.body,409);assert.deepEqual(stable(h,p),beforeCommands);
  updateSave(h,p,s=>{s.command=35;s.resources.rice=0;});const shortRice=await request(h,p,{targets:body.targets,troops:5000}),beforeRice=stable(h,p);await send(h,p,shortRice.body,409);assert.deepEqual(stable(h,p),beforeRice);
 });

 await scope('a second wave uses remaining soldiers while duplicate destinations remain blocked',async h=>{
  const p=await edo(h,'江戸の追加出陣'),first=await request(h,p);await send(h,p,first.body);
  const prior=stable(h,p),duplicate=await request(h,p,{targets:first.body.targets,troops:5000});await send(h,p,duplicate.body,409);assert.deepEqual(stable(h,p),prior);
  const second=await request(h,p,{count:4,troops:4000});assert(second.quote.ok,second.quote.message);const result=await send(h,p,second.body);
  assert.equal(GameEngine.activeMarches(result.save.state).length,9);assert.equal(result.save.state.troops,41000);assert.equal(result.save.state.command,26);assert.equal(receipts(h,p).length,2);
  const all=records(h,p).flatMap(row=>JSON.parse(row.payload_json).marker.army);assert.equal(new Set(all).size,all.length);
 });

 await scope('each arriving salvo army resolves once and late replays never reserve a second wave',async h=>{
  const p=await edo(h,'江戸の全隊到着'),{body}=await request(h,p),accepted=await send(h,p,body);
  h.now+=Math.max(...accepted.marches.map(march=>march.remainingMs));
  let result;
  for(let attempt=0;attempt<3;attempt++){
   result=(await h.api('/marches?deviceId='+p.deviceId,{token:p.token})).data;
   if(!result.active.length)break;
  }
  assert.equal(result.active.length,0);assert.equal(GameEngine.activeMarches(result.save.state).length,0);
  const completed=records(h,p);assert.equal(completed.length,5);assert(completed.every(march=>['resolved','cancelled'].includes(march.status)));
  const committed=stable(h,p),replay=await send(h,p,body);assert(replay.idempotent);assert.equal(replay.accepted,false);assert.equal(replay.marching,false);assert.equal(replay.marches.length,5);assert.deepEqual(stable(h,p),committed);
 });

 await scope('role loss preserves every reserved army until a complete, replay-safe map recall',async h=>{
  const p=await edo(h,'役職変更後の全隊帰還'),{body}=await request(h,p,{count:6}),accepted=await send(h,p,body);
  h.sql.prepare("UPDATE settings SET value='replacement-edo-lord' WHERE key='adminUserId'").run();
  const snapshot=await read(h,p);assert.equal(snapshot.user.isAdmin,false);assert.equal(GameEngine.activeMarches(snapshot.save.state).length,6);
  const reviewed=(await h.api('/branches?deviceId='+p.deviceId,{token:p.token})).data;
  const quote=reviewed.mapTroopRecall;assert(quote.ok,quote.reason);assert.equal(quote.marchCount,6);
  const recallBody={requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,campaignId:reviewed.campaignId,sequence:reviewed.sequence,homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey};
  const before=save(h,p),returned=(await h.api('/branches/recall-all-map-troops',post(p,recallBody))).data;
  assert.equal(GameEngine.activeMarches(returned.save.state).length,0);assert.equal(returned.result.completedMarches.length,6);
  assert.equal(returned.save.state.troops,before.state.troops+quote.totalTroops);assert.deepEqual(returned.save.state.resources,before.state.resources);
  const cancelled=records(h,p);assert.equal(cancelled.length,6);assert(cancelled.every(march=>march.status==='cancelled'));
  assert(cancelled.every(march=>JSON.parse(march.result_json).refund.rice===0&&JSON.parse(march.result_json).refund.command===0));
  assert.deepEqual(new Set(returned.result.completedMarches.map(march=>march.id)),new Set(accepted.salvo.marchIds));
  const committed=stable(h,p),replay=(await h.api('/branches/recall-all-map-troops',post(p,recallBody))).data;
  assert(replay.idempotent);assert.deepEqual(stable(h,p),committed);
  const salvoReplay=await send(h,p,body);assert(salvoReplay.idempotent);assert.equal(salvoReplay.accepted,false);assert.deepEqual(stable(h,p),committed);
 });

 await scope('competing waves, revoked authority and database failure keep every reservation and debit atomic',async h=>{
  const p=await edo(h,'江戸の出陣競合'),first=await request(h,p),other={...first.body,requestId:crypto.randomUUID()};
  h.beforeBatch=async statements=>{if(!statements[0]?.sql.includes('INSERT INTO reward_requests')||!statements[0]?.params.includes('edo_salvo'))return;h.beforeBatch=null;await send(h,p,other);};
  await send(h,p,first.body,409);assert.equal(records(h,p).length,5);assert.equal(receipts(h,p).length,1);assert.equal(save(h,p).state.troops,45000);
  const next=await request(h,p,{count:4,troops:4000}),before=stable(h,p);
  h.beforeBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO reward_requests')||!statements[0]?.params.includes('edo_salvo'))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_edo_salvo_fixture SET value=1'));};
  await send(h,p,next.body,500);assert.deepEqual(stable(h,p),before);await send(h,p,next.body);assert.equal(records(h,p).length,9);assert.equal(save(h,p).state.troops,41000);
  const revoked=await request(h,p,{count:2,troops:2000}),beforeRevocation=stable(h,p);
  h.beforeBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO reward_requests')||!statements[0]?.params.includes('edo_salvo'))return;h.beforeBatch=null;h.sql.prepare("UPDATE settings SET value='revoked-admin' WHERE key='adminUserId'").run();};
  await send(h,p,revoked.body,409);assert.deepEqual(stable(h,p),beforeRevocation);
  const recovered=await send(h,p,other);assert(recovered.idempotent);assert.equal(records(h,p).length,9);
 });

 await scope('migration preserves pending armies and readiness detects the old slot triggers',async h=>{
  // Keep all later schema current so the readiness failure isolates the
  // deliberately retained pre-salvo slot triggers under test.
  const laterMigrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.filter(entry=>entry.idx>88);
  for(const entry of laterMigrations)for(const sql of readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(value=>value.trim()).filter(Boolean))h.sql.exec(sql);
  const p=await fixture(h,'移行中の通常進軍');
  await h.api('/marches/campaign',post(p,{kind:'castle',targetId:'inuyama',troops:1000,tactic:'balanced',campaignId:save(h,p).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision}));
  const before=clone(h.sql.prepare('SELECT * FROM battle_marches ORDER BY id').all()),saved=clone(row(h,p));assert.equal(before.length,1);
  await h.api('/health',{expected:503});
  const migration=readFileSync(new URL('./drizzle/0088_edo_salvo.sql',import.meta.url),'utf8');
  for(const sql of migration.split('--> statement-breakpoint').map(value=>value.trim()).filter(Boolean))h.sql.exec(sql);
  assert.deepEqual(clone(h.sql.prepare('SELECT * FROM battle_marches ORDER BY id').all()),before);assert.deepEqual(clone(row(h,p)),saved);await h.api('/health');
 },{throughMigration:87});
}finally{globalThis.fetch=network;}
const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const d1=spawnSync('python3',['-c',`
import json, sqlite3, sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in payload['migrations']: db.executescript(migration)
limits={'SQLITE_LIMIT_SQL_LENGTH':100000,'SQLITE_LIMIT_VARIABLE_NUMBER':100,
 'SQLITE_LIMIT_COMPOUND_SELECT':5,'SQLITE_LIMIT_FUNCTION_ARG':32,
 'SQLITE_LIMIT_COLUMN':100,'SQLITE_LIMIT_LENGTH':2000000,
 'SQLITE_LIMIT_LIKE_PATTERN_LENGTH':50,'SQLITE_LIMIT_EXPR_DEPTH':100,
 'SQLITE_LIMIT_TRIGGER_DEPTH':10}
for name, maximum in limits.items(): db.setlimit(getattr(sqlite3,name),maximum)
for index, statement in enumerate(payload['statements']):
 try: db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
 except sqlite3.Error as error: raise AssertionError('Salvo statement '+str(index)+' exceeds D1 limits: '+str(error)+'; '+statement['sql'][:140]) from error
print(json.dumps({'preparedStatements':len(payload['statements']),'expressionDepthLimit':100,'boundParameterLimit':100}))
`],{input:JSON.stringify({migrations,statements:[...compiled.values()]}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(d1.status,0,d1.error?.message||d1.stderr);console.log('PASS maximum-wave SQL and trigger preparation under D1 limits '+d1.stdout.trim());
console.log(JSON.stringify({ok:true,scenarios,calls,maxBindings,externalRequests:0}));
