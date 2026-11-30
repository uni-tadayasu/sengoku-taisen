/* Production background paint gates and sync transactions; no network or saves. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs'),stable=require('../stable-dom.js');
const source=fs.readFileSync(process.env.GAMEPLAY_REFRESH_TEST_SOURCE||require.resolve('../app.js'),'utf8');
function fn(name){const start=source.indexOf(`  function ${name}(`),end=source.indexOf('\n  }',start);assert(start>=0&&end>start,name);return source.slice(start,end+4);}
const tests=[],test=(name,run)=>tests.push([name,run]);
async function settle(){for(let i=0;i<5;i++)await Promise.resolve();}
function fixture(){
 const {doc,host}=setup();doc.hidden=false;host.id='main';doc.getElementById=id=>doc.querySelector('#'+id);
 const modal=doc.createElement('dialog');modal.id='modal';modal.open=true;const content=doc.createElement('div');content.id='modal-content';modal.appendChild(content);doc.body.appendChild(modal);
 stable.patch(host,'<select id="target"><option value="one">一</option><option value="two">二</option></select><span id="balance">0</span>',{key:'town'});
 stable.patch(content,'<input id="amount" value="150"><span id="clock">0</span>',{key:'building'});
 let sequence=0;const frames=new Map(),counts={main:0,modal:0,controls:0,timers:0,children:0,simulation:0};
 const win={document:doc,SengokuStableDOM:stable,scrollX:0,scrollY:0,requestAnimationFrame:callback=>{const id=++sequence;frames.set(id,callback);return id;},cancelAnimationFrame:id=>frames.delete(id),SengokuSocial:{getUser:()=>({id:'owner'})},scrollTo(){}};
 doc.defaultView=win;const interaction=attach(doc,win);
 const scope={console,Date,Math,Promise,WeakMap,Map,Object,Number,String,document:doc,window:win,performance:{now:()=>1},currentView:'town',roleEpoch:1,startPending:false,saveEnabled:true,worldCatchingUp:false,activeModal:'building',activeModalContext:{id:'farm'},interactionEpoch:0,interactionRestores:new WeakMap(),evaluationOwnerId:'owner',lastRealtime:0,saveCounter:0,
  syncAccess:{linked:true,ready:true,writable:true,rolePending:false,reason:'writer',leaseExpiresAt:new Date(Date.now()+60000).toISOString()},
  game:{state:{walking:{campaignId:'campaign'},resources:{gold:0}}},$:selector=>doc.querySelector(selector),refreshEvaluationUI(){},queueWorldProgress(){},actionPending:false,failRender:false,failSimulation:false};
 scope.state=()=>scope.game.state;
 scope.canMutate=()=>scope.saveEnabled&&!scope.actionPending&&scope.syncAccess.linked&&scope.syncAccess.ready&&scope.syncAccess.writable&&!scope.syncAccess.rolePending&&!scope.syncAccess.banned;
 scope.refreshLiveControls=function({refreshHints=true}={}){
  if(scope.refreshLiveControls.suspended)return;const paint=scope.refreshLiveControls.syncPaint;if(paint){paint.controls=true;paint.hints=paint.hints||refreshHints;return;}
  if(scope.deferGameplayRefresh(doc.body,()=>scope.refreshLiveControls({refreshHints}),{key:scope.refreshLiveControls}))return;
  counts.controls++;counts.children++;const value=String(scope.game.state.resources.gold),node=doc.querySelector('#balance');if(node&&node.textContent!==value)node.textContent=value;
 };
 scope.refreshJobTimers=function(){if(scope.refreshJobTimers.suspended)return;if(scope.deferGameplayRefresh(doc.body,scope.refreshJobTimers,{key:scope.refreshJobTimers}))return;counts.timers++;const node=doc.querySelector('#clock');if(node)node.textContent=String(counts.simulation);};
 scope.render=function(){const paint=scope.refreshLiveControls.syncPaint;if(paint){paint.main=true;return;}counts.main++;if(scope.failRender)throw Error('fixture render failure');stable.patch(host,'<select id="target"><option value="one">一</option><option value="two">二</option></select><span id="balance">'+scope.game.state.resources.gold+'</span>',{key:scope.currentView});scope.refreshLiveControls();scope.refreshJobTimers();};
 scope.refreshActiveModal=function(){const paint=scope.refreshLiveControls.syncPaint;if(paint){paint.modal=true;return;}scope.preserveInteraction(content,()=>{counts.modal++;stable.patch(content,'<input id="amount" value="150"><span id="clock">'+counts.simulation+'</span>',{key:'building'});scope.refreshLiveControls();scope.refreshJobTimers();});};
 scope.processWorldClock=function(){counts.simulation++;scope.game.state.resources.gold++;if(scope.failSimulation)throw Error('fixture clock failure');scope.refreshLiveControls();scope.refreshJobTimers();};
 vm.createContext(scope);vm.runInContext(['interactionLocator','locateInteraction','deferGameplayRefresh','preserveInteraction','setSyncAccess'].map(fn).join('\n'),scope);
 const frame=()=>{const list=[...frames];frames.clear();for(const[,callback]of list)callback();};
 const refresh=({main=true,dialog=true}={})=>{scope.setSyncAccess({reason:'applying',writable:false});assert(scope.refreshLiveControls.syncPaint);if(main)scope.render();if(dialog)scope.refreshActiveModal();scope.setSyncAccess({reason:'writer',writable:true});frame();};
 const select=doc.querySelector('#target');
 const event=(type,node=select,extra={},handler=()=>{})=>interaction.event(type,{target:node,pointerId:1,...extra},handler);
 const begin=()=>{select.focus();event('pointerdown');event('pointerup');};
 return{scope,win,doc,host,content,select,counts,frames,interaction,frame,refresh,begin,event,
  reset(){for(const key of Object.keys(counts))counts[key]=0;},dispose(){interaction.guard.dispose();}};
}

test('unchanged read-only views defer background paints while a native choice is open',async()=>{
 const f=fixture(),c=f.scope;c.syncAccess.writable=false;let paints=0;
 const draw=()=>{if(!c.deferGameplayRefresh(f.host,draw))paints++;};draw();await settle();paints=0;f.begin();
 for(let i=0;i<10;i++)draw();assert.equal(paints,0,'remaining read-only does not repeatedly force paints');f.interaction.advance(500);assert.equal(paints,0);
 f.select.value='two';f.event('change');f.interaction.advance(220);assert.equal(paints,1);assert.equal(f.select.value,'two');assert.equal(f.doc.activeElement,f.select);f.dispose();
});

test('authority loss, operation start and a changed scene still interrupt immediately',async()=>{
 for(const cause of ['lease','operation','storage','role','campaign']){
  const f=fixture(),c=f.scope;let paints=0,nested=0;
  const draw=()=>{if(c.deferGameplayRefresh(f.host,draw))return;paints++;if(!c.deferGameplayRefresh(f.host,()=>{}))nested++;};draw();await settle();paints=nested=0;f.begin();draw();assert.equal(paints,0);
  if(cause==='lease')c.syncAccess.writable=false;else if(cause==='operation')c.actionPending=true;else if(cause==='storage')c.saveEnabled=false;else if(cause==='role')c.roleEpoch++;else c.game.state.walking.campaignId='new-campaign';
  draw();assert.equal(paints,1,cause);assert.equal(nested,1,'nested presentation of the same transition is immediate');await settle();draw();assert.equal(paints,1,'the next background update respects the open choice');
  f.event('change');f.interaction.advance(220);assert.equal(paints,2);f.dispose();
 }
});

test('twenty sync transactions perform one control, timer and child refresh each',async()=>{
 const f=fixture();f.refresh();await settle();f.reset();const amount=f.doc.querySelector('#amount');amount.value='999';amount.focus();f.host.scrollTop=120;
 for(let i=0;i<20;i++){f.refresh();await settle();}
 console.log('MEASURE '+JSON.stringify({transactions:20,...f.counts}));
 assert.deepEqual(f.counts,{main:20,modal:20,controls:20,timers:20,children:20,simulation:20});
 assert.equal(f.doc.querySelector('#amount'),amount);assert.equal(amount.value,'999');assert.equal(f.doc.activeElement,amount);assert.equal(f.host.scrollTop,120);assert.equal(f.doc.querySelector('#balance').textContent,'21');assert.equal(f.scope.game.state.resources.gold,21);f.dispose();
});

test('successive sync results during selection merge into one latest presentation',async()=>{
 const f=fixture();f.refresh();await settle();f.reset();f.begin();f.refresh({dialog:false});await settle();f.refresh({main:false});await settle();
 assert.deepEqual(f.counts,{main:0,modal:0,controls:0,timers:0,children:0,simulation:2},'the model advances while its presentation waits');
 f.select.value='two';f.event('change');f.interaction.advance(220);
 assert.deepEqual(f.counts,{main:1,modal:1,controls:1,timers:1,children:1,simulation:2});assert.equal(f.doc.querySelector('#balance').textContent,'3');assert.equal(f.doc.querySelector('#target'),f.select);assert.equal(f.select.value,'two');assert.equal(f.scope.setSyncAccess.pendingPaint,undefined);f.dispose();
});

test('a queued old scene does not render after navigation',async()=>{
 const f=fixture();f.refresh();await settle();f.reset();f.begin();f.refresh();await settle();f.scope.currentView='map';f.scope.roleEpoch++;f.event('change');f.interaction.advance(300);
 assert.equal(f.counts.main,0);assert.equal(f.counts.modal,0);assert.equal(f.counts.simulation,1);f.refresh();assert.equal(f.counts.main,1);assert.equal(f.counts.modal,1);f.dispose();
});

test('render and clock failures release the paint and restore suspension flags',async()=>{
 for(const kind of ['failRender','failSimulation']){
  const f=fixture();f.scope[kind]=true;assert.throws(()=>f.refresh(),/fixture (render|clock) failure/);
  assert.equal(f.scope.refreshLiveControls.syncPaint,undefined);assert.equal(f.scope.setSyncAccess.pendingPaint,undefined);assert.equal(f.scope.refreshLiveControls.suspended,undefined);assert.equal(f.scope.refreshJobTimers.suspended,undefined);assert.equal(f.scope.deferGameplayRefresh.inBatch,undefined);assert.equal(f.frames.size,0);
  f.scope[kind]=false;await settle();f.refresh();assert.equal(f.counts.main,2);f.dispose();
 }
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} gameplay paint batching groups passed; no network or durable writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
