/* Shared field/campaign march artwork. This read-only layer never settles a battle. */
(function(global){
'use strict';
const RAD=Math.PI/180,MAX_MARCHES=3,MAX_SALVO_MARCHES=147,FRAME_MS=1000/30,MAX_DURATION=31*86400000;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_:-]{1,160}$/.test(value);
const cleanName=(value,fallback)=>String(value||fallback||'拠点').slice(0,120);
const validPoint=point=>point&&finite(point.lon)&&finite(point.lat)&&Math.abs(point.lon)<=180&&Math.abs(point.lat)<=85;
const colors=['#f5cf83','#91e6dc','#f5b1a6'];

// The travel planner measures haversine distance. A great-circle arc is the
// same shortest geographic route, including when Web Mercator bends its image.
function greatCirclePoint(source,target,progress){
 if(!validPoint(source)||!validPoint(target)||!finite(progress))return null;
 const t=clamp(progress,0,1);if(t===0)return{lon:source.lon,lat:source.lat};if(t===1)return{lon:target.lon,lat:target.lat};
 const vector=p=>{const lat=p.lat*RAD,lon=p.lon*RAD,c=Math.cos(lat);return[c*Math.cos(lon),c*Math.sin(lon),Math.sin(lat)];};
 const a=vector(source),b=vector(target),angle=Math.acos(clamp(a.reduce((sum,value,i)=>sum+value*b[i],0),-1,1)),sine=Math.sin(angle);
 if(angle<1e-8)return{lon:source.lon+(target.lon-source.lon)*t,lat:source.lat+(target.lat-source.lat)*t};
 // No game castles are antipodal; reject ambiguous malformed external points.
 if(Math.abs(sine)<1e-8)return null;
 const first=Math.sin((1-t)*angle)/sine,last=Math.sin(t*angle)/sine,v=a.map((value,i)=>value*first+b[i]*last);
 return{lon:Math.atan2(v[1],v[0])/RAD,lat:Math.atan2(v[2],Math.hypot(v[0],v[1]))/RAD};
}
function routeEndpoints(march,coordinates=global.SengokuTravel?.coordinates||{}){
 const travel=march?.travel||march,sourceId=travel?.sourceCastleId,targetId=travel?.targetCastleId;
 if(!validId(sourceId)||!validId(targetId)||!Object.hasOwn(coordinates,sourceId)||!Object.hasOwn(coordinates,targetId))return null;
 const source=coordinates[sourceId],target=coordinates[targetId];if(!validPoint(source)||!validPoint(target))return null;
 const destination={lon:target.lon,lat:target.lat},direction=travel.branchDirection;
 if(direction!==undefined){
  if(!['north','east','south','west'].includes(direction))return null;
  destination.lat+=(direction==='north'?2:direction==='south'?-2:0)/111.32;
  destination.lon+=(direction==='east'?2:direction==='west'?-2:0)/(111.32*Math.cos(target.lat*RAD));
 }
 return{source:{lon:source.lon,lat:source.lat},target:destination,sourceCastleId:sourceId,targetCastleId:targetId};
}
function normalizeMarches(input,coordinates=global.SengokuTravel?.coordinates||{}){
 const seen=new Set(),rows=[];let ordinary=0;
 for(const value of Array.isArray(input)?input:[]){
  if(rows.length>=MAX_SALVO_MARCHES)break;
  if(!value||!['castle','branch','field'].includes(value.kind)||value.status!=='marching'||!validId(value.id)||seen.has(value.id)||!['world','real'].includes(value.timeBasis))continue;
  const departed=value.departedAtMs,arrives=value.arrivesAtMs;
  if(!finite(departed)||departed<0||!finite(arrives)||arrives<departed||arrives-departed>MAX_DURATION)continue;
  const endpoints=routeEndpoints(value,coordinates);if(!endpoints)continue;
  const travel=value.travel||value,distance=travel.distanceKm??value.distanceKm;
  if(!finite(distance)||distance<0||distance>25000)continue;
  const row={id:value.id,kind:value.kind,status:'marching',phase:value.phase==='returning'?'returning':'outbound',timeBasis:value.timeBasis,departedAtMs:departed,arrivesAtMs:arrives,remainingMs:finite(value.remainingMs)&&value.remainingMs>=0?value.remainingMs:null,distanceKm:distance,troops:finite(value.troops)?Math.max(0,Math.floor(value.troops)):0,sourceName:cleanName(value.sourceName||travel.sourceName,coordinates[endpoints.sourceCastleId].name),targetName:cleanName(value.targetName||travel.targetName,coordinates[endpoints.targetCastleId].name),...endpoints};
  const salvo=validId(value.edoSalvoId)&&['castle','branch'].includes(value.kind)&&endpoints.sourceCastleId==='edo';
  if(!salvo&&ordinary>=MAX_MARCHES)continue;if(!salvo)ordinary++;else row.edoSalvoId=value.edoSalvoId;
  seen.add(row.id);rows.push(row);
 }
 return rows;
}
function clockAt(anchor={},elapsedRealMs=0){
 const elapsed=finite(elapsedRealMs)?Math.max(0,elapsedRealMs):0,speed=finite(anchor.speed)&&anchor.speed>0?anchor.speed:0;
 return{...anchor,elapsedMs:finite(anchor.elapsedMs)?anchor.elapsedMs+(anchor.running===false?0:elapsed*speed):undefined,realNowMs:finite(anchor.realNowMs)?anchor.realNowMs+elapsed:undefined};
}
function progressAt(march,clock={}){
 if(!march||!finite(march.departedAtMs)||!finite(march.arrivesAtMs)||march.arrivesAtMs<march.departedAtMs)return null;
 const duration=march.arrivesAtMs-march.departedAtMs,now=march.timeBasis==='real'?clock.realNowMs:clock.elapsedMs;
 const left=finite(now)?Math.max(0,march.arrivesAtMs-now):finite(march.remainingMs)?Math.max(0,march.remainingMs):duration;
 return{progress:duration>0?clamp(1-left/duration,0,1):left===0?1:0,remainingMs:left,arriving:left===0};
}
function cleanObstacles(rows){return(Array.isArray(rows)?rows:[]).filter(row=>row&&[row.x,row.y,row.width,row.height].every(finite)&&row.width>0&&row.height>0).slice(0,512).map(({x,y,width,height})=>({x,y,width,height}));}
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width+4)-Math.max(a.x,b.x-4))*Math.max(0,Math.min(a.y+a.height,b.y+b.height+4)-Math.max(a.y,b.y-4));
// Castle/control rectangles only change with the camera. Index them once,
// then score the exact same candidates against nearby rectangles. Wide or
// malformed coordinates use a bounded fallback instead of expanding a grid.
function obstacleScorer(obstacles){
 if(obstacles.length<12)return box=>obstacles.reduce((sum,item)=>sum+overlap(box,item),0);
 const cell=128,buckets=new Map(),wide=[];
 for(let id=0;id<obstacles.length;id++){
  const box=obstacles[id],x0=Math.floor((box.x-4)/cell),x1=Math.floor((box.x+box.width+4)/cell),y0=Math.floor((box.y-4)/cell),y1=Math.floor((box.y+box.height+4)/cell);
  if(![x0,x1,y0,y1].every(Number.isSafeInteger)||(x1-x0+1)*(y1-y0+1)>64){wide.push(id);continue;}
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const key=x+','+y;let ids=buckets.get(key);if(!ids){ids=[];buckets.set(key,ids);}ids.push(id);}
 }
 return box=>{
  const ids=new Set(wide),x0=Math.floor(box.x/cell),x1=Math.floor((box.x+box.width)/cell),y0=Math.floor(box.y/cell),y1=Math.floor((box.y+box.height)/cell);
  if(![x0,x1,y0,y1].every(Number.isSafeInteger)||(x1-x0+1)*(y1-y0+1)>64)return obstacles.reduce((sum,item)=>sum+overlap(box,item),0);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)for(const id of buckets.get(x+','+y)||[])ids.add(id);
  // Retain source order so fractional overlap scores and ties stay identical.
  return [...ids].sort((a,b)=>a-b).reduce((sum,id)=>sum+overlap(box,obstacles[id]),0);
 };
}
function placeLabel(point,{width,height,obstacles=[],occupied=[],labelWidth=156,labelHeight=42,scoreObstacles}={}){
 const score=scoreObstacles||obstacleScorer(obstacles),ownFormation={x:point.x-40,y:point.y-72,width:80,height:76},seen=new Set();let best=null,bestScore=Infinity;
 // All candidates stay within the surface. There are at most 49 candidates
 // per army; obstacle rectangles arrive with the existing map render.
 for(const dy of [10,-116,58,-164,106,-212,-54])for(const dx of [-labelWidth/2,48,-labelWidth-48,110,-labelWidth-110,0,-labelWidth]){
  const x=clamp(point.x+dx,8,Math.max(8,width-labelWidth-8)),y=clamp(point.y+dy,8,Math.max(8,height-labelHeight-8)),key=x.toFixed(1)+','+y.toFixed(1);if(seen.has(key))continue;seen.add(key);
  const box={x,y,width:labelWidth,height:labelHeight},blocked=score(box)+occupied.reduce((sum,item)=>sum+overlap(box,item)*4,0)+overlap(box,ownFormation);
  const candidateScore=blocked*1000+Math.hypot(x+labelWidth/2-point.x,y-point.y-10);if(candidateScore<bestScore){best=box;bestScore=candidateScore;}
 }
 return best;
}

