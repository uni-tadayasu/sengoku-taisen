/* Mounted march overlay, same 300 advancing frames and fixed map geometry.
 * Optional argv[2] is the previous field-marches.js source. This measures JS
 * and DOM-model writes, not browser layout, paint, FPS or network latency. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {performance}=require('node:perf_hooks');
const {setup,Node}=require('../tests/helpers/dom-model.cjs');
const Travel=require('../travel.js'),MapUI=require('../world-map.js');
const current=fs.readFileSync(path.join(__dirname,'../field-marches.js'),'utf8');
const before=process.argv[2]?fs.readFileSync(path.resolve(process.argv[2]),'utf8'):null;
const width=1200,height=800,view={x:-650,y:-650,width:1400,height:1400*height/width};
const obstacles=Object.values(Travel.coordinates).map(point=>{
 const [x,y]=MapUI.project(point.lon,point.lat);return{x:(x-view.x)/view.width*width-12,y:(y-view.y)/view.height*height-12,width:24,height:24};
});
const rows=[['kiyosu','odawara'],['osaka','sendai'],['kagoshima','edo']].map(([sourceCastleId,targetCastleId],index)=>{
 const travel=Travel.plan({sourceCastleId,targetCastleId});
 return{id:'army_'+index,kind:'field',status:'marching',phase:'outbound',timeBasis:'world',travel,...travel,departedAtMs:1000000-travel.durationMs*.5,arrivesAtMs:1000000+travel.durationMs*.5,troops:3000};
});
function run(source){
 const {doc,host}=setup(),frames=new Map(),work={candidates:0,styles:0};let now=0,seq=0;
 const needle='const candidateScore=blocked*1000+Math.hypot';assert(source.includes(needle));
 source=source.replace(needle,'global.__marchWork.candidates++;'+needle);
 doc.hidden=false;doc.createElementNS=(ns,name)=>new Node(1,name,doc,ns);
 const win={document:doc,SengokuTravel:Travel,__marchWork:work,performance:{now:()=>now},requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})};
 vm.runInNewContext(source,{window:win,Date,JSON,Map,Set,Number,String,Object,Math});
 host.innerHTML='<div class="sg-map-surface"><div data-map-markers></div></div>';
 const overlay=win.SengokuMarchMap.mount(host.querySelector('.sg-map-surface'),{project:MapUI.project});
 overlay.setView({view,width,height,obstacles});overlay.update({marches:rows,clock:{elapsedMs:1000000,running:true,speed:1}});
 const units=host.querySelectorAll('[data-march-unit]');assert.equal(units.length,3);
 for(const node of host.querySelectorAll('*')){
  const original=node.style.setProperty.bind(node.style);node.style.setProperty=(...args)=>{work.styles++;return original(...args);};
  let transform=node.style.transform;Object.defineProperty(node.style,'transform',{get:()=>transform,set:value=>{work.styles++;transform=value;},configurable:true});
 }
 work.candidates=0;work.styles=0;
 const start=performance.now();
 for(let frame=0;frame<300;frame++){
  now+=35;const callbacks=[...frames.values()];frames.clear();assert.equal(callbacks.length,1);
  for(const callback of callbacks)callback(now);
 }
 const elapsedMs=performance.now()-start;
 const progress=units.map(unit=>unit.getAttribute('data-progress'));overlay.destroy();assert.equal(frames.size,0);
 return{elapsedMs,...work,progress};
}
const collect=source=>{run(source);const trials=Array.from({length:7},()=>run(source));return{...trials[0],elapsedMs:trials.map(item=>item.elapsedMs).sort((a,b)=>a-b)[3]};};
const prior=before?collect(before):null,after=collect(current);if(prior)assert.deepEqual(after.progress,prior.progress);
console.log(JSON.stringify({scenario:{armies:3,frames:300,clockStepMs:35,obstacles:obstacles.length,viewport:{width,height},trials:7,unit:'milliseconds/300 mounted-overlay frames',comparison:'same routes and progress; no browser layout/paint, live players, saves or requests'},before:prior,after,reductions:prior?Object.fromEntries(['elapsedMs','candidates','styles'].map(key=>[key,100*(1-after[key]/prior[key])])):null},null,2));
