'use strict';
const assert=require('node:assert/strict');
const {create}=require('../interaction-guard.js');
const stable=require('../stable-dom.js');
const {setup}=require('./helpers/dom-model.cjs');
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
function target(){
 const listeners=new Map();
 return {listeners,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
  dispatch(type,properties={},handler=()=>{}){const event={type,target:this,eventPhase:1,isTrusted:true,...properties};for(const listener of listeners.get(type)||[])listener(event);event.eventPhase=3;handler(event);event.eventPhase=0;return event;}
 };
}
function fixture({pointer=true}={}){
 let time=0,sequence=0;const timers=new Map(),errors=[],doc=target(),view=target();
 view.PointerEvent=pointer?function PointerEvent(){}:undefined;doc.defaultView=view;doc.hidden=false;
 const later=(fn,delay)=>{const id=++sequence;timers.set(id,{fn,at:time+delay});return id;};
 const guard=create(doc,{now:()=>time,setTimeout:later,clearTimeout:id=>timers.delete(id),reportError:error=>errors.push(error)});
 function advance(ms){
  const end=time+ms;let passes=0;
  while(true){const due=[...timers].filter(([,value])=>value.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;
   assert(++passes<100,'the guard must not poll while a gesture is held');time=due[1].at;timers.delete(due[0]);due[1].fn();
  }time=end;
 }
 const render=(key,draw,settings)=>{if(!guard.defer(key,draw,settings))draw();};
 return{doc,view,guard,timers,errors,advance,render,now:()=>time};
}
test('a held pointer retains its actual button until the browser dispatches click',()=>{
 const f=fixture(),{doc,host}=setup();stable.patch(host,'<button data-action="upgrade" data-id="farm">普請</button>');const button=host.firstElementChild;
 const draw=()=>stable.patch(host,'<button data-action="complete" data-id="farm">完成</button>');let clicks=0;
 f.doc.dispatch('pointerdown',{pointerId:1,target:button});f.advance(0);f.render(host,draw);f.advance(5000);
 assert.strictEqual(host.firstElementChild,button);assert.equal(f.timers.size,0,'no timer loops while the pointer is held');
 f.doc.dispatch('pointerup',{pointerId:1,target:button});f.advance(40);assert.strictEqual(host.firstElementChild,button);
 f.doc.dispatch('click',{target:button},()=>{assert(button.isConnected);clicks++;f.render(host,draw);});
 assert.equal(clicks,1);assert.notStrictEqual(host.firstElementChild,button);assert.equal(button.isConnected,false);
 f.advance(1000);assert.equal(clicks,1);assert.equal(host.firstElementChild.dataset.action,'complete');
});
test('background updates coalesce to the latest callback for each surface',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);
 f.render('main',()=>calls.push('old'));f.render('main',()=>calls.push('latest'));f.render('modal',()=>calls.push('modal'));
 f.doc.dispatch('pointerup',{pointerId:1});f.advance(219);assert.deepEqual(calls,[]);f.advance(1);assert.deepEqual(calls,['latest','modal']);
});
test('a direct action replaces a pending callback without bypassing a later background task',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('wheel');f.render('main',()=>calls.push('stale'));
 f.doc.dispatch('click',{},()=>{f.render('main',()=>calls.push('action'));});
 f.render('main',()=>calls.push('background'));assert.deepEqual(calls,['action']);f.advance(220);assert.deepEqual(calls,['action','background']);
});
test('scroll and wheel activity keep the reading position intact until scrolling stops',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('wheel');f.render('main',()=>calls.push('paint'));
 f.advance(100);f.doc.dispatch('scroll');f.advance(100);f.doc.dispatch('scroll');f.advance(219);assert.deepEqual(calls,[]);
 f.advance(1);assert.deepEqual(calls,['paint']);
});
test('keyboard activation waits through keyup and the following click but direct handlers stay immediate',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('keydown',{key:' ',code:'Space'},()=>f.render('draft',()=>calls.push('keydown')));
 f.advance(0);f.render('main',()=>calls.push('background'));f.advance(1000);assert.deepEqual(calls,['keydown']);
 f.doc.dispatch('keyup',{key:' ',code:'Space'});f.doc.dispatch('click',{},()=>f.render('main',()=>calls.push('click')));f.advance(500);
 assert.deepEqual(calls,['keydown','click']);
});
test('typing pauses automatic updates for a quiet interval without blocking on focus alone',()=>{
 const f=fixture(),input={localName:'input'},calls=[];f.doc.activeElement=input;
 f.render('main',()=>calls.push('focused'));f.doc.dispatch('input',{target:input},()=>f.render('preview',()=>calls.push('preview')));
 f.render('main',()=>calls.push('background'));f.advance(100);f.doc.dispatch('keydown',{key:'a',code:'KeyA',target:input});f.advance(219);
 assert.deepEqual(calls,['focused','preview']);f.advance(1);assert.deepEqual(calls,['focused','preview','background']);
});
test('IME composition holds structural updates until the committed text has settled',()=>{
 const f=fixture(),input={},calls=[];f.doc.dispatch('compositionstart',{target:input});f.advance(0);f.render('main',()=>calls.push('paint'));
 f.advance(5000);assert.deepEqual(calls,[]);assert.equal(f.timers.size,0);
 f.doc.dispatch('input',{target:input,isComposing:true},()=>f.render('preview',()=>calls.push('draft')));f.doc.dispatch('compositionend',{target:input});f.advance(219);
 assert.deepEqual(calls,['draft']);f.advance(1);assert.deepEqual(calls,['draft','paint']);
});
test('native selects survive their popup and release on change, focusout, or bounded idle',()=>{
 for(const release of ['change','focusout','idle']){
  const f=fixture(),select={localName:'select',isConnected:true},calls=[];
  f.doc.dispatch('pointerdown',{pointerId:1,target:select});f.doc.dispatch('pointerup',{pointerId:1,target:select});f.advance(0);
  f.render('main',()=>calls.push('paint'));f.advance(500);assert.deepEqual(calls,[]);
  if(release!=='idle')f.doc.dispatch(release,{target:select});f.advance(release==='idle'?1499:219);
  if(release==='focusout')assert.deepEqual(calls,['paint']);else assert.deepEqual(calls,[]);
  f.advance(1);assert.deepEqual(calls,['paint']);
 }
});
test('a select popup that consumes keyboard keyup still releases its pending paint',()=>{
 const f=fixture(),select={localName:'select',isConnected:true},calls=[];
 f.doc.dispatch('keydown',{key:'Enter',code:'Enter',target:select});f.advance(0);f.render('main',()=>calls.push('paint'));
 f.advance(1999);assert.deepEqual(calls,[]);f.advance(1);assert.deepEqual(calls,['paint']);
});
test('native select popups that consume pointer release cannot strand background updates',()=>{
 for(const pointer of [true,false])for(const release of ['change','focusout','idle']){
  const f=fixture({pointer}),select={localName:'select',isConnected:true},calls=[];
  f.doc.dispatch(pointer?'pointerdown':'touchstart',{target:select,pointerId:1,touches:[{identifier:1,target:select}]});
  f.advance(0);f.render('main',()=>calls.push('paint'));f.advance(500);assert.deepEqual(calls,[]);
  if(release!=='idle')f.doc.dispatch(release,{target:select});
  if(release==='focusout')f.advance(0);
  else{f.advance(release==='idle'?1499:219);assert.deepEqual(calls,[]);f.advance(1);}
  assert.deepEqual(calls,['paint']);assert.equal(f.timers.size,0);
 }
});
test('bounded select activation preserves unrelated held pointers',()=>{
 for(const pointer of [true,false]){
  const f=fixture({pointer}),button={localName:'button'},select={localName:'select',isConnected:true},calls=[];
  f.doc.dispatch(pointer?'pointerdown':'touchstart',{target:button,pointerId:1,touches:[{identifier:1,target:button}]});
  f.doc.dispatch(pointer?'pointerdown':'touchstart',{target:select,pointerId:2,touches:[{identifier:1,target:button},{identifier:2,target:select}]});
  f.advance(0);f.render('main',()=>calls.push('paint'));f.advance(2500);assert.deepEqual(calls,[]);
  f.doc.dispatch('change',{target:select});f.advance(1000);assert.deepEqual(calls,[]);
  f.doc.dispatch(pointer?'pointerup':'touchend',{target:button,pointerId:1,touches:[{identifier:2,target:select}]});
  f.advance(pointer?220:350);assert.deepEqual(calls,['paint']);assert.equal(f.timers.size,0);
 }
});
test('touch fallback protects delayed synthetic clicks and handles multiple contacts',()=>{
 const f=fixture({pointer:false}),calls=[];
 f.doc.dispatch('touchstart',{touches:[{identifier:1},{identifier:2}]});f.advance(0);f.render('main',()=>calls.push('paint'));
 f.doc.dispatch('touchend',{touches:[{identifier:2}]});f.advance(1000);assert.deepEqual(calls,[]);
 f.doc.dispatch('touchend',{touches:[]});f.advance(300);assert.deepEqual(calls,[]);
 f.doc.dispatch('click',{},()=>f.render('main',()=>calls.push('click')));f.advance(1000);assert.deepEqual(calls,['click']);
});
test('pointer cancellation and window blur release gestures and repaint the latest state on return',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:7});f.advance(0);f.render('main',()=>calls.push('cancelled-pointer'));
 f.doc.dispatch('pointercancel',{pointerId:7});f.advance(220);assert.deepEqual(calls,['cancelled-pointer']);
 f.doc.dispatch('pointerdown',{pointerId:8});f.advance(0);f.render('main',()=>calls.push('stale'));f.view.dispatch('blur');f.advance(1000);
 f.render('main',()=>calls.push('fresh'));assert.deepEqual(calls,['cancelled-pointer']);f.view.dispatch('focus');f.advance(220);assert.deepEqual(calls,['cancelled-pointer','fresh']);
});
test('hidden pages retain one latest paint and resume without a stale gesture',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);f.render('main',()=>calls.push('stale'));
 f.doc.hidden=true;f.doc.dispatch('visibilitychange');f.render('main',()=>calls.push('visible'));f.advance(500);assert.deepEqual(calls,[]);
 f.doc.hidden=false;f.doc.dispatch('visibilitychange');f.advance(220);assert.deepEqual(calls,['visible']);assert.equal(f.timers.size,0);
});
test('ordinary control blur cannot cancel a held pointer or suspend the whole page',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);f.render('main',()=>calls.push('paint'));
 f.view.dispatch('blur',{target:{localName:'input'}});f.advance(500);assert.deepEqual(calls,[]);
 f.doc.dispatch('pointerup',{pointerId:1});f.advance(220);assert.deepEqual(calls,['paint']);
});
test('a released mouse returning from outside the viewport cannot strand a pending paint',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);f.render('main',()=>calls.push('paint'));
 f.doc.dispatch('pointermove',{pointerId:1,buttons:0});f.advance(220);assert.deepEqual(calls,['paint']);
});
test('detached hosts and superseded navigation contexts are not repainted',()=>{
 const f=fixture(),host={nodeType:1,isConnected:true},calls=[];let view='town';f.doc.dispatch('wheel');
 f.render(host,()=>calls.push('detached'));f.render('main',()=>calls.push('old view'),{current:()=>view==='town'});
 host.isConnected=false;view='map';f.advance(220);assert.deepEqual(calls,[]);
});
test('a forced authority change applies immediately and replaces a queued permissive state',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);f.render('controls',()=>calls.push('enabled'));
 f.render('controls',()=>calls.push('revoked'),{force:true});assert.deepEqual(calls,['revoked']);f.doc.dispatch('pointerup',{pointerId:1});f.advance(500);assert.deepEqual(calls,['revoked']);
});
test('untrusted synthetic events do not make a background paint look like a user command',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);
 f.doc.dispatch('click',{isTrusted:false},()=>f.render('main',()=>calls.push('paint')));f.advance(1000);assert.deepEqual(calls,[]);
 f.doc.dispatch('pointerup',{pointerId:1});f.advance(220);assert.deepEqual(calls,['paint']);
});
test('cancelling one surface preserves the others and rendering errors do not block them',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('wheel');f.render('a',()=>calls.push('cancelled'));f.render('b',()=>{throw Error('paint failed');});f.render('c',()=>calls.push('remaining'));
 assert.equal(f.guard.cancel('a'),true);f.advance(220);assert.deepEqual(calls,['remaining']);assert.equal(f.errors[0].message,'paint failed');assert.equal(f.timers.size,0);
});
test('a paint that already refreshes another queued surface cancels its older callback',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('wheel');
 f.render('main',()=>{calls.push('main');f.render('controls',()=>calls.push('fresh controls'),{force:true});});
 f.render('controls',()=>calls.push('stale controls'));f.advance(220);assert.deepEqual(calls,['main','fresh controls']);
});
test('scroll restoration events from a drained batch cannot indefinitely reschedule its callbacks',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('wheel');
 f.render('main',()=>{calls.push('main');f.doc.dispatch('scroll');});f.render('modal',()=>calls.push('modal'));
 f.advance(220);assert.deepEqual(calls,['main','modal']);f.advance(1000);assert.deepEqual(calls,['main','modal']);assert.equal(f.timers.size,0);
});
test('disposing removes listeners and pending work while allowing ordinary rendering',()=>{
 const f=fixture(),calls=[];f.doc.dispatch('pointerdown',{pointerId:1});f.advance(0);f.render('main',()=>calls.push('stale'));f.guard.dispose();f.guard.dispose();
 f.advance(1000);f.doc.dispatch('wheel');f.render('main',()=>calls.push('ordinary'));assert.deepEqual(calls,['ordinary']);
 assert.equal([...f.doc.listeners.values(),...f.view.listeners.values()].reduce((sum,set)=>sum+set.size,0),0);assert.equal(f.timers.size,0);
});
console.log(checks+' interaction guard scenarios passed. No external requests.');
