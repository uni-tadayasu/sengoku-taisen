'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the real transport, login callback, operator control and game-clock
// subscription with deterministic responses and elapsed time.
const source = fs.readFileSync(require.resolve('../social.js'),'utf8').replace(
 'global.SengokuSocial={open','global.fixture={s,startCloud,acceptUser,click,submit,adminView};global.SengokuSocial={open');
let clock, notifyClock, session, event = {status:'idle',mine:false}, nextTimer = 0;
const timers = new Map(), requests = [], notices = [];
const castle = {id:'odawara',name:'小田原城',region:'関東'};
const context = {console,Date,JSON,URL,AbortController,TypeError,
 document:{readyState:'loading',addEventListener(){},hidden:false},
 setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id;},clearTimeout(id){timers.delete(id);},
 CustomEvent:class {constructor(type){this.type=type;}},dispatchEvent(e){notices.push(e.type);},
 FormData:class {constructor(form){this.form=form;}get(key){return this.form[key];}},
 crypto:require('node:crypto').webcrypto,localStorage:{getItem(){return null;}},
 SENGOKU_API_BASE:'https://unit.invalid',SengokuBridge:{toast(){}},
 SengokuCloudSync:{start(s){session=s;},stop(){}},
 SengokuWorldClock:{snapshot:()=>({ready:true,mode:'shared',clock}),subscribe(fn){notifyClock=fn;fn();return ()=>{notifyClock=null;};},accept(value){clock=value;notifyClock?.();}},
 async fetch(url,options){
  requests.push({url,options});
  if(options.method==='POST'){const body=JSON.parse(options.body);assert.equal(body.castleId,castle.id);assert(body.requestId);event={status:'hidden',mine:false,castleId:castle.id};}
  return {ok:true,status:200,json:async()=>({ok:true,clock,event,castles:[castle]})};
 }};
context.window=context;
vm.runInNewContext(source,context);
const {s,startCloud,acceptUser,click,submit,adminView} = context.fixture;
const api = context.SengokuSocial;
function clickButton(command,id){const button={dataset:{social:command,id},closest:selector=>selector==="[data-social]"?button:null};return click({target:button});}
function sample(elapsedMs,wallTime,running=false,speed=1){return {id:'shared-world',elapsedMs,serverTime:new Date(wallTime).toISOString(),running,speed,revision:1};}
(async()=>{
 clock=sample(500,5000);
 s.identity={id:'player-a',token:'test'};
 acceptUser({id:'player-a',name:'城主'});
 startCloud();
 s.tab='admin';
 await clickButton('admin-section','totsuka');
 assert.equal(requests.length,0);
 assert.doesNotMatch(adminView(),/小田原城|social-totsuka-form/);
 acceptUser({id:'player-a',name:'城主',isDeputy:true});
 await clickButton('admin-section','totsuka');
 assert.match(adminView(),/social-totsuka-form/);
 assert.match(adminView(),/小田原城/);
 await submit({preventDefault(){},target:{id:'social-totsuka-form',castleId:castle.id,querySelector:()=>null}});
 assert.deepEqual(requests.map(r=>r.options.method),['GET','POST']);
 assert.match(adminView(),/小田原城に設置済み/);
 assert.doesNotMatch(adminView(),/social-totsuka-form/);
 const end=500+672*60000;
 const mine={status:'held',mine:true,acquiredElapsedMs:500,expiresElapsedMs:end};
 session.onUser(s.user,{totsuka:mine,clock});
 assert.equal(api.getTotsukaSword().expiresElapsedMs,end);
 assert.equal(timers.size,0,'paused game clock must not spend the holding period');
 assert.equal(notices.filter(type=>type==='sengoku:totsuka-sword').length,1);
 session.onUser(s.user,{totsuka:mine,clock});
 assert.equal(notices.filter(type=>type==='sengoku:totsuka-sword').length,1,'unchanged sync does not notify twice');
 context.SengokuWorldClock.accept(sample(end-200,8000,true,4));
 const expiry=[...timers.values()].find(t=>t.delay===50);
 assert(expiry,'four-times clock speed reaches expiry in 50 real ms');
 clock=sample(end,8050,true,4);
 expiry.fn();
 assert.equal(api.getTotsukaSword(),null);
 assert.equal(notices.filter(type=>type==='sengoku:totsuka-sword').length,2);
 session.onUser(s.user,{totsuka:{status:'idle',mine:false},clock});
 event={status:'idle',mine:false};
 await clickButton('totsuka-refresh');
 assert.match(adminView(),/social-totsuka-form/);
 // A reply from before expiry cannot restore the weapon.
 session.onUser(s.user,{totsuka:mine,clock:sample(500,6000)});
 assert.equal(api.getTotsukaSword(),null);
 acceptUser({id:'player-a',name:'城主',isStaff:true});
 s.adminSection='totsuka';assert.doesNotMatch(adminView(),/小田原城|social-totsuka-form/);
 s.identity={id:'player-b',token:'other'};s.user={id:'player-b'};
 assert.equal(api.getTotsukaSword(),null);
 console.log('PASS 十束剣の運営画面、設置、同期、時計停止・4倍速・期限切れ、再開催、権限とアカウントの分離');
})().catch(error=>{console.error(error);process.exitCode=1;});
