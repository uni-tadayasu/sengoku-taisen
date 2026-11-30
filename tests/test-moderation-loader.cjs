'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../moderation-loader.js'),'utf8');
function fixture(user={id:'operator',isAdmin:true}){
 const scripts=[],opened=[],messages=[],timers=new Map(),listeners=new Map(),owner={user,epoch:1,accountEpoch:1,privilegeEpoch:1};
 let nextTimer=0;
 const doc={hidden:false,modal:null,view:'town',src:'moderation.js?v=abcdef123456',
  querySelector:selector=>selector.startsWith('meta[')?{content:doc.src}:doc.modal,
  getElementById:()=>({getAttribute:()=>doc.view}),createElement:()=>({remove(){this.removed=true;}}),head:{append:script=>scripts.push(script)},
  addEventListener(type,handler){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(handler);},
  removeEventListener(type,handler){listeners.get(type)?.delete(handler);}};
 const window={document:doc,location:{hash:'#town'},setTimeout:fn=>{timers.set(++nextTimer,fn);return nextTimer;},clearTimeout:id=>timers.delete(id),
  SengokuSocial:{getUser:()=>owner.user,getModerationContext:()=>owner},SengokuBridge:{toast:(...args)=>messages.push(args)}};
 const context=vm.createContext({window});vm.runInContext(source,context);
 const proxy=window.SengokuModeration;
 return{window,doc,owner,scripts,opened,messages,timers,listeners,proxy,context,
  finish(){window.SengokuModeration={open:view=>{opened.push(view);return true;}};scripts.at(-1).onload();},
  event(type,extra={}){for(const handler of [...listeners.get(type)||[]])handler({type,...extra});},
  assertIdle(){assert.equal(timers.size,0);for(const handlers of listeners.values())assert.equal(handlers.size,0);}};
}
const tests=[];const test=(name,run)=>tests.push({name,run});
test('entry and identity refresh never fetch management code for ordinary or blocked players',async()=>{
 for(const user of [null,{id:'ordinary'},{id:'staff',isStaff:true},{id:'false-role',isAdmin:'true'},{id:'banned',isAdmin:true,isBanned:true},{id:'pending',isAdmin:true,canOperate:false}]){
  const h=fixture(user);h.proxy.refreshIdentity();h.proxy.close();assert.equal(h.proxy.getState(),undefined);
  assert.equal(await h.proxy.open(),false);assert.equal(h.scripts.length,0);h.assertIdle();
 }
});
test('primary, secondary and limited deputy operators can load their existing management screen',async()=>{
 for(const role of ['isAdmin','isSecondaryOperator','isDeputy']){
  const h=fixture({id:role,[role]:true}),pending=h.proxy.open('bans');
  assert.equal(h.scripts.length,1);assert.equal(h.scripts[0].src,h.doc.src);h.finish();
  assert.equal(await pending,true);assert.deepEqual(h.opened,['bans']);assert(h.scripts[0].removed);h.assertIdle();
 }
});
test('repeated opens share one load and only the latest destination opens; loaded screens reopen directly',async()=>{
 const h=fixture(),first=h.proxy.open('search'),latest=h.proxy.open('bans');assert.equal(h.scripts.length,1);h.finish();
 assert.equal(await first,false);assert.equal(await latest,true);assert.deepEqual(h.opened,['bans']);
 await h.window.SengokuModeration.open('search');assert.equal(h.scripts.length,1);assert.deepEqual(h.opened,['bans','search']);h.assertIdle();
});
test('network failure, timeout and a script without its API allow an explicit fresh retry',async()=>{
 for(const fail of [h=>h.scripts[0].onerror(),h=>{for(const fn of [...h.timers.values()])fn();},h=>h.scripts[0].onload()]){
  const h=fixture(),first=h.proxy.open();fail(h);assert.equal(await first,false);assert.equal(h.opened.length,0);assert(h.scripts[0].removed);assert(h.messages.some(message=>message[1]===true));h.assertIdle();
  const retry=h.proxy.open('bans');assert.equal(h.scripts.length,2);h.finish();assert.equal(await retry,true);assert.deepEqual(h.opened,['bans']);h.assertIdle();
 }
});
test('only the exact same-directory content-hashed asset is accepted',async()=>{
 for(const src of ['https://other.test/moderation.js?v=abcdef123456','../moderation.js?v=abcdef123456','moderation.js','moderation.js?v=old','moderation.js?v=abcdef123456&extra=1','moderation.js?v=abcdef123456#extra']){
  const h=fixture();h.doc.src=src;assert.equal(await h.proxy.open(),false);assert.equal(h.scripts.length,0);h.assertIdle();
 }
});
test('account, role and authentication-generation changes discard the earlier open',async()=>{
 for(const change of [h=>{h.owner.user.id='other';},h=>{h.owner.user.isAdmin=false;},h=>{h.owner.user.isBanned=true;},h=>{h.owner.user.canOperate=false;},h=>{h.owner.epoch++;},h=>{h.owner.accountEpoch++;},h=>{h.owner.privilegeEpoch++;},h=>h.proxy.refreshIdentity()]){
  const h=fixture(),pending=h.proxy.open();change(h);h.finish();assert.equal(await pending,false);assert.deepEqual(h.opened,[]);h.assertIdle();
 }
});
test('close, disposal, navigation, Escape and leaving the page prevent a stale dialog opening',async()=>{
 for(const change of [h=>h.proxy.close(),h=>h.proxy.dispose(),h=>h.event('click',{target:{closest:()=>({})}}),h=>h.event('keydown',{key:'Escape'}),h=>{h.doc.hidden=true;h.event('visibilitychange');h.doc.hidden=false;},h=>{h.doc.modal={};},h=>{h.doc.view='army';},h=>{h.window.location.hash='#army';}]){
  const h=fixture(),pending=h.proxy.open();change(h);h.finish();assert.equal(await pending,false);assert.deepEqual(h.opened,[]);h.assertIdle();
 }
 const h=fixture(),pending=h.proxy.open();h.proxy.close();h.scripts[0].onerror();assert.equal(await pending,false);assert(!h.messages.some(message=>message[1]===true));h.assertIdle();
});
test('the actual deferred module replaces the facade without opening or submitting anything on evaluation',async()=>{
 const h=fixture(),pending=h.proxy.open();h.proxy.close();
 vm.runInContext(fs.readFileSync(require.resolve('../moderation.js'),'utf8'),h.context);
 assert.notEqual(h.window.SengokuModeration,h.proxy);assert.equal(typeof h.window.SengokuModeration.createController,'function');assert.equal(h.window.SengokuModeration.getState(),undefined);
 h.scripts[0].onload();assert.equal(await pending,false);assert.equal(h.window.SengokuModeration.getState(),undefined);h.assertIdle();
});
test('the shipped entry uses the loader and keeps moderation code as a declared optional asset',()=>{
 const groups=require('../tools/game-entry.json'),lazy=require('../tools/game-lazy.json'),html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert(groups['game-community.bundle.js'].includes('moderation-loader.js'));assert(!Object.values(groups).flat().includes('moderation.js'));assert(lazy.includes('moderation.js'));
 assert.match(html,/<meta name="sengoku-moderation-js" content="moderation\.js\?v=[a-f0-9]{12}">/);assert(!/<script\b[^>]*src="moderation\.js/.test(html));
});
(async()=>{for(const {name,run}of tests){await run();console.log('PASS '+name);}console.log(tests.length+' moderation loader checks passed. No network requests were made.');})().catch(error=>{console.error(error);process.exitCode=1;});
