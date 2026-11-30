/* Pause periodic reads around a confirmed command; retain sync authority guards. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./test-sync-snapshot-reuse.cjs');
const api=load(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8'));
const copy=value=>JSON.parse(JSON.stringify(value));
const settle=async()=>{for(let i=0;i<60;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const initial=()=>({game:'sengoku-tento',version:2,state:{version:2,home:'kiyosu',clan:'織田家',walking:{campaignId:'poll-pause-campaign'},worldClock:{id:'clock',elapsedMs:0},turn:0,realtime:{elapsed:0,running:true},resources:{gold:1000,rice:2000,wood:300,stone:400},troops:1000,castles:{kiyosu:{owner:'織田家',troops:500}},marchQueue:[],army:[],officers:[],officerVariants:[],branches:[],jobs:[]}});
async function fixture(){
 const values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 const control={current:initial(),remote:initial(),revision:5,writer:null,roles:{pending:false},hidden:false,online:true,readGate:null,now:2000000000000};
 const calls=[],applied=[],timers=new Map();let nextTimer=0;control.leaseUntil=control.now+30000;
 const bridge={hasStarted:()=>true,getState:()=>control.current.state,getSave:()=>copy(control.current),getStoredSave:()=>copy(control.current),getRoleAccess:()=>control.roles,setRoleAccess:value=>{control.roles=value;},setSyncAccess(){},applyCloudSave(save){control.current=copy(save);applied.push(copy(save));return{ok:true};}};
 const sync=api.create({device:{id:'poll-pause',name:'test'},bridge:()=>bridge,storage,now:()=>control.now,hidden:()=>control.hidden,online:()=>control.online,setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});
 const snapshot=()=>({ok:true,user:{id:'self',isAdmin:false,isStaff:false,isDeputy:false},save:copy(control.remote),campaignId:control.remote.state.walking.campaignId,revision:control.revision,writerDeviceId:control.writer,writerDeviceName:'test',leaseExpiresAt:new Date(control.leaseUntil).toISOString(),serverTime:new Date(control.now).toISOString(),writable:control.writer===sync.getDevice().id&&control.leaseUntil>control.now,entitlements:{}});
 async function request(route,options={}){
  calls.push({route,method:options.method||'GET'});
  if(route==='/presence')return{ok:true};
  if(route.startsWith('/sync?')){const result=snapshot(),gate=control.readGate;control.readGate=null;if(gate)await gate.promise;return result;}
  if(route==='/sync/lease'){control.writer=options.data.deviceId;control.leaseUntil=control.now+30000;return snapshot();}
  if(route==='/sync/release'){control.writer=null;return snapshot();}
  if(route==='/sync'&&options.method==='PUT'){
   if(options.data.revision!==control.revision)throw Object.assign(Error('revision conflict'),{code:'REVISION_CONFLICT'});
   control.remote=copy(options.data.save);control.revision++;return snapshot();
  }
  throw Error('Unexpected fixture route '+route);
 }
 const start=()=>sync.start({id:'self',request,onUser(){}});
 await start();calls.length=applied.length=0;
 const polls=()=>[...timers].filter(([,timer])=>timer.ms===5000||timer.ms===30000);
 const fire=id=>{const timer=timers.get(id);assert(timer,'timer exists');timers.delete(id);return timer.fn();};
 const command=()=>{control.remote.state.troops=1500;control.remote.state.castles.kiyosu.troops=0;control.revision++;return{...snapshot(),result:{ok:true,totalReturnedTroops:500}};};
 return{sync,control,calls,applied,timers,polls,fire,start,command,snapshot};
}
let passed=0,finished=false;
async function test(name,run){await run();passed++;console.log('PASS '+name);}
process.on('beforeExit',()=>{if(!finished&&!process.exitCode){console.error('Poll pause scenarios did not finish.');process.exitCode=1;}});
(async()=>{
 await test('pausing retires saved poll callbacks and applies a committed recall without another read',async()=>{
  const f=await fixture(),old=f.polls()[0][1],release=f.sync.pausePolling();
  assert.equal(f.polls().length,0);old.fn();await settle();assert.equal(f.calls.length,0);
  assert.equal((await f.sync.flush()).ok,true);
  assert.equal((await f.sync.acceptSnapshot(f.command(),{reason:'map-troop-recall'})).ok,true);
  assert.equal(f.control.current.state.troops,1500);assert.equal(f.applied.length,1);assert.equal(f.calls.length,0);assert.equal(f.polls().length,0);
  release();assert.equal(f.polls().length,1);const id=f.polls()[0][0];
  release();assert.equal(f.polls()[0][0],id,'a duplicate release cannot reset the next poll');
  old.fn();await settle();assert.equal(f.calls.length,0,'a callback retired by pause stays retired after release');
  f.fire(id);await settle();assert.equal(f.calls.filter(call=>call.route.startsWith('/sync?')).length,1);assert.equal(f.polls().length,1);f.sync.stop();
 });
 await test('nested pauses retain explicit refresh, takeover and dirty-save flush without rearming polls',async()=>{
  const f=await fixture(),first=f.sync.pausePolling(),last=f.sync.pausePolling();first();assert.equal(f.polls().length,0);
  f.control.current.state.resources.gold+=7;f.sync.notifySave();assert.equal((await f.sync.flush()).ok,true);assert.equal(f.control.remote.state.resources.gold,1007);
  assert.equal((await f.sync.refresh()).ok,true);assert.equal((await f.sync.takeOver()).ok,true);
  assert(f.calls.some(call=>call.route==='/sync'&&call.method==='PUT'));assert(f.calls.some(call=>call.route==='/sync/lease'));assert.equal(f.polls().length,0);
  first();assert.equal(f.polls().length,0);last();assert.equal(f.polls().length,1);f.sync.stop();
 });
 await test('a refresh already in flight drains before the command flush and cannot rearm a held poll',async()=>{
  const f=await fixture(),gate=deferred();f.control.readGate=gate;f.fire(f.polls()[0][0]);await settle();assert.equal(f.calls.length,1);
  const release=f.sync.pausePolling();let flushed=false;const flush=f.sync.flush().then(result=>{flushed=result.ok;});await settle();assert.equal(flushed,false);
  gate.resolve();await flush;assert.equal(flushed,true);assert.equal(f.polls().length,0);
  const reads=f.calls.length;assert.equal((await f.sync.acceptSnapshot(f.command(),{reason:'map-troop-recall'})).ok,true);assert.equal(f.calls.length,reads);assert.equal(f.control.current.state.troops,1500);
  release();assert.equal(f.polls().length,1);f.sync.stop();
 });
 await test('lease expiry revokes writes immediately and still performs authority recovery during a pause',async()=>{
  const f=await fixture(),release=f.sync.pausePolling(),remaining=Date.parse(f.sync.getStatus().leaseExpiresAt)-f.control.now;
  const expiry=[...f.timers].find(([,timer])=>timer.ms===remaining);assert(expiry);const gate=deferred();f.control.readGate=gate;f.control.now+=remaining;
  f.fire(expiry[0]);assert.equal(f.sync.getStatus().writable,false);assert.equal(f.sync.getStatus().reason,'lease-expired');await settle();assert(f.calls.some(call=>call.route.startsWith('/sync?')));
  gate.resolve();await settle();assert.equal(f.sync.getStatus().writable,true);assert(f.calls.some(call=>call.route==='/sync/lease'));assert.equal(f.polls().length,0);
  release();assert.equal(f.polls().length,1);f.sync.stop();
 });
 await test('offline and hidden states retain their write guards and explicit recovery while polls are paused',async()=>{
  const f=await fixture(),release=f.sync.pausePolling();
  f.control.online=false;f.sync.connectionChanged();assert.equal(f.sync.getStatus().writable,false);assert.equal(f.sync.getStatus().reason,'offline');
  f.control.online=true;f.sync.connectionChanged();await settle();assert.equal(f.sync.getStatus().writable,true);assert.equal(f.polls().length,0);
  f.control.hidden=true;f.sync.visibilityChanged();assert.equal(f.sync.getStatus().writable,false);await settle();assert(f.calls.some(call=>call.route==='/sync/release'));
  f.control.hidden=false;f.sync.visibilityChanged();await settle();assert.equal(f.sync.getStatus().writable,true);assert.equal(f.polls().length,0);
  release();assert.equal(f.polls().length,1);f.sync.stop();
 });
 await test('old releases and callbacks cannot change a restarted session or its new nested pause',async()=>{
  const f=await fixture(),old=f.polls()[0][1],oldRelease=f.sync.pausePolling();f.sync.stop();await settle();await f.start();
  const release=f.sync.pausePolling(),calls=f.calls.length;oldRelease();old.fn();await settle();assert.equal(f.polls().length,0);assert.equal(f.calls.length,calls);
  release();assert.equal(f.polls().length,1);f.sync.stop();const localRelease=f.sync.pausePolling();localRelease();assert.equal(f.polls().length,0);
 });
 await test('account access invalidation and suspension discard old holds and continue recovery polling',async()=>{
  for(const action of ['invalidateAccountAccess','suspendAccount']){
   const f=await fixture(),old=f.polls()[0][1],release=f.sync.pausePolling();assert.equal(f.sync[action]({playerId:'self'}),true);assert.equal(f.sync.getStatus().writable,false);assert.equal(f.polls().length,1);
   const id=f.polls()[0][0],calls=f.calls.length;release();old.fn();await settle();assert.equal(f.calls.length,calls);assert.equal(f.polls()[0][0],id,'an old release cannot replace recovery scheduling');
   f.fire(id);await settle();assert.equal(f.sync.getStatus().writable,true);assert.equal(f.polls().length,1);f.sync.stop();
  }
 });
 finished=true;console.log(passed+' polling pause groups passed. No live requests or player data.');
})().catch(error=>{console.error(error);process.exitCode=1;});
