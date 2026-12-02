'use strict';
const assert=require('node:assert/strict');
const renderer=require('../hero-renderer.js');

const model={hero:{name:'育成武将',palette:'crimson',face:2,equipment:{weapon:'kusanagi'}},role:'samurai'};
const low=renderer.buildGeometry(model,'low'),ultra=renderer.buildGeometry(model,'ultra');
assert(ultra.triangles>600000,'Maximum quality builds a real high subdivision character mesh.');
assert(low.triangles/ultra.triangles<.1,'Phone detail uses less than a tenth of maximum triangle work.');
assert(ultra.bytes<28*1024*1024,'The high detail mesh remains within its GPU allocation budget.');
const upgraded=Object.fromEntries(['head','upper','lower','feet'].map(slot=>[slot,{id:slot,tier:6,upgrade:30}]));
upgraded.weapon={id:'kusanagi',tier:6,upgrade:30};
assert(renderer.buildGeometry({hero:{face:2},role:'samurai',equipment:upgraded},'ultra').bytes<28*1024*1024,'Maximum equipment ornaments cannot exceed the same GPU allocation budget.');
for(const geometry of [low,ultra])for(const chunk of geometry.chunks){
  const vertexCount=chunk.vertices.length/12;
  assert(vertexCount<=60000,'Every draw batch fits portable 16-bit indices.');
  assert.equal(chunk.indices.length%3,0);
  for(const value of chunk.indices)assert(value<vertexCount,'Every triangle references an existing vertex.');
  for(let i=0;i<chunk.vertices.length;i+=12){
    for(let j=0;j<12;j++)assert(Number.isFinite(chunk.vertices[i+j]),'GPU attributes must be finite.');
    assert(Math.abs(Math.hypot(...chunk.vertices.slice(i+3,i+6))-1)<.00001,'Lighting normals are unit length.');
  }
}
const noble=renderer.buildGeometry({role:'joko',hero:{palette:'ivory'}},'low'),priest=renderer.buildGeometry({role:'hoo'},'low');
assert.notEqual(noble.triangles,low.triangles,'Noble clothes are a distinct real mesh.');
assert.notEqual(noble.triangles,priest.triangles,'The retired emperor and cloistered emperor have distinct ceremonial features.');
assert.equal(renderer.buildGeometry({hero:{role:'joko'}},'low').role,'samurai','Appearance role comes from the authenticated caller, not save data.');
assert.equal(renderer.resolveQuality('auto',{width:390,navigator:{hardwareConcurrency:8}}),'low');
assert.equal(renderer.resolveQuality('auto',{width:1440,navigator:{hardwareConcurrency:8,deviceMemory:8}}),'high');
assert.equal(renderer.resolveQuality('auto',{width:1440,navigator:{connection:{saveData:true}}}),'low');
assert.equal(renderer.resolveQuality('ultra',{width:390}),'ultra','An explicit maximum selection remains available.');
assert.deepEqual(renderer.lightings,['studio','warm','moon']);

const a=renderer.illustration({role:'joko',hero:{name:'<img onerror=alert(1)>'}}),b=renderer.illustration({role:'hoo'});
assert(a.startsWith('<svg'));assert(a.endsWith('</svg>'));assert(!a.includes('onerror'));
assert.notEqual(a.match(/id="([^"]+)"/)[1],b.match(/id="([^"]+)"/)[1],'Multiple field miniatures cannot alias each other’s gradients.');
assert(renderer.fallbackMarkup({hero:{name:'<script>'}}).includes('&lt;script&gt;'));

