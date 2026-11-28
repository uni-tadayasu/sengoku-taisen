'use strict';
// Run the shipped sync/clock, modal and control functions against a real Sento
// campaign and mounted DOM. No network or browser startup is involved.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8'),copy=structuredClone;
function fn(name){
 const start=source.indexOf('  function '+name+'(');assert(start>=0,name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
  const text=source.slice(start,end);if(!text.trimEnd().endsWith('}'))continue;
  try{new vm.Script(text);return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 assert.fail('Unclosed function '+name);
}
const functions=['patchHTML','replaceMainContents','render','modal','constructionJobs','currentJob','constructionCount','buildingChain','buildingTailLevel','jobKey','jobDuration','jobClockText','refreshJobTimers','staffConstructionReady','castleLevelLimit','hasResources','costHtml','sharedJobAttribution','buildingQueueHtml','facilityMaintenanceHtml','buildingAvailability','buildingModal','refreshLiveControls','refreshActiveModal','interactionLocator','locateInteraction','preserveInteraction','confirmedWorldClock','clockIsApplied','canMutate','requireWritable','queueWorldProgress','setSyncAccess','processWorldClock','upgradeDurableBuilding','trustedBranchAuthority','trustedMaintenanceAuthority','trustedCourtProtection','trustedSentoAccess','trustedCourtEstateProjection','applyCloudSave'];
function fixture({deputy=false}={}){
 let now=100000;const {doc,host}=setup();doc.hidden=false;doc.getElementById=id=>doc.querySelector('#'+id);host.id='main';
 const dialog=doc.createElement('dialog');dialog.id='modal';dialog.innerHTML='<div id="modal-content"></div>';doc.body.appendChild(dialog);
 const timers=new Map(),frames=new Map(),writes=[],disabledChanges=[],saved=[],stored=new Map();let serial=0,userId='lord-one';
 let shared={ready:true,clock:{id:'shared-sento',elapsedMs:1000,confirmedElapsedMs:1000,revision:0,running:true,speed:1,calendar:{elapsed:1,cycle:1}}};
 const game=new E({officers:[],isSento:true,isDeputy:deputy,seed:18});game._cpuTurn=()=>[];game.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};assert(game.applyWorldClock(shared.clock).ok);
 const projection=(g,asOfElapsedMs)=>({version:1,campaignId:g.state.walking.campaignId,revision:1,proof:'verified-sento-'+asOfElapsedMs,asOfElapsedMs,accessWindows:[{fromElapsedMs:0,toElapsedMs:null}],enhancementWindows:[{fromElapsedMs:0,toElapsedMs:null}],base:{id:'kyoto_gosho',revision:1,createdElapsedMs:0,initial:{castleLevel:12,buildings:Object.fromEntries(D.buildings.map(b=>[b.id,b.core?8:0]))},history:[],jobs:[]}});
 assert(game.setCourtEstateProjection(projection(game,1000)).ok);
 const c={game,data:D,SengokuEngine:E,roster:[],state:()=>c.game.state,document:doc,$:selector=>doc.querySelector(selector),Date:class extends Date{static now(){return now;}},performance:{now:()=>now},console,Promise,JSON,Math,Number,Set,Map,
  syncAccess:{linked:true,ready:true,writable:true,banned:false,rolePending:false,reason:'writer',leaseExpiresAt:new Date(now+30000).toISOString()},roleEpoch:1,evaluationOwnerId:userId,
  currentView:'town',activeModal:'',activeModalContext:null,startPending:false,saveEnabled:true,saveWarning:'',staffBaseId:'kyoto_gosho',staffBaseReady:false,branchBookingPending:false,worldCatchingUp:false,worldSettlementPending:false,fieldActionPending:false,walkingActionPending:false,strategyActionPending:false,worldCatchupTimer:null,maintenanceCatchupPending:false,worldClockStatusKey:'',lastRealtime:0,saveCounter:0,selectedCastle:'',importedGame:null,pendingRoleSave:null,expulsionContext:'',interactionEpoch:0,interactionRestores:new WeakMap(),courtController:null,fieldController:null,roamingController:null,covertController:null,
  saveKey:'save',localStorage:{getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)},mutationActions:new Set(['upgrade','upgrade-castle']),resNames:{gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'},resIcons:{},governorHelp:{},icon:()=>'',esc:value=>String(value??''),num:String,buildingOutput:id=>c.game.buildingSummary(id),
  setTimeout(callback){timers.set(++serial,callback);return serial;},clearTimeout:id=>timers.delete(id),
  nav(){},renderHeader(){},refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshEvaluationUI(){},clearGachaPresentation(){},syncWorldMap(){},syncMusic(){},playNote(){},toast(){},syncMessage:()=>'',canStartNew:()=>false,
  save(){if(!c.canMutate())return false;saved.push(c.game.exportSave());return true;},
  window:{SengokuStableDOM:require('../stable-dom.js'),SengokuSyncNotices:require('../sync-notices.js'),SengokuSocial:{getUser:()=>({id:userId})},SengokuWorldClock:{snapshot:()=>shared},scrollX:0,scrollY:0,scrollTo(){},
   requestAnimationFrame(callback){frames.set(++serial,callback);return serial;},cancelAnimationFrame:id=>frames.delete(id)}
 };
 for(const name of ['Town','Facilities','Map','Field','Roaming','Covert','Court','Officers','Army','Research','Council','Crests'])c['render'+name]=()=>'<button data-action="building" data-id="farm">田畑</button>';
 vm.createContext(c);vm.runInContext(functions.map(fn).join('\n'),c);c.worldClockStatusKey='true:true:1:1:'+JSON.stringify(c.game.getWorldRuleEffects());
 c.render();c.buildingModal('farm');const button=doc.querySelector('[data-action="upgrade"]');assert(button);assert.equal(button.disabled,false);button.focus();
 doc.onAttributeChange=event=>{if(event.node===button&&event.name==='disabled')disabledChanges.push(event.after!==null);};
 const content=doc.querySelector('#modal-content');doc.onRemove=node=>{if(node===button||node.contains(button))writes.push('button removed');};
 return{c,doc,host,dialog,button,content,frames,timers,disabledChanges,writes,saved,projection,
  frame(){const pending=[...frames.entries()];for(const[id,callback]of pending){if(!frames.has(id))continue;frames.delete(id);callback();}},
  tasks(){const pending=[...timers.entries()];for(const[id,callback]of pending){if(!timers.has(id))continue;timers.delete(id);callback();}},
  clock(ms){shared={ready:true,clock:{...shared.clock,elapsedMs:ms,confirmedElapsedMs:ms,calendar:{elapsed:ms/1000%60,cycle:1}}};c.queueWorldProgress();},
  user(value){userId=value;},time(value){now=value;},
  replace(ms=5000,change=null){
   const raw=JSON.parse(c.game.exportSave()),campaignId=raw.state.walking.campaignId;
   change?.(raw.state);
   assert(c.applyCloudSave(raw,{source:'cloud',playerId:userId,isDeputy:deputy,entitlements:{sentoGosho:true},sentoGoshoCampaignId:campaignId,courtEstateCampaignId:campaignId,courtEstateProjection:projection(c.game,ms)}).ok);
   c.game._cpuTurn=()=>[];this.clock(ms);
  }
 };
}
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
test('Sento snapshot application paints the recovered writer once without disabling or replacing its facility button',()=>{
 for(const deputy of [false,true]){
  const f=fixture({deputy}),c=f.c,original=f.button,body=f.content.innerHTML;
  c.setSyncAccess({reason:'applying',writable:false});assert.equal(c.canMutate(),false);assert(c.refreshLiveControls.syncPaint);assert.equal(original.disabled,false);
  const before=copy(c.game.state);assert.equal(c.upgradeDurableBuilding('farm').ok,false);assert.deepEqual(copy(c.game.state),before,'an enabled-looking retained control is not permission to mutate');
  f.replace();assert.equal(c.canMutate(),false);assert.equal(f.content.innerHTML,body,'do not serialize a temporarily disabled modal');
  c.setSyncAccess({reason:'writer',writable:true});assert.equal(c.canMutate(),false,'new court horizon has not been applied yet');assert.equal(original.disabled,false);
  f.frame();assert.equal(c.canMutate(),true);assert.equal(c.game.state.worldClock.elapsedMs,5000);assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.strictEqual(f.doc.querySelector('[data-action="upgrade"]'),original);assert.strictEqual(f.doc.activeElement,original);assert.deepEqual(f.disabledChanges,[]);assert.deepEqual(f.writes,[]);
  const cost=c.game.costs('farm'),resources=copy(c.game.state.resources),command=c.game.state.command,count=f.saved.length;
  assert(c.requireWritable());assert(c.upgradeDurableBuilding('farm').ok);
  for(const key of D.resources)assert.equal(c.game.state.resources[key],resources[key]-(cost[key]||0));assert.equal(c.game.state.command,command-1);assert.equal(c.game.state.sentoDevelopment.jobs.length,1);assert.equal(f.saved.length,count+1);
  f.frame();f.tasks();assert.equal(c.game.state.sentoDevelopment.jobs.length,1,'settling presentation never repeats the order');
 }
});
test('follower, authentication, BAN, expiry and actual error transitions disable immediately during a deferred paint',()=>{
 for(const patch of [{reason:'follower',writable:false},{reason:'auth',ready:false,writable:false,rolePending:true},{reason:'banned',banned:true,writable:false},{reason:'lease-expired',writable:false,leaseExpiresAt:null},{reason:'error',writable:false}]){
  const f=fixture(),c=f.c;c.setSyncAccess({reason:'applying',writable:false});assert(c.refreshLiveControls.syncPaint);
  c.setSyncAccess(patch);assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(c.canMutate(),false);assert.equal(f.button.disabled,true);assert.deepEqual(f.disabledChanges,[true]);
  const before=copy(c.game.state);assert.equal(c.requireWritable(),false);assert.equal(c.upgradeDurableBuilding('farm').ok,false);assert.deepEqual(copy(c.game.state),before);f.frame();assert.equal(f.button.disabled,true);
 }
});
test('a save application that has not finished by the next frame stops retaining interactive controls',()=>{
 const f=fixture(),c=f.c;c.setSyncAccess({reason:'applying',writable:false});f.frame();assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(c.canMutate(),false);assert.equal(f.button.disabled,true);
});
test('an already blocked writer and a follower never enter the temporary writer presentation path',()=>{
 for(const patch of [{reason:'follower',writable:false},{rolePending:true},{leaseExpiresAt:new Date(100001).toISOString()}]){
  const f=fixture(),c=f.c;c.setSyncAccess(patch);c.setSyncAccess({reason:'applying',writable:false});assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(f.button.disabled,true);
 }
});
test('a lease that approaches expiry before the queued frame disables the retained control',()=>{
 const f=fixture(),c=f.c;c.setSyncAccess({reason:'applying',writable:false});f.replace();c.setSyncAccess({reason:'writer',writable:true});
 f.time(129500);assert.equal(c.canMutate(),false);f.frame();assert.equal(c.refreshLiveControls.syncPaint,undefined);assert.equal(f.button.disabled,true);assert.deepEqual(f.disabledChanges,[true]);assert.equal(c.requireWritable(),false);assert.equal(c.game.state.worldClock.elapsedMs,1000,'an expired lease cannot advance the model');
});
test('the settled modal uses actual new resource and construction limits instead of retaining obsolete eligibility',()=>{
 for(const [reason,change]of [['resources',s=>{s.resources.gold=0;}],['slots',s=>{s.sentoDevelopment.jobs=['market','lumber'].map(id=>({kind:'building',id,targetLevel:2,total:1,remaining:1,totalSeconds:60,remainingSeconds:60}));}]]){
  const f=fixture(),c=f.c;c.setSyncAccess({reason:'applying',writable:false});f.replace(1000,change);assert.equal(f.button.disabled,false);
  c.setSyncAccess({reason:'writer',writable:true});f.frame();assert.strictEqual(f.doc.querySelector('[data-action="upgrade"]'),f.button);assert.equal(f.button.disabled,true);assert.equal(f.doc.querySelector('[data-building-availability]').getAttribute('data-building-state'),reason);assert.deepEqual(f.disabledChanges,[true]);
  const before=copy(c.game.state);assert.equal(c.upgradeDurableBuilding('farm').ok,false);assert.deepEqual(copy(c.game.state),before);
 }
});
test('a click racing only the accepted court clock catches up once and creates exactly one paid facility job',()=>{
 const f=fixture(),c=f.c;assert(c.game.setCourtEstateProjection(f.projection(c.game,5000)).ok);f.clock(5000);assert.equal(c.canMutate(),false);assert.equal(f.button.disabled,false);
 assert(c.requireWritable());assert.equal(c.game.state.worldClock.elapsedMs,5000);const cost=c.game.costs('farm'),resources=copy(c.game.state.resources),command=c.game.state.command;
 assert(c.upgradeDurableBuilding('farm').ok);f.tasks();f.frame();assert.equal(c.game.state.sentoDevelopment.jobs.length,1);assert.equal(c.game.state.command,command-1);for(const key of D.resources)assert.equal(c.game.state.resources[key],resources[key]-(cost[key]||0));
});
console.log(checks+' Sento sync presentation groups passed. No external requests.');
