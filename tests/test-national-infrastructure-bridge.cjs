/* Actual save bridge and social routing, with private deterministic receipts. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8'),socialSource=fs.readFileSync(require.resolve('../social.js'),'utf8');
const field=source.slice(source.indexOf('  async function requestField('),source.indexOf('  async function departCampaign('));
const expansion=source.slice(source.indexOf('  function requestExpansion('),source.indexOf('  function configureProgress('));
const route='/infrastructure/action',copy=value=>JSON.parse(JSON.stringify(value));
const body=()=>({action:'build',region:'関東',facilityIds:['highway','great_bridge','trading_port'],infrastructureRevision:1,requestId:'infrastructure-request-1'});
function harness(){
 const calls=[],storage=new Map(),receipts=new Map(),ctx={console,crypto:webcrypto,Date,JSON,URLSearchParams,fieldActionPending:false,roleEpoch:1};
 let revision=7,remoteRevision=7,writable=true,campaign='campaign-one',owner='player-one',transport=null,flushed=true,commits=0,balance=1000000,silentDrop=false;
 const status=()=>({linked:true,writable,revision});
 const canonical=payload=>({ok:true,revision:remoteRevision,user:{id:'player-one',isAdmin:true},save:{state:{walking:{campaignId:'campaign-one'},resources:{gold:balance}}},receipt:{id:payload.requestId,action:payload.action,region:payload.region,facilityIds:payload.facilityIds,...(payload.action==='renew'?{days:payload.days}:{}),cost:{gold:10000,rice:2000,wood:3000,stone:4000}},idempotent:true});
 const base=async(path,options={})=>{if(options.method!=='POST')return{ok:true,infrastructure:{version:1}};const payload=options.data;
  if(receipts.has(payload.requestId))return{...copy(receipts.get(payload.requestId)),idempotent:true};
  assert.equal(payload.expectedRevision,remoteRevision);remoteRevision++;commits++;balance-=10000;const result={...canonical(payload),idempotent:false};receipts.set(payload.requestId,copy(result));return result;
 };
 const social={getUser:()=>({id:owner,isAdmin:true}),expansionRequest:async(path,options={})=>{calls.push({type:'send',route:path,options:copy(options)});return transport?transport(path,options,base):base(path,options);}};
 const sync={getDevice:()=>({id:'device-one'}),getStatus:status,flush:async()=>{calls.push({type:'flush'});return{ok:flushed};},pausePolling:()=>{calls.push({type:'pause'});return()=>calls.push({type:'resume'});},refresh:async()=>{calls.push({type:'refresh'});revision=remoteRevision;return{ok:true};},acceptSnapshot:async result=>{calls.push({type:'accept'});revision=result.revision;return{ok:true};}};
 Object.assign(ctx,{window:{SengokuSocial:social,SengokuCloudSync:sync,SengokuWorldClock:{refresh:async()=>calls.push({type:'clock'})}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>{if(!silentDrop)storage.set(key,value);},removeItem:key=>storage.delete(key),key:i=>[...storage.keys()][i]??null,get length(){return storage.size;}},state:()=>({walking:{campaignId:campaign}}),requireWritable:()=>writable,canMutate:()=>writable,save:()=>{calls.push({type:'save'});return true;},processWorldClock(){},refreshLiveControls(){},queueWorldProgress(){}});
 vm.createContext(ctx);vm.runInContext(field+'\n'+expansion,ctx);
 return{ctx,calls,storage,social,base,api:ctx.requestExpansion,get commits(){return commits;},get balance(){return balance;},setTransport:value=>transport=value,setWritable:value=>writable=value,setFlush:value=>flushed=value,setDrop:value=>silentDrop=value,setCampaign:value=>campaign=value,setOwner:value=>owner=value};
}
const tests=[],test=(name,run)=>tests.push([name,run]);
test('public reads do not save; confirmed three-facility builds use the writer and adopt canonical paid balances',async()=>{
 const h=harness();await h.api('/infrastructure');assert.deepEqual(h.calls.map(x=>x.type),['send']);h.calls.length=0;
 const payload=body(),result=await h.api(route,{method:'POST',data:payload});assert.equal(result.effectiveRequestId,payload.requestId);assert.equal(h.commits,1);assert.equal(h.balance,990000);
 assert.deepEqual(h.calls.map(row=>row.type),['clock','save','pause','flush','send','accept','resume']);assert.deepEqual(h.calls.find(row=>row.type==='send').options.data,{...payload,deviceId:'device-one',expectedRevision:7});assert.equal(h.storage.size,0);assert.equal(h.ctx.fieldActionPending,false);
});
test('transport loss retries the durable command before saving and never debits twice',async()=>{
 const h=harness();let lost=false;h.setTransport(async(path,options,base)=>{const result=await base(path,options);if(!lost){lost=true;throw Object.assign(Error('Response lost after commit'),{status:500});}return result;});
 await assert.rejects(h.api(route,{method:'POST',data:body()}));assert.equal(h.commits,1);assert.equal(h.storage.size,1);
 const before=h.calls.length,result=await h.api(route,{method:'POST',data:body()});assert(result.idempotent);assert.equal(h.commits,1);assert.equal(h.balance,990000);assert.equal(h.storage.size,0);
 assert.deepEqual(h.calls.slice(before).map(row=>row.type),['pause','send','accept','resume']);
 const sends=h.calls.filter(row=>row.type==='send');assert.equal(sends[0].options.data.requestId,sends[1].options.data.requestId);
});
test('storage readback failure, follower access and unsynchronized progress never send a spend',async()=>{
 for(const mode of ['storage','follower','sync']){const h=harness();if(mode==='storage')h.setDrop(true);if(mode==='follower')h.setWritable(false);if(mode==='sync')h.setFlush(false);
  await assert.rejects(h.api(route,{method:'POST',data:body()}));assert.equal(h.calls.filter(row=>row.type==='send').length,0);assert.equal(h.commits,0);assert.equal(h.ctx.fieldActionPending,false);
 }
});
test('invalid success receipts remain recoverable and definitive no-commit shortages clear pending',async()=>{
 const h=harness();h.setTransport(async(path,options,base)=>{const result=await base(path,options);return{...result,receipt:{...result.receipt,id:'another-receipt'}};});
 await assert.rejects(h.api(route,{method:'POST',data:body()}),error=>error.code==='INFRASTRUCTURE_RECEIPT_INVALID'&&error.retryable);assert.equal(h.storage.size,1);assert.equal(h.calls.filter(row=>row.type==='accept').length,0);
 h.setTransport(null);assert((await h.api(route,{method:'POST',data:body()})).idempotent);assert.equal(h.commits,1);
 const rejected=harness();rejected.setTransport(async()=>{throw Object.assign(Error('金銭が不足しています。'),{status:409,code:'INFRASTRUCTURE_SHORTAGE'});});
 await assert.rejects(rejected.api(route,{method:'POST',data:body()}));assert.equal(rejected.storage.size,0);assert.equal(rejected.commits,0);
});
test('role, campaign and account changes discard an in-flight confirmation result',async()=>{
 for(const mode of ['role','campaign','owner']){const h=harness();h.setTransport(async(path,options,base)=>{const result=await base(path,options);if(mode==='role')h.ctx.roleEpoch++;if(mode==='campaign')h.setCampaign('new-campaign');if(mode==='owner')h.setOwner('other-player');return result;});
  await assert.rejects(h.api(route,{method:'POST',data:body()}),error=>error.code==='STALE_IDENTITY');assert.equal(h.calls.filter(row=>row.type==='accept').length,0);assert.equal(h.ctx.fieldActionPending,false);assert.equal(h.storage.size,1);
 }
});
test('social facade admits only exact infrastructure endpoints and preserves its authenticated epoch guard',async()=>{
 const begin=socialSource.indexOf('async function expansionRequest('),end=socialSource.indexOf('\nfunction getCourtContext(',begin),calls=[];
 const context={playerId:'player-one',user:{id:'player-one'},epoch:1,accountEpoch:1,privilegeEpoch:1,pending:false,banned:false};
 const c={getExpansionContext:()=>copy(context),staleIdentity:()=>Object.assign(Error('Changed account'),{code:'STALE_IDENTITY'}),api:async(path,options)=>{calls.push({path,options});return{ok:true};},refresh:async()=>{}};vm.createContext(c);vm.runInContext(socialSource.slice(begin,end),c);
 assert((await c.expansionRequest('/infrastructure')).ok);assert((await c.expansionRequest(route,{method:'POST',data:body()})).ok);
 for(const [path,method]of [['/infrastructure/action?x=1','POST'],['/infrastructure/other','GET'],['/infrastructure#x','GET'],['/infrastructure','DELETE']])await assert.rejects(c.expansionRequest(path,{method}));
 c.api=async()=>{context.epoch++;return{ok:true};};await assert.rejects(c.expansionRequest('/infrastructure'),error=>error.code==='STALE_IDENTITY');assert.equal(calls.length,2);
});
(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' infrastructure save-bridge scenarios passed. No external requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