// Verify GPU ownership and scheduling with a browser contract stub. These are
// the failure modes that otherwise leak work across modal opens and tab hides.
const original={};for(const key of ['document','requestAnimationFrame','cancelAnimationFrame','CustomEvent','ResizeObserver','IntersectionObserver','matchMedia'])original[key]=global[key];
let pending=new Map(),nextFrame=0,deletedBuffers=0,createdBuffers=0,draws=0,intersection,resizeStage,layoutReads=0,lastViewMatrix=null,lastLighting=null;
const thumbnailViews=[],thumbnailLightings=[];
class Node {
  constructor(){this.listeners={};this.style={};this.children=[];this.attributes={};this.width=0;this.height=0;}
  addEventListener(name,fn){(this.listeners[name]||=[]).push(fn);}
  removeEventListener(name,fn){this.listeners[name]=(this.listeners[name]||[]).filter(f=>f!==fn);}
  dispatchEvent(event){for(const fn of this.listeners[event.type]||[])fn(event);}
  setAttribute(name,value){this.attributes[name]=String(value);}
  getAttribute(name){return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];}
  appendChild(node){this.children.push(node);node.parent=this;}
  querySelector(){return null;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);}
  getBoundingClientRect(){layoutReads++;return this.rect||{width:360,height:460};}
  getContext(kind){return kind==='2d'?{drawImage(){thumbnailViews.push([...lastViewMatrix]);thumbnailLightings.push(lastLighting);}}:gl;}
  toDataURL(){return 'data:image/webp;base64,AAAA';}
}
const gl=new Proxy({
  createShader:()=>({}),createProgram:()=>({}),getShaderParameter:()=>true,getProgramParameter:()=>true,
  getAttribLocation:(_program,name)=>['aPosition','aNormal','aColor','aMaterial'].indexOf(name),getUniformLocation:(_program,name)=>name,
  uniformMatrix4fv:(name,_transpose,value)=>{if(name==='uView')lastViewMatrix=Array.from(value);},
  uniform1f:(name,value)=>{if(name==='uLighting')lastLighting=value;},
  createBuffer:()=>{createdBuffers++;return{};},deleteBuffer:()=>{deletedBuffers++;},drawElements:()=>{draws++;},getExtension:()=>null
},{get:(object,key)=>key in object?object[key]:/^[A-Z_]+$/.test(String(key))?1:()=>{}});
try{
  const doc=new Node();doc.hidden=false;doc.createElement=()=>new Node();global.document=doc;
  global.requestAnimationFrame=fn=>{const id=++nextFrame;pending.set(id,fn);return id;};global.cancelAnimationFrame=id=>pending.delete(id);
  global.CustomEvent=class{constructor(type,options){this.type=type;this.detail=options?.detail;}};
  global.ResizeObserver=class{constructor(callback){resizeStage=callback;}observe(){}disconnect(){this.disconnected=true;}};
  global.IntersectionObserver=class{constructor(cb){intersection=cb;}observe(){}disconnect(){}};
  global.matchMedia=()=>Object.assign(new Node(),{matches:false});
  const host=new Node(),view=renderer.mount(host,{...model,quality:'low',motion:false});
  assert.equal(view.stats().mode,'webgl');assert.equal(pending.size,1);
  const flush=()=>{const list=[...pending.values()];pending.clear();for(const fn of list)fn(100);};flush();
  assert(draws>0);assert.equal(pending.size,0,'A resting character has no continuous render loop.');
  const fullView=[...lastViewMatrix],inspectionBuffers=createdBuffers;
  assert.equal(view.stats().lighting,'studio');assert.equal(lastLighting,0);
  assert.equal(view.setLighting('warm'),true);flush();assert.equal(view.stats().lighting,'warm');assert.equal(lastLighting,1);
  assert.equal(createdBuffers,inspectionBuffers,'Lighting only changes uniforms, never geometry or GPU buffers.');
  assert.deepEqual(lastViewMatrix,fullView,'Changing illumination preserves the inspection camera.');
  assert.equal(pending.size,0,'A lighting choice draws one frame without a continuing render loop.');
  assert.equal(view.setLighting('warm'),true);assert.equal(pending.size,0,'Selecting the active light needs no redraw.');
  assert.equal(view.setLighting('invalid'),false);assert.equal(view.stats().lighting,'warm');
  view.update({lighting:'moon'});flush();assert.equal(lastLighting,2);assert.equal(createdBuffers,inspectionBuffers);
  assert.equal(view.stats().view,'full');assert.equal(view.setView('portrait'),true);flush();
  const portraitView=[...lastViewMatrix];assert.notDeepEqual(portraitView,fullView,'Face inspection uses a real close camera.');
  assert.equal(view.stats().view,'portrait');assert.equal(createdBuffers,inspectionBuffers,'Inspection never rebuilds the mesh.');
  assert.equal(view.thumbnail(160),'data:image/webp;base64,AAAA');
  assert.deepEqual(thumbnailViews.at(-1),fullView,'Field thumbnails always use the canonical full-body camera.');
  assert.equal(thumbnailLightings.at(-1),0,'Field thumbnails use neutral studio lighting even while moonlight is selected.');
  assert.equal(lastLighting,2,'Capturing a miniature restores the chosen inspection lighting.');
  assert.deepEqual(lastViewMatrix,portraitView,'Capturing a miniature restores the inspection camera.');
  assert.equal(view.stats().view,'portrait');assert.equal(pending.size,0,'Static inspection and thumbnail capture do not start a loop.');
  assert.equal(view.setView('armor'),true);flush();assert.equal(view.stats().view,'armor');
  assert.equal(view.setView('invalid'),false);assert.equal(view.stats().view,'armor');
  view.resetView();flush();assert.equal(view.stats().view,'full');assert.deepEqual(lastViewMatrix,fullView);
  const initialLayoutReads=layoutReads;
  view.update({motion:true});for(let i=0;i<60;i++)flush();
  assert.equal(layoutReads,initialLayoutReads,'Sixty animated frames reuse the same stage measurements.');
  host.rect={width:480,height:600};resizeStage();flush();
  assert.equal(layoutReads,initialLayoutReads+1,'Resizing measures the stage once before drawing.');
  assert.equal(host.children[0].width,480);assert.equal(host.children[0].height,600);
  view.update({motion:false});flush();assert.equal(pending.size,0);
  const before=createdBuffers;view.update({hero:{...model.hero,name:'新しい名'}});assert.equal(createdBuffers,before,'Renaming does not rebuild mesh buffers.');
  view.update({hero:{...model.hero,palette:'jade'}});assert(createdBuffers>before,'An updated hero palette rebuilds the visible materials.');
  doc.hidden=true;doc.dispatchEvent({type:'visibilitychange'});assert.equal(pending.size,0,'Hidden tabs cancel queued frames.');
  view.setLighting('warm');assert.equal(pending.size,0,'Lighting changes do not start work in a hidden tab.');
  doc.hidden=false;doc.dispatchEvent({type:'visibilitychange'});assert.equal(pending.size,1);
  intersection([{isIntersecting:false}]);assert.equal(pending.size,0,'Offscreen stages cancel queued frames.');
  intersection([{isIntersecting:true}]);assert.equal(pending.size,1);
  view.dispose();assert.equal(pending.size,0);assert.equal(deletedBuffers,createdBuffers);assert.equal(host.children.length,0);
  assert.equal(view.setLighting('moon'),false,'Disposed renderers cannot schedule lighting work.');
  view.dispose();assert.equal(deletedBuffers,createdBuffers,'Repeated disposal is safe.');
  const observerType=global.ResizeObserver;global.ResizeObserver=undefined;
  const oldHost=new Node(),oldView=renderer.mount(oldHost,{...model,quality:'low',motion:true});flush();
  oldHost.rect={width:510,height:620};flush();
  assert.equal(oldHost.children[0].width,510);assert.equal(oldHost.children[0].height,620,'Browsers without ResizeObserver retain live stage measurements.');
  oldView.dispose();global.ResizeObserver=observerType;
  // Both roles use the actual lazy renderer asset. Exercise the worker entry
  // and lifecycle with deterministic delivery order and real typed meshes.
  const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('../hero-renderer.js'),'utf8');
  const workerURL='https://game.example/hero-renderer.js?h=content-hash',workers=[];
  class WorkerStub{
    constructor(url){assert.equal(url,workerURL);workers.push(this);}
    postMessage(message){this.message=structuredClone(message);}
    terminate(){this.terminated=true;}
  }
  doc.currentScript={src:workerURL};
  const globals={document:doc,Worker:WorkerStub,CustomEvent:global.CustomEvent,ResizeObserver:global.ResizeObserver,IntersectionObserver:global.IntersectionObserver,matchMedia:global.matchMedia,requestAnimationFrame:global.requestAnimationFrame,cancelAnimationFrame:global.cancelAnimationFrame};
  vm.runInNewContext(source,{window:globals});
  const asyncHost=new Node(),asyncView=globals.SengokuHeroRenderer.mount(asyncHost,{...model,quality:'low'});
  assert(asyncView.stats().preparing);
  assert.equal(asyncView.stats().geometryBytes,0,'Mount returns before the worker supplies the mesh');
  assert.equal(asyncView.thumbnail(),null,'Pending geometry cannot be saved as a field thumbnail');
  const stale=workers.at(-1);
  asyncView.update({role:'joko'});
  const fresh=workers.at(-1);assert.notEqual(stale,fresh);assert(stale.terminated);
  stale.onmessage({data:null});assert(asyncView.stats().preparing,'Late replies from replaced workers are ignored');
  class DedicatedWorkerGlobalScope{}
  const scope=new DedicatedWorkerGlobalScope();let mesh,transfers;
  scope.postMessage=(data,transfer)=>{mesh=data;transfers=transfer;};
  vm.runInNewContext(source,{window:scope,DedicatedWorkerGlobalScope});
  scope.onmessage({data:fresh.message});
  assert.equal(mesh.role,'joko');
  assert.equal(transfers.length,mesh.chunks.length*2,'Vertex and index buffers transfer without copies');
  assert(mesh.chunks.every(chunk=>transfers.includes(chunk.vertices.buffer)&&transfers.includes(chunk.indices.buffer)));
  fresh.onmessage({data:mesh});flush();
  assert(fresh.terminated);assert(!asyncView.stats().preparing);assert.equal(asyncView.stats().geometryBytes,mesh.bytes);
  asyncView.update({role:'hoo'});const denied=workers.at(-1);denied.onerror({preventDefault(){}});
  assert(denied.terminated);assert(!asyncView.stats().preparing);
  assert(asyncView.stats().geometryBytes>0,'An unavailable worker falls back to local mesh preparation');
  asyncView.dispose();
  const abandoned=globals.SengokuHeroRenderer.mount(new Node(),{...model,quality:'low'}),activeWorker=workers.at(-1);
  abandoned.dispose();assert(activeWorker.terminated);activeWorker.onmessage({data:null});
  delete doc.currentScript;
  class FallbackNode extends Node{
    constructor(tag){super();this.tag=tag;this.context=null;}
    getContext(){return this.context;}
    set innerHTML(value){if(value.includes('hero-renderer-fallback')){const wrapper=new FallbackNode('div');wrapper.className='hero-renderer-fallback';wrapper.appendChild(new FallbackNode('svg'));wrapper.appendChild(new FallbackNode('p'));this.appendChild(wrapper);}}
    get firstElementChild(){return this.children[0]||null;}
    querySelector(selector){for(const child of this.children){if(selector==='.'+child.className||selector===child.tag)return child;const nested=child.querySelector?.(selector);if(nested)return nested;}return null;}
  }
  doc.createElement=tag=>new FallbackNode(tag);const fallbackHost=new FallbackNode('div'),fallback=renderer.mount(fallbackHost,{hero:model.hero,role:'hoo',quality:'low'}),canvas=fallbackHost.children[0];
  assert.equal(fallback.stats().mode,'illustration');assert.equal(fallback.stats().error,'webgl-unavailable');assert.equal(fallbackHost.getAttribute('data-hero-renderer-fallback'),'webgl-unavailable');
  assert.equal(canvas.hidden,true);assert.equal(canvas.style.display,'none','The inline display style must not leave a hidden WebGL canvas above the fallback.');assert(fallbackHost.querySelector('.hero-renderer-fallback'));
  fallback.update({hero:{...model.hero,palette:'ivory'}});assert.equal(fallbackHost.children.length,2,'Only one visible fallback is retained across appearance updates.');
  canvas.context=gl;canvas.dispatchEvent({type:'webglcontextrestored'});assert.equal(fallback.stats().mode,'webgl');assert.equal(fallback.stats().error,null);assert.equal(fallbackHost.getAttribute('data-hero-renderer-fallback'),null);assert.equal(canvas.hidden,false);assert.equal(canvas.style.display,'block');assert.equal(fallbackHost.querySelector('.hero-renderer-fallback'),null);
  canvas.dispatchEvent({type:'webglcontextlost',preventDefault(){}});assert.equal(fallback.stats().mode,'illustration');assert.equal(fallback.stats().error,'webgl-context-lost');assert.equal(canvas.style.display,'none');assert(fallbackHost.querySelector('.hero-renderer-fallback'));
  fallback.dispose();assert.equal(fallbackHost.children.length,0);assert.equal(pending.size,0);
}finally{for(const [key,value]of Object.entries(original))if(value===undefined)delete global[key];else global[key]=value;}
console.log('hero-renderer: high detail meshes, mobile budget, safe illustrations and GPU lifecycle passed');
