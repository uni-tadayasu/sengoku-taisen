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
  return '<svg viewBox="0 0 96 120" fill="none" aria-hidden="true" focusable="false"><ellipse cx="48" cy="112" rx="32" ry="5" fill="#000" opacity=".35"/>'+(noble?
    '<path d="M31 45 17 53 7 82 27 87 31 73 27 105Q48 114 69 105L65 73 69 87 89 82 79 53 65 45Z" fill="'+dark+'" stroke="#d8bc72" stroke-width="1.4"/><path d="M36 47 48 61 60 47 63 105 48 111 33 105Z" fill="'+light+'"/><path d="M35 58 61 58M33 81 63 81M32 98 64 98" stroke="#e3c98b" opacity=".65"/><path d="M48 62v43M39 63l-3 40M57 63l3 40" stroke="'+dark+'" stroke-width="2"/><path d="M20 57 14 80 26 82M76 57l6 23-12 2" stroke="'+light+'" stroke-width="2"/><path d="M37 30V12Q48 4 59 12v18M45 12 47 2h5l-1 13" fill="#131c27" stroke="#d8bc72"/><path d="M41 110h-8v5h13M55 110h8v5H50" fill="#151c27"/>':
    '<path d="M32 48 19 52 12 72 28 77 32 66 29 85 23 101 41 106 48 96 55 106 73 101 67 85 64 66 68 77 84 72 77 52 64 48Z" fill="'+dark+'" stroke="#d6b46e" stroke-width="1.4"/><path d="M32 53 48 48 64 53 62 75 48 81 34 75Z" fill="'+light+'"/><path d="M34 59h28M34 65h28M34 71h28M28 88l14 5M26 94l12 5M54 93l14-5M58 99l12-5" stroke="'+dark+'" stroke-width="3"/><path d="m22 57-5 11 11 3m46-14 5 11-11 3" stroke="#f2d99b" stroke-width="2"/><path d="M31 105h12v9H28ZM53 105h12l3 9H53Z" fill="#17212d" stroke="#d6b46e"/><path d="M31 34q0-20 17-20t17 20l6 10-14-4H39l-14 4Z" fill="#26303d" stroke="#cdb16e"/><path d="m36 22-8-9 3 15 11 2m18-8 8-9-3 15-11 2" fill="#ecc67c"/><path d="m48 14-5 16h10Z" fill="#f7e1a8"/>')+
    '<path d="M37 29q11-5 22 0v13q-11 15-22 0Z" fill="'+skin+'"/><path d="m39 36 5-1m8 0 5 1" stroke="#342923" stroke-width="2"/><path d="m47 37-1 6h4m-6 4h8" stroke="#a56c53" stroke-width="1.3"/><path d="M35 30h26" stroke="#171c25" stroke-width="3"/>'+(sword?'<path d="m77 87 4-59 4 4-4 57Z" fill="#ddf9ed" stroke="#f0d27d"/><path d="m73 89 14 1m-8 0-1 17" stroke="#e5bc65" stroke-width="4"/>':noble?'<path d="m74 71-8 17 12 3 5-17Z" fill="#e4d09e"/>':'<path d="m77 86 5-36 3 1-2 37Z" fill="#dfe9ed"/><path d="m73 88 14 1m-8 1-1 14" stroke="#c9a76a" stroke-width="3"/>')+'<circle cx="48" cy="66" r="4" fill="#f3d38e"/></svg>';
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
