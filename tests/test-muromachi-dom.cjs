/* Mounted Muromachi controls with real reconciliation and interaction guarding.
 * All accounts and receipts are fixtures; no live API or player data is used. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs');
const source=fs.readFileSync(process.env.MUROMACHI_TEST_SOURCE||path.join(__dirname,'../muromachi.js'),'utf8');
const same=(actual,expected,message)=>assert(actual===expected,message||'the mounted DOM node must be retained'),different=(actual,expected)=>assert(actual!==expected,'the old DOM node must be replaced');
const clone=value=>JSON.parse(JSON.stringify(value)),tests=[],test=(name,run)=>tests.push([name,run]),NOW=1800000000000;
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{resolve,promise};};
async function settle(){for(let i=0;i<20;i++)await Promise.resolve();}
async function fixture(){
 const {doc}=setup(),$=selector=>doc.querySelector(selector),intervals=new Map(),storage=new Map(),calls=[];
 let time=NOW,serial=0,readHook=null,ctx={playerId:'joko',user:{id:'joko',name:'上皇',isSecondaryOperator:true},epoch:1,accountEpoch:1,privilegeEpoch:1};
 const noble={id:'noble',name:'公家',courtRelated:true},warrior={id:'warrior',name:'武士',warrior:true};
 const view={ok:true,muromachi:{version:1,available:true,reason:'',termId:'term-one',revision:0,holder:{id:'joko',name:'上皇'},serverNow:NOW,base:{id:'muromachi_dono',name:'室町殿'},rank:'正一位',title:'上皇',ritual:{active:true,multiplier:1.5,startedAt:NOW,expiresAt:NOW+600000,nextAvailableAt:NOW+600000},suppression:{active:false,multiplier:.5,startedAt:null,expiresAt:null,nextAvailableAt:null},targets:[noble,warrior],subjects:[noble],facilities:Array.from({length:8},(_,i)=>({id:'f'+i,name:'施設'+i,level:1})),history:[]}};
 const window={document:doc,SengokuStableDOM:stable,crypto:{randomUUID:()=>`request-${++serial}`},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},setInterval:fn=>{intervals.set(++serial,fn);return serial;},clearInterval:id=>intervals.delete(id),SengokuCloudSync:{getStatus:()=>({linked:true,ready:true,writable:true}),flush:async()=>({ok:true}),refresh:async()=>({ok:true})}};
 window.SengokuSocial={getExpansionContext:()=>ctx,muromachiRequest:async(route,options)=>{calls.push({route,...clone(options)});if(options.method!=='POST')return readHook?readHook():clone(view);const body=options.data;return{...clone(view),idempotent:false,receipt:{requestId:body.requestId,action:body.action,termId:body.termId,target:{id:body.targetPlayerId,name:'武士'},amounts:clone(body.amounts)}};}};
 // The mounted-screen fixture supplies the app bridge; its real writer and
 // receipt behavior is covered by test-muromachi-ninja-bridge.cjs.
 window.SengokuBridge={requestExpansion:(route,options)=>window.SengokuSocial.muromachiRequest(route,options)};
 doc.defaultView=window;const interaction=attach(doc,window),context=vm.createContext({window,document:doc,console,Date:class extends Date{static now(){return time;}}});
 vm.runInContext(source,context,{filename:'muromachi.js'});const api=window.SengokuMuromachi;await api.open();
 function event(type,node,properties={}){return interaction.event(type,{target:node,stopPropagation(){},...properties},e=>node.dispatchEvent(e));}
 function advance(ms){time+=ms;interaction.advance(ms);for(const tick of intervals.values())tick();}
 return{doc,$,api,view,calls,window,storage,interaction,advance,
  get context(){return ctx;},set context(value){ctx=value;},set readHook(fn){readHook=fn;},
  click:selector=>event('click',$(selector)),
  edit:(selector,value,type='input')=>{const node=$(selector);node.value=value;event(type,node);return node;},
  beginSelection:()=>{const node=$('#muromachi-ninja-target');node.focus();event('pointerdown',node,{pointerId:1});event('pointerup',node,{pointerId:1});return node;},
  dispose(){api.dispose();interaction.guard.dispose();}};
}

test('unchanged access and active-effect ticks keep the target list, drafts and open sections mounted',async()=>{
 const f=await fixture(),select=f.edit('#muromachi-ninja-target','warrior','change'),amount=f.edit('#muromachi-gold','1500'),search=f.edit('#muromachi-search','検索途中'),body=f.$('.muromachi-content'),details=f.$('details');
 details.open=true;body.scrollTop=420;search.focus();search.setSelectionRange(1,3);f.advance(2500);const countdown=f.$('[data-muromachi-countdown="ritual"]').textContent;
 f.beginSelection();for(let i=0;i<12;i++){f.advance(1000);f.api.refreshAccess();}
 same(f.$('#muromachi-ninja-target'),select,'background authorization checks must not replace the native target control');
 assert.equal(select.value,'warrior');same(f.$('#muromachi-gold'),amount);assert.equal(amount.value,'1500');same(f.$('#muromachi-search'),search);assert.equal(search.value,'検索途中');same(f.doc.activeElement,select);assert.equal(body.scrollTop,420);same(f.$('details'),details);assert.equal(details.open,true);assert.notEqual(f.$('[data-muromachi-countdown="ritual"]').textContent,countdown);assert.equal(f.$('dialog').open,true);f.dispose();
});

test('a server refresh and a validation message retain the actual target and input nodes',async()=>{
 const f=await fixture(),select=f.edit('#muromachi-ninja-target','warrior','change'),amount=f.edit('#muromachi-gold','0'),search=f.edit('#muromachi-search','検索途中'),details=f.$('details');details.open=true;search.focus();search.setSelectionRange(1,3);f.$('.muromachi-content').scrollTop=300;f.advance(300);
 f.view.muromachi.targets[1].name='更新後の武士';await f.api.refresh();
 same(f.$('#muromachi-ninja-target'),select);assert.equal(select.value,'warrior');assert.match(select.textContent,/更新後の武士/);same(f.$('#muromachi-gold'),amount);assert.equal(amount.value,'0');assert.equal(details.open,true);same(f.$('#muromachi-search'),search);same(f.doc.activeElement,search);assert.equal(search.value,'検索途中');assert.equal(search.selectionStart,1);assert.equal(search.selectionEnd,3);assert.equal(f.$('.muromachi-content').scrollTop,300);
 f.click('[data-muromachi="ninja"]');assert.match(f.$('.muromachi-feedback').textContent,/1種類以上を1以上/);same(f.$('#muromachi-ninja-target'),select);same(f.$('#muromachi-gold'),amount);assert.equal(f.calls.filter(call=>call.method==='POST').length,0);f.dispose();
});

test('background reads wait for native selection and then render the latest chosen target',async()=>{
 const f=await fixture(),select=f.beginSelection();f.view.muromachi.targets[0].name='更新された公家';
 await f.api.refresh();f.advance(500);same(f.$('#muromachi-ninja-target'),select);assert.doesNotMatch(select.textContent,/更新された公家/,'an open native popup is not repainted by a completed read');assert.equal(select.disabled,false);
 f.edit('#muromachi-ninja-target','warrior','change');f.advance(220);
 same(f.$('#muromachi-ninja-target'),select);assert.match(select.textContent,/更新された公家/);assert.equal(select.value,'warrior','the queued update must read current state after the change event');same(f.doc.activeElement,select);f.dispose();
});

test('closing discards a queued paint and a late response cannot recreate the closed dialog',async()=>{
 const f=await fixture(),late=deferred(),select=f.beginSelection(),old=f.$('dialog');f.readHook=()=>late.promise;const pending=f.api.refresh();await settle();
 f.api.close();late.resolve(clone(f.view));await pending;f.advance(3000);assert.equal(f.$('dialog'),null);assert.equal(old.isConnected,false);assert.equal(select.isConnected,false);
 f.readHook=null;await f.api.open();different(f.$('dialog'),old);different(f.$('#muromachi-ninja-target'),select);f.dispose();
});

test('revocation and account changes remove private controls immediately even during selection',async()=>{
 for(const change of ['revocation','account']){
  const f=await fixture(),select=f.edit('#muromachi-ninja-target','warrior','change');f.edit('#muromachi-gold','900');f.advance(300);f.beginSelection();const late=deferred();f.readHook=()=>late.promise;const pending=f.api.refresh();await settle();
  f.context=change==='revocation'?{...f.context,privilegeEpoch:2,user:{...f.context.user,isSecondaryOperator:false}}:{...f.context,playerId:'other',accountEpoch:2,user:{id:'other',name:'別領主',isSecondaryOperator:true}};
  f.advance(1); // The countdown can read the new identity before access notification.
  f.api.refreshAccess();
  assert.equal(select.isConnected,false,change+' must bypass interaction deferral');assert.equal(f.$('#muromachi-ninja-target'),null);assert.equal(f.$('#muromachi-gold'),null);late.resolve(clone(f.view));await pending;f.advance(3000);assert.equal(f.$('#muromachi-ninja-target'),null,'stale reads never restore the previous private target list');f.dispose();
 }
});

test('ninja selection requires explicit confirmation and clears accepted amounts without losing the target',async()=>{
 const f=await fixture(),select=f.edit('#muromachi-ninja-target','warrior','change'),amount=f.edit('#muromachi-gold','450');f.advance(300);f.click('[data-muromachi="ninja"]');
 assert(f.$('.muromachi-confirm'));assert.match(f.$('.muromachi-confirm').textContent,/武士/);assert.match(f.$('.muromachi-confirm').textContent,/450/);assert.equal(f.calls.filter(call=>call.method==='POST').length,0);same(f.$('#muromachi-ninja-target'),select);
 f.click('[data-muromachi="cancel"]');assert.equal(f.$('.muromachi-confirm'),null);assert.equal(amount.value,'450');assert.equal(select.value,'warrior');
 f.click('[data-muromachi="ninja"]');f.click('[data-muromachi="confirm"]');await settle();f.advance(300);
 const writes=f.calls.filter(call=>call.method==='POST');assert.equal(writes.length,1);assert.equal(writes[0].data.targetPlayerId,'warrior');assert.deepEqual(writes[0].data.amounts,{gold:450,rice:0,wood:0,stone:0});same(f.$('#muromachi-ninja-target'),select);assert.equal(select.value,'warrior');same(f.$('#muromachi-gold'),amount);assert.equal(amount.value,'');assert.equal(f.$('.muromachi-confirm'),null);assert.match(f.$('.muromachi-feedback').textContent,/受付を確認/);f.dispose();
});

test('a dismissed sovereign sees only their saved ninja result confirmation',async()=>{
 const f=await fixture(),request={action:'ninja',requestId:'previous-ninja',termId:'term-one',targetPlayerId:'warrior',amounts:{gold:450,rice:0,wood:0,stone:0},confirmed:true,expectedRevision:3};
 f.storage.set('sengoku-muromachi-pending-v1:joko',JSON.stringify({ownerId:'joko',body:request}));f.context={...f.context,privilegeEpoch:2,user:{...f.context.user,isSecondaryOperator:false}};
 Object.assign(f.view.muromachi,{available:false,termId:null,holder:null,targets:[],subjects:[],facilities:[]});f.api.refreshAccess();await f.api.refresh();f.advance(300);
 assert(f.$('[data-muromachi="retry"]'));assert.equal(f.$('#muromachi-ninja-target'),null);assert.equal(f.$('[data-muromachi="ninja"]'),null);f.click('[data-muromachi="retry"]');await settle();f.advance(300);
 const writes=f.calls.filter(call=>call.method==='POST');assert.equal(writes.length,1);assert.equal(writes[0].data.requestId,'previous-ninja');assert.equal(writes[0].data.expectedRevision,undefined);assert.equal(writes[0].data.deviceId,undefined);assert.equal(f.$('[data-muromachi="retry"]'),null);assert.equal(f.storage.has('sengoku-muromachi-pending-v1:joko'),false);f.dispose();
});

test('the Insei military entry opens its room and relays authority changes and disposal',async()=>{
 const f=await fixture(),calls=[];f.window.SengokuMuromachiMilitary={open:()=>calls.push('open'),refreshAccess:()=>calls.push('access'),dispose:()=>calls.push('dispose')};
 assert.match(f.$('.muromachi-military-entry').textContent,/自分以外の全プレイヤー/);assert.match(f.$('.muromachi-military-entry').textContent,/攻撃・防御/);assert.match(f.$('.muromachi-military-entry').textContent,/現在の官職・位階は保持/);
 f.click('[data-muromachi="military"]');assert.deepEqual(calls,['open']);assert.equal(f.calls.filter(call=>call.method==='POST').length,0,'opening the military room does not appoint anyone');
 f.api.refreshAccess();assert.deepEqual(calls,['open','access']);f.dispose();assert.deepEqual(calls,['open','access','dispose']);
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} mounted Muromachi continuity scenarios passed; no live writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
