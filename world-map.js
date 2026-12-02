/* 戦国VS — actual coastlines, Web Mercator geography and castle coordinates.
 * Geographic data is supplied by map-data.js; no schematic fallback is drawn.
 */
(function(global){
'use strict';
const RAD=Math.PI/180,EARTH=6378137,ORIGIN_LON=135,ORIGIN_LAT=36;
const merc=lat=>Math.log(Math.tan(Math.PI/4+Math.max(-85.05112878,Math.min(85.05112878,lat))*RAD/2))/RAD;
const ORIGIN_Y=merc(ORIGIN_LAT),savedViews=new Map(),mounted=new WeakMap(),activeKeys=new Map(),pathCache=new WeakMap();
let sequence=0;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const rounded=value=>Math.round(value*1000)/1000;
const ownerLabel=marker=>typeof marker?.ownerLabel==='string'?marker.ownerLabel.trim():'';
const ownerRelation=marker=>['self','ally','other','shared','vacant','unknown'].includes(marker?.ownerRelation)?marker.ownerRelation:'';
const castleIdentity=marker=>[marker.name,ownerLabel(marker)].filter(Boolean).join(' · ');
function project(lon,lat){return[(Number(lon)-ORIGIN_LON)*100,-(merc(Number(lat))-ORIGIN_Y)*100];}
function unproject(x,y){return[Number(x)/100+ORIGIN_LON,(2*Math.atan(Math.exp((ORIGIN_Y-Number(y)/100)*RAD))-Math.PI/2)/RAD];}
function projectBounds(bounds){
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(finite))return null;
  const nw=project(bounds[0],bounds[3]),se=project(bounds[2],bounds[1]);
  return{x:nw[0],y:nw[1],width:se[0]-nw[0],height:se[1]-nw[1]};
}
function geometryPath(input){
  if(!input||typeof input!=='object')return'';
  if(pathCache.has(input))return pathCache.get(input);
  const line=(coordinates,close=false)=>{
    if(!Array.isArray(coordinates))return'';
    const points=coordinates.filter(p=>Array.isArray(p)&&finite(p[0])&&finite(p[1])).map(p=>project(p[0],p[1]));
    return points.length<2?'':points.map((p,i)=>(i?'L':'M')+rounded(p[0])+','+rounded(p[1])).join('')+(close?'Z':'');
  };
  let result='';
  if(input.type==='FeatureCollection')result=(input.features||[]).map(geometryPath).join('');
  else if(input.type==='Feature')result=geometryPath(input.geometry);
  else if(input.type==='GeometryCollection')result=(input.geometries||[]).map(geometryPath).join('');
  else if(input.type==='Polygon')result=(input.coordinates||[]).map(ring=>line(ring,true)).join('');
  else if(input.type==='MultiPolygon')result=(input.coordinates||[]).flatMap(polygon=>polygon.map(ring=>line(ring,true))).join('');
  else if(input.type==='LineString')result=line(input.coordinates);
  else if(input.type==='MultiLineString')result=(input.coordinates||[]).map(coords=>line(coords)).join('');
  pathCache.set(input,result);return result;
}
function fitBounds(bounds,width,height,padding=48){
  const w=Math.max(1,width),h=Math.max(1,height),innerW=Math.max(1,w-padding*2),innerH=Math.max(1,h-padding*2);
  const scale=Math.max(Math.max(bounds.width,1)/innerW,Math.max(bounds.height,1)/innerH);
  return{x:bounds.x+bounds.width/2-scale*w/2,y:bounds.y+bounds.height/2-scale*h/2,width:scale*w,height:scale*h};
}
function zoomAt(view,factor,anchor,width,height){
  const x=anchor[0]/Math.max(1,width),y=anchor[1]/Math.max(1,height),w=view.width*factor,h=view.height*factor;
  return{x:view.x+view.width*x-w*x,y:view.y+view.height*y-h*y,width:w,height:h};
}
function pointsBounds(points,minSpan=30){
  if(!points.length)return null;
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  return{x:(left+right)/2-Math.max(minSpan,right-left)/2,y:(top+bottom)/2-Math.max(minSpan,bottom-top)/2,width:Math.max(minSpan,right-left),height:Math.max(minSpan,bottom-top)};
}
function castlePoints(castles,coordinates,options={}){
  const index=Array.isArray(coordinates)?Object.fromEntries(coordinates.map(p=>[p.id,p])):coordinates||{};
  return(castles||[]).flatMap(castle=>{
    const source=index[castle.id]||castle.geo||castle.coordinates||castle;
    const lon=Number(Array.isArray(source)?source[0]:source.lon??source.lng??source.longitude),lat=Number(Array.isArray(source)?source[1]:source.lat??source.latitude);
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<120||lon>151||lat<20||lat>48)return[];
    const [x,y]=project(lon,lat),own=castle.owner===options.clan,ally=(options.treaties?.[castle.owner]||0)>(options.turn||0);
    const sharedCourt=castle.id===(global.SENGOKU_DATA?.staffBaseId||'kyoto_gosho')&&options.canAccessCourtEstate===true&&castle.courtShared===true;
    const sento=castle.id===(global.SENGOKU_DATA?.retiredBaseId||'sento_gosho'),muromachi=castle.id===(global.SENGOKU_DATA?.muromachiBaseId||'muromachi_dono');
    const restrictedLabel=sharedCourt?'共同領地':muromachi?'室町殿の上皇専用':sento?'上皇・法皇の御所':['edo',global.SENGOKU_DATA?.staffBaseId||'kyoto_gosho'].includes(castle.id)?'選択不可':'';
    const restricted=castle.id==='edo'&&options.isAdmin!==true||castle.id===(global.SENGOKU_DATA?.staffBaseId||'kyoto_gosho')&&(options.isStaff!==true||options.isAdmin===true)&&!sharedCourt||sento&&options.isSento!==true||muromachi&&options.isSecondaryOperator!==true;
    return[{...castle,lon,lat,x,y,own,ally,selected:castle.id===options.selectedId,home:castle.id===options.homeId,restrictedLabel,disabled:castle.disabled===true||restricted&&options.allowRestrictedSelection!==true,accuracy:source.accuracy||castle.accuracy||'',sourceURL:source.sourceURL||source.sourceUrl||''}];
  });
}
function layoutMarkers(points,view,width,height,{distance=27,labels=true,markerSize=20}={}){
  const symbolSize=Math.max(20,Math.min(80,Number(markerSize)||20));
  const visible=points.map(point=>({...point,sx:(point.x-view.x)/view.width*width,sy:(point.y-view.y)/view.height*height})).filter(p=>p.sx>-30&&p.sx<width+30&&p.sy>-30&&p.sy<height+30);
  // Complete-link groups have a bounded on-screen diameter. A chain of nearby
  // castles must never merge distant provinces into a single nation-wide cluster.
  const groups=[],nearby=[];let firstNearby=0;
  for(const point of [...visible].sort((a,b)=>a.sx-b.sx||a.sy-b.sy||a.id.localeCompare(b.id))){
    if(point.selected||point.home||distance<=0){groups.push([point]);continue;}
    // Points arrive in increasing x order. Complete-link membership requires
    // being within distance of the group's leftmost member too. Once that
    // member is too far left, this group cannot accept this or any later point.
    while(firstNearby<nearby.length&&point.sx-nearby[firstNearby][0].sx>=distance)firstNearby++;
    let best=null,bestDistance=Infinity;
    for(let index=firstNearby;index<nearby.length;index++){
      const group=nearby[index];
      if(!group.every(member=>Math.hypot(member.sx-point.sx,member.sy-point.sy)<distance))continue;
      const cx=group.reduce((n,p)=>n+p.sx,0)/group.length,cy=group.reduce((n,p)=>n+p.sy,0)/group.length,d=Math.hypot(point.sx-cx,point.sy-cy);
      if(d<bestDistance){best=group;bestDistance=d;}
    }
    if(best)best.push(point);else{const group=[point];groups.push(group);nearby.push(group);}
  }
  const markers=groups.map(group=>{
    if(group.length===1)return{...group[0],key:group[0].id,points:group,cluster:false,priority:group[0].selected?100:group[0].home?90:group[0].own?60:group[0].reachable?40:20};
    const ids=group.map(p=>p.id).sort();return{key:'group-'+ids.join('-'),points:group,cluster:true,sx:group.reduce((n,p)=>n+p.sx,0)/group.length,sy:group.reduce((n,p)=>n+p.sy,0)/group.length,own:group.some(p=>p.own),reachable:group.some(p=>p.reachable),priority:30,bounds:pointsBounds(group)};
  }).sort((a,b)=>b.priority-a.priority||a.key.localeCompare(b.key));
  const occupied=markers.map(m=>{const size=m.cluster?36:symbolSize;return{x:m.sx-size/2,y:m.sy-size/2,width:size,height:size};});
  const overlaps=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
  for(const marker of markers){
    if(marker.cluster||!labels&&!marker.selected&&!marker.home)continue;
    const ownership=ownerLabel(marker),nameWidth=Array.from(marker.name||'').length*13+14;
    const w=Math.max(1,Math.min(width-18,ownership?236:196,Math.max(44,nameWidth,ownership?Array.from(ownership).length*14+18:0))),h=ownership?46:25;
    const half=symbolSize/2,choices=[{x:marker.sx+half+5,y:marker.sy-h/2,width:w,height:h},{x:marker.sx-w-half-5,y:marker.sy-h/2,width:w,height:h},{x:marker.sx-w/2,y:marker.sy-half-h-2,width:w,height:h},{x:marker.sx-w/2,y:marker.sy+half+9,width:w,height:h}];
    let box=choices.find(r=>r.x>8&&r.x+r.width<width-8&&r.y>54&&r.y+r.height<height-66&&!occupied.some(o=>overlaps(r,o)));
    // Home/selection may relax edge margins, but large artwork and existing
    // labels must stay clear. Preserve the original compact-symbol fallback.
    if(!box&&(marker.selected||marker.home))box=choices.find(r=>r.x>3&&r.x+r.width<width-3&&r.y>4&&r.y+r.height<height-4&&(symbolSize<=20||!occupied.some(o=>overlaps(r,o))));
    if(box){marker.label={x:box.x-marker.sx,y:box.y-marker.sy,width:box.width,height:box.height};occupied.push(box);}
  }
  return markers;
}
function layoutBranches(markers,branches,{distance=84}={}){
  const vectors={north:[0,-1,90],east:[1,0,180],south:[0,1,270],west:[-1,0,0]},parents=new Map(markers.filter(marker=>!marker.cluster).map(marker=>[marker.id,marker])),seen=new Set(),offset=Math.max(64,Math.min(120,Number(distance)||84));
  return(Array.isArray(branches)?branches:[]).flatMap(branch=>{const parent=parents.get(branch.parentCastleId),vector=vectors[branch.direction];if(!parent||!vector||typeof branch.id!=='string'||seen.has(branch.id)||!['edo','nijo','osaka','nagoya'].includes(branch.parentCastleId))return[];seen.add(branch.id);return[{id:'branch:'+branch.id,key:'branch:'+branch.id,branchId:branch.id,branch:true,parentCastleId:branch.parentCastleId,direction:branch.direction,name:String(branch.name||'支拠点'),level:Math.max(0,Number(branch.level)||0),fallen:branch.fallen===true,building:branch.building===true,own:parent.own,ally:parent.ally,ownerLabel:ownerLabel(parent),ownerRelation:ownerRelation(parent),disabled:parent.disabled,restrictedLabel:parent.restrictedLabel,reachable:false,cluster:false,home:false,selected:false,priority:parent.priority-1,sx:parent.sx+vector[0]*offset,sy:parent.sy+vector[1]*offset,branchDistance:offset,branchAngle:vector[2]}];});
}
function scaleForView(view,pixels){
  const [,lat]=unproject(view.x+view.width/2,view.y+view.height/2),metersPerPixel=view.width/Math.max(1,pixels)/100*EARTH*RAD*Math.cos(lat*RAD);
  const wanted=metersPerPixel*100,power=10**Math.floor(Math.log10(Math.max(1,wanted)));
  const meters=[1,2,5,10].map(value=>value*power).filter(value=>value<=wanted).at(-1)||power;
  return{meters,pixels:meters/metersPerPixel,label:meters>=1000?(meters/1000).toLocaleString('ja-JP')+' km':Math.round(meters)+' m',latitude:lat};
}
const iconPaths={plus:'M12 5v14M5 12h14',minus:'M5 12h14',fit:'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',home:'m3 11 9-8 9 8M5 9v12h14V9M10 21v-7h4v7',castle:'M3 20h18M5 20V10l7-5 7 5v10M3 10h18M9 5l3-3 3 3M9 14h6M10 20v-3h4v3',layers:'m3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5',route:'M4 5a2 2 0 1 0 0 .01M20 19a2 2 0 1 0 0 .01M6 5h9a4 4 0 0 1 0 8H9a3 3 0 0 0 0 6h9',label:'M3 5h18M12 5v15M8 20h8',focus:'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M12 8v8M8 12h8',north:'m12 2 7 18-7-4-7 4 7-18Z'};
const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[name]||iconPaths.castle}"/></svg>`;
function markerPresentation(marker,options={}){
  let appearance=null;
  // Presentation is supplied by a trusted local view; public text must be
  // escaped by that renderer. Views without an appearance callback keep
  // their original symbols.
  try{if(!marker.cluster&&typeof options.markerAppearance==='function')appearance=options.markerAppearance(marker);}catch(_){}
  const custom=Boolean(appearance&&typeof appearance.html==='string'&&appearance.html);
  const label=marker.cluster?`${marker.points.length}${options.countUnit||'城'}の地域を拡大：${marker.points.map(castleIdentity).join('、')}`:`${marker.name} ${marker.owner||''} ${marker.home?'本拠 ':''}${marker.disabled?(marker.restrictedLabel||'専用拠点')+' ':''}${marker.reachable?'進軍可能 ':''}Lv.${marker.level||1}`;
  const supplied=custom&&typeof appearance.label==='string'?appearance.label:label,ownership=ownerLabel(marker);
  return{custom,html:custom?appearance.html:marker.cluster?`<b>${marker.points.length}</b>`:marker.home?icon('home'):icon('castle'),label:ownership&&!supplied.includes(ownership)?supplied+' · '+ownership:supplied};
}
function safeUrl(value){return typeof value==='string'&&/^(?:https?:\/\/|(?:\.\/)?assets\/|data:image\/)/i.test(value)?value:'';}
// Geography is shared by every map view. Load it only when a view needs it,
// retaining the latest redraw callback if data changes while it is in flight.
let geographyRequest;
const geographyViews = new WeakMap();
function prepareGeography(container, redraw) {
  if (global.SENGOKU_GEOGRAPHY?.land) return true;
  const doc = container?.ownerDocument;
  const src = doc?.querySelector?.('meta[name="sengoku-geography"]')?.content;
  if (!src || !/^map-data\.js\?v=[a-f0-9]{12}$/.test(src)) return true;
  const waiting = geographyViews.get(container);
  if (waiting) { waiting.redraw = redraw; return false; }
  const view = {redraw};
  geographyViews.set(container, view);
  container.innerHTML = '<p class="sg-map-unavailable" role="status">地形を読み込んでいます。</p>';
  if (!geographyRequest) {
    geographyRequest = new Promise((resolve, reject) => {
      const script = doc.createElement('script');
      script.src = src;
      script.onload = () => {
        script.remove();
        if (global.SENGOKU_GEOGRAPHY?.land) resolve();
        else reject(new Error('Missing map data'));
      };
      script.onerror = () => { script.remove(); reject(new Error('Map download failed')); };
      doc.head.append(script);
    }).catch(error => { geographyRequest = null; throw error; });
  }
  geographyRequest.then(() => {
    geographyViews.delete(container);
    if (container.isConnected) view.redraw();
  }, () => {
    if (!container.isConnected) { geographyViews.delete(container); return; }
    container.innerHTML = '<div class="sg-map-unavailable"><p>地形を読み込めませんでした。</p><button type="button" class="button">地形を再読み込み</button></div>';
    container.querySelector('button').addEventListener('click', () => {
      geographyViews.delete(container);
      view.redraw();
    }, {once:true});
  });
  return false;
}
// Campaign bookmarks live outside the game save. Each castle has its own key so
// two tabs can update different castles without replacing one another's lists.
function watchScope(){
  const bridge=global.SengokuBridge,state=bridge?.getState?.();
  const campaign=state?.walking?.campaignId||state?.campaignId;
  if(!campaign||bridge.hasStarted?.()===false)return '';
  const access=global.SengokuSocial?.getExpansionContext?.()||{};
  if(access.pending||access.banned||access.playerId&&access.user?.id!==access.playerId)return '';
  return 'sengoku.watch.1.'+JSON.stringify([access.playerId||'local',campaign,state.home,state.clan])+':';
}

