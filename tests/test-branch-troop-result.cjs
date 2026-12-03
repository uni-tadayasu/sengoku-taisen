/* Confirmed troop results bypass gesture-delayed paints without replacing inputs. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js');
const {setup}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs');
const source=fs.readFileSync(process.env.BRANCH_TROOP_RESULT_TEST_SOURCE||require.resolve('../app.js'),'utf8');
function fn(name){
 const match=new RegExp('^  (?:async )?function '+name+'\\(','m').exec(source);assert(match,name);
 const end=source.indexOf('\n  }',match.index);assert(end>match.index,name);return source.slice(match.index,end+4);
}
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function game(){
 const g=new E({seed:29,isAdmin:true});g.state.buildings.keep=10;g.state.command=g.commandMax();g.state.troops=4000;
 g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};g.state.castles.nijo.owner=g.state.clan;
 g.state.branches=['north','south'].map((direction,index)=>({id:'nijo_'+direction,parentCastleId:'nijo',direction,level:4,fallen:false,stationedTroops:index?80:320}));
 assert(B.prepareQuickReinforcement(g,'nijo','nijo_north'));return g;
}
async function fixture({mode='none',view='town'}={}){
 const {doc,host}=setup();doc.hidden=false;host.id='main';doc.getElementById=id=>doc.querySelector('#'+id);
 const modal=doc.createElement('dialog');modal.id='modal';modal.open=true;const content=doc.createElement('div');content.id='modal-content';modal.appendChild(content);doc.body.appendChild(modal);
 const frames=new Map(),requests=[],notices=[],invalidated=[],refreshes=[];let sequence=0;const gate=deferred();
 const win={document:doc,SengokuStableDOM:stable,SengokuBranches:B,SengokuSocial:{getUser:()=>({id:'owner'})},SengokuField:{invalidateTroopState:id=>invalidated.push(id)},scrollX:0,scrollY:0,scrollTo(){},requestAnimationFrame:callback=>{const id=++sequence;frames.set(id,callback);return id;},cancelAnimationFrame:id=>frames.delete(id)};
 doc.defaultView=win;const interaction=attach(doc,win);
 const c={console,Date,Math,Promise,WeakMap,Map,Object,Number,String,document:doc,window:win,performance:{now:()=>1},game:game(),currentView:view,roleEpoch:1,startPending:false,saveEnabled:true,worldCatchingUp:false,activeModal:'branch-reinforcement',activeModalContext:{id:'nijo',scope:'branch-result-scope'},branchBookingPending:false,interactionEpoch:0,interactionRestores:new WeakMap(),evaluationOwnerId:'owner',lastRealtime:0,saveCounter:0,
  syncAccess:{linked:true,ready:true,writable:true,rolePending:false,reason:'writer',leaseExpiresAt:new Date(Date.now()+60000).toISOString()},
  $:selector=>doc.querySelector(selector),num:value=>Number(value).toLocaleString('ja-JP'),patchHTML:(node,html,options)=>stable.patch(node,html,options),armyPlanScope:()=> 'branch-result-scope',syncMessage:()=>'',refreshEvaluationUI(){},queueWorldProgress(){},processWorldClock(){},failRender:false,
  fieldController:{refresh:options=>{refreshes.push(options);return Promise.resolve();}},toast:(message,error=false)=>notices.push({message,error})};
 c.state=()=>c.game.state;c.canMutate=()=>c.syncAccess.ready&&c.syncAccess.writable&&!c.syncAccess.rolePending;c.requireWritable=c.canMutate;
 c.refreshJobTimers=function(){};
 c.refreshLiveControls=function(){
  if(c.refreshLiveControls.suspended)return;const paint=c.refreshLiveControls.syncPaint;if(paint){paint.controls=true;return;}
  if(c.deferGameplayRefresh(doc.body,c.refreshLiveControls,{key:c.refreshLiveControls}))return;
  c.refreshBranchDeploymentPanels();
 };
 const mainHTML=()=>B.renderReinforcementEntry(c.game,{writable:true,surface:'town'})+c.game.state.branches.map(branch=>'<strong data-branch-stationed="'+branch.id+'">'+c.num(branch.stationedTroops)+'<small>人</small></strong>').join('');
 c.render=function(){
  const paint=c.refreshLiveControls.syncPaint;if(paint){paint.main=true;return;}
  if(c.deferGameplayRefresh(host,()=>c.preserveInteraction(host,c.render)))return;
  if(c.failRender)throw Error('fixture render failed');stable.patch(host,mainHTML(),{key:'town'});
 };
 vm.createContext(c);vm.runInContext(['interactionLocator','locateInteraction','deferGameplayRefresh','preserveInteraction','setSyncAccess','branchDeploymentHelpers','refreshBranchDeploymentPanels','refreshActiveModal','refreshBranchTroopResult','submitBranchTroops','updateBranchTroopDraft'].map(fn).join('\n'),c);
 stable.patch(host,mainHTML(),{key:'town'});stable.patch(content,B.renderQuickReinforcement(c.game,'nijo',c.branchDeploymentHelpers('modal')),{key:'branch-result-modal'});
 const frame=()=>{const work=[...frames.values()];frames.clear();for(const callback of work)callback();};
 c.requestBranches=async(route,{method,data})=>{
  requests.push({route,method,data:{...data}});await gate.promise;
  if(mode!=='none')c.setSyncAccess({reason:'applying',writable:false});
  const previous=c.game,candidate=E.fromSave(previous.exportSave(),undefined,{isAdmin:true}),result=candidate.transferTroops(data.from,data.to,data.troops);assert(result.ok,result.message);
  B.transferSelection(previous,candidate);c.game=candidate;
  if(mode!=='none'){
   c.render();c.refreshActiveModal();c.setSyncAccess({reason:'writer',writable:true});
   if(mode==='pending'){frame();assert(c.setSyncAccess.pendingPaint,'the background presentation is held by the gesture');}
   else assert(c.refreshLiveControls.syncPaint,'the synchronous save paint awaits a frame');
  }
  return{ok:true,result};
 };
 c.render();c.refreshActiveModal();c.refreshLiveControls();await settle();
 const event=(type,node,extra={},handler=()=>{})=>interaction.event(type,{target:node,pointerId:1,...extra},handler);
 return{c,doc,host,modal,content,gate,requests,notices,invalidated,refreshes,interaction,event,frame,
  get:selector=>doc.querySelector(selector),dispose:()=>interaction.guard.dispose()};
}
const tests=[],test=(name,run)=>tests.push([name,run]);

test('late send responses show army, stationed soldiers and send limit during open select or active touch in every paint phase',async()=>{
 for(const mode of ['none','active','pending'])for(const gesture of ['select','touch']){
  const f=await fixture({mode}),c=f.c,form=f.get('[data-branch-troop-form]'),select=f.get('[data-branch-troop-field="to"]'),amount=f.get('[data-branch-troop-field="troops"]');
  try{
   const task=c.submitBranchTroops(form);assert.equal(f.requests.length,1);assert.equal(f.requests[0].data.troops,1000);assert.equal(c.branchBookingPending,true);
   amount.value='275';f.event('input',amount,{},()=>c.updateBranchTroopDraft(amount));
   const focused=gesture==='select'?select:amount;focused.focus();amount.setSelectionRange(1,3,'forward');
   f.host.scrollTop=140;f.content.scrollTop=275;f.modal.scrollTop=30;
   f.event('pointerdown',focused,{pointerType:gesture==='touch'?'touch':'mouse'});
   if(gesture==='select')f.event('pointerup',select);
   await settle();assert.equal(c.deferGameplayRefresh(f.content,()=>{}, {key:{}}),true,'the gesture must still hold ordinary background work');
   f.gate.resolve();await task;
   assert.equal(f.get('.branch-reinforcement-heading b').textContent,'3,000',mode+'/'+gesture);
   assert.equal(f.get('.branch-quick-stock strong').textContent,'3,000');
   assert.equal(f.get('[data-branch-stationed="nijo_north"]').textContent,'1,320人');
   assert.equal(f.get('[data-branch-stationed="nijo_south"]').textContent,'80人');
   assert.equal(f.get('.branch-troop-stock b').textContent,'1,320');
   assert.equal(f.get('[data-branch-troop-max]').textContent,'3,000');assert.equal(amount.getAttribute('max'),'3000');
   assert.strictEqual(f.get('[data-branch-troop-field="to"]'),select);assert.strictEqual(f.get('[data-branch-troop-field="troops"]'),amount);
   assert.strictEqual(f.doc.activeElement,focused);assert.equal(select.value,'branch:nijo_north');assert.equal(amount.value,'275');
   assert.equal(amount.selectionStart,1);assert.equal(amount.selectionEnd,3);assert.equal(amount.selectionDirection,'forward');
   assert.equal(f.host.scrollTop,140);assert.equal(f.content.scrollTop,275);assert.equal(f.modal.scrollTop,30);
   assert.equal(f.get('[data-branch-troop-submit]').disabled,false,'the next valid send is enabled with the confirmed counts');
   assert.equal(c.branchBookingPending,false);assert.equal(c.deferGameplayRefresh.inBatch,undefined);assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(c.setSyncAccess.pendingPaint,undefined);
   assert.equal(f.requests.length,1);assert.deepEqual(f.invalidated,['owner']);assert.equal(f.notices.filter(row=>row.error).length,0);
   assert.equal(c.deferGameplayRefresh(f.content,()=>{}, {key:{}}),true,'the command bypass must not disable gesture protection for later background updates');
  }finally{f.dispose();}
 }
});

test('changing the next destination during a send preserves that selection and refreshes the actual receiving branch',async()=>{
 const f=await fixture(),c=f.c,form=f.get('[data-branch-troop-form]'),select=f.get('[data-branch-troop-field="to"]');
 try{
  const task=c.submitBranchTroops(form);select.value='branch:nijo_south';f.event('change',select,{},()=>c.updateBranchTroopDraft(select));
  select.focus();f.event('pointerdown',select);f.event('pointerup',select);f.gate.resolve();await task;
  assert.equal(select.value,'branch:nijo_south');assert.equal(f.get('.branch-troop-stock b').textContent,'80');
  assert.equal(f.get('[data-branch-stationed="nijo_north"]').textContent,'1,320人');assert.equal(f.get('[data-branch-troop-max]').textContent,'3,000');
  assert.equal(c.game.branch('nijo_north').stationedTroops,1320);assert.equal(c.game.branch('nijo_south').stationedTroops,80);assert.equal(f.requests[0].data.to,'branch:nijo_north');
 }finally{f.dispose();}
});

test('stationed counters update independently and the shared field requests one forced refresh',async()=>{
 const f=await fixture({view:'field'}),c=f.c;
 try{
  c.game.state.branches[0].stationedTroops=999;c.refreshBranchDeploymentPanels();assert.equal(f.get('[data-branch-stationed="nijo_north"]').textContent,'999人');
  c.refreshBranchTroopResult();await settle();assert.deepEqual(f.invalidated,['owner']);assert.equal(f.refreshes.length,1);assert.equal(f.refreshes[0].force,true);assert.equal(f.refreshes[0].background,true);
 }finally{f.dispose();}
});

test('failed sends keep existing counts and result-render failures restore the batch and suspension flags',async()=>{
 const failed=await fixture();
 try{
  const task=failed.c.submitBranchTroops(failed.get('[data-branch-troop-form]'));failed.gate.reject(Error('fixture request failed'));await task;
  assert.equal(failed.get('.branch-quick-stock strong').textContent,'4,000');assert.equal(failed.get('[data-branch-stationed="nijo_north"]').textContent,'320人');assert.equal(failed.c.branchBookingPending,false);assert.equal(failed.invalidated.length,0);assert(failed.notices.some(row=>row.error));
 }finally{failed.dispose();}
 for(const priorBatch of [undefined,false,true])for(const mode of ['none','active','pending']){
  const f=await fixture(),c=f.c;
  try{
   if(mode!=='none'){
    c.setSyncAccess({reason:'applying',writable:false});c.render();c.refreshActiveModal();c.setSyncAccess({reason:'writer',writable:true});
    if(mode==='pending'){const select=f.get('[data-branch-troop-field="to"]');select.focus();f.event('pointerdown',select);f.event('pointerup',select);await settle();f.frame();assert(c.setSyncAccess.pendingPaint);}
   }
   c.deferGameplayRefresh.inBatch=priorBatch;c.failRender=true;
   assert.throws(()=>c.refreshBranchTroopResult(),/fixture render failed/);
   assert.strictEqual(c.deferGameplayRefresh.inBatch,priorBatch);assert.equal(c.refreshLiveControls.suspended,undefined);assert.equal(c.refreshJobTimers.suspended,undefined);
   assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(c.setSyncAccess.pendingPaint,undefined);
  }finally{f.dispose();}
 }
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' committed troop result UI groups passed. No live requests or player data.');})().catch(error=>{console.error(error);process.exitCode=1;});
