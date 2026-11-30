'use strict';
// Real social transport under deterministic in-memory responses. No requests
// leave this process, and every response still passes the production guards.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../social.js'),'utf8').replace('global.SengokuSocial={open','global.__readTest={s,api,visibility,cancelViewRefresh,switchIdentity(value){authEpoch++;s.identity=value;},privilege(){privilegeEpoch++;},membership(){guildEpoch++;},content(){contentEpoch++;}};global.SengokuSocial={open');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function fixture(){
 const calls=[],timers=new Map();let nextTimer=0,updates=0;
 const context={console,URL,URLSearchParams,AbortController,TypeError,JSON,Date,
  document:{readyState:'loading',hidden:false,addEventListener(){}},
  setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);},localStorage:{getItem:()=>null},
  SENGOKU_API_BASE:'https://unit.invalid',SengokuPublicCourt:{beginRequest(){},update(){updates++;},refresh(){},forget(){}},
  fetch(url,options){return new Promise((resolve,reject)=>{calls.push({url,options,reject,respond:(body={ok:true},status=200)=>resolve({ok:status<400,status,json:async()=>body})});})}
 };context.window=context;vm.runInNewContext(source,context);
 const api=context.__readTest;api.switchIdentity({id:'player-a',token:'a'.repeat(64)});
 return{...api,calls,timers,updates:()=>updates,setOrigin:value=>{context.SENGOKU_API_BASE=value;},setHidden:value=>{context.document.hidden=value;},nativeClone:()=>{context.structuredClone=structuredClone;}};
}
let passed=0;async function test(name,run){await run();passed++;console.log('PASS '+name);}
(async()=>{
 await test('twenty simultaneous readers share one request and one trusted metadata pass, with isolated nested DTOs',async()=>{
  const f=fixture(),reads=Array.from({length:20},()=>f.api('/me',{background:true}));
  f.nativeClone();
  assert.equal(f.calls.length,1);assert.equal(f.timers.size,1);
  const first=reads[0].then(result=>{result.items[0].value=99;return result;});
  f.calls[0].respond({ok:true,items:[{value:3}]});
  const results=await Promise.all([first,...reads.slice(1)]);
  assert.equal(results[0].items[0].value,99);assert(results.slice(1).every(result=>result.items[0].value===3));
  assert.equal(f.updates(),1);assert.equal(f.timers.size,0);
  const later=f.api('/me');assert.equal(f.calls.length,2,'the completed response is not cached');f.calls[1].respond({ok:true,items:[]});await later;
 });
 await test('query, API origin and public/private authentication scopes stay distinct',async()=>{
  const f=fixture(),reads=[f.api('/me?cursor=one'),f.api('/me?cursor=two'),f.api('/me?cursor=one',{auth:false})];
  f.setOrigin('https://second.invalid');reads.push(f.api('/me?cursor=one'));
  assert.equal(f.calls.length,4);assert(f.calls[0].options.headers.Authorization);assert(!f.calls[2].options.headers.Authorization);assert(f.calls[3].url.startsWith('https://second.invalid/'));
  f.calls.forEach(call=>call.respond());await Promise.all(reads);
 });
 await test('mutations invalidate reads at start and completion without an old completion evicting a newer flight',async()=>{
  const f=fixture(),old=f.api('/me'),write=f.api('/field/attack',{method:'POST',data:{requestId:'test'}}),during=f.api('/me');
  assert.equal(f.calls.length,3);
  f.calls[1].respond();await write;
  const after=f.api('/me');assert.equal(f.calls.length,4);
  f.calls[0].respond({ok:true,phase:'old'});await old;
  const joined=f.api('/me');assert.equal(f.calls.length,4);
  f.calls[2].respond({ok:true,phase:'during'});await during;
  const joinedAgain=f.api('/me');assert.equal(f.calls.length,4);
  f.calls[3].respond({ok:true,phase:'after'});
  assert((await Promise.all([after,joined,joinedAgain])).every(result=>result.phase==='after'));
 });
 await test('a failed command also releases its read boundary so retries cannot reuse a pre-failure read',async()=>{
  const f=fixture(),write=f.api('/command',{method:'POST'}),rejected=assert.rejects(write,/通信/),during=f.api('/me');
  f.calls[0].reject(new TypeError('offline'));await rejected;
  const next=f.api('/me');assert.equal(f.calls.length,3);
  f.calls[1].respond();f.calls[2].respond();await Promise.all([during,next]);
 });
 await test('failed shared reads clear their timeout and permit a fresh retry',async()=>{
  const f=fixture(),reads=[f.api('/me'),f.api('/me')],results=Promise.allSettled(reads);
  f.calls[0].respond({ok:false,error:{code:'BUSY',message:'混雑しています'}},503);
  const failures=await results;assert(failures.every(result=>result.status==='rejected'&&result.reason.code==='BUSY'&&result.reason.status===503));assert.equal(f.timers.size,0);
  const retry=f.api('/me');assert.equal(f.calls.length,2);f.calls[1].respond();await retry;
 });
 await test('a new account gets its own request and all old-account waiters reject the stale response',async()=>{
  const f=fixture(),old=Promise.allSettled([f.api('/me'),f.api('/me')]);
  f.switchIdentity({id:'player-b',token:'b'.repeat(64)});const current=f.api('/me');assert.equal(f.calls.length,2);
  f.calls[0].respond();assert((await old).every(result=>result.status==='rejected'&&result.reason.code==='STALE_IDENTITY'));
  f.calls[1].respond({ok:true,player:'b'});assert.equal((await current).player,'b');assert.equal(f.updates(),1);
 });
 await test('privilege, membership and moderation changes do not reuse older flights',async()=>{
  const f=fixture(),reads=[f.api('/me')];f.privilege();reads.push(f.api('/me'));f.membership();reads.push(f.api('/me'));f.content();reads.push(f.api('/me'));
  assert.equal(f.calls.length,4);f.calls.forEach(call=>call.respond());await Promise.all(reads);
 });
 await test('explicit credentials, synchronization, signalling and command requests are never shared',async()=>{
  const f=fixture(),calls=[];
  for(const [route,options]of [['/me',{token:'recovery-token'}],['/sync?deviceId=one',{}],['/voice/poll?sessionId=one',{}],['/command',{method:'POST'}],['/me',{keepalive:true}]]){
   calls.push(f.api(route,options),f.api(route,options));
  }
  assert.equal(f.calls.length,10);f.calls.forEach(call=>call.respond());await Promise.all(calls);
 });
 await test('stale explicit identity epochs are rejected before any network request',async()=>{
  const f=fixture();await assert.rejects(f.api('/me',{identityEpoch:0}),error=>error.code==='STALE_IDENTITY');assert.equal(f.calls.length,0);assert.equal(f.timers.size,0);
 });
 await test('anonymous public reads and account-scoped public reads keep independent identity guards',async()=>{
  const f=fixture(),publicRead=f.api('/me',{auth:false}),scopedRead=f.api('/me',{auth:false,identityEpoch:1});
  const rejected=assert.rejects(scopedRead,error=>error.code==='STALE_IDENTITY');assert.equal(f.calls.length,2);
  f.switchIdentity({id:'player-b',token:'b'.repeat(64)});f.calls.forEach(call=>call.respond());await Promise.all([publicRead,rejected]);
 });
 await test('all false-like authentication options remain separate from authenticated reads',async()=>{
  const f=fixture(),privateRead=f.api('/me'),publicReads=[false,null,0,''].map(auth=>f.api('/me',{auth}));
  assert.equal(f.calls.length,2);assert(f.calls[0].options.headers.Authorization);assert(!f.calls[1].options.headers.Authorization);
  f.calls.forEach(call=>call.respond());await Promise.all([privateRead,...publicReads]);
 });
 await test('hiding the page or retiring a view makes its next account read independent of the old flight',async()=>{
  for(const mode of ['hidden','view']){
   const f=fixture(),old=f.api('/me');
   if(mode==='hidden'){f.setHidden(true);f.visibility();f.setHidden(false);}else f.cancelViewRefresh();
   const fresh=f.api('/me');assert.equal(f.calls.length,2,mode);
   f.calls[0].respond({ok:true,phase:'old'});await old;
   const joined=f.api('/me');assert.equal(f.calls.length,2,'old completion cannot evict the fresh view');
   f.calls[1].respond({ok:true,phase:'fresh'});assert((await Promise.all([fresh,joined])).every(result=>result.phase==='fresh'));
  }
 });
 await test('independently managed feature reads never inherit another view generation request',async()=>{
  const f=fixture(),reads=[];
  for(const route of ['/achievements?limit=20','/staff/recent-logins?limit=50','/field','/court','/players/fixture/profile'])reads.push(f.api(route),f.api(route));
  assert.equal(f.calls.length,10);f.calls.forEach(call=>call.respond());await Promise.all(reads);
 });
 await settle();console.log(JSON.stringify({passed,failed:0,simultaneousReads:20,networkRequests:1,externalRequests:0}));
})().catch(error=>{console.error(error);process.exitCode=1;});
