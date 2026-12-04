/* Character miniatures are a bounded, camera-driven layer, without a 3D loop. */
(function(global){
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const num=value=>Math.max(0,Math.floor(Number(value)||0)).toLocaleString('ja-JP');
const slots=['weapon','head','upper','lower','feet'],MAX_HEROES=64;
function normalize(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.name!=='string'||!raw.name.trim()||!Object.hasOwn(global.SengokuHero.roleLabels,raw.role)||!Number.isSafeInteger(raw.level)||raw.level<1||raw.level>100)return null;
  const d=raw.deployment;if(d!=null&&(!d||typeof d!=='object'||Array.isArray(d)||!['map','field'].includes(d.surface)||typeof d.castleId!=='string'||!/^[a-z][a-z0-9_]{0,63}$/.test(d.castleId)))return null;
  const equipment={},upgrades={};
  for(const slot of slots){const id=raw.equipment?.[slot];if(typeof id==='string'&&/^[a-z0-9_-]{1,64}$/.test(id))equipment[slot]=id;upgrades[slot]=clamp(Number.isSafeInteger(raw.upgrades?.[slot])?raw.upgrades[slot]:0,0,30);}
  const role=raw.role==='samurai'&&raw.modelKind==='court'?'court':raw.role;
  return{name:raw.name.slice(0,48),role,...(role==='samurai'&&['tokugawa','nabeshima'].includes(raw.modelKind)?{modelKind:raw.modelKind}:{}),level:raw.level,troops:clamp(Number.isSafeInteger(raw.troops)?raw.troops:0,0,100000000),palette:global.SengokuHero.palettes.includes(raw.palette)?raw.palette:'indigo',face:clamp(Number.isSafeInteger(raw.face)?raw.face:0,0,3),equipment,upgrades,deployment:d?{surface:d.surface,castleId:d.castleId}:null};
}
function badge(hero,{className=''}={}){
  const kind=hero?.role==='samurai'&&['tokugawa','nabeshima'].includes(hero.modelKind)?hero.modelKind:global.SengokuHero.modelKind(hero?.role);
  return '<span class="hero-miniature '+esc(className)+'" data-hero-role="'+esc(hero?.role||'samurai')+'"><img src="assets/heroes/models/'+kind+'-sortie.webp" alt="" decoding="async" width="128" height="192"></span>';
}
function localRole(game){
  const social=global.SengokuSocial,identity=social?.getUser?.();
  const verified=identity?.id&&social.getPublicCourtIdentity?.()===String(identity.id);
  return global.SengokuHero.roleFor(game,verified?identity:null);
}
function fromGame(game,surface){const h=game?.state?.hero;if(!h)return null;const raw=global.SengokuHero?.publicSummary?.(h,localRole(game),game.state);const hero=normalize(raw);return hero&&(!surface||hero.deployment?.surface===surface)?{...hero,isSelf:true,playerId:'self',playerName:'あなた'}:null;}
function mount(surface,{project,onSelect}={}){
  if(!surface?.ownerDocument||typeof project!=='function')return null;
  const layer=surface.ownerDocument.createElement('div');layer.className='sg-hero-layer';layer.setAttribute('aria-label','出陣中の育成キャラクター');surface.appendChild(layer);
  let rows=[],coordinateSource={},coordinates=new Map(),disposed=false,lastKey='',lastGeometry='',geometryVersion=0;
  const nodes=new Map(),rowByKey=new Map();
  function paint(hero){
    const entry=nodes.get(hero.key);if(!entry)return;const node=entry.node,label=hero.playerName+'の'+hero.name+' レベル'+hero.level+' 兵士'+num(hero.troops)+'人',title=hero.playerName+' · '+hero.name+' Lv.'+hero.level+' · 兵士'+num(hero.troops)+'人';
    if(entry.self!==hero.isSelf){entry.self=hero.isSelf;node.classList.toggle('is-self',hero.isSelf);}
    if(entry.label!==label){entry.label=label;node.setAttribute('aria-label',label);}if(entry.title!==title){entry.title=title;node.title=title;}
    const html=badge(hero)+'<span class="sg-hero-label">'+esc(hero.name)+'<b>Lv.'+hero.level+'</b></span><span class="sg-hero-troops">兵士 '+num(hero.troops)+'人</span>';
    // HTML and CSSOM are normalized by browsers. Compare our last source,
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
  return{update,render,destroy(){if(disposed)return;disposed=true;for(const [key,entry]of nodes)removeEntry(key,entry);rowByKey.clear();coordinates.clear();rows=[];layer.remove();}};
}
const api={normalize,badge,localRole,fromGame,mount};global.SengokuHeroMap=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
