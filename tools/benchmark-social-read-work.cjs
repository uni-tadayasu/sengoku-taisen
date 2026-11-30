/* Deterministic transport/lifecycle work counts against a previous checkout. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),baseline=process.argv[2]&&path.resolve(process.argv[2]);
if(!baseline)throw Error('Pass the absolute path to a previous checkout containing social.js and premium-runtime.js.');
const read=(directory,file)=>fs.readFileSync(path.join(directory,file),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
async function readBurst(directory,consumers){
 let requests=0,decodes=0,metadataPasses=0;const replies=[],timers=new Map();let nextTimer=0;
 const payload=JSON.stringify({ok:true,friends:Array.from({length:20},(_,i)=>({id:'public_'+i,name:'公開領主 '+i,online:i%2===0})),requests:[]});
 const scope={console,URL,URLSearchParams,AbortController,TypeError,JSON,Date,structuredClone,
  document:{readyState:'loading',hidden:false,addEventListener(){}},localStorage:{getItem:()=>null},
  setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);},
  SENGOKU_API_BASE:'https://unit.invalid',SengokuPublicCourt:{update(){metadataPasses++;},refresh(){}},
  fetch(){requests++;return new Promise(resolve=>replies.push(()=>resolve({ok:true,status:200,json:async()=>{decodes++;return JSON.parse(payload);}})));}
 };scope.window=scope;
 vm.runInNewContext(read(directory,'social.js').replace('global.SengokuSocial={open','global.__readBenchmark=api;global.SengokuSocial={open'),scope);
 const pending=Array.from({length:consumers},()=>scope.__readBenchmark('/me',{background:true}));
 replies.splice(0).forEach(reply=>reply());const results=await Promise.all(pending);
 assert.equal(results.length,consumers);assert(results.every(result=>result.friends.length===20));assert.equal(timers.size,0);
 results[0].friends[0].name='caller-only';if(consumers>1)assert.notEqual(results[1].friends[0].name,'caller-only');
 const burst={requests,jsonDecodes:decodes,metadataPasses};
 const later=scope.__readBenchmark('/me',{background:true});assert.equal(requests,burst.requests+1);replies.splice(0).forEach(reply=>reply());await later;
 return{...burst,nextRefreshRequests:1};
}
async function premiumBackground(directory,mode){
 const now=Date.parse('2026-11-30T00:00:00Z'),ids=['gold-banner','moonlit-castle','supporter','vermilion-banner','silver-banner','phoenix-medallion','sakura-town','snow-town','castle-heritage','reroll-pass-30d'];
 let elapsed=0,reads=0,nextTimer=0;const timers=new Map(),scope={console,URL,URLSearchParams,Date,module:{exports:{}},navigator:{onLine:true},performance:{now:()=>elapsed},setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,at:elapsed+delay});return id;},clearTimeout(id){timers.delete(id);}};scope.window=scope;
 vm.runInNewContext(read(directory,'premium-runtime.js'),scope);
 const social={getPremiumContext:()=>({epoch:1,playerId:'fixture',user:{id:'fixture',name:'領主'},connected:true}),premiumRequest:async()=>{
  reads++;if(!scope.navigator.onLine)throw Error('fixture offline');
  return{ok:true,player:{id:'fixture',name:'領主'},ready:true,products:ids.map(id=>({id,owned:id==='supporter'&&elapsed<2000,equipped:id==='supporter'&&elapsed<2000,canPurchase:id!=='supporter',expiresAt:id==='supporter'?new Date(now+2000).toISOString():null})),appearance:{badge:elapsed<2000?'supporter':null,ownedProducts:elapsed<2000?['supporter']:[]},serverNow:new Date(now+elapsed).toISOString()};
 }};
 const runtime=scope.module.exports.createRuntime({social,now:()=>elapsed});await runtime.refresh();assert.equal(reads,1);const initialTimers=timers.size;
 scope.document={hidden:mode==='hidden'};if(mode==='offline'){scope.navigator.onLine=false;runtime.disconnect();}else if(runtime.visibilityChanged)await runtime.visibilityChanged();
 const suspendedTimers=timers.size;
 let steps=0;while(true){const due=[...timers].filter(([,timer])=>timer.at<=60000).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;assert(++steps<1000);elapsed=due[1].at;timers.delete(due[0]);due[1].fn();await settle();}
 elapsed=60000;assert.equal(runtime.getAppearance().badge,null);const result={initialTimers,suspendedTimers,backgroundRequestsIn60Seconds:reads-1,expiredAppearanceRemoved:true};runtime.dispose();return result;
}
(async()=>{
 const measurements={};for(const count of [2,20])measurements['overlappingReaders'+count]={before:await readBurst(baseline,count),after:await readBurst(root,count)};
 const premium={};for(const mode of ['hidden','offline'])premium[mode]={before:await premiumBackground(baseline,mode),after:await premiumBackground(root,mode)};
 console.log(JSON.stringify({scenario:{comparison:'same deterministic in-flight account GET bursts and premium clocks; actual baseline/current modules in local Node VM',sharedRoutes:['/me','/config','/music'],independentFeatureReads:'separate requests preserve each controller lifecycle',baselineVersion:JSON.parse(read(baseline,'package.json')).version,observedMetric:'operation counts, not physical-device latency or real production traffic',externalRequests:0,backgroundSeconds:60},measurements,premium},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
