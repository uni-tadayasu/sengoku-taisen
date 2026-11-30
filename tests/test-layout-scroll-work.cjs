'use strict';
// Exercise actual scroll listeners and the mounted layout editor. A closed
// editor has no floating handles to follow normal gameplay scrolling.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {setup} = require('./helpers/dom-model.cjs');
const source = fs.readFileSync(require.resolve('../layout-controls.js'), 'utf8');

function eventTarget() {
  const events = new Map();
  return {events, addEventListener(type, fn) { if (!events.has(type)) events.set(type,new Set()); events.get(type).add(fn); }, removeEventListener(type, fn) { events.get(type)?.delete(fn); }, emit(type) { for (const fn of events.get(type) || []) fn({type}); }};
}
function fixture(input = source, {width=1440,height=900,touch=0} = {}) {
  const {doc,host} = setup(); host.remove();
  doc.readyState = 'complete'; doc.hidden = false; doc.documentElement = doc.createElement('html'); doc.documentElement.append(doc.body);
  doc.documentElement.classList.add('sengoku-desktop-fit');
  Object.assign(doc,eventTarget());
  doc.body.innerHTML = '<div id="app"><aside class="sidebar"><div class="sidebar-bottom"></div></aside><header class="topbar"></header><main id="main"><section class="dashboard-grid"><div class="left-column"><div class="town-scene"></div></div><div class="right-column"></div></section></main></div>';
  doc.getElementById = id => doc.body.querySelector('#'+id);
  const app=doc.getElementById('app'),main=doc.getElementById('main'),sidebar=app.querySelector('.sidebar'),header=app.querySelector('.topbar');
  const frames = new Map(), mutations = [], resizes = [], media = {...eventTarget(),matches:touch>0};
  let nextFrame=0;
  const calls={scheduledFrames:0,renderedFrames:0,queries:0,geometryReads:0};
  const reset=()=>{for(const key of Object.keys(calls))calls[key]=0;};
  for(const target of [doc,main])for(const key of ['querySelector','querySelectorAll']) {
    const query=target[key].bind(target);target[key]=(...args)=>{calls.queries++;return query(...args);};
  }
  const box=(left,top,w,h)=>({x:left,y:top,left,top,right:left+w,bottom:top+h,width:w,height:h});
  for(const node of doc.body.querySelectorAll('*'))node.getBoundingClientRect=()=>{
    calls.geometryReads++;
    if(node===app)return box(0,0,width,height);
    if(node===main)return box(220,100,width-220,height-100);
    if(node===header)return box(220,0,width-220,100);
    if(node===sidebar)return box(0,0,220,height);
    if(node.matches('.right-column'))return box(1040,100-main.scrollTop,400,1000);
    if(node.matches('.left-column'))return box(220,100-main.scrollTop,800,1000);
    if(node.matches('.town-scene'))return box(220,100-main.scrollTop,800,460);
    return box(220,100-main.scrollTop,width-220,1000);
  };
  const saved = new Map([['sengoku-layout-v1',JSON.stringify({version:1,values:{sidebar:260,header:140}})]]);
  const win={...eventTarget(),document:doc,innerWidth:width,innerHeight:height,navigator:{maxTouchPoints:touch},visualViewport:eventTarget(),matchMedia:()=>media,
    getComputedStyle:()=>({columnGap:'20px'}),localStorage:{getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)},
    requestAnimationFrame(fn){calls.scheduledFrames++;frames.set(++nextFrame,fn);return nextFrame;},cancelAnimationFrame:id=>frames.delete(id)};
  for(const [name,list]of [['ResizeObserver',resizes],['MutationObserver',mutations]])win[name]=class {
    constructor(callback){this.callback=callback;this.targets=new Map();list.push(this);}
    observe(node,options){this.targets.set(node,options);}unobserve(node){this.targets.delete(node);}disconnect(){this.targets.clear();}
  };
  vm.runInNewContext(input,{window:win});
  const api=win.SengokuLayout;
  const flush=()=>{let limit=30;while(frames.size){assert(limit-->0,'Layout refresh settles');const work=[...frames.values()];frames.clear();for(const fn of work){calls.renderedFrames++;fn();}}};
  flush();api.refresh();flush();reset();
  return{doc,app,main,sidebar,win,api,frames,calls,reset,flush,media,mutations,resizes,
    scroll(){main.dispatchEvent({type:'scroll',bubbles:false});sidebar.dispatchEvent({type:'scroll',bubbles:false});},
    resize(w,h){width=w;height=h;win.innerWidth=w;win.innerHeight=h;win.emit('resize');flush();},
    byId:id=>doc.getElementById(id),
    handles:()=>doc.body.querySelectorAll('[data-layout-handle]'),
    close(){api.destroy();assert.equal(frames.size,0);assert(mutations.every(o=>o.targets.size===0));assert(resizes.every(o=>o.targets.size===0));}
  };
}