// The formation still advances every frame. A clear label can follow it for
// a few pixels without rescoring all 49 placements against every castle. Test
// the translated box against the current obstacles/other labels each time;
// camera changes, new crowding or a six-pixel move trigger the full placement.
// If no clear placement exists, retain that fallback for at most one pixel;
// rescoring 49 equally blocked alternatives at subpixel steps adds only jitter.
function createLabelLayout(){
 let previous=null;
 return function layout(point,options={}){
  const {width,height,occupied=[],labelWidth=156,labelHeight=42}=options;
  const score=options.scoreObstacles||obstacleScorer(options.obstacles||[]);
  if(previous&&previous.width===width&&previous.height===height&&previous.labelWidth===labelWidth&&previous.labelHeight===labelHeight&&previous.score===score){
   const dx=point.x-previous.point.x,dy=point.y-previous.point.y;
   if(dx*dx+dy*dy<=36){
    const box={x:clamp(previous.box.x+dx,8,Math.max(8,width-labelWidth-8)),y:clamp(previous.box.y+dy,8,Math.max(8,height-labelHeight-8)),width:labelWidth,height:labelHeight};
    const blocked=score(box),crowded=occupied.some(other=>overlap(box,other))||overlap(box,{x:point.x-40,y:point.y-72,width:80,height:76});
    if(!crowded&&(!blocked||previous.blocked>0&&dx*dx+dy*dy<=1))return box;
   }
  }
  const box=placeLabel(point,{...options,scoreObstacles:score});
  previous={point:{...point},box,width,height,labelWidth,labelHeight,score,blocked:score(box)};return box;
 };
}

