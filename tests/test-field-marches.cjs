'use strict';
// Timed map movement is only a presentation of authoritative march records.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Travel=require('../travel.js'),MapUI=require('../world-map.js'),M=require('../field-marches.js');
const {setup,Node,SVG}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(path.join(__dirname,'../field-marches.js'),'utf8');
const route=Travel.plan({sourceCastleId:'kiyosu',targetCastleId:'odawara'});
const make=(id='army_one',extra={})=>({id,kind:'field',status:'marching',phase:'outbound',timeBasis:'world',travel:route,...route,departedAtMs:1000,arrivesAtMs:1000+route.durationMs,troops:3000,...extra});
const edoRoute=Travel.plan({sourceCastleId:'edo',targetCastleId:'odawara'});
const makeSalvo=(index,extra={})=>make('salvo_army_'+index,{...edoRoute,travel:edoRoute,kind:index%2?'castle':'branch',edoSalvoId:'edo_salvo_wave',arrivesAtMs:1000+edoRoute.durationMs,...extra});
const near=(a,b,tolerance=1e-7)=>assert(Math.abs(a-b)<tolerance,`${a} differs from ${b}`);
let count=0;function test(name,fn){fn();count++;console.log('PASS '+name);}
function fixture({reduced=false}={}){
 const {doc,host}=setup(),frames=new Map(),events=new Map(),mediaEvents=new Map();let time=0,sequence=0,intersection,observerDisconnected=false;
 doc.hidden=false;doc.createElementNS=(namespace,name)=>new Node(1,name,doc,namespace);
 doc.addEventListener=(type,handler)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(handler);};doc.removeEventListener=(type,handler)=>events.get(type)?.delete(handler);
 const media={matches:reduced,addEventListener:(name,fn)=>mediaEvents.set(name,fn),removeEventListener:name=>mediaEvents.delete(name)};
 const win={document:doc,SengokuTravel:Travel,performance:{now:()=>time},requestAnimationFrame:callback=>{frames.set(++sequence,callback);return sequence;},cancelAnimationFrame:id=>frames.delete(id),matchMedia:()=>media,IntersectionObserver:class{constructor(callback){intersection=callback;}observe(){}disconnect(){observerDisconnected=true;}}};
 vm.runInNewContext(source,{window:win,Date,JSON,Map,Set,Number,String,Object,Math});
 host.innerHTML='<div class="sg-map-surface"><div data-map-markers></div></div>';const surface=host.querySelector('.sg-map-surface');
 const overlay=win.SengokuMarchMap.mount(surface,{project:MapUI.project});overlay.setView({view:{x:0,y:-100,width:600,height:360},width:600,height:360});
 return{doc,host,surface,overlay,frames,events,mediaEvents,unit:()=>host.querySelector('[data-march-unit]'),
  tick(ms=100){time+=ms;const current=[...frames];frames.clear();for(const [,callback]of current)callback(time);},
  hidden(value){doc.hidden=value;for(const callback of events.get('visibilitychange')||[])callback();},
  intersection(value){intersection([{target:surface,isIntersecting:value}]);},
  reduced(value){media.matches=value;mediaEvents.get('change')?.();},
  disconnected:()=>observerDisconnected};
}
test('great-circle location covers the same proportional distance as the travel planner',()=>{
 for(const [sourceId,targetId]of [['kiyosu','odawara'],['kagoshima','hirosaki'],['sento_gosho','kyoto_gosho']]){
  const start=Travel.coordinates[sourceId],end=Travel.coordinates[targetId],distance=Travel.distance(start,end);
  for(const progress of [.1,.25,.5,.9]){const point=M.greatCirclePoint(start,end,progress);near(Travel.distance(start,point),distance*progress);near(Travel.distance(point,end),distance*(1-progress));}
 }
});
test('route endpoints are exact and identical castles never produce NaN',()=>{
 const a=Travel.coordinates.kiyosu,b=Travel.coordinates.odawara;
 assert.deepEqual(M.greatCirclePoint(a,b,-1),{lat:a.lat,lon:a.lon});assert.deepEqual(M.greatCirclePoint(a,b,2),{lat:b.lat,lon:b.lon});
 assert.deepEqual(M.greatCirclePoint(a,a,.5),{lat:a.lat,lon:a.lon});assert.equal(M.greatCirclePoint({lat:NaN,lon:1},b,.5),null);
});
test('support-base offsets match the existing two-kilometre travel destination',()=>{
 for(const branchDirection of ['north','east','south','west']){
  const travel=Travel.plan({sourceCastleId:'kiyosu',targetCastleId:'edo',branchDirection}),ends=M.routeEndpoints({travel},Travel.coordinates);
  near(Math.round(Travel.distance(ends.source,ends.target)*1000)/1000,travel.distanceKm);
 }
 assert.equal(M.routeEndpoints({sourceCastleId:'__proto__',targetCastleId:'edo'},Travel.coordinates),null);
 assert.equal(M.routeEndpoints({sourceCastleId:'kiyosu',targetCastleId:'edo',branchDirection:'up'},Travel.coordinates),null);
});
test('normalized rows include only three distinct valid active combat marches',()=>{
 const rows=M.normalizeMarches([make('one'),make('one'),make('done',{status:'resolved'}),make('unknown_kind',{kind:'unknown'}),make('bad',{arrivesAtMs:1}),make('two'),make('three'),make('four')],Travel.coordinates);
 assert.deepEqual(rows.map(row=>row.id),['one','two','three']);assert.equal(rows[0].troops,3000);assert.equal(rows[0].targetName,'小田原城');
 assert.deepEqual(M.normalizeMarches([make('unknown',{travel:{...route,targetCastleId:'unknown'}}),make('<unsafe>')],Travel.coordinates),[]);
});
test('Edo salvo artwork keeps the complete wave alongside three ordinary armies within the 147-record bound',()=>{
 const ordinary=Array.from({length:4},(_,index)=>make('ordinary_'+index)),salvo=Array.from({length:35},(_,index)=>makeSalvo(index)),input=[...ordinary,...salvo,salvo[0]],before=JSON.stringify(input);
 const rows=M.normalizeMarches(input,Travel.coordinates);assert.equal(rows.length,38);assert.equal(rows.filter(row=>row.edoSalvoId).length,35);
 assert.deepEqual(rows.filter(row=>!row.edoSalvoId).map(row=>row.id),['ordinary_0','ordinary_1','ordinary_2']);assert.equal(new Set(rows.map(row=>row.id)).size,38);
 assert(rows.filter(row=>row.edoSalvoId).every(row=>row.edoSalvoId==='edo_salvo_wave'));assert.equal(JSON.stringify(input),before);
 const full=M.normalizeMarches([...ordinary,...Array.from({length:150},(_,index)=>makeSalvo(index))],Travel.coordinates);
 assert.equal(full.length,147);assert.equal(full.filter(row=>!row.edoSalvoId).length,3);assert.equal(full.filter(row=>row.edoSalvoId).length,144);
 for(const bad of [makeSalvo(99,{edoSalvoId:'<unsafe>'}),makeSalvo(99,{kind:'field'}),makeSalvo(99,{travel:route,...route})]){
  assert.equal(M.normalizeMarches([...ordinary.slice(0,3),bad],Travel.coordinates).length,3,'A malformed marker or non-Edo source cannot bypass the ordinary display bound');
 }
});
test('mixed campaign and field armies preserve their kinds and branch destinations without changing authority',()=>{
 for(const branchDirection of ['north','east','south','west']){
  const travel=Travel.plan({sourceCastleId:'kiyosu',targetCastleId:'odawara',branchDirection});
  const active=[make('castle_army',{kind:'castle'}),make('branch_army',{kind:'branch',travel}),make('field_army')];
  const input=[make('covert_dispatch',{kind:'covert'}),make('resolved_castle',{kind:'castle',status:'resolved'}),make('cancelled_branch',{kind:'branch',status:'cancelled'}),...active,make('fourth_army',{kind:'castle'})],before=JSON.stringify(input);
  const rows=M.normalizeMarches(input,Travel.coordinates);
  assert.deepEqual(rows.map(row=>[row.id,row.kind]),[['castle_army','castle'],['branch_army','branch'],['field_army','field']]);
  const destination=rows[1].target,castle=Travel.coordinates.odawara;
  assert.equal(Math.sign(destination.lat-castle.lat),branchDirection==='north'?1:branchDirection==='south'?-1:0);
  assert.equal(Math.sign(destination.lon-castle.lon),branchDirection==='east'?1:branchDirection==='west'?-1:0);
  near(Math.round(Travel.distance(rows[1].source,destination)*1000)/1000,travel.distanceKm);
  assert.equal(JSON.stringify(input),before,'drawing data does not modify march records');
 }
});
test('elapsed time continuously determines position before departure, halfway and at arrival',()=>{
 const march=make();assert.equal(M.progressAt(march,{elapsedMs:0}).progress,0);
 near(M.progressAt(march,{elapsedMs:1000+route.durationMs*.52345}).progress,.52345);
 const arrived=M.progressAt(march,{elapsedMs:march.arrivesAtMs+500});assert.equal(arrived.progress,1);assert.equal(arrived.arriving,true);assert.equal(arrived.remainingMs,0);
 assert.equal(M.progressAt(make('zero',{arrivesAtMs:1000}),{elapsedMs:1000}).progress,1);
});
test('clock extrapolation respects pause and world speed while real-time travel continues',()=>{
 const anchor={elapsedMs:1000,realNowMs:1000000,running:true,speed:4};assert.equal(M.clockAt(anchor,250).elapsedMs,2000);assert.equal(M.clockAt(anchor,250).realNowMs,1000250);
 const paused=M.clockAt({...anchor,running:false},2000);assert.equal(paused.elapsedMs,1000);assert.equal(paused.realNowMs,1002000);
 assert.equal(M.clockAt({elapsedMs:1000,running:true},1000).elapsedMs,1000,'unknown speed does not invent movement');
 assert.equal(M.progressAt(make('fallback',{remainingMs:route.durationMs*.75}),{}).progress,.25);
 assert.equal(M.progressAt(make('real',{timeBasis:'real'}),{elapsedMs:1000,realNowMs:1000+route.durationMs/2}).progress,.5);
});
test('a mounted unit advances without changing the route, terrain, or its DOM identity',()=>{
 const f=fixture(),march=make(),markers=f.host.querySelector('[data-map-markers]'),clock={elapsedMs:1000+route.durationMs*.25,running:true,speed:1};f.overlay.update({marches:[march],clock});
 const unit=f.unit(),path=f.host.querySelector('.sg-march-route'),before=unit.style.transform,routeBefore=path.getAttribute('d');assert.equal(f.frames.size,1);
 f.tick(1000);assert.equal(f.unit(),unit);assert.notEqual(unit.style.transform,before);assert.equal(path.getAttribute('d'),routeBefore);assert.equal(f.host.querySelector('[data-map-markers]'),markers);
 assert.equal(f.host.querySelectorAll('.sg-march-soldier').length,4);assert.equal(f.host.querySelectorAll('.sg-march-banner').length,4);assert.equal(f.host.querySelector('.sg-march-routes').namespaceURI,SVG);
 const progress=Number(unit.getAttribute('data-progress'));near(progress,.25+1000/route.durationMs,.000001);
 assert.equal(march.status,'marching');assert.equal(march.remainingMs,undefined,'visual movement never rewrites authority');f.overlay.destroy();
});
test('simultaneous troops retain distinct numbers and nodes after arrival-order changes',()=>{
 const f=fixture(),clock={elapsedMs:1000+route.durationMs*.4,running:true,speed:1},rows=[make('one',{kind:'castle'}),make('two',{kind:'branch'}),make('three')];f.overlay.update({marches:rows,clock});
 const nodes=f.host.querySelectorAll('[data-march-unit]');assert.equal(nodes.length,3);assert.equal(f.frames.size,1,'one animation frame is shared by all armies');
 assert.deepEqual(nodes.map(node=>node.querySelector('.sg-march-number').textContent),['1','2','3']);assert.equal(new Set(nodes.map(node=>node.querySelector('.sg-march-label').style.transform)).size,3);
 f.overlay.update({marches:[rows[2],rows[0],rows[1]],clock});assert.deepEqual(f.host.querySelectorAll('[data-march-unit]'),nodes);
 f.overlay.destroy();
});
test('a full salvo has distinct stable troop numbers, bounded labels and defined repeating colors',()=>{
 const f=fixture(),rows=Array.from({length:35},(_,index)=>makeSalvo(index)),clock={elapsedMs:1000+edoRoute.durationMs*.4,running:true,speed:1};f.overlay.update({marches:rows,clock});
 const nodes=f.host.querySelectorAll('[data-march-unit]'),numbers=nodes.map(node=>node.querySelector('.sg-march-number').textContent);
 assert.equal(nodes.length,35);assert.equal(new Set(numbers).size,35);assert.deepEqual(numbers,Array.from({length:35},(_,index)=>String(index+1)));
 assert.equal(new Set(nodes.map(node=>node.style.getPropertyValue('--march-slot'))).size,35);assert(nodes.every(node=>node.style.getPropertyValue('--march-color')&&!node.style.getPropertyValue('--march-color').includes('undefined')));
 assert.equal(nodes.filter(node=>node.querySelector('.sg-march-label').style.display!=='none').length,12);assert.equal(f.frames.size,1);
 f.overlay.update({marches:[...rows].reverse(),clock});assert.deepEqual(f.host.querySelectorAll('[data-march-unit]'),nodes);
 assert(nodes.every((node,index)=>node.getAttribute('aria-label').includes('第'+(index+1)+'隊')));f.overlay.destroy();assert.equal(f.frames.size,0);
});
test('visible salvo labels follow surviving armies after the earliest numbered troops finish',()=>{
 const f=fixture(),rows=Array.from({length:35},(_,index)=>makeSalvo(index)),clock={elapsedMs:1000+edoRoute.durationMs*.4,running:false,speed:1};f.overlay.update({marches:rows,clock});
 const original=f.host.querySelectorAll('[data-march-unit]');f.overlay.update({marches:rows.slice(12),clock});
 const remaining=f.host.querySelectorAll('[data-march-unit]');assert.equal(remaining.length,23);assert.deepEqual(remaining,original.slice(12));
 assert.equal(remaining.filter(node=>node.querySelector('.sg-march-label').style.display!=='none').length,12,'Finishing the first twelve armies must not hide every remaining label');
 f.overlay.update({marches:[...rows.slice(12),makeSalvo(50)],clock});const updated=f.host.querySelectorAll('[data-march-unit]');
 assert.equal(new Set(updated.map(node=>node.querySelector('.sg-march-number').textContent)).size,24,'A reused free slot cannot collide with a surviving troop number');
 f.overlay.update({marches:rows.slice(25),clock});assert.equal(f.host.querySelectorAll('.sg-march-label').filter(node=>node.style.display!=='none').length,10);f.overlay.destroy();
});
test('offscreen salvo armies do not consume the visible label budget of a zoomed map',()=>{
 const f=fixture(),far=Travel.plan({sourceCastleId:'edo',targetCastleId:'hirosaki'}),clock={elapsedMs:1000+edoRoute.durationMs*.5,running:false,speed:1};
 const point=M.greatCirclePoint(Travel.coordinates.edo,Travel.coordinates.odawara,.5),[x,y]=MapUI.project(point.lon,point.lat);
 f.overlay.setView({view:{x:x-8,y:y-8,width:16,height:16},width:600,height:360});
 const rows=[...Array.from({length:12},(_,index)=>makeSalvo(index,{travel:far,...far,arrivesAtMs:1000+far.durationMs})),...Array.from({length:13},(_,index)=>makeSalvo(index+12))];f.overlay.update({marches:rows,clock});
 const nodes=f.host.querySelectorAll('[data-march-unit]');assert(nodes.slice(0,12).every(node=>node.getAttribute('data-visible')==='false'));
 const visible=nodes.filter(node=>node.getAttribute('data-visible')==='true');assert.equal(visible.length,13);assert.equal(visible.filter(node=>node.querySelector('.sg-march-label').style.display!=='none').length,12);f.overlay.destroy();
});
test('arrival waits for the server and confirmed completion removes the formation',()=>{
 const f=fixture(),march=make();f.overlay.update({marches:[march],clock:{elapsedMs:march.arrivesAtMs,running:true,speed:1}});
 assert.equal(f.frames.size,0);assert.equal(f.unit().getAttribute('data-progress'),'1.000000');assert.match(f.unit().textContent,/確認中/);assert.match(f.unit().getAttribute('aria-label'),/到着を確認中/);assert.equal(f.unit().getAttribute('data-moving'),'false');
 f.overlay.update({marches:[{...march,status:'resolved'}],clock:{}});assert.equal(f.unit(),null);assert(f.host.querySelector('[data-map-marches]').hasAttribute('hidden'));assert.equal(f.overlay.getBounds(),null);f.overlay.destroy();
});
test('three overlapping formations at the lower map edge keep labels visible and separate',()=>{
 const f=fixture(),point=M.greatCirclePoint(Travel.coordinates.kiyosu,Travel.coordinates.odawara,.5),[x,y]=MapUI.project(point.lon,point.lat);
 f.overlay.setView({view:{x:x-300,y:y-340,width:600,height:360},width:600,height:360});f.overlay.update({marches:[make('one'),make('two'),make('three')],clock:{elapsedMs:1000+route.durationMs*.5,running:false,speed:1}});
 const labels=f.host.querySelectorAll('.sg-march-label').map(node=>{const match=node.style.transform.match(/translate\((-?[\d.]+)px,(-?[\d.]+)px/);return{x:Number(match[1])+300,y:Number(match[2])+340,width:156,height:42};});
 for(const box of labels){assert(box.y>=8);assert(box.y+box.height<=352);assert(box.x>=8);assert(box.x+box.width<=592);}
 for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i],b=labels[j];assert(!(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y));}
 f.overlay.destroy();
});
test('a paused world keeps the exact position and does not run a walking loop',()=>{
 const f=fixture(),clock={elapsedMs:1000+route.durationMs*.5,running:false,speed:5};f.overlay.update({marches:[make()],clock});
 const before=f.unit().style.transform;f.tick(5000);assert.equal(f.frames.size,0);assert.equal(f.unit().style.transform,before);assert.match(f.unit().textContent,/停止/);assert.match(f.unit().getAttribute('aria-label'),/共通時間が停止中/);
 f.overlay.update({marches:[make()],clock:{...clock,running:true}});assert.equal(f.frames.size,1);f.tick(1000);assert.notEqual(f.unit().style.transform,before);f.overlay.destroy();
});
test('visibility and offscreen suspension resume from current time with full cleanup',()=>{
 const f=fixture();f.overlay.update({marches:[make()],clock:{elapsedMs:1000+route.durationMs*.2,running:true,speed:1}});f.hidden(true);assert.equal(f.frames.size,0);f.tick(1000);f.hidden(false);assert.equal(f.frames.size,1);near(Number(f.unit().getAttribute('data-progress')),.2+1000/route.durationMs,.000001);
 f.intersection(false);assert.equal(f.frames.size,0);assert.equal(f.host.querySelector('[data-map-marches]').getAttribute('data-motion'),'paused');f.intersection(true);assert.equal(f.frames.size,1);
 f.overlay.destroy();assert.equal(f.frames.size,0);assert.equal(f.host.querySelector('[data-map-marches]'),null);assert.equal(f.events.get('visibilitychange').size,0);assert.equal(f.mediaEvents.size,0);assert.equal(f.disconnected(),true);f.overlay.destroy();
});
test('reduced motion updates location from snapshots without repetitive walking',()=>{
 const f=fixture({reduced:true}),clock={elapsedMs:1000+route.durationMs*.3,running:true,speed:1};f.overlay.update({marches:[make()],clock});assert.equal(f.frames.size,0);const unit=f.unit(),before=unit.style.transform;
 f.overlay.update({marches:[make()],clock:{...clock,elapsedMs:clock.elapsedMs+1000}});assert.equal(f.unit(),unit);assert.notEqual(unit.style.transform,before);assert.equal(f.frames.size,0);f.reduced(false);assert.equal(f.frames.size,1);f.overlay.destroy();
});
test('camera changes reproject current progress and routes without starting new journeys',()=>{
 const f=fixture(),march=make(),clock={elapsedMs:1000+route.durationMs*.5,running:true,speed:1};f.overlay.update({marches:[march],clock});const unit=f.unit(),before=unit.style.transform;
 f.overlay.setView({view:{x:100,y:-60,width:300,height:180},width:600,height:360});assert.equal(f.unit(),unit);assert.notEqual(unit.style.transform,before);assert.equal(unit.getAttribute('data-progress'),'0.500000');
 const bounds=f.overlay.getBounds(),end=MapUI.project(Travel.coordinates.odawara.lon,Travel.coordinates.odawara.lat);assert(bounds.x<=end[0]&&bounds.x+bounds.width>=end[0]);assert(bounds.y<=end[1]&&bounds.y+bounds.height>=end[1]);
 f.overlay.setView({view:{x:100000,y:100000,width:300,height:180},width:600,height:360});assert.equal(f.frames.size,0);assert.equal(unit.getAttribute('data-visible'),'false');f.overlay.destroy();
});
test('names use text and cancelled or malformed records leave no stale route behind',()=>{
 const f=fixture(),march=make('safe',{targetName:'<img src=x onerror=alert(1)>'});f.overlay.update({marches:[march],clock:{elapsedMs:1000,running:true,speed:1}});assert.equal(f.unit().querySelector('img'),null);assert(f.unit().textContent.includes('<img'));
 f.overlay.update({marches:[{...march,status:'cancelled'},make('invalid',{travel:{...route,sourceCastleId:'not_known'}})],clock:{}});assert.equal(f.unit(),null);assert.equal(f.host.querySelectorAll('[data-march-route]').length,0);assert.equal(f.frames.size,0);f.overlay.destroy();
});
test('castle and owner-label obstacles move only troop labels while preserving the actual march anchor',()=>{
 const f=fixture(),point=M.greatCirclePoint(Travel.coordinates.kiyosu,Travel.coordinates.odawara,.5),[x,y]=MapUI.project(point.lon,point.lat),view={x:x-300,y:y-180,width:600,height:360},clock={elapsedMs:1000+route.durationMs*.5,running:false,speed:1};
 f.overlay.setView({view,width:600,height:360});f.overlay.update({marches:[make()],clock});const unit=f.unit(),anchor=unit.style.transform,original=unit.querySelector('.sg-march-label').style.transform;
 const obstacles=[{x:215,y:165,width:190,height:80},{x:270,y:115,width:60,height:60}];f.overlay.setView({view,width:600,height:360,obstacles});
 assert.equal(f.unit(),unit);assert.equal(unit.style.transform,anchor,'avoiding labels must not bend or offset the actual route');assert.notEqual(unit.querySelector('.sg-march-label').style.transform,original);
 const match=unit.querySelector('.sg-march-label').style.transform.match(/translate\((-?[\d.]+)px,(-?[\d.]+)px/),box={x:Number(match[1])+300,y:Number(match[2])+180,width:156,height:42};
 for(const other of obstacles)assert(!(box.x<other.x+other.width&&box.x+box.width>other.x&&box.y<other.y+other.height&&box.y+box.height>other.y),'troop label clears castle symbols and owner text');
 assert(box.x>=8&&box.x+box.width<=592&&box.y>=8&&box.y+box.height<=352);assert(f.host.querySelector('.sg-march-label-link').getAttribute('d').startsWith('M'));
 const crowded=M.placeLabel({x:180,y:180},{width:350,height:360,obstacles:[{x:0,y:0,width:350,height:360}],labelWidth:144});assert(crowded.x>=8&&crowded.x+144<=342&&crowded.y>=8&&crowded.y+42<=352,'even completely crowded labels stay within a narrow surface');f.overlay.destroy();
});
console.log(`${count} common-field marching geometry, timing and lifecycle checks passed.`);
