/* Mounted shogunate views use production reconciliation and gesture handling.
 * Every account, timer and response is local; no live API or player is used. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs');
const source=kind=>fs.readFileSync(process.env[kind==='records'?'SHOGUNATE_TEST_SOURCE':'GOVERNANCE_TEST_SOURCE']||path.join(__dirname,kind==='records'?'../shogunate.js':'../shogunate-governance.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value)),same=(actual,expected,message)=>assert(actual===expected,message||'the mounted node must be retained');
const NOW=Date.parse('2026-11-28T04:00:00Z'),WINDOW_MS=72*60*60*1000,RIGHT='sg_'+'a'.repeat(32),APPROVAL='sg_'+'b'.repeat(32);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{resolve,promise};},tests=[],test=(name,run)=>tests.push([name,run]);
async function settle(){for(let i=0;i<30;i++)await Promise.resolve();}
const right=(id=RIGHT)=>({id,sourceType:'event',sourceId:'fixture-event',title:'天下統一の功績',earnedAt:NOW-1000,openedAt:null,governmentName:null,rank:null,approvalStatus:'available'});
function recordsView(approvals){
 return{rights:[right()],current:null,campaign:{owned:1,target:127,achieved:false,cycle:0},serverNow:NOW,approvalWindowMs:WINDOW_MS,canApprove:true,
  approvals:approvals?[{...right(APPROVAL),approvalStatus:'pending',governmentName:'申請幕府',requestedAt:NOW,deadlineAt:NOW+WINDOW_MS,applicant:{id:'applicant',name:'申請領主'}}]:[],
  aiEmperor:{kind:'provisional-emperor',name:'AI天皇',active:false,policy:'資格の確認',reviewDelayMs:60000,pendingCount:0,nextReviewAt:null,decisions:[{rightId:APPROVAL,governmentName:'記録幕府',applicant:{id:'applicant',name:'記録領主'},status:'approved',reasonCode:'QUALIFIED_SHOGUNATE_RIGHT',reason:'資格を確認しました。',decidedAt:NOW-1000}]}};
}
function governanceView(reset){
 return{version:1,available:true,reason:null,government:{id:RIGHT,name:'試験幕府',rank:'征夷大将軍',openedAt:NOW-1000},serverNow:NOW,calendar:{day:'2026-11-28',nextResetAt:reset,resetHour:5,timeZone:'Asia/Tokyo'},revision:0,policyId:'balanced',policyChangedToday:false,
  resources:{gold:50000,rice:50000,wood:50000,stone:50000,magatama:500},renown:{points:0,level:1,name:'開府',levelStart:0,nextLevelAt:100,totalLevels:5},dailyReward:{gold:600,magatama:20},
  policies:[{id:'balanced',name:'均衡政策',description:'政務の褒賞を配分します。',selected:true,canSelect:false,reward:{gold:600}}],projects:[],milestones:[],history:[],
  duties:[{id:'audience',name:'日次政務',description:'本日の政務を行います。',cost:{},reward:{gold:600},renownReward:10,claimed:false,canComplete:true}]};
}
async function fixture(kind,{approvals=false,reset=NOW+86400000}={}){
 const {doc}=setup(),$=selector=>doc.querySelector(selector),calls=[],patches=[],removed=[],attributes=[],storage=new Map(),intervals=new Map(),receipts=new Map();
 let elapsed=0,serial=0,readHook=null,ctx={playerId:'ruler',user:{id:'ruler',name:'試験領主'},epoch:1,accountEpoch:1,privilegeEpoch:1,writable:true,gameWritable:true,connected:true};
 const view=kind==='records'?recordsView(approvals):governanceView(reset),field=kind==='records'?'shogunate':'governance',prefix=kind==='records'?'shogunate':'gov';
 const response=()=>({ok:true,[field]:{...clone(view),serverNow:NOW+elapsed}});
 const request=async(route,options)=>{
  calls.push({route,...clone(options)});
  if(options.method!=='POST')return readHook?readHook():response();
  const p=options.data;if(receipts.has(p.requestId))return{...response(),receipt:clone(receipts.get(p.requestId)),idempotent:true};
  let receipt;
  if(kind==='records'){
   const item=view.rights.find(r=>r.id===p.rightId);Object.assign(item,{approvalStatus:'pending',governmentName:'試験幕府',requestedAt:NOW+elapsed,deadlineAt:NOW+elapsed+WINDOW_MS});
   receipt={rightId:item.id,title:item.title,governmentName:item.governmentName,status:'pending',requestedAt:item.requestedAt,deadlineAt:item.deadlineAt};
  }else{
   const item=view.duties.find(r=>r.id===p.targetId);Object.assign(item,{claimed:true,canComplete:false});view.revision++;
   receipt={id:p.requestId,kind:p.kind,targetId:p.targetId,name:item.name,at:NOW+elapsed,day:p.day,cost:{},reward:{gold:600},renownGained:10,governmentId:view.government.id,ownerId:ctx.playerId,actorId:ctx.playerId,actorName:ctx.user.name,house:null,membershipTerm:null};view.history.unshift(clone(receipt));
  }
  receipts.set(p.requestId,clone(receipt));return{...response(),receipt,idempotent:false};
 };
 const window={document:doc,performance:{now:()=>elapsed},crypto:{randomUUID:()=>`fixture-request-${++serial}`},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  setInterval:fn=>{intervals.set(++serial,fn);return serial;},clearInterval:id=>intervals.delete(id),SengokuCloudSync:{flush:async()=>({ok:true})},
  SengokuStableDOM:{patch(host,html,options){const result=stable.patch(host,html,options);patches.push(result);return result;}},
  SengokuSocial:{getExpansionContext:()=>ctx,expansionRequest:request},SengokuBridge:{getExpansionAccess:()=>ctx,requestExpansion:request}};
 doc.defaultView=window;const interaction=attach(doc,window);vm.runInNewContext(source(kind),{window,document:doc,console},{filename:kind==='records'?'shogunate.js':'shogunate-governance.js'});
 const api=window[kind==='records'?'SengokuShogunate':'SengokuShogunateGovernance'];assert(await api.open());
 const body=$('.'+prefix+'-content'),event=(type,node,properties={})=>interaction.event(type,{target:node,...properties},e=>node.dispatchEvent(e));
 doc.onRemove=node=>{if(body.contains(node))removed.push(node);};doc.onAttributeChange=change=>{if(body.contains(change.node))attributes.push(change);};
 function advance(ms){elapsed+=ms;interaction.advance(ms);for(const tick of intervals.values())tick();}
 const action=kind==='records'?'[data-shogunate="prepare"]':'[data-gov="prepare"]';
 return{kind,doc,$,api,view,calls,patches,removed,attributes,body,interaction,action,response,advance,
  get context(){return ctx;},set context(value){ctx=value;},set readHook(fn){readHook=fn;},
  click:actionName=>event('click',$(`[data-${prefix}="${actionName}"]`)),event,
  hold(node=$(action)){node.focus();event('pointerdown',node,{pointerId:1});return node;},
  release(node){event('pointerup',node,{pointerId:1});advance(300);},
  background(){if(kind==='records'){advance(30000);return settle();}return api.refresh({background:true});},
  resetMetrics(){patches.length=removed.length=attributes.length=0;},
  dispose(){api.close();interaction.guard.dispose();}};
}

test('ten unchanged record polls make no DOM changes and preserve focus, scroll and expanded history',async()=>{
 const f=await fixture('records'),button=f.$(f.action),details=f.$('details');details.open=true;f.body.scrollTop=340;button.focus();f.resetMetrics();
 for(let i=0;i<10;i++){f.advance(30000);assert.equal(f.api.getState().busy,false);await settle();}
 assert.equal(f.calls.length,11);assert.equal(f.patches.length,0);assert.equal(f.removed.length,0);assert.equal(f.attributes.length,0);same(f.$(f.action),button);same(f.$('details'),details);assert.equal(details.open,true);same(f.doc.activeElement,button);assert.equal(f.body.scrollTop,340);
 console.log('METRIC records: 10 background polls; 0 patch calls, 0 removed nodes, 0 changed attributes.');f.dispose();
});

test('unchanged minute labels retain their text nodes between second ticks',async()=>{
 const f=await fixture('records',{approvals:true});f.advance(1000);const span=f.$('[data-shogunate-deadline]'),text=span.firstChild;f.resetMetrics();
 for(let i=0;i<15;i++)f.advance(1000);
 same(span.firstChild,text,'a second tick must not replace an unchanged minute label');assert.equal(f.removed.length,0);assert.equal(f.patches.length,0);f.dispose();
});

test('quiet governance reads preserve expanded resources and apply one changed amount without replacing controls',async()=>{
 const f=await fixture('governance'),button=f.$(f.action),details=f.$('details');details.open=true;f.body.scrollTop=260;button.focus();f.resetMetrics();
 for(let i=0;i<10;i++)assert(await f.background());
 assert.equal(f.calls.length,11);assert.equal(f.patches.length,0);assert.equal(f.removed.length,0);assert.equal(f.attributes.length,0);
 f.view.resources.gold=49999;assert(await f.background());assert.equal(f.patches.length,1);assert.equal(f.patches[0].replaced,false);assert.equal(f.patches[0].text,1);assert.equal(f.removed.length,0);same(f.$(f.action),button);same(f.$('details'),details);assert.equal(details.open,true);same(f.doc.activeElement,button);assert.equal(f.body.scrollTop,260);assert.match(details.textContent,/49,999/);
 console.log('METRIC governance: 10 unchanged reads; 0 patches. One resource update; 1 text patch, 0 replaced controls.');f.dispose();
});

for(const kind of ['records','governance']){
 test(kind+': a completed background read waits for the gesture and a direct selection uses the latest state',async()=>{
  const f=await fixture(kind),late=deferred(),button=f.hold();f.readHook=()=>late.promise;f.resetMetrics();const reading=f.background();await settle();
  if(kind==='records')f.view.rights[0].title='更新された功績';else f.view.duties[0].name='更新された政務';
  late.resolve(f.response());await reading;await settle();assert.equal(f.patches.length,0);assert.doesNotMatch(f.body.textContent,/更新された/);same(f.$(f.action),button);assert.equal(button.disabled,false);
  f.click('prepare');assert.equal(f.api.getState().hasConfirmation,true);assert.match(f.$('.'+(kind==='records'?'shogunate':'gov')+'-confirm').textContent,/更新された/);f.release(button);
  assert.equal(f.api.getState().hasConfirmation,true);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);same(f.$(f.action),button);f.dispose();
 });

 test(kind+': manual refresh joins an in-flight poll without sending a second read',async()=>{
  const f=await fixture(kind),late=deferred();f.readHook=()=>late.promise;const reading=f.background();await settle();assert.equal(f.calls.length,2);assert.equal(f.api.getState().busy,false);
  f.click('reload');assert.equal(f.api.getState().busy,true);f.click('reload');await settle();assert.equal(f.calls.length,2);
  late.resolve(f.response());await reading;await settle();f.advance(300);assert.equal(f.api.getState().busy,false);assert.equal(f.calls.length,2);f.dispose();
 });

 test(kind+': an older poll cannot overwrite an action accepted while it was in flight',async()=>{
  const f=await fixture(kind),late=deferred(),stale=f.response();f.readHook=()=>late.promise;const reading=f.background();await settle();
  f.click('prepare');const confirm=f.$('[data-'+(kind==='records'?'shogunate':'gov')+'="confirm"]');f.event('click',confirm);f.event('click',confirm);await settle();f.advance(300);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);assert.equal(f.api.getState().hasPending,false);
  late.resolve(stale);await reading;await settle();f.advance(300);
  if(kind==='records'){assert.equal(f.$(f.action),null);assert.match(f.$('.shogunate-right-status').textContent,/承認待ち/);}
  else{assert.equal(f.api.getState().data.revision,1);assert.equal(f.api.getState().data.duties[0].claimed,true);assert.equal(f.$(f.action).disabled,true);}
  assert.equal(f.api.getState().busy,false);assert(f.api.getState().message);f.dispose();
 });

 test(kind+': a failed poll keeps the mounted data and displays the error until a successful refresh',async()=>{
  const f=await fixture(kind),button=f.$(f.action);f.readHook=()=>Promise.reject(Error('接続を再確認してください。'));await f.background();await settle();
  assert.match(f.api.getState().error,/接続を再確認/);assert.match(f.body.textContent,/接続を再確認/);assert.equal(f.api.getState().busy,false);same(f.$(f.action),button);
  f.readHook=null;await f.background();await settle();assert.equal(f.api.getState().error,'');same(f.$(f.action),button);f.dispose();
 });

 test(kind+': closing cancels a queued paint and account revocation closes immediately during a gesture',async()=>{
  const f=await fixture(kind),late=deferred(),button=f.hold(),old=f.$('dialog');f.readHook=()=>late.promise;const reading=f.background();await settle();
  if(kind==='records')f.view.rights[0].title='遅れて届いた功績';else f.view.duties[0].name='遅れて届いた政務';
  late.resolve(f.response());await reading;await settle();f.resetMetrics();f.api.close();f.release(button);assert.equal(f.$('dialog'),null);assert.equal(f.patches.length,0);
  f.readHook=null;assert(await f.api.open());assert(f.$('dialog')!==old);const next=f.hold();f.context={...f.context,accountEpoch:2,pending:true};f.api.refreshAccess();assert.equal(f.$('dialog'),null);assert.equal(next.isConnected,false);f.release(next);assert.equal(f.$('dialog'),null);f.dispose();
 });
}

test('approval authority loss removes approval controls immediately while a gesture is active',async()=>{
 const f=await fixture('records',{approvals:true}),late=deferred(),button=f.hold(f.$('[data-shogunate="prepare-approval"]'));f.readHook=()=>late.promise;const reading=f.background();await settle();
 f.view.canApprove=false;f.view.approvals=[];late.resolve(f.response());await reading;await settle();assert.equal(f.$('[data-shogunate="prepare-approval"]'),null);assert.equal(button.isConnected,false);f.release(button);f.dispose();
});

test('governance writability and daily expiry disable actions immediately without loading flicker or duplicate polls',async()=>{
 const f=await fixture('governance',{reset:NOW+1000}),button=f.hold(),details=f.$('details');details.open=true;
 f.context={...f.context,writable:false};f.api.refreshAccess();assert.equal(button.disabled,true);same(f.$(f.action),button);assert(f.$('.gov-readonly'));assert.equal(details.open,true);
 f.context={...f.context,writable:true};f.api.refreshAccess();f.release(button);assert.equal(button.disabled,false);f.click('prepare');const late=deferred();f.readHook=()=>late.promise;f.hold(button);
 f.advance(1001);await settle();assert.equal(button.disabled,true);same(f.$(f.action),button);assert.equal(f.api.getState().hasConfirmation,false);assert.equal(f.$('.gov-confirm'),null);assert.equal(f.api.getState().busy,false);assert.equal(f.$('[data-gov="reload"]').disabled,false);assert.equal(f.calls.length,2);
 for(let i=0;i<29;i++){f.advance(1000);await settle();}assert.equal(f.calls.length,2);
 late.resolve(f.response());await settle();f.readHook=null;f.advance(1000);await settle();assert.equal(f.calls.length,3);assert.equal(f.calls.filter(c=>c.method==='POST').length,0);f.release(button);f.dispose();
});

test('a changed gosanke appointment cancels the old review immediately during a held gesture',async()=>{
 const f=await fixture('governance');Object.assign(f.view,{role:'gosanke',house:'owari',membershipTerm:'first-appointment'});f.view.government.ownerId='shogun-owner';
 Object.assign(f.view.duties[0],{id:'relief',name:'領民救済',cost:{rice:2000},reward:{}});assert(await f.background());f.click('prepare');assert(f.api.getState().hasConfirmation);
 const button=f.hold(),late=deferred();f.readHook=()=>late.promise;const reading=f.background();await settle();f.view.membershipTerm='new-appointment';late.resolve(f.response());await reading;await settle();
 assert.equal(f.api.getState().hasConfirmation,false);assert.equal(f.$('.gov-confirm'),null);assert.equal(f.api.getState().data.membershipTerm,'new-appointment');assert.equal(f.calls.filter(c=>c.method==='POST').length,0);
 f.release(button);f.dispose();
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} mounted shogunate scenarios passed; no live writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