function soldier(index,leader=false){
 const offset=[[-4,20,.79],[17,5,.79],[38,18,.82],[15,30,1]][index];
 return `<g transform="translate(${offset[0]} ${offset[1]}) scale(${offset[2]})"><g class="sg-march-soldier" style="--march-step-delay:-${index*.19}s"><ellipse class="sg-march-shadow" cx="15" cy="47" rx="12" ry="3"/><g class="sg-march-body"><path class="sg-march-pole" d="M7 36V-6"/><g class="sg-march-banner"><path d="M7-5H19L18 10H7Z"/><path class="sg-march-banner-mark" d="M10-1h6M10 3h6M13-2v9"/></g><g class="sg-march-leg sg-march-leg-back"><path d="m14 31 5 8-3 7"/><path class="sg-march-foot" d="m16 46 5 1"/></g><g class="sg-march-leg sg-march-leg-front"><path d="m14 31-4 8 2 7"/><path class="sg-march-foot" d="m12 46 5 1"/></g><path class="sg-march-sleeve" d="m9 20-5 9 8 2m9-11 5 9 5-5"/><path class="sg-march-armor" d="m9 18 12 1 2 13-4 5H8l-2-5Z"/><path class="sg-march-lacing" d="M8 24h13M7 28h15M8 32h13M13 20v13"/><path class="sg-march-face" d="m11 9 10 1-1 8-5 3-5-5Z"/><path class="sg-march-helmet" d="M6 11 9 4l8-3 7 6 2 5-9 2Z"/><path class="sg-march-neckguard" d="m8 11-2 8 5-1 1-5"/><path class="sg-march-crest" d="m12 6-4-7 7 5 7-5-3 8"/><path class="sg-march-eye" d="m18 13 3-.2"/><g class="sg-march-spear"><path d="m28 43 2-39"/><path class="sg-march-spearhead" d="m28 5 3-10 1 10Z"/></g>${leader?'<path class="sg-march-command-cord" d="m9 21 11 9"/>':''}</g></g></g>`;
}
function formationMarkup(){return `<svg class="sg-march-army" viewBox="-12 -8 94 94" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${[0,1,2,3].map(index=>soldier(index,index===3)).join('')}</svg>`;}
function mount(surface,options={}){
 const doc=surface?.ownerDocument||global.document;if(!surface?.appendChild||!doc?.createElement||typeof options.project!=='function')return null;
 const project=options.project,entries=new Map(),clockNow=()=>global.performance?.now?.()??Date.now();
 const raf=global.requestAnimationFrame?.bind(global)||(callback=>global.setTimeout(()=>callback(clockNow()),FRAME_MS)),caf=global.cancelAnimationFrame?.bind(global)||global.clearTimeout?.bind(global);
 let destroyed=false,frame=null,anchor={},anchorAt=clockNow(),viewport=null,projectionRevision=0,intersecting=true,lastPaint=-Infinity,media=global.matchMedia?.('(prefers-reduced-motion: reduce)'),observer=null;
 const compactMedia=global.matchMedia?.('(max-width:600px)');
 const layer=doc.createElement('div');layer.setAttribute('class','sg-march-layer');layer.setAttribute('data-map-marches','');layer.setAttribute('role','group');layer.setAttribute('aria-label','あなたの進軍部隊');layer.setAttribute('hidden','');
 const svg=(name)=>doc.createElementNS?doc.createElementNS('http://www.w3.org/2000/svg',name):doc.createElement(name);
 const routes=svg('svg');routes.setAttribute('class','sg-march-routes');routes.setAttribute('aria-hidden','true');layer.appendChild(routes);
 surface.insertBefore(layer,surface.querySelector?.('[data-map-markers]')||null);
 const attribute=(node,name,value)=>{const text=String(value);if(node.getAttribute(name)!==text)node.setAttribute(name,text);};
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 const style=(node,name,value)=>{if(name.startsWith('--')){if(node.style.getPropertyValue(name)!==value)node.style.setProperty(name,value);}else if(node.style[name]!==value)node.style[name]=value;};
 const active=()=>!destroyed&&surface.isConnected!==false&&!doc.hidden&&intersecting&&!surface.closest?.('[hidden],[inert],dialog:not([open])');
 const screen=point=>{if(!viewport)return null;const value=project(point.lon,point.lat);if(!Array.isArray(value)||!value.every(finite))return null;const {view,width,height}=viewport;return{x:(value[0]-view.x)/view.width*width,y:(value[1]-view.y)/view.height*height};};
 function cancel(){if(frame!==null){caf?.(frame);frame=null;}}
 function makeEntry(row,slot){
  const group=svg('g');group.setAttribute('data-march-route',row.id);group.style.setProperty('--march-color',colors[slot%colors.length]);
  const full=svg('path'),trail=svg('path'),source=svg('circle'),target=svg('circle'),leader=svg('path');full.setAttribute('class','sg-march-route');trail.setAttribute('class','sg-march-trail');source.setAttribute('class','sg-march-source');source.setAttribute('r','3');target.setAttribute('class','sg-march-target');target.setAttribute('r','8');leader.setAttribute('class','sg-march-label-link');group.appendChild(full);group.appendChild(trail);group.appendChild(source);group.appendChild(target);group.appendChild(leader);routes.appendChild(group);
  const unit=doc.createElement('div');unit.setAttribute('class','sg-march-unit');unit.setAttribute('data-march-unit',row.id);unit.setAttribute('role','img');unit.style.setProperty('--march-color',colors[slot%colors.length]);unit.style.setProperty('--march-slot',String(slot));
  unit.innerHTML='<i class="sg-march-location" aria-hidden="true"></i><span class="sg-march-figure" aria-hidden="true">'+formationMarkup()+'</span><span class="sg-march-label" aria-hidden="true"><b class="sg-march-number"></b><span class="sg-march-destination"></span><small class="sg-march-progress"></small></span>';
  layer.appendChild(unit);
  const entry={row,slot,group,full,trail,source,target,leader,unit,figure:unit.querySelector('.sg-march-figure'),label:unit.querySelector('.sg-march-label'),name:unit.querySelector('.sg-march-destination'),counter:unit.querySelector('.sg-march-progress'),samples:[],screenSamples:[],lengths:[],length:0,geometryKey:'',layoutLabel:createLabelLayout()};
  text(unit.querySelector('.sg-march-number'),String(slot+1));return entry;
 }
 function geometry(entry){
  const row=entry.row,key=[row.source.lon,row.source.lat,row.target.lon,row.target.lat].join(',');
  if(entry.geometryKey!==key){entry.geometryKey=key;entry.projectionRevision=-1;entry.samples=Array.from({length:49},(_,index)=>greatCirclePoint(row.source,row.target,index/48)).filter(Boolean);}
  if(!viewport||entry.samples.length!==49||entry.projectionRevision===projectionRevision)return;
  const points=entry.samples.map(screen);if(points.some(point=>!point))return;
  entry.projectionRevision=projectionRevision;
  entry.screenSamples=points;entry.lengths=[0];
  for(let i=1;i<points.length;i++)entry.lengths.push(entry.lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
  entry.length=entry.lengths[entry.lengths.length-1];
  const path=points.map((point,index)=>(index?'L':'M')+point.x.toFixed(2)+','+point.y.toFixed(2)).join('');attribute(entry.full,'d',path);attribute(entry.trail,'d',path);
  for(const [node,point]of [[entry.source,points[0]],[entry.target,points[points.length-1]]]){attribute(node,'cx',point.x.toFixed(2));attribute(node,'cy',point.y.toFixed(2));}
 }
 function render(stamp=clockNow()){
  if(destroyed||!viewport)return false;
  const visible=active(),clock=clockAt(anchor,stamp-anchorAt),positioned=[],{width,height}=viewport;
  attribute(layer,'data-motion',visible&&!media?.matches?'running':'paused');
  if(!visible)return false;
  let animate=false;
  for(const entry of [...entries.values()].sort((a,b)=>a.slot-b.slot)){
   const row=entry.row,state=progressAt(row,clock),point=state&&greatCirclePoint(row.source,row.target,state.progress),position=point&&screen(point);if(!position)continue;
   const {progress,remainingMs,arriving}=state,onscreen=position.x>-100&&position.x<width+100&&position.y>-100&&position.y<height+100;
   const advancing=row.timeBasis==='real'?finite(anchor.realNowMs):anchor.running!==false&&finite(anchor.elapsedMs)&&finite(anchor.speed)&&anchor.speed>0;
   const moving=advancing&&!arriving;animate=animate||onscreen&&moving;
   attribute(entry.unit,'data-visible',onscreen?'true':'false');attribute(entry.unit,'data-moving',moving?'true':'false');attribute(entry.unit,'data-progress',progress.toFixed(6));
   style(entry.unit,'transform',`translate3d(${position.x.toFixed(2)}px,${position.y.toFixed(2)}px,0)`);
   const nextPoint=greatCirclePoint(row.source,row.target,Math.min(1,progress+.001)),next=nextPoint&&screen(nextPoint),direction=next&&Math.abs(next.x-position.x)>.001?next.x>=position.x?1:-1:row.target.lon>=row.source.lon?1:-1;
   style(entry.figure,'--march-facing',String(direction));
   const step=progress*(entry.lengths.length-1),index=Math.min(Math.floor(step),entry.lengths.length-2),length=index>=0?entry.lengths[index]+(entry.lengths[index+1]-entry.lengths[index])*(step-index):0;
   attribute(entry.trail,'stroke-dasharray',`${length.toFixed(3)} ${(entry.length+1).toFixed(3)}`);
   // Number and label remain separate when different armies share a route.
   const overlap=positioned.filter(other=>Math.abs(other.x-position.x)<65&&Math.abs(other.y-position.y)<55).length;
   const showLabel=entries.size<=12||onscreen&&positioned.length<12;style(entry.label,'display',showLabel?'':'none');
   const box=showLabel?entry.layoutLabel(position,{width,height,scoreObstacles:viewport.scoreObstacles,occupied:positioned.map(other=>other.box),labelWidth:compactMedia?.matches?144:156}):{x:position.x,y:position.y,width:0,height:0};
   style(entry.label,'transform',`translate(${(box.x-position.x).toFixed(1)}px,${(box.y-position.y).toFixed(1)}px)`);
   const linkX=clamp(position.x,box.x,box.x+box.width),linkY=clamp(position.y,box.y,box.y+box.height),far=Math.hypot(linkX-position.x,linkY-position.y)>30;
   attribute(entry.leader,'d',onscreen&&far?`M${position.x.toFixed(1)},${position.y.toFixed(1)}L${linkX.toFixed(1)},${linkY.toFixed(1)}`:'');
   style(entry.figure,'--march-fan',overlap?((overlap%2?-1:1)*overlap*12)+'px':'0px');
   if(showLabel)positioned.push({...position,box});
   const percent=Math.floor(progress*100),paused=row.timeBasis==='world'&&clock.running===false;
   text(entry.name,row.targetName);text(entry.counter,arriving?'確認中':paused?'停止 · '+percent+'%':percent+'%');
   // Accessibility descriptions change at second/percentage boundaries, while
   // troop positions continue at 30 FPS. Avoid constructing locale formatters
   // and large identical sentences on every animation frame.
   const remaining=Math.ceil(remainingMs/1000),statusKey=[remaining,percent,paused,arriving].join(',');
   if(entry.statusKey!==statusKey){
    const distance=(row.distanceKm*progress).toLocaleString('ja-JP',{maximumFractionDigits:1}),time=remaining>=60?Math.floor(remaining/60)+'分'+remaining%60+'秒':remaining+'秒';
    attribute(entry.unit,'aria-label',`${entry.description}${percent}%、${distance} / ${entry.distanceLabel} km。${arriving?'到着を確認中':paused?'共通時間が停止中':'残り'+time}。`);entry.statusKey=statusKey;
   }
  }
  return animate&&!media?.matches;
 }
 function schedule(){if(frame===null&&active()&&viewport&&entries.size&&!media?.matches)frame=raf(tick);}
 function tick(stamp){frame=null;if(!active())return;const current=finite(stamp)?stamp:clockNow();if(current-lastPaint<(entries.size>12?100:FRAME_MS)){schedule();return;}lastPaint=current;if(render(current))schedule();}
 function repaint(){cancel();if(render())schedule();}
 const visibility=()=>{if(!active()){cancel();attribute(layer,'data-motion','paused');}else repaint();};
 doc.addEventListener?.('visibilitychange',visibility);media?.addEventListener?.('change',visibility);
 if(global.IntersectionObserver){observer=new global.IntersectionObserver(records=>{const record=records.find(row=>row.target===surface);if(record){intersecting=record.isIntersecting;visibility();}});observer.observe(surface);}
 return{
  update(value={}){
   if(destroyed)return;anchor={...(value.clock||{})};anchorAt=clockNow();
   const rows=normalizeMarches(value.marches),ids=new Set(rows.map(row=>row.id));
   for(const [id,entry]of entries)if(!ids.has(id)){entry.unit.remove();entry.group.remove();entries.delete(id);}
   for(const row of rows){let entry=entries.get(row.id);if(!entry){const occupied=new Set([...entries.values()].map(item=>item.slot));entry=makeEntry(row,Array.from({length:MAX_SALVO_MARCHES},(_,i)=>i).find(slot=>!occupied.has(slot))??0);entries.set(row.id,entry);}
    const prior=entry.row;
    if(!entry.description||['troops','sourceName','targetName','phase','distanceKm'].some(key=>prior[key]!==row[key])){entry.description=`第${entry.slot+1}隊、${row.troops.toLocaleString('ja-JP')}人。${row.sourceName}から${row.targetName}へ${row.phase==='returning'?'帰還':'進軍'}。`;entry.distanceLabel=row.distanceKm.toLocaleString('ja-JP',{maximumFractionDigits:1});entry.statusKey=null;}
    entry.row=row;geometry(entry);}
   if(entries.size)layer.removeAttribute('hidden');else layer.setAttribute('hidden','');repaint();
  },
  setView(value){
   if(destroyed)return;const view=value?.view,width=value?.width,height=value?.height;
   if(!view||![view.x,view.y,view.width,view.height,width,height].every(finite)||view.width<=0||view.height<=0||width<=0||height<=0)return;
   if(!viewport||viewport.width!==width||viewport.height!==height||['x','y','width','height'].some(key=>viewport.view[key]!==view[key]))projectionRevision++;
   const obstacles=cleanObstacles(value.obstacles),sameObstacles=viewport?.obstacles.length===obstacles.length&&obstacles.every((box,index)=>['x','y','width','height'].every(key=>viewport.obstacles[index][key]===box[key]));
   const sameView=viewport&&viewport.width===width&&viewport.height===height&&['x','y','width','height'].every(key=>viewport.view[key]===view[key]);
   const scoreObstacles=sameView&&sameObstacles?viewport.scoreObstacles:obstacleScorer(obstacles);
   viewport={view:{...view},width,height,obstacles,scoreObstacles};attribute(routes,'viewBox',`0 0 ${width} ${height}`);for(const entry of entries.values())geometry(entry);repaint();
  },
  getBounds(){
   const points=[...entries.values()].flatMap(entry=>entry.samples.map(point=>project(point.lon,point.lat))).filter(point=>Array.isArray(point)&&point.length===2&&point.every(finite));
   if(!points.length)return null;
   const xs=points.map(point=>point[0]),ys=points.map(point=>point[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
   const width=Math.max(.1,maxX-minX),height=Math.max(.1,maxY-minY);return{x:(minX+maxX-width)/2,y:(minY+maxY-height)/2,width,height};
  },
  destroy(){if(destroyed)return;destroyed=true;cancel();doc.removeEventListener?.('visibilitychange',visibility);media?.removeEventListener?.('change',visibility);observer?.disconnect();entries.clear();layer.remove();}
 };
}
const api={mount,greatCirclePoint,routeEndpoints,normalizeMarches,clockAt,progressAt,placeLabel,createLabelLayout,formationMarkup};global.SengokuMarchMap=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