function mountWatchlist(container,listen,points,selectedId,visit){
  const opener=container.querySelector('[data-watch-open]'),panel=container.querySelector('[data-watch-panel]');
  const closeButton=panel.querySelector('[data-watch-close]'),toggle=panel.querySelector('[data-watch-toggle]');
  const list=panel.querySelector('[data-watch-list]'),status=panel.querySelector('[data-watch-status]');
  let scope='',pinned=new Set(),lastRows='',readFailed=false;
  panel.hidden=true;
  function read(next){
    scope=next;pinned=new Set();readFailed=false;
    if(!scope)return;
    try{
      const storage=global.localStorage;
      for(const point of points())if(storage.getItem(scope+point.id)==='1')pinned.add(point.id);
    }catch(_){readFailed=true;}
  }
  function refresh(){
    if(panel.hidden)return;
    const next=watchScope();
    if(next!==scope)read(next);
    const data=points(),current=data.find(point=>point.id===selectedId());
    const saved=Boolean(current&&pinned.has(current.id));
    toggle.disabled=!scope||readFailed||!current||current.disabled;
    toggle.setAttribute('aria-pressed',String(saved));
    toggle.textContent=current?(saved?current.name+'を登録解除':current.name+'を登録'):'城を選んで登録';
    const rows=data.filter(point=>pinned.has(point.id));
    const message=!scope?'領主と戦役を確認してから登録できます。':readFailed?'端末の保存領域を利用できません。':
      rows.length?'この端末に登録した城 '+rows.length+'件':'地図で城を選び、ここから登録できます。';
    if(status.textContent!==message)status.textContent=message;
    const html=rows.map(point=>{
      const relation=point.disabled?(point.restrictedLabel||'選択不可'):point.home?'本拠':point.own?'自領':point.ally?'同盟':point.reachable?'進軍候補':'他勢力';
      return `<li data-stable-key="${esc(point.id)}"><button type="button" data-watch-visit="${esc(point.id)}" aria-label="${esc(point.name)}を地図で表示"${point.disabled?' disabled':''}><b>${esc(point.name)}</b><small>${esc([point.region,point.owner,relation].filter(Boolean).join(' · '))} · ${Number(point.troops||0).toLocaleString('ja-JP')}兵</small></button><button type="button" data-watch-remove="${esc(point.id)}" aria-label="${esc(point.name)}を注目城から解除">解除</button></li>`;
    }).join('');
    if(html!==lastRows){
      if(global.SengokuStableDOM)global.SengokuStableDOM.patch(list,html);
      else list.innerHTML=html;
      lastRows=html;
    }
  }
  function close(returnFocus=true){
    panel.hidden=true;opener.setAttribute('aria-expanded','false');
    if(returnFocus)opener.focus({preventScroll:true});
  }
  function edit(castleId,add){
    if(!scope||scope!==watchScope()){refresh();return;}
    const point=points().find(row=>row.id===castleId);
    if(!point||add&&point.disabled)return;
    try{
      if(add){global.localStorage.setItem(scope+castleId,'1');pinned.add(castleId);}
      else{global.localStorage.removeItem(scope+castleId);pinned.delete(castleId);}
    }catch(_){status.textContent='端末に変更を保存できませんでした。';return;}
    refresh();
  }
  listen(opener,'click',()=>{
    if(!panel.hidden){close();return;}
    panel.hidden=false;opener.setAttribute('aria-expanded','true');read(watchScope());refresh();closeButton.focus({preventScroll:true});
  });
  listen(closeButton,'click',()=>close());
  listen(toggle,'click',()=>{
    if(!toggle.disabled)edit(selectedId(),toggle.getAttribute('aria-pressed')!=='true');
  });
  listen(list,'click',event=>{
    const button=event.target.closest?.('button');
    if(!button||button.disabled||!scope||scope!==watchScope()){refresh();return;}
    if(button.dataset.watchRemove){
      edit(button.dataset.watchRemove,false);
      if(!list.contains(button))closeButton.focus({preventScroll:true});
    }else if(button.dataset.watchVisit){
      const point=points().find(row=>row.id===button.dataset.watchVisit);
      if(point&&!point.disabled&&pinned.has(point.id)){close();visit(point);}
    }
  });
  listen(container,'keydown',event=>{
    if(!panel.hidden&&event.key==='Escape'&&!event.isComposing){
      event.preventDefault();event.stopPropagation();close();
    }
  });
  listen(container,'pointerdown',event=>{
    if(!panel.hidden&&!panel.contains(event.target)&&!opener.contains(event.target))close(false);
  });
  listen(global,'storage',event=>{
    if(panel.hidden||event.key!==null&&!event.key?.startsWith(scope))return;
    read(watchScope());refresh();
  });
  return refresh;
}

