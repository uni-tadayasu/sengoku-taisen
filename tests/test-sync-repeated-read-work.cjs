'use strict';
// Exercise real poll/checkpoint paths with repeated server JSON and later edits.
// These fixtures never call a server or touch a player's stored progress.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {load,client,largeSave}=require('./test-sync-snapshot-reuse.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
function loadTracked(source){
 const instrumented=source.replace("'use strict';","'use strict';const work={normalizations:0,hashes:0};")
  .replace('function fingerprint(save){','function fingerprint(save){work.normalizations++;')
  .replace('function hash(value){','function hash(value){work.hashes++;')
  .replace('sync.fingerprint=fingerprint;','sync.fingerprint=fingerprint;sync.work=work;');
 return load(instrumented);
}
async function follower(api){
 const now=2000000000000,timers=new Map(),values=new Map();let timerId=0,applies=0,reads=0,roleReads=0,protectionReads=0;
 const remote={ok:true,user:{id:'reader',name:'領主',isAdmin:false,isStaff:false},save:largeSave(),revision:4,updatedAt:new Date(now).toISOString(),serverTime:new Date(now).toISOString(),writerDeviceId:'another-device',writerDeviceName:'別の端末',leaseExpiresAt:new Date(now+30000).toISOString(),writable:false,entitlements:{courtProtected:false}};
 let current=copy(remote.save),protectedCourt=false,lastUser=null;
 const bridge={hasStarted:()=>true,getSave:()=>copy(current),getState:()=>current.state,getRoleAccess:()=>({pending:false}),setRoleAccess(){roleReads++;},setSyncAccess(){},applyCourtProtection(meta){protectedCourt=meta.entitlements.courtProtected;protectionReads++;},applyCloudSave(save){current=copy(save);applies++;return{ok:true};}};
 const sync=api.create({device:{id:'reader-device',name:'read-only'},bridge:()=>bridge,now:()=>now,hidden:()=>false,online:()=>true,storage:{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id)});
 const session={id:'reader',onUser:user=>{lastUser=copy(user);},request:async(route)=>{if(route==='/presence'||route==='/sync/release')return{ok:true};assert(route.startsWith('/sync?'),'a follower must not claim or write its active peer');reads++;return remote;}};
 await sync.start(session);
 return{sync,remote,session,state:()=>copy(current.state),mutate:fn=>fn(current.state),counts:()=>({applies,reads,roleReads,protectionReads}),user:()=>lastUser,protectedCourt:()=>protectedCourt};
}
async function main(){
 const api=loadTracked(fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8')),f=await follower(api);
 const initial=f.counts();api.work.normalizations=0;
 for(let i=0;i<25;i++)assert((await f.sync.refresh()).ok);
 assert.equal(f.counts().reads-initial.reads,25,'every refresh still reaches the server');
 assert.equal(f.counts().applies,initial.applies,'unchanged progress is not installed again');
 assert.equal(api.work.normalizations,0,'unchanged server JSON skips recursive canonicalization');
 assert.equal(f.counts().roleReads-initial.roleReads,25,'each response revalidates account permissions');
 assert.equal(f.counts().protectionReads-initial.protectionReads,25,'entitlements remain live on unchanged saves');
 console.log('PASS repeated reads retain every request and authority check without canonicalizing unchanged progress');

 f.remote.save.savedAt='later-export';f.remote.updatedAt=new Date(2000000001000).toISOString();f.remote.user.name='最新の領主';f.remote.writerDeviceName='新しい端末';f.remote.entitlements.courtProtected=true;
 assert((await f.sync.refresh()).ok);assert.equal(api.work.normalizations,0);assert.equal(f.user().name,'最新の領主');assert(f.protectedCourt());assert.equal(f.sync.getStatus().updatedAt,f.remote.updatedAt);assert.equal(f.sync.getStatus().writerDeviceName,'新しい端末');
 console.log('PASS timestamps, user, writer and entitlement metadata are processed even with identical personal state');

 f.remote.save.state.resources.gold+=17;f.remote.save.state.army.push('later-order');f.remote.save.state.jobs.push({id:'test-job',progress:2});
 assert((await f.sync.refresh()).ok);assert.deepEqual(f.state(),f.remote.save.state);assert(api.work.normalizations>0);
 api.work.normalizations=0;f.remote.save.state.jobs.at(-1).progress=3;assert((await f.sync.refresh()).ok);assert.equal(f.state().jobs.at(-1).progress,3);assert(api.work.normalizations>0);
 console.log('PASS nested edits and array changes in a reused response object are observed at the same revision');

 f.mutate(state=>{state.resources.rice+=11;});assert.equal(f.sync.isSaveConfirmed(),false);assert.equal((await f.sync.flushConfirmed()).confirmed,undefined);
 const roleCount=f.counts().roleReads;f.remote.user.id='wrong-account';const rejected=await f.sync.refresh();assert.equal(rejected.ok,false);assert.equal(f.counts().roleReads,roleCount);assert.equal(f.sync.getStatus().writable,false);f.remote.user.id='reader';
 console.log('PASS local unsent changes and wrong-account metadata never inherit an earlier save confirmation');

 f.sync.stop();api.work.normalizations=0;assert((await f.sync.start(f.session)).ok);assert(api.work.normalizations>0);assert.deepEqual(f.state(),f.remote.save.state);f.sync.stop();
 console.log('PASS restarting a session clears received-state shortcuts and reapplies the current authority');

 const writer=await client(api);api.work.hashes=0;
 for(let i=0;i<20;i++){writer.mutate(state=>{state.resources.gold++;});writer.persist();writer.sync.notifySave();}
 assert.equal(api.work.hashes,21,'twenty changing local checkpoints hash their immutable acknowledged baseline once');
 assert((await writer.sync.flush()).ok);writer.mutate(state=>{state.resources.wood++;});writer.persist();writer.sync.notifySave();
 const pending=JSON.parse(writer.storage.getItem('sengoku-sync-pending-v1'));
 assert.equal(pending.snapshot.state.resources.wood,writer.current().state.resources.wood);
 assert.notEqual(pending.local,pending.ack,'the new baseline does not confirm later local work');
 assert((await writer.sync.flushConfirmed()).confirmed);assert.equal(writer.storage.getItem('sengoku-sync-pending-v1'),null);writer.sync.stop();
 console.log('PASS changing checkpoints reuse only the immutable baseline hash and still drain later local edits');
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={loadTracked,follower};