const baselinePath = process.argv[2], baseline = baselinePath ? fs.readFileSync(baselinePath,'utf8') : null;
for(const options of [{width:1440,height:900,touch:0},{width:320,height:568,touch:5},{width:768,height:1024,touch:5}]) {
  function measure(input){const f=fixture(input,options);try{for(let i=0;i<60;i++){f.main.scrollTop=i*4;f.scroll();f.flush();}return{...f.calls};}finally{f.close();}}
  const after=measure(source);
  assert.deepEqual(after,{scheduledFrames:0,renderedFrames:0,queries:0,geometryReads:0});
  console.log(JSON.stringify({viewport:[options.width,options.height],touch:options.touch,scrollFrames:60,...(baseline?{before:measure(baseline)}:{}),after}));
}

{
  const f=fixture();
  try{
    assert.equal(f.api.open(),true);assert.equal(f.frames.size,1);f.flush();
    const overlay=f.byId('layout-resize-overlay'),toolbar=f.byId('layout-resize-toolbar');toolbar.offsetHeight=56;
    assert.equal(overlay.hidden,false);assert.equal(f.doc.documentElement.getAttribute('data-layout-editing'),'true');
    const handle=f.handles().find(node=>node.dataset.layoutHandle==='townHeight');assert(handle);const before=handle.style.getPropertyValue('top');
    f.reset();f.main.scrollTop=100;f.scroll();assert.equal(f.frames.size,1,'Main/sidebar scrolls share one editor frame');f.flush();
    assert.equal(f.calls.renderedFrames,1);assert.notEqual(handle.style.getPropertyValue('top'),before,'An open editor handle follows the scrolled town canvas');
    assert.equal(f.handles().find(node=>node.dataset.layoutHandle==='townHeight'),handle);
    f.api.close();assert.equal(f.frames.size,1);f.scroll();assert.equal(f.frames.size,1,'Closing keeps its already-scheduled cleanup');f.flush();assert.equal(overlay.hidden,true);
    f.reset();for(let i=0;i<30;i++){f.scroll();f.flush();}assert.equal(f.calls.renderedFrames,0);
    f.main.scrollTop=160;assert.equal(f.api.open(),true);f.flush();assert.equal(overlay.hidden,false);assert.notEqual(handle.style.getPropertyValue('top'),before,'Reopening uses the latest scroll position');
    // A mode change between scroll events still performs the cleanup pass.
    f.win.navigator.maxTouchPoints=5;f.scroll();assert.equal(f.frames.size,1);f.flush();assert.equal(overlay.hidden,true);assert.equal(toolbar.hidden,true);assert.equal(f.doc.documentElement.hasAttribute('data-layout-editing'),false);
    f.reset();f.scroll();f.flush();assert.equal(f.calls.renderedFrames,0);assert.equal(f.api.open(),false,'Touch mode cannot reopen the PC editor');
    f.win.navigator.maxTouchPoints=0;f.media.emit('change');f.flush();assert.equal(f.api.open(),true);f.flush();assert.equal(overlay.hidden,false);
    f.api.close();f.flush();f.reset();f.resize(1200,760);assert.equal(f.calls.renderedFrames,1,'Resize still applies current bounds while the editor is closed');assert(f.calls.geometryReads>0);assert.equal(f.doc.documentElement.style.getPropertyValue('--layout-sidebar-width'),'260.00px');
    f.reset();f.win.visualViewport.emit('resize');f.flush();assert.equal(f.calls.renderedFrames,1,'Visual viewport resizing retains its independent listener');
    f.api.open();f.flush();f.main.scrollTop=190;f.scroll();assert.equal(f.frames.size,1);f.close();
    f.reset();f.scroll();f.win.emit('resize');f.flush();assert.equal(f.calls.renderedFrames,0,'Destroy releases scroll listeners and pending layout work');
  }finally{f.api.destroy();}
}
console.log('PASS idle desktop/mobile scrolling, active handle following, coalescing, close/reopen, touch-mode cleanup, viewport changes and disposal.');
