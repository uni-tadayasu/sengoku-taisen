/* Character miniatures are a bounded, camera-driven layer, without a 3D loop. */
(function(global){
'use strict';
const palettes={crimson:['#8c293b','#e45e66'],indigo:['#253d79','#739fe9'],jade:['#195c55','#72d1b2'],ivory:['#a99b75','#f6e7c2']};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const slots=['weapon','head','upper','lower','feet'],MAX_HEROES=64,MAX_THUMBNAILS=12;
const thumbnails=new Map(),thumbnailListeners=new Set();
function normalize(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.name!=='string'||!raw.name.trim()||!['samurai','joko','hoo'].includes(raw.role)||!Number.isSafeInteger(raw.level)||raw.level<1||raw.level>100)return null;
  const d=raw.deployment;if(d!=null&&(!d||typeof d!=='object'||Array.isArray(d)||!['map','field'].includes(d.surface)||typeof d.castleId!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(d.castleId)))return null;
  const equipment={},upgrades={};
  for(const slot of slots){const id=raw.equipment?.[slot];if(typeof id==='string'&&/^[a-z0-9_-]{1,64}$/.test(id))equipment[slot]=id;upgrades[slot]=clamp(Number.isSafeInteger(raw.upgrades?.[slot])?raw.upgrades[slot]:0,0,30);}
  return{name:raw.name.slice(0,48),role:raw.role,level:raw.level,palette:Object.hasOwn(palettes,raw.palette)?raw.palette:'indigo',face:clamp(Number.isSafeInteger(raw.face)?raw.face:0,0,3),equipment,upgrades,deployment:d?{surface:d.surface,castleId:d.castleId}:null};
}
function visualKey(hero){return JSON.stringify([hero?.role,hero?.palette,hero?.face,...slots.map(slot=>[hero?.equipment?.[slot]||'',hero?.upgrades?.[slot]??hero?.inventory?.[hero?.equipment?.[slot]]??0])]);}
function rememberThumbnail(hero,url){
  if(typeof url!=='string'||url.length>300000||!/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url))return false;
  const key=visualKey(hero),same=thumbnails.get(key)===url,changed=new Set();thumbnails.delete(key);thumbnails.set(key,url);if(!same)changed.add(key);
  while(thumbnails.size>MAX_THUMBNAILS){const oldest=thumbnails.keys().next().value;thumbnails.delete(oldest);changed.add(oldest);}
  if(changed.size)for(const notify of thumbnailListeners)notify(changed);return true;
}
function silhouette(raw){
  const hero=raw||{},[dark,light]=Object.hasOwn(palettes,hero.palette)?palettes[hero.palette]:palettes.indigo,noble=hero.role==='joko'||hero.role==='hoo',skin=['#edc9aa','#c99575','#ddb48d','#b97a58'][clamp(Number.isSafeInteger(hero.face)?hero.face:0,0,3)],sword=hero.role==='joko';
  // Adult proportions and broad material planes stay readable at map scale.
  // All interpolated colors come from the fixed palettes; no SVG IDs or assets.
  const path=(d,fill,stroke,width,extra='')=>'<path d="'+d+'"'+(fill?' fill="'+fill+'"':'')+(stroke?' stroke="'+stroke+'"':'')+(width?' stroke-width="'+width+'"':'')+extra+'/>';
  const body=noble?
    path('M35 105h11v9H31q-2-4 4-9Zm16 0h11l5 9H51Z','#17212b','#ad925b')+
    path('M37 40q11-5 22 0l13 8 12 27-13 7-8-17 4 43q-19 8-38 0l4-43-8 17-13-7 12-27Z',dark,'#d5b879','1.2')+
    path('m29 48-11 25 7 3 9-23Zm38 0 11 25-7 3-9-23ZM33 69l-4 38 10 3 3-44Zm30 0 4 38-10 3-3-44Z','#09141c',0,0,' opacity=".32"')+
    path('m42 40 6 8 6-8 5 69-11 3-11-3Z',light)+
    path('m38 40 10 10-7 10-6-16m23-4L48 50l7 10 6-16','#eee1c4','#b59a65','.9')+
    path('M32 63q16 5 32 0l1 6q-17 4-34 0Z','#b89958')+path('M45 64h6v7h-6Z','#f3dba1')+
    path('m41 73-3 33m9-34-1 37m8-36 4 33M28 54l-7 16m47-16 7 16',0,'#eef5df','1.3',' opacity=".55"')+
    path('m34 75-2 28m30-28 2 28M18 74l7 3m46 0 7-3',0,'#e6c788','1.5')+
    (sword?path('m26 76 4 2-2 7q-3 2-5-1l1-6Zm46 1 4-2 5 10-5 3-4-6Z',skin,'#785743','.8'):
      path('m35 41 8 4-3 34-8-2Zm20 4 7-4 5 35-9 4Z','#d1af65','#f0dcb0','.9')+path('m36 53 5 1m-6 9 5 1m19-11 5-1m-3 12 4-1',0,dark,'2')+path('m28 75 5 2 1 6-4 2-4-5Zm39 1 4-1 5 7-4 4-5-4Z',skin)+path('M38 44q10 18 20 0',0,'#49362b','2.5',' stroke-dasharray="1 3" stroke-linecap="round"')):
    path('m35 75 12 2-3 31-11 1-2-19Zm15 2 12-2 4 32-12 2-5-20Z',dark,'#17212b','1.2')+
    path('m35 89 9 1-1 17-9 1Zm20 1 8-1 2 18-10 1Z','#273847','#d2b475','1.1')+path('m38 92-1 12m21-12 2 12',0,light,'2')+
    path('m33 106 11 1 1 8H28q0-5 5-9Zm21 1 11-1q4 3 5 9H53Z','#18222b','#bb9f68')+
    path('M34 41q14-6 28 0l7 17 5 20-7 4-8-21H37L29 82l-7-4 5-20Z',dark,'#cfaf70','1.1')+
    path('m26 59 7 3-4 16-7-2Zm37 3 7-3 4 17-7 2Z','#263442')+path('m25 65 6 2m-7 4 6 2m36-6 6-2m-4 8 6-2',0,light,'1.5')+
    path('m31 42-7 3-4 13 14 4 4-16Zm34 0 7 3 4 13-14 4-4-16Z',dark,'#d8b875','1.2')+path('m25 49 9 3m-10 2 9 3m30-5 8-3m-7 8 9-3',0,light,'2')+
    path('M35 44q13-5 26 0l1 23-14 6-14-6Z',light,'#e8cc8f','1.1')+path('M37 50h22M36 56h24M36 62h24',0,dark,'3')+path('m37 45 3 20m16-20-2 20',0,'#f3dc9f','1.1')+
    path('m33 68 15 3 15-3 6 16-16 3-5-10-5 10-16-3Z',dark,'#c6a66b','1.1')+path('m32 75 10 2m-12 3 11 2m13-5 10-2m-9 7 11-2',0,light,'2')+path('M34 67h28v5H34Z','#1c2730')+'<circle cx="48" cy="69" r="2.5" fill="#edcf8b"/>'+
    path('m23 77 6 2-1 7q-3 3-6 0Zm45 2 6-2 4 8-4 4-5-4Z',skin,'#785743','.8');
  const headwear=sword?
    path('M40 24V12q1-4 6-5l1-5 7 1 1 18 3 4Z','#121a22','#ccb178','1.1')+path('m44 11 1 11m6-16 1 15',0,'#60717a','1')+path('M40 24h17',0,'#dec78e','1.5'):noble?
    path('M36 28q-1-12 12-13 13 1 12 13l3 13-8 5-2-9 4-10q-1-7-9-7-8 0-9 7l4 10-2 9-8-5Z','#dfdfcf','#aeb9af','1.1')+path('m37 26-1 12 4 4m19-16 1 12-4 4',0,'#fbf8e9','1.5'):
    path('M36 25q0-13 12-13t12 13l-4 2q-8-4-16 0Z','#253541','#c6a86d','1.1')+path('M36 25h4l1 8-9 3Zm20 0h4l4 11-9-3Z','#253541','#c6a86d','1.1')+path('M38 24q10-4 20 0l-1 2H39Z','#15212b')+path('m38 19-8-9 4 13 10 1m14-5 8-9-4 13-10 1','#e5c17b','#f5dfab','.8')+path('m48 10-4 12h8Z','#efd79a')+path('m35 29 5 3m16 0 5-3',0,light,'2');
  const weapon=sword?
    path('m78 80 1-50 3-7 3 7-3 50Z','#ddf9ed','#ddc583','1.2')+path('m82 30-2 47',0,'#fff','1.1')+path('M73 82q7-4 14 0l-1 3H74Z','#e4c578','#967843')+path('m78 85-1 15 5 1 1-16Z','#346a5f','#e6cc85','1.2')+path('m78 89 4 1m-4 3 4 1m-4 3 4 1',0,'#d9c28b')+path('m75 85 6 1-1 5-5-2Z',skin)+'<circle cx="79" cy="103" r="2.2" fill="#e9cf87"/>':noble?
    path('m69 79 7-17 4 2-6 18Z','#ebdab1','#b99b61','1.1')+path('m69 79 5 2-1 5-5-2Z',skin):
    path('m77 84 4-39 3-5 1 6-4 39Z','#dfe9ed','#778d9c','.8')+path('m82 47-3 35',0,'#fff','1.1')+path('m73 85 13 1',0,'#e1c17d','2.4')+path('m77 88-1 13 4 1 1-14Z','#202d36','#d5b575')+path('m74 85 6 1-1 5-5-2Z',skin);
  return '<svg viewBox="0 0 96 120" fill="none" aria-hidden="true" focusable="false"><ellipse cx="48" cy="115" rx="28" ry="3.5" fill="#000" opacity=".35"/>'+path('M44 33h8l1 10-5 4-5-4Z',skin)+body+
    path('M40 24q0-7 8-7t8 7l-1 10-4 5h-6l-4-5Z',skin,'#775b47','.7')+path('m41 26-2-1v6l2 1m14-6 2-1v6l-2 1',skin)+path('m51 22 3 2-1 10-3 3h-3l4-4Z','#7b4f3b',0,0,' opacity=".22"')+path('m42 27 4-.5m4 0 4 .5',0,'#342c29','1.1',' stroke-linecap="round"')+path('m48 28-1 4h2m-4 3h6',0,'#98654d','.8',' stroke-linecap="round"')+headwear+weapon+'</svg>';
}
function badge(hero,{className='',thumbnail=true}={}){const src=thumbnail?thumbnails.get(visualKey(hero)):null;return '<span class="hero-miniature '+esc(className)+'" data-hero-role="'+esc(hero?.role||'samurai')+'">'+(src?'<img src="'+esc(src)+'" alt="" width="96" height="120">':silhouette(hero))+'</span>';}
function fromGame(game,surface){const h=game?.state?.hero;if(!h)return null;const raw=global.SengokuHero?.publicSummary?.(h,game,game.state);const hero=normalize(raw);return hero&&(!surface||hero.deployment?.surface===surface)?{...hero,isSelf:true,playerId:'self',playerName:'あなた'}:null;}
function mount(surface,{project,onSelect}={}){
  if(!surface?.ownerDocument||typeof project!=='function')return null;
  const layer=surface.ownerDocument.createElement('div');layer.className='sg-hero-layer';layer.setAttribute('aria-label','出陣中の育成キャラクター');surface.appendChild(layer);
  let rows=[],coordinateSource={},coordinates=new Map(),disposed=false,lastKey='',lastGeometry='',geometryVersion=0;
  const nodes=new Map(),rowByKey=new Map();
  function paint(hero){
    const entry=nodes.get(hero.key);if(!entry)return;const node=entry.node,label=hero.playerName+'の'+hero.name+' レベル'+hero.level,title=hero.playerName+' · '+hero.name+' Lv.'+hero.level;
    if(entry.self!==hero.isSelf){entry.self=hero.isSelf;node.classList.toggle('is-self',hero.isSelf);}
    if(entry.label!==label){entry.label=label;node.setAttribute('aria-label',label);}if(entry.title!==title){entry.title=title;node.title=title;}
    const html=badge(hero)+'<span class="sg-hero-label">'+esc(hero.name)+'<b>Lv.'+hero.level+'</b></span>';
    // SVG and CSSOM are normalized by browsers. Compare our last source,
    // never a serialized DOM string, so unrelated updates preserve nodes.
    if(entry.html!==html){entry.html=html;node.innerHTML=html;}
  }
  function removeEntry(key,entry){entry.node.removeEventListener('pointerdown',entry.stop);entry.node.removeEventListener('click',entry.click);entry.node.remove();nodes.delete(key);}
  function syncCoordinates(){
    const source=Array.isArray(coordinateSource)?Object.fromEntries(coordinateSource.filter(point=>point&&typeof point.id==='string').map(point=>[point.id,point])):coordinateSource||{};
    const next=new Map();let changed=false;
    for(const hero of rows){
      const id=hero.deployment.castleId;if(next.has(id))continue;
      const p=Object.hasOwn(source,id)?source[id]:null,lon=Array.isArray(p)?p[0]:p?.lon??p?.lng??p?.longitude,lat=Array.isArray(p)?p[1]:p?.lat??p?.latitude;
      let point=null;
      if(Number.isFinite(lon)&&Number.isFinite(lat)){
        const prior=coordinates.get(id);
        if(prior&&prior.lon===lon&&prior.lat===lat)point=prior;
        else{try{const projected=project(lon,lat);if(Array.isArray(projected)&&Number.isFinite(projected[0])&&Number.isFinite(projected[1]))point={lon,lat,x:projected[0],y:projected[1]};}catch(_){}changed=true;}
      }
      if(point!==coordinates.get(id))changed=true;next.set(id,point);
    }
    if(next.size!==coordinates.size)changed=true;coordinates=next;if(changed){geometryVersion++;lastGeometry='';}
  }
  function update(options={}){
    if(disposed)return;if(Object.hasOwn(options,'coordinates'))coordinateSource=options.coordinates||{};
    if(Object.hasOwn(options,'onSelect'))onSelect=typeof options.onSelect==='function'?options.onSelect:null;
    if(Object.hasOwn(options,'heroes')){
      const input=Array.isArray(options.heroes)?options.heroes:[],seen=new Set(),next=[];
      // Reserve the owner's place even when a large remote page arrives first.
      for(const self of [true,false])for(let index=0;index<input.length;index++){
        if(next.length>=MAX_HEROES)break;
        const row=input[index];if(!row||(row.isSelf===true)!==self)continue;const hero=normalize(row);if(!hero?.deployment)continue;
        const key=String(row.playerId||'hero-'+index).slice(0,100);if(seen.has(key))continue;seen.add(key);next.push({...hero,key,isSelf:self,playerName:String(row.playerName||'領主').slice(0,48)});if(next.length===MAX_HEROES)break;
      }
      rows=next.slice(0,MAX_HEROES);
    }
    syncCoordinates();const key=JSON.stringify(rows);if(lastKey===key)return;lastKey=key;geometryVersion++;lastGeometry='';rowByKey.clear();for(const hero of rows)rowByKey.set(hero.key,hero);
    const keep=new Set();for(const hero of rows){
      keep.add(hero.key);let entry=nodes.get(hero.key);
      if(!entry){const node=layer.ownerDocument.createElement('button');node.type='button';node.className='sg-hero-marker';node.hidden=true;const stop=event=>event.stopPropagation(),click=event=>{event.stopPropagation();const current=rowByKey.get(hero.key);if(!disposed&&current)onSelect?.(current);};node.addEventListener('pointerdown',stop);node.addEventListener('click',click);layer.appendChild(node);entry={node,stop,click};nodes.set(hero.key,entry);}
      paint(hero);
    }
    for(const [key,entry]of nodes)if(!keep.has(key))removeEntry(key,entry);
  }
  function hide(entry,hidden){if(entry.node.hidden!==hidden)entry.node.hidden=hidden;}
  function render(view,width,height){
    if(disposed)return;
    if(!view||![view.x,view.y,view.width,view.height,width,height].every(Number.isFinite)||view.width<=0||view.height<=0||width<=0||height<=0){lastGeometry='';for(const entry of nodes.values())hide(entry,true);return;}
    const key=[view.x,view.y,view.width,view.height,width,height,geometryVersion].join('|');if(key===lastGeometry)return;lastGeometry=key;const counts=new Map();
    for(const hero of rows){const entry=nodes.get(hero.key),point=coordinates.get(hero.deployment.castleId);if(!point){hide(entry,true);continue;}
      const group=counts.get(hero.deployment.castleId)||0;counts.set(hero.deployment.castleId,group+1);
      const x=(point.x-view.x)/view.width*width+38+(group%4)*46,y=(point.y-view.y)/view.height*height-35-Math.floor(group/4)*76,hidden=x<0||x>width+45||y<-70||y>height+70;
      hide(entry,hidden);if(!hidden){const transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';if(entry.transform!==transform){entry.transform=transform;entry.node.style.transform=transform;}}
    }
  }
  const refreshThumbnails=keys=>{if(!disposed)for(const hero of rows)if(keys.has(visualKey(hero)))paint(hero);};thumbnailListeners.add(refreshThumbnails);
  return{update,render,destroy(){if(disposed)return;disposed=true;thumbnailListeners.delete(refreshThumbnails);for(const [key,entry]of nodes)removeEntry(key,entry);rowByKey.clear();coordinates.clear();rows=[];layer.remove();}};
}
const api={normalize,visualKey,rememberThumbnail,silhouette,badge,fromGame,mount,palettes};global.SengokuHeroMap=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