function mount(container,options={}){
  if(!container||typeof container.querySelector!=='function')return null;
  const previous=mounted.get(container);if(previous){previous.update(options);return previous;}
  const key=options.stateKey||'campaign-map';activeKeys.get(key)?.destroy();
  let opts={region:'all',clan:'',isAdmin:false,isStaff:false,turn:0,...options},geography=opts.geography||global.SENGOKU_GEOGRAPHY;
  const coordinates=()=>opts.coordinates||global.SENGOKU_CASTLE_COORDS||geography?.castles||{};
  const countryBounds=projectBounds(geography?.bounds||[122,24,149,46]),landPath=geometryPath(geography?.land);
  if(!landPath){container.innerHTML='<div class="sg-map-unavailable"><strong>地形データを読み込めませんでした</strong><p>ページを再読み込みしてください。拠点一覧からは城を選べます。</p></div>';return null;}
  const id='sengoku-geography-'+(++sequence),stored=savedViews.get(key);
  let width=800,height=600,baseView=fitBounds(countryBounds,width,height,28),view={...baseView},points=[],markersByKey=new Map(),marchObstacles=[],chromeObstacles=[],chromeDirty=true,frame=0,animation=0,destroyed=false,region=opts.region;
  let labels=stored?.labels!==false,routes=stored?.routes===true,terrain=stored?.terrain!==false,pointers=new Map(),gesture=null,dragged=false,clickUntil=0;
  // Entry can deliberately start at home while retaining the player's layer
  // choices. Only the first measured mount uses this; live updates and later
  // resizes keep the camera the player is currently exploring.
  let firstSize=true,tooltipKey=null,lastView=opts.restoreView===false?null:stored?.camera||null,routePoints=null,routeRegion='',routeContent='',countText='',presentationVersion=0,chromeScaleKey='';
  const seaLabels=[[134.3,39.1,'日 本 海'],[143.1,33.1,'太 平 洋'],[126.4,29.2,'東 シ ナ 海'],[144.3,45.5,'オホーツク海']].map(([lon,lat,name])=>{const [x,y]=project(lon,lat);return{x,y,name,size:name.length>6?14:18};});
  const seaMarkup=seaLabels.map(({x,y,name})=>`<text x="${x}" y="${y}" text-anchor="middle">${name}</text>`).join('');
  const sourceList=(geography.sources||[]).map(source=>{const url=safeUrl(source.url||source.href);return url?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(source.label||source.name||'地図出典')}</a>`:'';}).filter(Boolean).join('<span>·</span>');
  const terrainEntries=Array.isArray(geography.terrain)?geography.terrain:geography.terrain?.images||geography.terrain?.layers||[geography.terrain].filter(Boolean);
  const terrainHtml=terrainEntries.map(layer=>{
    const projection=String(layer.projection?.type||layer.projection||'mercator').toLowerCase(),url=safeUrl(layer.url||layer.src);
    const bounds=projectBounds(layer.bounds);if(!url||!bounds||!['mercator','webmercator','web-mercator','epsg:3857'].includes(projection))return'';
    return`<image data-terrain-kind="${layer.kind==='color'?'color':'hillshade'}" href="${esc(url)}" x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" preserveAspectRatio="none"/>`;
  }).join('');
  const button=(action,title,symbol,pressed)=>`<button type="button" class="sg-map-control" data-map-action="${action}" title="${title}" aria-label="${title}"${pressed===undefined?'':` aria-pressed="${pressed}"`}>${icon(symbol)}</button>`;
  const enableWatch=options.stateKey==='campaign-map';
  const watchOpener=enableWatch?`<button type="button" class="sg-watch-opener" data-watch-open aria-controls="${id}-watch" aria-expanded="false">注目城</button>`:'';
  const watchPanel=enableWatch?`<section class="sg-watch-panel" data-watch-panel id="${id}-watch" aria-label="注目城" hidden><header><h3>注目城</h3><button type="button" data-watch-close>閉じる</button></header><button type="button" data-watch-toggle aria-pressed="false"></button><p role="status" data-watch-status></p><ul data-watch-list></ul></section>`:'';
  container.classList.add('sg-map-host');
  container.innerHTML=`<div class="sg-map"><div class="sg-map-surface" tabindex="0" role="group" aria-label="${esc(opts.surfaceLabel||'日本の実地形と城の地図。矢印キーで移動、プラス・マイナスで拡大縮小、Homeで本拠へ。')}"><svg class="sg-map-geography" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${id}-sea" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#153b49"/><stop offset=".55" stop-color="#0b2739"/><stop offset="1" stop-color="#061b2e"/></linearGradient><linearGradient id="${id}-land" x1="0" y1="0" x2=".4" y2="1"><stop stop-color="#82906c"/><stop offset=".5" stop-color="#708366"/><stop offset="1" stop-color="#526f55"/></linearGradient><clipPath id="${id}-clip"><path d="${landPath}" fill-rule="evenodd"/></clipPath></defs><rect data-map-ocean fill="url(#${id}-sea)"/><g data-map-grid class="sg-map-grid"><path></path></g><path class="sg-map-coast-shadow" d="${landPath}" fill-rule="evenodd"/><path class="sg-map-land" d="${landPath}" fill="url(#${id}-land)" fill-rule="evenodd"/><g class="sg-map-relief" data-map-terrain clip-path="url(#${id}-clip)">${terrainHtml}</g><path class="sg-map-prefectures" d="${geometryPath(geography.boundaries||geography.prefectures)}"/><path class="sg-map-lakes" d="${geometryPath(geography.lakes)}"/><path class="sg-map-rivers" d="${geometryPath(geography.rivers)}"/><path class="sg-map-coastline" d="${geometryPath(geography.coastline)||landPath}" fill-rule="evenodd"/><g data-map-routes class="sg-map-routes"></g><g data-map-seas class="sg-map-seas">${seaMarkup}</g></svg><div class="sg-map-markers" data-map-markers></div></div><div class="sg-map-heading"><span class="sg-map-heading-label">${esc(opts.eyebrow||'JAPAN · TERRAIN MAP')}</span><strong>${esc(opts.title||'日本列島')}<span data-map-region></span></strong><span class="sg-map-heading-detail" data-map-count></span>${watchOpener}</div>${watchPanel}<div class="sg-map-north" title="北が上の地図">${icon('north')}<span>N</span></div><div class="sg-map-zoom">${button('zoom-in','地図を拡大','plus')}${button('zoom-out','地図を縮小','minus')}<span class="sg-map-control-divider"></span>${button('home','本拠を中心に表示','home')}${button('selected',opts.selectedLabel||'選択した城を中心に表示','focus')}${button('nation','日本列島の全景','fit')}</div><div class="sg-map-layers" role="group" aria-label="地図の表示">${button('terrain','地形の陰影を表示','layers',terrain)}${button('labels',opts.labelsLabel||'城名・領主名を表示','label',labels)}${button('routes','ゲームの進軍経路を表示','route',routes)}</div><div class="sg-map-tooltip" data-map-tooltip hidden></div><div class="sg-map-bottom"><div class="sg-map-legend"><span class="sg-map-legend-own">${esc(opts.legend?.own||'自領')}</span><span class="sg-map-legend-ally">${esc(opts.legend?.ally||'同盟')}</span><span class="sg-map-legend-reachable">${esc(opts.legend?.reachable||'進軍可能')}</span><span class="sg-map-legend-other">${esc(opts.legend?.other||'他勢力')}</span></div><div class="sg-map-scale"><span data-map-scale-label></span><i data-map-scale-bar></i></div></div><div class="sg-map-footer"><span class="sg-map-instruction">ドラッグで移動 · スクロール／ピンチで拡大</span><span data-map-position></span><span class="sg-map-sources">${sourceList}</span></div><span class="sg-map-sr" data-map-live role="status" aria-live="polite"></span></div>`;
  const surface=container.querySelector('.sg-map-surface'),svg=container.querySelector('.sg-map-geography'),markerLayer=container.querySelector('[data-map-markers]'),tooltip=container.querySelector('[data-map-tooltip]'),ocean=container.querySelector('[data-map-ocean]');
  // The map owns this subtree for its lifetime. Keep direct references so
  // camera frames do not repeatedly walk the terrain and marker DOM.
  const parts=Object.fromEntries(['terrain','grid','routes','seas','scale-label','scale-bar','region','count','live','position'].map(name=>[name,container.querySelector('[data-map-'+name+']')]));
  const gridPath=parts['grid'].firstElementChild,seaNodes=Array.from(parts['seas'].childNodes).filter(node=>node.nodeType===1);
  const controls=Object.fromEntries(['labels','routes','terrain','zoom-in','zoom-out'].map(action=>[action,container.querySelector('[data-map-action="'+action+'"]')]));
  const mapRoot=container.querySelector('.sg-map');
  const marchChrome=opts.showMarches===true?['heading','north','zoom','layers','bottom','footer'].map(name=>container.querySelector('.sg-map-'+name)).filter(Boolean):[];
  // Marches have their own clock-driven layer. Updating a unit never rebuilds
  // terrain, castle markers, focus or the player's current camera.
  const marchLayer=opts.showMarches===true?global.SengokuMarchMap?.mount?.(surface,{project}):null;
  marchLayer?.update({marches:opts.marches||[],clock:opts.marchClock||{}});
  const heroLayer=global.SengokuHeroMap?.mount?.(surface,{project,onSelect:opts.onHeroSelect});
  heroLayer?.update({heroes:opts.heroes||[],coordinates:coordinates(),onSelect:opts.onHeroSelect});
  const listeners=[];
  function listen(node,type,handler,settings){node.addEventListener(type,handler,settings);listeners.push(()=>node.removeEventListener(type,handler,settings));}
  const refreshWatch=enableWatch?mountWatchlist(container,listen,()=>points,()=>opts.selectedId,point=>{
    // Store the camera before selection. The normal selection callback may
    // synchronously replace the map host during its render.
    opts.selectedId=point.id;fit('selected',false);selectMarker(point);
  }):null;
  const raf=global.requestAnimationFrame?.bind(global)||(fn=>global.setTimeout(fn,16)),caf=global.cancelAnimationFrame?.bind(global)||global.clearTimeout.bind(global);
  function remember(){savedViews.set(key,{camera:{x:view.x+view.width/2,y:view.y+view.height/2,zoom:baseView.width/view.width},labels,routes,terrain,region:opts.region});}
  function constrain(candidate){
    const zoom=clamp(baseView.width/candidate.width,1,128),w=baseView.width/zoom,h=w*height/width;
    const cx=clamp(candidate.x+candidate.width/2,countryBounds.x-w*.25,countryBounds.x+countryBounds.width+w*.25),cy=clamp(candidate.y+candidate.height/2,countryBounds.y-h*.2,countryBounds.y+countryBounds.height+h*.2);
    return{x:cx-w/2,y:cy-h/2,width:w,height:h};
  }
  function setView(next,{animate=false}={}){
    if(destroyed)return;if(animation)caf(animation);animation=0;
    const target=constrain(next),reduced=global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if(!animate||reduced){view=target;schedule();remember();return;}
    const start={...view},began=global.performance?.now?.()||Date.now();
    const step=stamp=>{if(destroyed)return;const t=clamp(((stamp||Date.now())-began)/240,0,1),ease=1-(1-t)**3;view=Object.fromEntries(Object.keys(start).map(k=>[k,start[k]+(target[k]-start[k])*ease]));render();if(t<1)animation=raf(step);else{animation=0;remember();}};
    animation=raf(step);
  }
  function zoom(factor,anchor=[width/2,height/2],animate=false){setView(zoomAt(view,factor,anchor,width,height),{animate});}
  function fit(target='nation',animate=true){
    let bounds;
    if(target==='home'||target==='selected'){
      // The public field can load before the home owner's page arrives. Its
      // known castle coordinates are enough to center the view; no marker or
      // ownership information is fabricated for an unloaded home.
      const point=points.find(p=>p.id===(target==='home'?opts.homeId:opts.selectedId))||(target==='home'?castlePoints([{id:opts.homeId}],coordinates(),opts)[0]:null);if(!point)return false;
      const zoomLevel=Number.isFinite(opts.focusZoom)?clamp(opts.focusZoom,1,128):Math.max(14,Math.min(40,baseView.width/view.width));bounds={x:point.x-baseView.width/zoomLevel/2,y:point.y-baseView.height/zoomLevel/2,width:baseView.width/zoomLevel,height:baseView.height/zoomLevel};
      setView(bounds,{animate});return true;
    }
    if(target==='marches')bounds=marchLayer?.getBounds?.();
    else if(target==='region')bounds=pointsBounds(points.filter(p=>opts.region==='all'||p.region===opts.region));
    else if(target==='castles')bounds=pointsBounds(points);
    else bounds=countryBounds;
    if(!bounds)return false;setView(fitBounds(bounds,width,height,target==='nation'?28:66),{animate});return true;
  }
  function hideTooltip(){tooltip.hidden=true;tooltipKey=null;}
  const layerSources=new WeakMap(),styleSources=new WeakMap();
  function refreshPoints(){
    presentationVersion++;
    chromeDirty=true;
    points=castlePoints(opts.castles,coordinates(),opts);
    refreshWatch?.();
    const valid=points.filter(p=>opts.region==='all'||p.region===opts.region).length,total=(opts.castles||[]).filter(p=>opts.region==='all'||p.region===opts.region).length;
    countText=opts.countLabel||`${valid}${opts.countUnit||'城'}の実位置${valid<total?` · ${total-valid}${opts.countUnit||'城'}は位置を確認中`:''}${terrainHtml?' · 標高データによる陰影':''}`;
  }
  function routeMarkup(){
    if(!routes)return'';
    // Geographic paths do not change when the camera moves. Rebuild after
    // fresh castle/access/region data, retaining camera-only frames as lookups.
    if(routePoints!==points||routeRegion!==opts.region){
      const lines=[],pointIndex=new Map(points.map(p=>[p.id,p]));
      for(const point of points)for(const neighborId of point.neighbors||[]){const other=pointIndex.get(neighborId);if(!other||point.id>=other.id||point.disabled||other.disabled)continue;if(opts.region!=='all'&&point.region!==opts.region&&other.region!==opts.region)continue;lines.push(`<path class="${point.own||other.own?'is-own':''}" d="M${point.x},${point.y}L${other.x},${other.y}"/>`);}
      routePoints=points;routeRegion=opts.region;routeContent=lines.join('');
    }
    return routeContent;
  }
  function paintLayer(node,html){
    if(layerSources.get(node)===html)return;
    node.innerHTML=html;layerSources.set(node,html);
  }
  function paintText(node,value){if(node.textContent!==value)node.textContent=value;}
  function paintStyle(node,name,value){
    // CSSOM normalizes fractional lengths. Remember the map-owned source so
    // an identical camera or marker label does not repeat a normalized write.
    let source=styleSources.get(node);if(!source){source=new Map();styleSources.set(node,source);}
    if(source.get(name)===value)return;source.set(name,value);
    if(name.startsWith('--'))node.style.setProperty(name,value);else node.style[name]=value;
  }
  function paintAttribute(node,name,value){if(node.getAttribute(name)!==value)node.setAttribute(name,value);}
  function showTooltip(marker){
    if(dragged||destroyed)return;tooltipKey=marker.key;
    let crest='';if(!marker.cluster&&typeof opts.crestFor==='function'){const url=safeUrl(opts.crestFor(marker.owner));if(url)crest=`<img class="sg-map-tooltip-crest" src="${esc(url)}" alt="">`;}
    let custom=null;try{if(!marker.cluster&&typeof opts.markerTooltip==='function')custom=opts.markerTooltip(marker);}catch(_){}
    let contents;
    if(custom&&typeof custom==='object')contents=`<strong>${esc(custom.title||marker.name)}</strong>${custom.description?`<p>${esc(custom.description)}</p>`:''}${custom.detail?`<small>${esc(custom.detail)}</small>`:''}`;
    else if(marker.branch)contents=`<strong>${esc(marker.name)}</strong><p>Lv.${Number(marker.level)||0} · ${marker.fallen?'陥落':marker.building?'普請中':'防衛中'}</p><small>本城の方位を示す配置です。史実の所在地・距離ではありません。</small>`;
    else contents=marker.cluster?`<strong>${marker.points.length}${esc(opts.countUnit||'城')}がこの地域にあります</strong><p>${esc(marker.points.slice(0,5).map(castleIdentity).join('、'))}${marker.points.length>5?' ほか':''}</p><small>クリック・タップで拡大</small>`:`<div class="sg-map-tooltip-heading">${crest}<div><strong>${esc(marker.name)}</strong><p>${esc(marker.owner||'')} · Lv.${Number(marker.level)||1}${marker.disabled?' · '+esc(marker.restrictedLabel):''}</p></div></div><small>${Number(marker.troops||0).toLocaleString('ja-JP')}兵 · ${marker.lat.toFixed(4)}°N ${marker.lon.toFixed(4)}°E</small>`;
    const ownership=ownerLabel(marker);
    if(ownership&&!String(custom?.description||'').includes(ownership))contents+=`<p class="sg-map-tooltip-owner">${esc(ownership)}</p>`;
    paintLayer(tooltip,contents);
    tooltip.hidden=false;const box=tooltip.getBoundingClientRect(),surfaceBounds=surface.getBoundingClientRect(),sx=width/Math.max(1,surfaceBounds.width),sy=height/Math.max(1,surfaceBounds.height),x=clamp(marker.sx+16,8,Math.max(8,width-box.width*sx-8)),y=clamp(marker.sy+24,64,Math.max(64,height-box.height*sy-70));tooltip.style.left=x+'px';tooltip.style.top=y+'px';
  }
  function selectMarker(marker){
    if(!marker||destroyed)return;
    if(marker.cluster){hideTooltip();setView(fitBounds(marker.bounds,width,height,100),{animate:true});return;}
    if(marker.disabled){parts['live'].textContent=marker.name+'は'+(marker.restrictedLabel||'専用拠点')+'です。';return;}
    if(marker.branch){opts.onBranchSelect?.(marker.parentCastleId,marker.branchId);return;}
    opts.selectedId=marker.id;opts.onSelect?.(marker.id);
    if(!destroyed){refreshPoints();schedule();}
  }
  function renderMarkers(){
    marchObstacles=[];
    const active=opts.region==='all'?points:points.filter(p=>p.region===opts.region||p.selected||p.home);
    const markerSize=Math.max(20,Math.min(80,Number(opts.markerSize)||20));
    const layout=layoutMarkers(active,view,width,height,{labels,markerSize,distance:baseView.width/view.width>38?0:Math.max(27,markerSize+4)}),keys=new Set();layout.push(...layoutBranches(layout,opts.branches,{distance:markerSize+28}));
    for(const marker of layout){
      if(marchLayer){
        const size=marker.cluster?36:markerSize;
        marchObstacles.push({x:marker.sx-size/2-4,y:marker.sy-size/2-4,width:size+8,height:size+8});
        if(marker.label)marchObstacles.push({x:marker.sx+marker.label.x-4,y:marker.sy+marker.label.y-4,width:marker.label.width+8,height:marker.label.height+8});
      }
      keys.add(marker.key);let entry=markersByKey.get(marker.key);
      if(!entry){const button=global.document.createElement('button');button.type='button';button.className='sg-map-marker';button.dataset.mapMarker=marker.key;button.innerHTML='<span class="sg-map-marker-symbol"></span><span class="sg-map-marker-label"><span class="sg-map-marker-name"></span><span class="sg-map-marker-owner" hidden></span></span>';markerLayer.appendChild(button);const label=button.lastElementChild;entry={node:button,marker,labelName:label.firstElementChild,labelOwner:label.lastElementChild};markersByKey.set(marker.key,entry);}
      entry.marker=marker;const button=entry.node,symbol=button.firstElementChild,label=button.lastElementChild;
      paintStyle(button,'left',marker.sx+'px');paintStyle(button,'top',marker.sy+'px');paintStyle(button,'zIndex',String(marker.priority));
      // Normal symbols and explicitly stable local artwork depend on the
      // latest map data, not on a drag frame. update() invalidates even in-place
      // source edits. Callbacks that depend on camera geometry remain live.
      if(entry.presentationVersion!==presentationVersion||typeof opts.markerAppearance==='function'&&opts.cacheMarkerPresentation!==true){entry.presentation=markerPresentation(marker,opts);entry.presentationVersion=presentationVersion;}
      const presentation=entry.presentation;
      const ownership=ownerLabel(marker),flags=[marker.cluster?'is-cluster':'',marker.own?'is-own':marker.ally?'is-ally':'is-other',marker.reachable?'is-reachable':'',marker.selected?'is-selected':'',marker.home?'is-home':'',marker.disabled?'is-disabled':'',marker.branch?'is-branch':'',presentation.custom?'has-custom-art':'',ownership?'has-owner-label':''].filter(Boolean);
      const nextFlags=flags.join(' ');
      if(entry.flags!==nextFlags){
        for(const name of (entry.flags||'').split(' ').filter(Boolean))if(!flags.includes(name))button.classList.remove(name);
        for(const name of flags)button.classList.add(name);
        entry.flags=nextFlags;
      }
      if(marker.branch){paintStyle(button,'--branch-distance',marker.branchDistance+'px');paintStyle(button,'--branch-link-angle',marker.branchAngle+'deg');}
      if(button.disabled!==Boolean(marker.disabled))button.disabled=Boolean(marker.disabled);paintAttribute(button,'aria-label',presentation.label);paintAttribute(button,'title',presentation.label);paintAttribute(button,'data-owner-relation',ownerRelation(marker));
      if(!marker.cluster)paintAttribute(button,'aria-pressed',String(marker.selected));else if(button.hasAttribute('aria-pressed'))button.removeAttribute('aria-pressed');
      // Artwork loading adds attributes and a background to the live DOM.
      // Compare the source markup so panning/refreshing does not restart it.
      if(entry.symbolContent!==presentation.html){symbol.innerHTML=presentation.html;entry.symbolContent=presentation.html;}
      if(label.hidden===Boolean(marker.label))label.hidden=!marker.label;
      if(marker.label){paintText(entry.labelName,String(marker.name||''));paintText(entry.labelOwner,ownership);if(entry.labelOwner.hidden!==!ownership)entry.labelOwner.hidden=!ownership;paintStyle(label,'width',marker.label.width+'px');paintStyle(label,'height',marker.label.height+'px');paintStyle(label,'left',`calc(50% + ${marker.label.x}px)`);paintStyle(label,'top',`calc(50% + ${marker.label.y}px)`);paintAttribute(label,'title',castleIdentity(marker));}
    }
    for(const [key,entry]of markersByKey)if(!keys.has(key)){if(global.document.activeElement===entry.node)surface.focus({preventScroll:true});entry.node.remove();markersByKey.delete(key);}
    if(tooltipKey){const entry=markersByKey.get(tooltipKey);if(entry)showTooltip(entry.marker);else hideTooltip();}
  }
  function appendMarchChromeObstacles(){
    if(!marchLayer)return;
    if(!chromeDirty){marchObstacles.push(...chromeObstacles);return;}
    chromeObstacles=[];
    const bounds=surface.getBoundingClientRect();
    if(![bounds.left,bounds.top,bounds.width,bounds.height].every(finite)||bounds.width<=0||bounds.height<=0)return;
    const scaleX=width/bounds.width,scaleY=height/bounds.height;
    // Controls can move or wrap on narrow/short maps. Measure their cached
    // nodes after content/size changes. Panning and zooming only move terrain;
    // re-reading chrome after marker writes would force layout every frame.
    for(const node of marchChrome){
      if(node.hidden||node.hasAttribute('hidden'))continue;
      const rect=node.getBoundingClientRect();
      if(![rect.left,rect.top,rect.width,rect.height].every(finite)||rect.width<=0||rect.height<=0)continue;
      const left=(rect.left-bounds.left)*scaleX,top=(rect.top-bounds.top)*scaleY,right=left+rect.width*scaleX,bottom=top+rect.height*scaleY;
      if(right<=0||bottom<=0||left>=width||top>=height)continue;
      const x=Math.max(0,left-4),y=Math.max(0,top-4),endX=Math.min(width,right+4),endY=Math.min(height,bottom+4);
      chromeObstacles.push({x,y,width:endX-x,height:endY-y});
    }
    chromeDirty=false;marchObstacles.push(...chromeObstacles);
  }
  function render(){
    if(destroyed)return;if(frame)caf(frame);frame=0;paintAttribute(svg,'viewBox',`${view.x} ${view.y} ${view.width} ${view.height}`);
    for(const [name,value]of Object.entries({x:view.x,y:view.y,width:view.width,height:view.height}))paintAttribute(ocean,name,String(value));
    paintStyle(parts['terrain'],'display',terrain?'':'none');
    const zoom=baseView.width/view.width,nw=unproject(view.x,view.y),se=unproject(view.x+view.width,view.y+view.height),step=zoom>10?.5:zoom>3?1:2,grid=[];
    for(let lon=Math.ceil(nw[0]/step)*step;lon<se[0]&&grid.length<100;lon+=step){const x=project(lon,36)[0];grid.push(`M${x},${view.y}V${view.y+view.height}`);}
    for(let lat=Math.ceil(se[1]/step)*step;lat<nw[1]&&grid.length<100;lat+=step){const y=project(135,lat)[1];grid.push(`M${view.x},${y}H${view.x+view.width}`);}
    // The geographic grid keeps one SVG path; changing its geometry must not
    // replace DOM subtrees or wake artwork/control observers during a drag.
    paintAttribute(gridPath,'d',grid.join(''));
    paintLayer(parts['routes'],routeMarkup());
    // Sea positions and text are geographic constants. Only zoom/resize can
    // change their font size; panning preserves the four mounted text nodes.
    for(let index=0;index<seaNodes.length;index++)paintAttribute(seaNodes[index],'font-size',String(view.width/width*seaLabels[index].size));
    renderMarkers();const scale=scaleForView(view,width);paintText(parts['scale-label'],scale.label);paintStyle(parts['scale-bar'],'width',scale.pixels+'px');
    // Older browsers cannot observe legend wrapping as the scale width varies.
    // They retain full geometry checks only for scale-changing camera frames.
    const nextScaleKey=scale.label+'|'+scale.pixels;if(!chromeResizeObserver&&nextScaleKey!==chromeScaleKey)chromeDirty=true;chromeScaleKey=nextScaleKey;
    paintText(parts['region'],opts.region==='all'?'':` / ${opts.region}`);
    paintText(parts['count'],countText);
    for(const action of ['labels','routes','terrain'])paintAttribute(controls[action],'aria-pressed',String(action==='labels'?labels:action==='routes'?routes:terrain));
    const limits=[['terrain','disabled',!terrainHtml],['routes','hidden',opts.hideRoutes===true],['zoom-out','disabled',zoom<=1.001],['zoom-in','disabled',zoom>=127.99]];
    for(const [action,property,active] of limits){
      const control=controls[action];
      if(control[property]!==active)control[property]=active;
    }
    appendMarchChromeObstacles();marchLayer?.setView({view,width,height,obstacles:marchObstacles});heroLayer?.render(view,width,height);
  }
  function schedule(){if(!frame&&!destroyed)frame=raf(render);}
  function resize(){
    if(destroyed)return;const bounds=surface.getBoundingClientRect();if(bounds.width<1||bounds.height<1)return;
    chromeDirty=true;
    const camera=firstSize?lastView:{x:view.x+view.width/2,y:view.y+view.height/2,zoom:baseView.width/view.width};width=surface.clientWidth||bounds.width;height=surface.clientHeight||bounds.height;baseView=fitBounds(countryBounds,width,height,28);
    mapRoot.classList.toggle('is-compact',height<420);
    if(camera){const w=baseView.width/clamp(camera.zoom,1,128),h=w*height/width;view=constrain({x:camera.x-w/2,y:camera.y-h/2,width:w,height:h});}
    else{view={...baseView};fit(opts.region!=='all'?'region':['castles','home','selected'].includes(opts.initialView)?opts.initialView:'nation',false);}
    firstSize=false;render();remember();
  }
  // The surface captures the pointer, so the browser's click may land on the
  // surface instead of the city. Sound only a hit the map actually accepts.
  function selectFromEvent(event,entry){
    if(!entry)return;
    global.SengokuUISounds?.mapGesture?.(event,entry.node);
    selectMarker(entry.marker);
  }
  const soundViewGesture=event=>global.SengokuUISounds?.mapGesture?.(event,surface);
  function relative(event){const rect=surface.getBoundingClientRect();return[(event.clientX-rect.left)*width/Math.max(1,rect.width),(event.clientY-rect.top)*height/Math.max(1,rect.height)];}
  function pointerDown(event){
    if(event.button!==undefined&&event.button!==0)return;
    if(animation)caf(animation);animation=0;hideTooltip();
    const [x,y]=relative(event),marker=event.target.closest?.('[data-map-marker]');pointers.set(event.pointerId,{x,y,startX:x,startY:y,marker:marker?.dataset.mapMarker});
    if(pointers.size===1){dragged=false;gesture=null;}
    if(pointers.size===2){const [a,b]=[...pointers.values()],center=[(a.x+b.x)/2,(a.y+b.y)/2];gesture={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),view:{...view},world:[view.x+center[0]/width*view.width,view.y+center[1]/height*view.height]};dragged=true;}
    surface.setPointerCapture?.(event.pointerId);event.preventDefault();
  }
  function pointerMove(event){
    const [x,y]=relative(event),previous=pointers.get(event.pointerId);
    if(!previous){const [lon,lat]=unproject(view.x+x/width*view.width,view.y+y/height*view.height);parts['position'].textContent=`${lat.toFixed(3)}° N  ${lon.toFixed(3)}° E`;return;}
    pointers.set(event.pointerId,{...previous,x,y});
    if(pointers.size>=2&&gesture){const [a,b]=[...pointers.values()],distance=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),factor=gesture.distance/distance,w=gesture.view.width*factor,h=gesture.view.height*factor,center=[(a.x+b.x)/2,(a.y+b.y)/2];if(!gesture.sounded&&Math.abs(distance-gesture.distance)>5){gesture.sounded=true;soundViewGesture(event);}setView({x:gesture.world[0]-center[0]/width*w,y:gesture.world[1]-center[1]/height*h,width:w,height:h});}
    else if(pointers.size===1){if(Math.hypot(x-previous.startX,y-previous.startY)>5)dragged=true;if(dragged){surface.classList.add('is-dragging');setView({...view,x:view.x-(x-previous.x)/width*view.width,y:view.y-(y-previous.y)/height*view.height});}}
    event.preventDefault();
  }
  function pointerUp(event){
    const pointer=pointers.get(event.pointerId);if(!pointer)return;
    const clicked=!dragged&&pointers.size===1&&event.type!=='pointercancel';pointers.delete(event.pointerId);surface.releasePointerCapture?.(event.pointerId);gesture=null;
    if(!pointers.size){surface.classList.remove('is-dragging');clickUntil=Date.now()+350;if(clicked&&pointer.marker)selectFromEvent(event,markersByKey.get(pointer.marker));}
    else for(const [id,p]of pointers)pointers.set(id,{...p,startX:p.x,startY:p.y});
    event.preventDefault();
  }
  listen(surface,'pointerdown',pointerDown);listen(surface,'pointermove',pointerMove);listen(surface,'pointerup',pointerUp);listen(surface,'pointercancel',pointerUp);
  listen(surface,'wheel',event=>{event.preventDefault();if(event.deltaY)soundViewGesture(event);hideTooltip();const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?height:1);zoom(Math.exp(clamp(delta,-400,400)*.0018),relative(event));},{passive:false});
  listen(surface,'keydown',event=>{
    if(event.target.closest?.('[data-map-marker]'))return;
    const pan=70,keys={ArrowLeft:[-pan,0],ArrowRight:[pan,0],ArrowUp:[0,-pan],ArrowDown:[0,pan]};
    if(keys[event.key]){event.preventDefault();soundViewGesture(event);const [x,y]=keys[event.key];setView({...view,x:view.x+x/width*view.width,y:view.y+y/height*view.height});}
    else if(['+','=','-','0','Home'].includes(event.key)){event.preventDefault();soundViewGesture(event);if(event.key==='Home')fit('home');else if(event.key==='0')fit('nation');else zoom(event.key==='-'?1.45:1/1.45,[width/2,height/2],true);}
  });
  listen(container,'click',event=>{
    const control=event.target.closest?.('[data-map-action]');
    if(control){event.stopPropagation();const action=control.dataset.mapAction;hideTooltip();if(action==='zoom-in')zoom(1/1.55,[width/2,height/2],true);else if(action==='zoom-out')zoom(1.55,[width/2,height/2],true);else if(action==='labels'){labels=!labels;render();remember();}else if(action==='routes'){routes=!routes;render();remember();}else if(action==='terrain'){terrain=!terrain;render();remember();}else fit(action);return;}
    const node=event.target.closest?.('[data-map-marker]');if(node&&(event.detail===0||Date.now()>clickUntil)){event.stopPropagation();selectFromEvent(event,markersByKey.get(node.dataset.mapMarker));}
  });
  listen(markerLayer,'pointerover',event=>{const node=event.target.closest?.('[data-map-marker]');if(node&&!pointers.size){const entry=markersByKey.get(node.dataset.mapMarker);if(entry)showTooltip(entry.marker);}});
  listen(markerLayer,'focusin',event=>{const entry=markersByKey.get(event.target.dataset.mapMarker);if(entry)showTooltip(entry.marker);});
  listen(markerLayer,'pointerout',event=>{if(!event.relatedTarget||!event.target.closest?.('[data-map-marker]')?.contains(event.relatedTarget))hideTooltip();});
  listen(markerLayer,'focusout',hideTooltip);listen(surface,'pointerleave',()=>{if(!pointers.size)hideTooltip();});
  const resizeObserver=global.ResizeObserver?new global.ResizeObserver(resize):null;if(resizeObserver)resizeObserver.observe(surface);else listen(global,'resize',resize);
  const invalidateChrome=()=>{chromeDirty=true;if(!global.document.hidden)schedule();};
  const chromeResizeObserver=marchLayer&&global.ResizeObserver?new global.ResizeObserver(invalidateChrome):null;
  if(chromeResizeObserver)for(const node of marchChrome)chromeResizeObserver.observe(node);
  if(resizeObserver)listen(global,'resize',invalidateChrome);
  listen(global.document,'visibilitychange',invalidateChrome);listen(global,'pageshow',invalidateChrome);
  if(global.document.fonts?.addEventListener)listen(global.document.fonts,'loadingdone',()=>{chromeDirty=true;schedule();});
  const controller={
    update(next={}){if(destroyed)return;const priorRegion=opts.region,priorMarches=opts.marches,priorClock=opts.marchClock;opts={...opts,...next};heroLayer?.update({heroes:opts.heroes||[],coordinates:coordinates(),onSelect:opts.onHeroSelect});if(opts.marches!==priorMarches||opts.marchClock!==priorClock)marchLayer?.update({marches:opts.marches||[],clock:opts.marchClock||{}});refreshPoints();if(opts.region!==priorRegion){region=opts.region;fit(opts.region==='all'?'castles':'region',false);}else schedule();},
    updateHeroes(heroes=[],onSelect=opts.onHeroSelect){if(destroyed)return;opts.heroes=heroes;opts.onHeroSelect=onSelect;heroLayer?.update({heroes,coordinates:coordinates(),onSelect});heroLayer?.render(view,width,height);},
    updateMarches(marches=[],clock={}){if(destroyed)return;opts.marches=marches;opts.marchClock=clock;marchLayer?.update({marches,clock});},
    fit,zoomIn:()=>zoom(1/1.55,[width/2,height/2],true),zoomOut:()=>zoom(1.55,[width/2,height/2],true),
    getView:()=>({...view,zoom:baseView.width/view.width}),
    destroy(){if(destroyed)return;remember();destroyed=true;marchLayer?.destroy();heroLayer?.destroy();for(const remove of listeners)remove();resizeObserver?.disconnect();chromeResizeObserver?.disconnect();if(frame)caf(frame);if(animation)caf(animation);pointers.clear();mounted.delete(container);if(activeKeys.get(key)===controller)activeKeys.delete(key);}
  };
  refreshPoints();mounted.set(container,controller);activeKeys.set(key,controller);
  if(stored&&stored.region!==opts.region)lastView=null;
  resize();return controller;
}
const api={mount,prepareGeography,project,unproject,projectBounds,geometryPath,fitBounds,zoomAt,castlePoints,layoutMarkers,layoutBranches,markerPresentation,scaleForView};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
global.SengokuWorldMap=api;
})(typeof window!=='undefined'?window:globalThis);

