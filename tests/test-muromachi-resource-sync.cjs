/* A confirmed ninja receipt must reach the same assets the game renders. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./test-sync-snapshot-reuse.cjs'),Muromachi=require('../muromachi.js');
const cloud=load(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8'));
const copy=value=>JSON.parse(JSON.stringify(value)),settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const AMOUNTS={gold:120,rice:230,wood:340,stone:450},OWNER='muromachi-sovereign',TARGET='ninja-target';
const initial=()=>({game:'sengoku-tento',version:2,state:{version:2,home:'muromachi_dono',clan:'織田家',walking:{campaignId:'independent-muromachi'},cycle:{index:1,home:'muromachi_dono'},worldClock:{id:'clock',elapsedMs:0},turn:0,realtime:{elapsed:0,running:true},resources:{gold:1000,rice:2000,wood:3000,stone:4000},troops:100,castles:{muromachi_dono:{owner:'織田家',troops:0}},marchQueue:[],army:[],officers:[],officerVariants:[],branches:[],jobs:[]}});
const view=now=>({ok:true,muromachi:{version:1,available:true,termId:'secondary-term',revision:1,holder:{id:OWNER,name:'上皇'},serverNow:now,base:{id:'muromachi_dono',name:'室町殿'},rank:'正一位',title:'上皇',ritual:{active:false,multiplier:1.5,startedAt:null,expiresAt:null,nextAvailableAt:null},suppression:{active:false,multiplier:.5,startedAt:null,expiresAt:null,nextAvailableAt:null},targets:[{id:TARGET,name:'対象の領主',warrior:true}],subjects:[],facilities:Array.from({length:8},(_,i)=>({id:'facility-'+i,name:'施設'+i,level:1})),history:[]}});
async function fixture(){
 const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 const control={current:initial(),remote:initial(),revision:5,writer:null,roles:{pending:false,isSecondaryOperator:true},readGate:null,postGate:null,responseGate:null,rejectApply:false,lostResponse:false,legacyResponse:false,commits:0,flushed:0};
 let now=2000000000000,timerId=0,requestId=0;control.leaseUntil=now+30000;
 const calls=[],applied=[],timers=new Map(),receipts=new Map();
 const bridge={hasStarted:()=>true,getState:()=>control.current.state,getSave:()=>copy(control.current),getStoredSave:()=>copy(control.current),getRoleAccess:()=>control.roles,setRoleAccess:roles=>{control.roles=roles;},setSyncAccess(){},applyCloudSave(save,meta){if(control.rejectApply)return{ok:false,message:'fixture storage failure'};applied.push({save:copy(save),meta:copy(meta)});control.current=copy(save);return{ok:true};}};
 const sync=cloud.create({device:{id:'muromachi-test',name:'test'},bridge:()=>bridge,storage,now:()=>now,hidden:()=>false,online:()=>true,setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id)});
 const snapshot=()=>({ok:true,user:{id:OWNER,isAdmin:false,isSecondaryOperator:true,isStaff:false,isDeputy:false},save:copy(control.remote),revision:control.revision,writerDeviceId:control.writer,writerDeviceName:control.writer===sync.getDevice().id?'test':'別の端末',leaseExpiresAt:new Date(control.leaseUntil).toISOString(),serverTime:new Date(now).toISOString(),writable:control.writer===sync.getDevice().id&&control.leaseUntil>now,entitlements:{muromachiDono:true}});
 async function syncRequest(route,options={}){
  calls.push({route,method:options.method||'GET'});
  if(route==='/presence')return{ok:true};
  if(route.startsWith('/sync?')){const result=snapshot(),gate=control.readGate;control.readGate=null;if(gate)await gate.promise;return result;}
  if(route==='/sync/lease'){control.writer=options.data.deviceId;control.leaseUntil=now+30000;return snapshot();}
  if(route==='/sync/release'){control.writer=null;return snapshot();}
  if(route==='/sync'&&options.method==='PUT'){if(options.data.revision!==control.revision)throw Object.assign(Error('revision conflict'),{code:'REVISION_CONFLICT'});control.remote=copy(options.data.save);control.revision++;return snapshot();}
  throw Error('Unexpected sync fixture request '+route);
 }
 const start=()=>sync.start({id:OWNER,request:syncRequest,onUser(){}});await start();assert(sync.getStatus().ready&&sync.getStatus().writable);calls.length=applied.length=0;
 const flush=sync.flush;sync.flush=()=>{control.flushed++;return flush();};
 const context={playerId:OWNER,user:{id:OWNER,name:'上皇',isSecondaryOperator:true},epoch:1,privilegeEpoch:1,accountEpoch:1};
 async function request(route,options={}){
  calls.push({route,method:options.method||'GET',data:copy(options.data||{})});if(options.method!=='POST')return view(now);
  const body=options.data,gate=control.postGate;control.postGate=null;if(gate)await gate.promise;
  if(control.precommitError){const error=control.precommitError;control.precommitError=null;throw Object.assign(Error('explicit precommit rejection'),error);}
  let receipt=receipts.get(body.requestId);const idempotent=!!receipt;
  if(!receipt){for(const key of Object.keys(AMOUNTS))control.remote.state.resources[key]+=body.amounts[key];control.revision++;control.commits++;receipt={requestId:body.requestId,action:'ninja',termId:body.termId,at:now,target:{id:TARGET,name:'対象の領主'},amounts:copy(body.amounts)};receipts.set(body.requestId,receipt);}
  const response={...(body.deviceId&&!control.legacyResponse?snapshot():{}),...view(now),receipt:copy(receipt),idempotent};control.lastResponse=copy(response);
  const responseGate=control.responseGate;control.responseGate=null;if(responseGate)await responseGate.promise;
  if(control.postcommitError){const error=control.postcommitError;control.postcommitError=null;throw Object.assign(Error('postcommit snapshot unavailable'),error);}
  if(control.lostResponse){control.lostResponse=false;throw Error('response lost after commit');}return response;
 }
 const previousSync=global.SengokuCloudSync;global.SengokuCloudSync=sync;
 const options={cloudSync:sync,getContext:()=>context,request,storage,uuid:()=>`ninja-${++requestId}`,now:()=>now};
 const controller=Muromachi.createController(options);await controller.refresh();calls.length=0;
 const prepare=()=>{controller.setNinjaTarget(TARGET);for(const [key,value]of Object.entries(AMOUNTS))controller.setAmount(key,String(value));assert(controller.prepare('ninja'));};
 const expected=()=>Object.fromEntries(Object.keys(AMOUNTS).map(key=>[key,initial().state.resources[key]+AMOUNTS[key]]));
 return{sync,controller,options,control,context,calls,applied,timers,values,start,snapshot,prepare,expected,advance:ms=>{now+=ms;},close(){controller.dispose();sync.stop();if(previousSync===undefined)delete global.SengokuCloudSync;else global.SengokuCloudSync=previousSync;}};
}
let passed=0,finished=false;async function test(name,run){if(process.argv[2]&&!name.includes(process.argv[2]))return;await run();passed++;console.log('PASS '+name);}
process.on('beforeExit',()=>{if(!finished&&!process.exitCode){console.error('Muromachi synchronization fixture stopped before all scenarios completed.');process.exitCode=1;}});
(async()=>{
 await test('all four ninja assets are adopted into the independent Muromachi game from one accepted response',async()=>{
  const f=await fixture();try{f.prepare();assert(await f.controller.confirm());assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.control.current.state.home,'muromachi_dono');assert.equal(f.calls.filter(c=>c.route.startsWith('/sync?')).length,0);assert.equal(f.calls.find(c=>c.method==='POST'&&c.route==='/muromachi/action').data.deviceId,f.sync.getDevice().id);assert.equal(f.applied.length,1);assert.equal(f.applied[0].meta.reason,'muromachi-ninja');assert.equal(f.control.flushed,1);assert.equal(f.control.commits,1);assert.equal(f.controller.snapshot().pending,null);}finally{f.close();}
 });
 await test('an older poll cannot masquerade as synchronization of a newly committed ninja transfer',async()=>{
  const f=await fixture();try{const post=deferred(),read=deferred();f.control.postGate=post;f.prepare();const command=f.controller.confirm();await settle();assert(f.calls.some(c=>c.route==='/muromachi/action'));f.control.readGate=read;const poll=f.sync.refresh();await settle();post.resolve();await settle();assert.equal(f.control.commits,1);assert.deepEqual(f.control.current.state.resources,initial().state.resources);read.resolve();await poll;assert(await command);assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.calls.filter(c=>c.route.startsWith('/sync?')).length,1);assert.equal(f.applied.length,1);}finally{f.close();}
 });
 await test('a response lost after commit is recovered with one immutable command and no second flush or credit',async()=>{
  const f=await fixture();try{f.control.lostResponse=true;f.prepare();assert.equal(await f.controller.confirm(),false);const pending=copy(f.controller.snapshot().pending);assert(pending);assert.equal(f.control.commits,1);const reopened=Muromachi.createController(f.options);assert(await reopened.retry());assert.equal(f.control.commits,1);assert.equal(f.control.flushed,1);assert.deepEqual(f.control.current.state.resources,f.expected());assert.deepEqual(f.calls.filter(c=>c.route==='/muromachi/action').map(c=>({...c.data,deviceId:undefined})),[pending.body,pending.body].map(b=>({...b,deviceId:undefined})));assert.equal(reopened.snapshot().pending,null);reopened.dispose();}finally{f.close();}
 });
 await test('a storage failure retains the accepted receipt until the user reconciles the same request',async()=>{
  const f=await fixture();try{f.control.rejectApply=true;f.prepare();assert.equal(await f.controller.confirm(),false);const pending=f.controller.snapshot().pending;assert(pending);assert.match(f.controller.snapshot().status,/受付/);assert.equal(f.control.commits,1);assert.equal(f.controller.prepare('ninja'),false);f.control.rejectApply=false;assert(await f.controller.retry());assert.equal(f.control.commits,1);assert.equal(f.control.flushed,1);assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.controller.snapshot().pending,null);}finally{f.close();}
 });
 await test('postcommit access and snapshot conflicts retain the original ninja receipt without granting twice',async()=>{
  for(const error of [{status:403,code:'ACCOUNT_BANNED'},{status:409,code:'COURT_ESTATE_REFRESH_REQUIRED'}]){const f=await fixture();try{f.control.postcommitError=error;f.prepare();assert.equal(await f.controller.confirm(),false);assert(f.controller.snapshot().pending);assert.equal(f.control.commits,1);assert.deepEqual(f.control.current.state.resources,initial().state.resources);assert(await f.controller.retry());assert.equal(f.control.commits,1);assert.equal(f.control.flushed,1);assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.controller.snapshot().pending,null);}finally{f.close();}}
 });
 await test('an explicit precommit resource shortage releases the rejected intent for a new review',async()=>{
  const f=await fixture();try{f.control.precommitError={status:409,code:'MUROMACHI_RESOURCE_SHORTAGE'};f.prepare();assert.equal(await f.controller.confirm(),false);assert.equal(f.control.commits,0);assert.equal(f.controller.snapshot().pending,null);assert.equal(f.controller.snapshot().view,null);assert.deepEqual(f.control.current.state.resources,initial().state.resources);}finally{f.close();}
 });
 await test('a receipt already applied by background sync preserves newer local actions and transferred lease',async()=>{
  const f=await fixture();try{const gate=deferred();f.control.responseGate=gate;f.prepare();const command=f.controller.confirm();await settle();assert.equal(f.control.commits,1);f.control.writer='new-device';await f.sync.refresh();assert.equal(f.sync.getStatus().writable,false);f.control.current.state.resources.gold+=73;f.control.current.state.army=['new-selection'];const later=copy(f.control.current),applies=f.applied.length;gate.resolve();assert(await command);assert.deepEqual(f.control.current,later);assert.equal(f.sync.getStatus().writable,false);assert.equal(f.applied.length,applies);}finally{f.close();}
 });
 await test('a legacy response performs a fresh read after any older in-flight poll',async()=>{
  const f=await fixture();try{const post=deferred(),read=deferred();f.control.legacyResponse=true;f.control.postGate=post;f.prepare();const command=f.controller.confirm();await settle();f.control.readGate=read;const poll=f.sync.refresh();await settle();post.resolve();await settle();read.resolve();await poll;assert(await command);assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.control.commits,1);assert.equal(f.calls.filter(c=>c.route.startsWith('/sync?')).length,2);}finally{f.close();}
 });
 await test('a delayed receipt cannot renew an expired writer lease',async()=>{
  const f=await fixture();try{const gate=deferred();f.control.responseGate=gate;f.prepare();const command=f.controller.confirm();await settle();f.advance(45000);gate.resolve();assert(await command);assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.control.commits,1);assert.equal(f.calls.filter(c=>c.route==='/sync/lease').length,1);assert.equal(f.sync.getStatus().writable,true);}finally{f.close();}
 });
 await test('foreign campaign, revoked role and incomplete receipt snapshots cannot overwrite current play',async()=>{
  const f=await fixture();try{f.prepare();assert(await f.controller.confirm());const response=copy(f.control.lastResponse),before=copy(f.control.current);const variants=[{...response,user:{...response.user,id:'other'}},{...response,save:null},{...response,receipt:{...response.receipt,action:'ritual'}},{...response,save:{...response.save,state:{...response.save.state,walking:{campaignId:'other-campaign'}}}}];for(const value of variants){assert.equal((await f.sync.acceptSnapshot({...value,revision:response.revision+1},{reason:'muromachi-ninja'})).ok,false);assert.deepEqual(f.control.current,before);}f.control.roles.isSecondaryOperator=false;assert.equal((await f.sync.acceptSnapshot({...response,revision:response.revision+1},{reason:'muromachi-ninja'})).ok,false);assert.deepEqual(f.control.current,before);}finally{f.close();}
 });
 await test('the separate nationwide tax receipt updates assets once and cannot replay over newer local progress',async()=>{
  const f=await fixture();try{for(const key of Object.keys(AMOUNTS))f.control.remote.state.resources[key]+=AMOUNTS[key];f.control.remote.state.magatama=125;f.control.revision++;const response={...f.snapshot(),receipt:{contractVersion:1,id:'tax-request',kind:'tax',successionId:'secondary-term',ratePercent:10,resource:'all',totals:{...AMOUNTS,magatama:125}},idempotent:false};assert.equal((await f.sync.acceptSnapshot(response,{reason:'muromachi-tax'})).ok,true);assert.deepEqual(f.control.current.state.resources,f.expected());assert.equal(f.control.current.state.magatama,125);assert.equal(f.applied[0].meta.reason,'muromachi-tax');f.control.current.state.resources.gold-=53;f.control.current.state.army=['after-tax'];f.sync.notifySave();const later=copy(f.control.current);for(const revision of [response.revision,response.revision-1])assert.equal((await f.sync.acceptSnapshot({...response,revision,idempotent:true},{reason:'muromachi-tax'})).superseded,true);assert.deepEqual(f.control.current,later);assert.equal(f.applied.length,1);assert.equal(f.calls.length,0);}finally{f.close();}
 });
 await test('tax snapshots require the live sovereign, matching campaign, tax receipt and a current lease',async()=>{
  const f=await fixture();try{const response={...f.snapshot(),revision:f.control.revision+1,receipt:{kind:'tax'}},before=copy(f.control.current);for(const extra of [{receipt:{action:'ninja'}},{user:{...response.user,isSecondaryOperator:false}},{save:null},{save:{...response.save,state:{...response.save.state,walking:{campaignId:'old-campaign'}}}}])assert.equal((await f.sync.acceptSnapshot({...response,...extra},{reason:'muromachi-tax'})).ok,false);f.control.roles.isSecondaryOperator=false;assert.equal((await f.sync.acceptSnapshot(response,{reason:'muromachi-tax'})).ok,false);f.control.roles.isSecondaryOperator=true;f.advance(45000);assert.equal((await f.sync.acceptSnapshot(response,{reason:'muromachi-tax'})).leaseExpired,true);assert.deepEqual(f.control.current,before);assert.equal(f.applied.length,0);}finally{f.close();}
 });
 finished=true;console.log(passed+' Muromachi resource synchronization groups passed. No production requests or live player data.');
})().catch(error=>{console.error(error);process.exitCode=1;});
