/* Exercise the real exported authenticated transport with local responses only. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../social.js'),'utf8'),PLAYER='u_'+'1'.repeat(32),TOKEN='a'.repeat(64),copy=value=>JSON.parse(JSON.stringify(value));
const body={requestId:'salvo-request-001',deviceId:'salvo-tab',expectedRevision:7,campaignId:'campaign-one',targets:[{kind:'castle',targetId:'odawara'},{kind:'castle',targetId:'gifu'}],troops:1001,tactic:'balanced',confirmationKey:'reviewed-wave'};
const tests=[],test=(name,run)=>tests.push([name,run]);
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function harness({guest=false}={}){
 const calls=[],status={linked:true,ready:true,writable:true,revision:7};let started=true,transport=async()=>({data:{ok:true,idempotent:false,salvo:{requestId:body.requestId}}});
 const c={console,URL,URLSearchParams,AbortController,Date,Intl,setTimeout,clearTimeout,document:{readyState:'loading',hidden:false,addEventListener(){},removeEventListener(){}},localStorage:{getItem:()=>null,setItem(){},removeItem(){}},SENGOKU_API_BASE:'https://fixture.invalid',
  SengokuBridge:{hasStarted:()=>started,setRoleAccess(){}},SengokuCloudSync:{getStatus:()=>({...status}),getDevice:()=>({id:'salvo-tab'})},
  fetch:async(url,options)=>{calls.push({url,method:options.method,headers:copy(options.headers),body:options.body?JSON.parse(options.body):null});const reply=await transport(url,options),code=reply.status||200;return{ok:code>=200&&code<300,status:code,json:async()=>reply.data};}
 };c.window=c;vm.createContext(c);
 const exposed='global.__salvoTransportTest={s,changeIdentity(){authEpoch++;s.identity={id:"other-player",token:"b".repeat(64)};s.user={id:"other-player",name:"交代した領主",isAdmin:false};},changeRole(){privilegeEpoch++;s.user.isAdmin=!s.user.isAdmin;},pending(){accountEpoch++;s.accountAccessPending={};},hold(){recoveryHeld=true;},ban(){s.accountBanned=true;}};global.SengokuSocial={open';
 assert(source.includes('global.SengokuSocial={open'));vm.runInContext(source.replace('global.SengokuSocial={open',exposed),c);
 const control=c.__salvoTransportTest;if(!guest){control.s.identity={id:PLAYER,token:TOKEN};control.s.user={id:PLAYER,name:'江戸城の試験領主',isAdmin:true};}
 return{api:c.SengokuSocial,control,calls,status,setTransport:value=>transport=value,setStarted:value=>{started=value;}};
}

test('the exported facade forces the current identity and exact POST payload without accepting supplied credentials',async()=>{
 const h=harness();await h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body,auth:false,token:'forged',identityEpoch:999});assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'https://fixture.invalid/api/v1/edo/salvo');assert.equal(h.calls[0].method,'POST');assert.equal(h.calls[0].headers.Authorization,'Bearer '+TOKEN);assert.deepEqual(h.calls[0].body,body);
});

test('only the exact command route is accepted, and guests never send a request',async()=>{
 const h=harness();for(const[route,method]of [['/edo/salvo','GET'],['/edo/salvo','PUT'],['/edo/salvo?playerId=other','POST'],['/edo/salvo/extra','POST'],['/edo/../salvo','POST'],['/marches/campaign','POST'],['https://other.invalid/edo/salvo','POST']])await assert.rejects(h.api.edoSalvoRequest(route,{method,data:body}),error=>error.status===400);assert.equal(h.calls.length,0);
 const guest=harness({guest:true});await assert.rejects(guest.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body}),error=>error.code==='EDO_SALVO_IDENTITY_REQUIRED');assert.equal(guest.calls.length,0);
});

test('fresh requests require a started linked ready writer with current revision and device',async()=>{
 for(const key of ['linked','ready','writable']){const h=harness();h.status[key]=false;await assert.rejects(h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body}),error=>error.code==='EDO_SALVO_SYNC_REQUIRED'&&error.retryable===true);assert.equal(h.calls.length,0);}
 const notStarted=harness();notStarted.setStarted(false);await assert.rejects(notStarted.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body}),error=>error.code==='EDO_SALVO_SYNC_REQUIRED');assert.equal(notStarted.calls.length,0);
 for(const data of [{},{...body,deviceId:'another-tab'},{...body,expectedRevision:6},{...body,expectedRevision:'7'},{...body,campaignId:''}]){const h=harness();await assert.rejects(h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data}),error=>error.code==='EDO_SALVO_SYNC_REQUIRED');assert.equal(h.calls.length,0);}
});

test('receipt recovery preserves the original revision after lease loss but never bypasses identity or connection',async()=>{
 const h=harness();h.status.writable=false;h.status.revision=12;await h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body,recovery:true});assert.equal(h.calls.length,1);assert.deepEqual(h.calls[0].body,body);
 await assert.rejects(h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body,recovery:'true'}),error=>error.code==='EDO_SALVO_SYNC_REQUIRED');assert.equal(h.calls.length,1);
 for(const key of ['linked','ready']){const blocked=harness();blocked.status[key]=false;await assert.rejects(blocked.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body,recovery:true}),error=>error.code==='EDO_SALVO_SYNC_REQUIRED');assert.equal(blocked.calls.length,0);}
 const wrongDevice=harness();await assert.rejects(wrongDevice.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:{...body,deviceId:'other-tab'},recovery:true}),error=>error.code==='EDO_SALVO_SYNC_REQUIRED');assert.equal(wrongDevice.calls.length,0);
});

test('account, role, recovery and ban changes discard successful in-flight replies',async()=>{
 for(const change of ['changeIdentity','changeRole','pending','hold','ban']){const h=harness(),reply=deferred();h.setTransport(()=>reply.promise);const task=h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body});assert.equal(h.calls.length,1);h.control[change]();reply.resolve({data:{ok:true,idempotent:false,salvo:{requestId:body.requestId}}});await assert.rejects(task,error=>error.code==='STALE_IDENTITY');}
});

test('pending registration, held recovery and banned accounts are rejected before transport',async()=>{
 for(const change of ['pending','hold','ban']){const h=harness();h.control[change]();await assert.rejects(h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body,recovery:true}),error=>error.code==='EDO_SALVO_IDENTITY_REQUIRED');assert.equal(h.calls.length,0);}
});

test('authoritative rejections preserve status and code instead of reporting a successful order',async()=>{
 const h=harness();h.setTransport(async()=>({status:409,data:{ok:false,error:{code:'EDO_SALVO_CHANGED',message:'攻撃先が更新されました。'}}}));await assert.rejects(h.api.edoSalvoRequest('/edo/salvo',{method:'POST',data:body}),error=>error.status===409&&error.code==='EDO_SALVO_CHANGED'&&error.message==='攻撃先が更新されました。');assert.equal(h.calls.length,1);
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' Edo salvo transport checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
