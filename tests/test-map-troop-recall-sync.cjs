/* Apply the command's complete snapshot once; no extra fetch or stale replay. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./test-sync-snapshot-reuse.cjs');
const api=load(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8'));
const copy=value=>JSON.parse(JSON.stringify(value)),settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
const initial=()=>({game:'sengoku-tento',version:2,state:{version:2,home:'kiyosu',clan:'織田家',walking:{campaignId:'recall-campaign'},cycle:{index:1,home:'kiyosu'},worldClock:{id:'clock',elapsedMs:0},turn:0,realtime:{elapsed:0,running:true},resources:{gold:1000,rice:2000,wood:300,stone:400},troops:1000,castles:{kiyosu:{owner:'織田家',troops:200}},marchQueue:[{id:'pending-march',troops:300}],army:[],officers:[],officerVariants:[],branches:[],jobs:[]}});
async function fixture(){
 const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 const control={current:initial(),remote:initial(),revision:5,writer:null,owner:'self',roles:{pending:false},readGate:null,rejectApply:false};
 const calls=[],applied=[],timers=new Map();let nextTimer=0,now=2000000000000;control.leaseUntil=now+30000;
 const bridge={hasStarted:()=>true,getState:()=>control.current.state,getSave:()=>copy(control.current),getStoredSave:()=>copy(control.current),getRoleAccess:()=>control.roles,setRoleAccess:roles=>{control.roles=roles;},setSyncAccess(){},
  applyCloudSave(save,meta){if(control.rejectApply)return{ok:false,message:'fixture storage failure'};applied.push({save:copy(save),meta:copy(meta)});control.current=copy(save);return{ok:true};}};
 const sync=api.create({device:{id:'recall-test',name:'test'},bridge:()=>bridge,storage,now:()=>now,hidden:()=>false,online:()=>true,setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});
 const snapshot=()=>({ok:true,user:{id:control.owner,isAdmin:false,isStaff:false,isDeputy:false},save:copy(control.remote),campaignId:control.remote.state.walking.campaignId,revision:control.revision,writerDeviceId:control.writer,writerDeviceName:control.writer===sync.getDevice().id?'test':'別の端末',leaseExpiresAt:new Date(control.leaseUntil).toISOString(),serverTime:new Date(now).toISOString(),writable:control.writer===sync.getDevice().id&&control.leaseUntil>now,entitlements:{}});
 async function request(route,options={}){
  calls.push({route,method:options.method||'GET'});
  if(route==='/presence')return{ok:true};
  if(route.startsWith('/sync?')){const result=snapshot(),gate=control.readGate;control.readGate=null;if(gate)await gate.promise;return result;}
  if(route==='/sync/lease'){control.writer=options.data.deviceId;control.leaseUntil=now+30000;return snapshot();}
  if(route==='/sync/release'){control.writer=null;return snapshot();}
  if(route==='/sync'&&options.method==='PUT'){
   if(options.data.revision!==control.revision)throw Object.assign(Error('revision conflict'),{code:'REVISION_CONFLICT'});
   control.remote=copy(options.data.save);control.revision++;return snapshot();
  }
  throw Error('Unexpected fixture request '+route);
 }
 const start=()=>sync.start({id:control.owner,request,onUser(){}});
 await start();assert(sync.getStatus().ready&&sync.getStatus().writable);calls.length=applied.length=0;
 function command(){control.remote.state.troops=1500;control.remote.state.castles.kiyosu.troops=0;control.remote.state.marchQueue=[];control.revision++;control.leaseUntil=now+30000;return{...snapshot(),result:{ok:true,totalReturnedTroops:500},idempotent:false};}
 return{sync,control,calls,applied,timers,bridge,start,snapshot,command,advance:ms=>{now+=ms;},adopt:result=>sync.acceptSnapshot(result,{reason:'map-troop-recall'})};
}
let passed=0,finished=false;async function test(name,run){await run();passed++;console.log('PASS '+name);}
process.on('beforeExit',()=>{if(!finished&&!process.exitCode){console.error('Recall synchronization fixture stopped before all scenarios completed.');process.exitCode=1;}});
(async()=>{
 await test('the successful recall response applies the canonical troops and clears marches without another GET',async()=>{
  const f=await fixture(),response=f.command();assert.equal((await f.adopt(response)).ok,true);
  assert.equal(f.calls.length,0);assert.equal(f.applied.length,1);assert.equal(f.applied[0].meta.reason,'map-troop-recall');assert.equal(f.sync.getStatus().revision,response.revision);
  assert.equal(f.control.current.state.troops,1500);assert.equal(f.control.current.state.castles.kiyosu.troops,0);assert.equal(f.control.current.state.marchQueue.length,0);
  assert.equal([...f.timers.values()].filter(timer=>timer.ms===5000).length,1);f.sync.stop();
 });
 await test('same and lower revision recalls cannot erase later unsaved gameplay or apply twice',async()=>{
  const f=await fixture(),response=f.command();await f.adopt(response);
  f.control.current.state.resources.gold+=73;f.control.current.state.army=['later-officer'];f.sync.notifySave();const later=copy(f.control.current);
  for(const revision of [response.revision,response.revision-1]){const result=await f.adopt({...response,revision,idempotent:true});assert.equal(result.ok,true);assert.equal(result.superseded,true);assert.deepEqual(f.control.current,later);}
  assert.equal(f.applied.length,1);assert.equal(f.calls.length,0);f.sync.stop();
 });
 await test('a delayed same-revision hero formation receipt preserves later character and resource progress',async()=>{
  const f=await fixture();
  f.control.remote.state.troops=700;f.control.remote.state.hero={troops:300,hp:1052,xp:0,revision:1};f.control.revision++;
  const response={...f.snapshot(),result:{ok:true,from:'army',to:'hero',troops:300},idempotent:false};
  assert.equal((await f.sync.acceptSnapshot(response,{reason:'hero-formation'})).ok,true);
  assert.equal(f.control.current.state.troops+f.control.current.state.hero.troops,1000);assert.equal(f.applied.length,1);
  f.control.current.state.resources.gold-=100;
  Object.assign(f.control.current.state.hero,{hp:1087,xp:35,revision:2});f.sync.notifySave();const later=copy(f.control.current);
  const result=await f.sync.acceptSnapshot({...response,idempotent:true},{reason:'hero-formation'});
  assert.equal(result.ok,true);assert.equal(result.superseded,true);assert.deepEqual(f.control.current,later);
  assert.equal(f.applied.length,1);assert.equal(f.calls.length,0);f.sync.stop();
 });
 await test('a confirmed branch transfer updates both stocks without a read and late receipts cannot roll back later soldiers',async()=>{
  const f=await fixture();
  f.control.remote.state.troops=700;f.control.remote.state.troopTransferSequence=1;
  f.control.remote.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:1,fallen:false,stationedTroops:300}];f.control.revision++;
  const response={...f.snapshot(),result:{ok:true,from:'army',to:'branch:nijo_north',troops:300},idempotent:false};
  assert.equal((await f.sync.acceptSnapshot(response,{reason:'troop-transfer'})).ok,true);
  assert.equal(f.control.current.state.troops,700);assert.equal(f.control.current.state.branches[0].stationedTroops,300);
  assert.equal(f.control.current.state.troops+f.control.current.state.branches[0].stationedTroops,1000);
  assert.equal(f.sync.getStatus().revision,response.revision);assert.equal(f.calls.length,0);assert.equal(f.applied.length,1);
  f.control.current.state.troops+=50;f.control.current.state.resources.gold-=100;f.control.current.state.army=['later-officer'];f.sync.notifySave();const later=copy(f.control.current);
  for(const revision of [response.revision,response.revision-1]){
   const replay=await f.sync.acceptSnapshot({...response,revision,idempotent:true},{reason:'troop-transfer'});
   assert.equal(replay.ok,true);assert.equal(replay.superseded,true);assert.deepEqual(f.control.current,later);
  }
  assert.equal(f.applied.length,1);assert.equal(f.calls.length,0);f.sync.stop();
 });
 await test('branch transfer responses reject a failed command, another account or campaign before changing either stock',async()=>{
  const f=await fixture();f.control.remote.state.troops=700;
  f.control.remote.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:1,fallen:false,stationedTroops:300}];f.control.revision++;
  const response={...f.snapshot(),result:{ok:true,from:'army',to:'branch:nijo_north',troops:300}},before=copy(f.control.current);
  const variants=[{...response,ok:false},{...response,result:{ok:false}},{...response,save:null},{...response,user:{id:'another-player'}},{...response,campaignId:'other-campaign'},{...response,save:{...response.save,state:{...response.save.state,walking:{campaignId:'other-campaign'}}}}];
  for(const value of variants){assert.equal((await f.sync.acceptSnapshot(value,{reason:'troop-transfer'})).ok,false);assert.deepEqual(f.control.current,before);}
  f.control.roles.pending=true;assert.equal((await f.sync.acceptSnapshot(response,{reason:'troop-transfer'})).ok,false);
  assert.equal(f.applied.length,0);assert.equal(f.calls.length,0);f.sync.stop();
 });
 await test('a delayed branch transfer receipt cannot restore a handed-off or expired write lease',async()=>{
  for(const handedOff of [false,true]){
   const f=await fixture();f.control.remote.state.troops=700;
   f.control.remote.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:1,fallen:false,stationedTroops:300}];f.control.revision++;
   const response={...f.snapshot(),result:{ok:true,from:'army',to:'branch:nijo_north',troops:300}};
   if(handedOff){f.control.writer='new-device';await f.sync.refresh();assert.equal(f.sync.getStatus().writable,false);}
   else f.advance(45000);
   const before=copy(f.control.current),applies=f.applied.length,calls=f.calls.length,deadline=f.sync.getStatus().leaseExpiresAt;
   const replay=await f.sync.acceptSnapshot(response,{reason:'troop-transfer'});
   if(handedOff){assert.equal(replay.superseded,true);assert.equal(f.sync.getStatus().writable,false);assert.equal(f.sync.getStatus().writerDeviceName,'別の端末');}
   else{assert.equal(replay.ok,false);assert.equal(replay.leaseExpired,true);}
   assert.deepEqual(f.control.current,before);assert.equal(f.applied.length,applies);assert.equal(f.calls.length,calls);assert.equal(f.sync.getStatus().leaseExpiresAt,deadline);f.sync.stop();
  }
 });
 await test('a newer synchronized revision supersedes a delayed recall receipt',async()=>{
  const f=await fixture(),response=f.command();f.control.remote.state.resources.gold=1777;f.control.revision++;
  await f.sync.refresh();const later=copy(f.control.current),calls=f.calls.length,applied=f.applied.length;
  const result=await f.adopt(response);assert.equal(result.superseded,true);assert.deepEqual(f.control.current,later);assert.equal(f.applied.length,applied);assert.equal(f.calls.length,calls);f.sync.stop();
 });
 await test('a same-revision receipt cannot restore a lease already handed to another device',async()=>{
  const f=await fixture(),response=f.command();f.control.writer='new-device';await f.sync.refresh();
  assert.equal(f.sync.getStatus().writable,false);const applies=f.applied.length,calls=f.calls.length;
  assert.equal((await f.adopt(response)).superseded,true);assert.equal(f.sync.getStatus().writable,false);assert.equal(f.sync.getStatus().writerDeviceName,'別の端末');assert.equal(f.applied.length,applies);assert.equal(f.calls.length,calls);f.sync.stop();
 });
 await test('a delayed higher-revision receipt cannot renew an expired lease and the normal fallback reads fresh authority',async()=>{
  const f=await fixture(),response=f.command(),before=copy(f.control.current),deadline=f.sync.getStatus().leaseExpiresAt;f.advance(45000);
  const result=await f.adopt(response);assert.equal(result.ok,false);assert.equal(result.leaseExpired,true);assert.deepEqual(f.control.current,before);assert.equal(f.calls.length,0);assert.equal(f.sync.getStatus().leaseExpiresAt,deadline);
  assert.equal((await f.sync.refresh()).ok,true);assert.equal(f.control.current.state.troops,1500);assert.equal(f.sync.getStatus().writable,true);assert.equal(f.calls.filter(call=>call.route.startsWith('/sync?')).length,1);assert.equal(f.calls.filter(call=>call.route==='/sync/lease').length,1);
  const renewed=f.sync.getStatus().leaseExpiresAt;assert.notEqual(renewed,deadline);assert.equal((await f.adopt(response)).superseded,true);assert.equal(f.sync.getStatus().leaseExpiresAt,renewed);f.sync.stop();
 });
 await test('failed, incomplete, foreign-account and foreign-campaign responses cannot overwrite current play',async()=>{
  const f=await fixture(),response=f.command(),before=copy(f.control.current);
  const variants=[{...response,ok:false},{...response,result:{ok:false}},{...response,save:null},{...response,user:{id:'another-player'}},{...response,campaignId:'other-campaign'},{...response,save:{...response.save,state:{...response.save.state,walking:{campaignId:'other-campaign'}}}}];
  for(const value of variants){assert.equal((await f.adopt(value)).ok,false);assert.deepEqual(f.control.current,before);}
  f.control.roles.pending=true;assert.equal((await f.adopt(response)).ok,false);f.control.roles.pending=false;
  assert.equal(f.applied.length,0);assert.equal(f.calls.length,0);f.sync.stop();
 });
 await test('an older refresh already in flight finishes before direct recall adoption without adding a second read',async()=>{
  const f=await fixture(),gate=deferred();f.control.readGate=gate;const refresh=f.sync.refresh();await settle();assert.equal(f.calls.length,1);
  const response=f.command(),adoption=f.adopt(response);await settle();assert.equal(f.applied.length,0);
  gate.resolve();await Promise.all([refresh,adoption]);assert.equal(f.calls.filter(call=>call.route.startsWith('/sync?')).length,1);assert.equal(f.control.current.state.troops,1500);assert.equal(f.sync.getStatus().revision,response.revision);assert.equal(f.applied.length,1);f.sync.stop();
 });
 await test('restarting the same account retires a queued recall from the previous session generation',async()=>{
  const f=await fixture(),gate=deferred();f.control.readGate=gate;const refresh=f.sync.refresh();await settle();const response=f.command(),adoption=f.adopt(response);
  f.sync.stop();f.control.remote=initial();f.control.remote.state.walking.campaignId='new-campaign';f.control.revision=20;f.control.writer=null;await f.start();const current=copy(f.control.current),applied=f.applied.length;
  gate.resolve();await refresh;assert(!(await adoption)?.ok);assert.deepEqual(f.control.current,current);assert.equal(f.applied.length,applied);assert.equal(f.sync.getStatus().revision,20);f.sync.stop();
 });
 await test('a local save-application failure never reports successful recall reconciliation',async()=>{
  const f=await fixture(),response=f.command(),before=copy(f.control.current);f.control.rejectApply=true;
  await assert.rejects(f.adopt(response),/storage failure/);assert.deepEqual(f.control.current,before);assert.equal(f.sync.getStatus().revision,response.revision-1);assert.equal(f.calls.length,0);f.sync.stop();
 });
 finished=true;console.log(passed+' recall synchronization groups passed. No production requests or persisted player data.');
})().catch(error=>{console.error(error);process.exitCode=1;});
