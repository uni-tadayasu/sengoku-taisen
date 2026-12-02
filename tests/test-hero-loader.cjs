'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../hero-loader.js'),'utf8'),tests=[];
const test=(name,run)=>tests.push([name,run]);
async function settle(){for(let i=0;i<10;i++)await Promise.resolve();}
function fixture(){
  const {doc,host}=setup();doc.head=doc.createElement('head');
  const timers=new Map(),calls={mount:[],update:[],dispose:0};let seq=0;
  const win={document:doc,setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq;},clearTimeout:id=>timers.delete(id)};
  vm.runInNewContext(source,{window:win,console});
  function script(file){return doc.head.childNodes.find(node=>(node.src||node.href)===file);}
  function ready(file){const node=script(file);assert(node,file+' is requested');if(file==='hero-ui.js')win.SengokuHeroUI={mount(target,options){calls.mount.push({target,options});return{update(next){calls.update.push(next);},dispose(){calls.dispose++;}};}};if(file==='hero-renderer.js')win.SengokuHeroRenderer={mount(){}};node.onload?.();}
  function finish(){for(const file of ['hero.css','hero-ui.js'])if(script(file)?.onload)ready(file);}
  return{doc,host,win,timers,calls,script,ready,finish};
}

test('concurrent room mounts share their assets and apply the latest options once',async()=>{
  const f=fixture(),a={version:1},room=f.win.SengokuHeroRoom.mount(f.host,a);
  assert.equal(f.doc.head.childNodes.length,2);assert.equal(f.host.getAttribute('aria-busy'),'true');
  assert.equal(f.win.SengokuHeroRoom.mount(f.host,{version:2}),room);assert.equal(f.doc.head.childNodes.length,2);
  room.update({other:true});f.finish();await settle();
  assert.equal(f.calls.mount.length,1);assert.equal(f.calls.mount[0].options.version,2);assert.equal(f.calls.mount[0].options.other,true);assert.equal(f.timers.size,0);assert.equal(f.host.hasAttribute('aria-busy'),false);
  room.update({version:3});assert.equal(f.calls.update[0].version,3);assert.equal(f.calls.update[0].other,true);room.dispose();room.dispose();assert.equal(f.calls.dispose,1);
});

test('only a request to inspect in 3D loads the renderer, with shared requests and a retry',async()=>{
  const f=fixture(),api=f.win.SengokuHeroRoom,room=api.mount(f.host,{});
  f.finish();await settle();
  assert.equal(f.calls.mount.length,1);
  assert.equal(f.script('hero-renderer.js'),undefined);
  const first=api.loadRenderer(),second=api.loadRenderer();
  assert.equal(f.doc.head.childNodes.length,3,'Concurrent 3D requests share one script');
  f.script('hero-renderer.js').onerror();
  await Promise.all([assert.rejects(first),assert.rejects(second)]);
  assert.equal(f.calls.dispose,0,'Renderer failure leaves the workshop open');
  const retry=api.loadRenderer();f.ready('hero-renderer.js');
  assert.equal(await retry,f.win.SengokuHeroRenderer);
  assert.equal(await api.loadRenderer(),f.win.SengokuHeroRenderer);
  assert.equal(f.doc.head.childNodes.length,3);room.dispose();
});

test('leaving while files load prevents a late mount or error from rewriting the old room',async()=>{
  const f=fixture(),room=f.win.SengokuHeroRoom.mount(f.host,{});room.dispose();f.host.textContent='別の画面';f.finish();await settle();
  assert.equal(f.calls.mount.length,0);assert.equal(f.host.textContent,'別の画面');assert.equal(f.timers.size,0);
  const remounted=f.win.SengokuHeroRoom.mount(f.host,{version:2});await settle();assert.equal(f.calls.mount.length,1);remounted.dispose();
});

test('a failed asset is retryable without loading successful scripts a second time',async()=>{
  const f=fixture(),room=f.win.SengokuHeroRoom.mount(f.host,{});
  f.script('hero.css').onerror();f.ready('hero-ui.js');await settle();
  assert.equal(f.calls.mount.length,0);assert.match(f.host.textContent,/再読み込み/);assert.equal(f.host.getAttribute('aria-busy'),null);
  const ui=f.script('hero-ui.js');f.host.querySelector('button').dispatchEvent({type:'click'});
  assert.equal(f.script('hero-ui.js'),ui);assert.equal(f.script('hero-renderer.js'),undefined);assert(f.script('hero.css'));f.ready('hero.css');await settle();assert.equal(f.calls.mount.length,1);room.dispose();
});

test('a loaded script with a missing public API is not permanently cached as a success',async()=>{
  const f=fixture(),room=f.win.SengokuHeroRoom.mount(f.host,{});f.ready('hero.css');f.script('hero-ui.js').onload();await settle();
  assert.equal(f.script('hero-ui.js'),undefined);assert.match(f.host.textContent,/再読み込み/);f.host.querySelector('button').dispatchEvent({type:'click'});f.ready('hero-ui.js');await settle();assert.equal(f.calls.mount.length,1);room.dispose();
});

test('stalled downloads expose a retry and ignore late network events after timeout',async()=>{
  const f=fixture(),room=f.win.SengokuHeroRoom.mount(f.host,{}),old=f.script('hero-ui.js');
  f.ready('hero.css');const timer=[...f.timers.values()][0];assert.equal(timer.ms,20000);timer.fn();await settle();
  assert.equal(old.onload,null);assert.equal(old.onerror,null);assert.match(f.host.textContent,/再読み込み/);assert.equal(f.timers.size,0);
  f.host.querySelector('button').dispatchEvent({type:'click'});f.ready('hero-ui.js');await settle();assert.equal(f.calls.mount.length,1);room.dispose();
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} hero lazy-loader groups passed`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
