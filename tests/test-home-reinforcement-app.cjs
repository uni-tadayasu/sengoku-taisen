/* Home reinforcement uses the real app handlers and isolated troop snapshots. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js');
const {setup}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs');
const source=fs.readFileSync(process.env.HOME_REINFORCEMENT_APP_TEST_SOURCE||require.resolve('../app.js'),'utf8');
function fn(name){
 const match=new RegExp('^  (?:async )?function '+name+'\\(','m').exec(source);assert(match,name);
 const end=source.indexOf('\n  }',match.index);assert(end>match.index,name);return source.slice(match.index,end+4);
}
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function game(){
 const g=new E({seed:29});g.state.buildings.keep=10;g.state.command=g.commandMax();g.state.troops=4000;
 g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
 g.state.castles[g.state.home].troops=320;g.state.castles.inuyama.owner=g.state.clan;g.state.castles.inuyama.troops=80;
 g.state.branches=[];return g;
}
async function fixture({mode='none',open=true}={}){
 const {doc,host}=setup();doc.hidden=false;host.id='main';doc.getElementById=id=>doc.querySelector('#'+id);
 const dialog=doc.createElement('dialog');dialog.id='modal';const content=doc.createElement('div');content.id='modal-content';dialog.appendChild(content);doc.body.appendChild(dialog);
 const frames=new Map(),requests=[],notices=[],invalidated=[],openings=[];let sequence=0;const gate=deferred();
 const win={document:doc,SengokuStableDOM:stable,SengokuBranches:B,SengokuSocial:{getUser:()=>({id:'owner'})},SengokuField:{invalidateTroopState:id=>invalidated.push(id)},scrollX:0,scrollY:0,scrollTo(){},requestAnimationFrame:callback=>{const id=++sequence;frames.set(id,callback);return id;},cancelAnimationFrame:id=>frames.delete(id)};
 doc.defaultView=win;const interaction=attach(doc,win);
 const c={console,Date,Math,Promise,WeakMap,Map,Object,Number,String,document:doc,window:win,performance:{now:()=>1},game:game(),currentView:'town',roleEpoch:1,startPending:false,saveEnabled:true,worldCatchingUp:false,activeModal:'',activeModalContext:null,branchBookingPending:false,interactionEpoch:0,interactionRestores:new WeakMap(),evaluationOwnerId:'owner',lastRealtime:0,saveCounter:0,scopeTag:'home-send-owner-campaign',
  syncAccess:{linked:true,ready:true,writable:true,rolePending:false,reason:'writer',leaseExpiresAt:new Date(Date.now()+60000).toISOString()},
  $:selector=>doc.querySelector(selector),num:value=>Number(value).toLocaleString('ja-JP'),patchHTML:(node,html,options)=>stable.patch(node,html,options),syncMessage:()=>'',refreshEvaluationUI(){},queueWorldProgress(){},processWorldClock(){},
  toast:(message,error=false)=>notices.push({message,error})};
 c.state=()=>c.game.state;c.armyPlanScope=()=>c.scopeTag+':'+c.state().home;c.canMutate=()=>c.syncAccess.ready&&c.syncAccess.writable&&!c.syncAccess.rolePending;c.requireWritable=c.canMutate;
 c.closeModal=()=>{dialog.close();c.activeModal='';c.activeModalContext=null;};
 c.modal=(title,subtitle,body,footer,kind,context)=>{openings.push({title,subtitle,kind,context});c.activeModal=kind;c.activeModalContext=context;stable.patch(content,body,{key:kind});dialog.showModal();c.refreshLiveControls();};
 c.refreshJobTimers=function(){};
 c.refreshLiveControls=function(){
  if(c.refreshLiveControls.suspended)return;const paint=c.refreshLiveControls.syncPaint;if(paint){paint.controls=true;return;}
  if(c.deferGameplayRefresh(doc.body,c.refreshLiveControls,{key:c.refreshLiveControls}))return;
  c.refreshBranchDeploymentPanels();
 };
 const mainHTML=()=>B.renderHomeReinforcementEntry(c.game,c.branchDeploymentHelpers('town'));
 c.render=function(){
  const paint=c.refreshLiveControls.syncPaint;if(paint){paint.main=true;return;}
  if(c.deferGameplayRefresh(host,()=>c.preserveInteraction(host,c.render)))return;
  stable.patch(host,mainHTML(),{key:'town'});
 };
 vm.createContext(c);vm.runInContext(['interactionLocator','locateInteraction','deferGameplayRefresh','preserveInteraction','setSyncAccess','branchDeploymentHelpers','openHomeReinforcement','refreshBranchDeploymentPanels','refreshActiveModal','refreshBranchTroopResult','submitBranchTroops','updateBranchTroopDraft'].map(fn).join('\n'),c);
 const frame=()=>{const work=[...frames.values()];frames.clear();for(const callback of work)callback();};
 c.requestBranches=async(route,{method,data})=>{
  requests.push({route,method,data:{...data}});await gate.promise;
  if(mode!=='none')c.setSyncAccess({reason:'applying',writable:false});
  const previous=c.game,candidate=E.fromSave(previous.exportSave()),result=candidate.transferTroops(data.from,data.to,data.troops);assert(result.ok,result.message);
  B.transferSelection(previous,candidate);c.game=candidate;
  if(mode!=='none'){
   c.render();c.refreshActiveModal();c.setSyncAccess({reason:'writer',writable:true});
   if(mode==='pending'){frame();assert(c.setSyncAccess.pendingPaint,'an active gesture holds the background save paint');}
   else assert(c.refreshLiveControls.syncPaint,'the synchronous save paint awaits a frame');
  }
  return{ok:true,result};
 };
 c.render();if(open)c.openHomeReinforcement();c.refreshLiveControls();await settle();
 const event=(type,node,extra={},handler=()=>{})=>interaction.event(type,{target:node,pointerId:1,...extra},handler);
 return{c,doc,host,dialog,content,gate,requests,notices,invalidated,openings,event,frame,
  get:selector=>doc.querySelector(selector),dispose:()=>interaction.guard.dispose()};
}
const numberIn=node=>{assert(node,'expected a visible troop counter');return Number(node.textContent.replace(/[^0-9]/g,''));};
const tests=[],test=(name,run)=>tests.push([name,run]);

test('a normal castle with no branches opens its canonical home route and a double submit sends only once',async()=>{
 const f=await fixture(),c=f.c,home=c.state().home,form=f.get('[data-branch-troop-form]'),before={command:c.state().command,resources:JSON.stringify(c.state().resources)};
 try{
  assert.equal(c.game.castle(home).majorCity,false);assert.equal(c.state().branches.length,0);
  assert.equal(c.activeModal,'home-reinforcement');assert.equal(c.activeModalContext.id,home);assert.equal(c.activeModalContext.scope,c.armyPlanScope());
  assert.equal(f.openings.length,1);assert.match(f.openings[0].title,/本拠へ兵を送る/);
  assert.equal(f.get('[data-branch-troop-mode="home"]').dataset.branchTroopPanel,home);
  for(const [side,value]of [['from','army'],['to','castle:'+home]]){const input=form.querySelector('[data-branch-troop-field="'+side+'"]');assert.equal(input.getAttribute('type'),'hidden');assert.equal(input.value,value);}
  const task=c.submitBranchTroops(form);await c.submitBranchTroops(form);assert.equal(f.requests.length,1);assert.equal(c.branchBookingPending,true);
  assert.deepEqual(f.requests[0],{route:'/branches/transfer-troops',method:'POST',data:{from:'army',to:'castle:'+home,troops:1000}});
  f.gate.resolve();await task;
  assert.equal(c.state().troops,3000);assert.equal(c.game.castle(home).troops,1320);assert.equal(c.game.castle('inuyama').troops,80);
  assert.equal(c.state().command,before.command-1);assert.equal(JSON.stringify(c.state().resources),before.resources);
  assert.equal(c.branchBookingPending,false);assert.deepEqual(f.invalidated,['owner']);assert.equal(f.notices.filter(row=>row.error).length,0);
 }finally{f.dispose();}
});

test('confirmed home and army counts repaint during active input without losing the next typed amount',async()=>{
 for(const mode of ['none','active','pending']){
  const f=await fixture({mode}),c=f.c,home=c.state().home,form=f.get('[data-branch-troop-form]'),amount=f.get('[data-branch-troop-field="troops"]');
  try{
   const task=c.submitBranchTroops(form);amount.value='275';f.event('input',amount,{},()=>c.updateBranchTroopDraft(amount));
   amount.focus();amount.setSelectionRange(1,3,'forward');f.host.scrollTop=140;f.content.scrollTop=275;f.dialog.scrollTop=30;
   f.event('pointerdown',amount,{pointerType:'touch'});await settle();
   assert.equal(c.deferGameplayRefresh(f.content,()=>{},{key:{}}),true,'the gesture holds ordinary background rendering');
   f.gate.resolve();await task;
   assert.equal(numberIn(f.host.querySelector('[data-home-army]')),3000,mode+' entry army');
   assert.equal(numberIn(f.host.querySelector('[data-castle-stationed="'+home+'"]')),1320,mode+' entry home');
   assert.equal(numberIn(f.content.querySelector('[data-home-army]')),3000,mode+' dialog army');
   assert.equal(numberIn(f.content.querySelector('[data-castle-stationed="'+home+'"]')),1320,mode+' dialog home');
   assert.equal(numberIn(f.get('[data-branch-troop-max]')),3000);assert.equal(amount.getAttribute('max'),'3000');
   assert.strictEqual(f.get('[data-branch-troop-field="troops"]'),amount);assert.strictEqual(f.doc.activeElement,amount);assert.equal(amount.value,'275');
   assert.equal(amount.selectionStart,1);assert.equal(amount.selectionEnd,3);assert.equal(amount.selectionDirection,'forward');
   assert.equal(f.host.scrollTop,140);assert.equal(f.content.scrollTop,275);assert.equal(f.dialog.scrollTop,30);
   assert.equal(f.get('[data-branch-troop-submit]').disabled,false);assert.equal(c.branchBookingPending,false);
   assert.equal(c.deferGameplayRefresh.inBatch,undefined);assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(c.setSyncAccess.pendingPaint,undefined);
   assert.equal(f.requests.length,1);assert.equal(f.notices.filter(row=>row.error).length,0);
  }finally{f.dispose();}
 }
});

test('a stale home, changed owner scope, closed dialog or altered fixed route cannot send troops',async()=>{
 const changes={
  home:f=>{f.c.state().home='inuyama';},
  scope:f=>{f.c.scopeTag='different-owner-or-campaign';},
  closed:f=>f.c.closeModal(),
  source:f=>{f.get('[data-branch-troop-field="from"]').value='castle:inuyama';},
  destination:f=>{f.get('[data-branch-troop-field="to"]').value='castle:inuyama';},
  formOwner:f=>{f.get('[data-branch-troop-form]').dataset.branchTroopParent='inuyama';}
 };
 for(const[name,change]of Object.entries(changes)){
  const f=await fixture(),form=f.get('[data-branch-troop-form]');
  try{
   change(f);const before=JSON.stringify(f.c.state());await f.c.submitBranchTroops(form);
   assert.equal(f.requests.length,0,name);assert.equal(JSON.stringify(f.c.state()),before,name);assert.equal(f.c.branchBookingPending,false,name);
   assert(f.notices.some(row=>row.error),name+' explains why the old order cannot be sent');
  }finally{f.dispose();}
 }
});

test('home or scope changes close the old dialog instead of silently retargeting its amount',async()=>{
 for(const field of ['home','scope']){
  const f=await fixture();
  try{
   if(field==='home')f.c.state().home='inuyama';else f.c.scopeTag='new-campaign';
   f.c.refreshActiveModal();assert.equal(f.dialog.open,false,field);assert.equal(f.c.activeModal,'',field);assert.equal(f.requests.length,0);
  }finally{f.dispose();}
 }
});

test('a failed transfer leaves home and army counts unchanged and permits a deliberate retry',async()=>{
 const f=await fixture(),c=f.c,home=c.state().home,before=JSON.stringify(c.state());
 try{
  const task=c.submitBranchTroops(f.get('[data-branch-troop-form]'));f.gate.reject(Error('fixture request failed'));await task;
  assert.equal(JSON.stringify(c.state()),before);assert.equal(numberIn(f.content.querySelector('[data-home-army]')),4000);assert.equal(numberIn(f.content.querySelector('[data-castle-stationed="'+home+'"]')),320);
  assert.equal(c.branchBookingPending,false);assert.equal(f.get('[data-branch-troop-submit]').disabled,false);assert.equal(f.invalidated.length,0);assert(f.notices.some(row=>row.error&&/fixture request failed/.test(row.message)));
 }finally{f.dispose();}
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' home reinforcement app groups passed. No live requests or player data.');})().catch(error=>{console.error(error);process.exitCode=1;});
