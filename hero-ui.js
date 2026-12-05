/* A single saved character, its five equipment slots and its 48-item shop. */
(function(global){
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=value=>Math.max(0,Math.floor(Number(value)||0)).toLocaleString('ja-JP');
const resourceNames={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'};
const paletteLabels={crimson:'紅蓮',indigo:'蒼藍',jade:'翡翠',ivory:'白金'};
const slotNames={weapon:'武器',head:'頭',upper:'上半身',lower:'下半身',feet:'足'};
const statNames={attack:'攻撃',defense:'防御',vitality:'体力',agility:'俊敏'};
const inspectionViews={art:'立ち姿',full:'全身3D',portrait:'顔',armor:'装束'};
const lightingLabels={studio:'標準',warm:'金灯',moon:'青月'};
const iconPaths={weapon:'m5 19 3-3m-5-1 6 6m-1-8L19 2l3 3L11 16Z',head:'M4 15V9a8 8 0 0 1 16 0v6M3 15h18M6 15v5h12v-5M8 4l4 5 4-5',upper:'m8 3-6 5 4 6 3-2v9h6v-9l3 2 4-6-6-5-4 4Z',lower:'M6 3h12l2 18h-7l-1-10-1 10H4Zm0 4h12',feet:'M6 3h7v11l7 3v4H4V9h2Z',spark:'m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z',heart:'M12 21S2 15 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 7-10 13-10 13Z',map:'m3 4 6-2 6 3 6-2v17l-6 2-6-3-6 2Zm6-2v17m6-14v17',home:'m3 11 9-8 9 8M6 10v11h12V10M10 21v-7h4v7',bag:'M5 7h14l2 14H3Zm3 0V5a4 4 0 0 1 8 0v2'};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(iconPaths[name]||iconPaths.spark)+'"/></svg>';
// Small, authored silhouettes distinguish the actual catalog families. Reuse
// each finished specimen across status refreshes rather than rebuilding art.
const craftPaths={
  sword:'<path class="hero-craft-steel" d="M34 8 40 3 39 17 25 46 20 43Z"/><path d="m37 11-13 32"/><path class="hero-craft-gold" d="m15 42 15 7-2 4-15-7Z"/><path class="hero-craft-body" d="m18 48 7 3-5 12-7-3Z"/><path d="m17 52 6 3m-8 1 6 3"/>',
  kusanagi:'<path class="hero-craft-steel" d="m32 2 6 11-3 32h-6l-3-32Z"/><path d="M32 7v36"/><path class="hero-craft-gold" d="M18 42q6 8 11 4V45h6v1q5 4 11-4-1 12-12 8v10h-4V50q-11 4-12-8Z"/><path class="hero-craft-jewel" d="m32 48 3 5-3 6-3-6Z"/>',
  spear:'<path class="hero-craft-steel" d="m33 2 7 15-7 10-7-10Z"/><path class="hero-craft-body" d="M31 25h4v37h-4Z"/><path d="M33 6v19M29 27h8m-8 5h8m-8 22h8"/><path class="hero-craft-gold" d="M29 22h8v5h-8Z"/>',
  naginata:'<path class="hero-craft-steel" d="M42 2q3 20-11 29l-4-5Q39 13 42 2Z"/><path class="hero-craft-body" d="m27 27 4 2-18 33-4-2Z"/><path d="m13 53 5 3m4-18 5 3m1-8 5 3M31 26q8-12 10-19"/>',
  staff:'<path class="hero-craft-body" d="M30 28h4v34h-4Z"/><path class="hero-craft-gold" d="M32 4c-13 0-15 18-6 23h12c9-5 7-23-6-23Zm0 4c9 0 11 12 5 15H27C21 20 23 8 32 8Z"/><path class="hero-craft-jewel" d="m32 11 5 7-5 8-5-8Z"/><path d="M26 29h12m-9 8h6m-6 19h6"/><circle cx="22" cy="26" r="4"/><circle cx="42" cy="26" r="4"/>',
  bow:'<path class="hero-craft-body" d="M23 4c27 14 29 38 0 56l-2-4C44 40 42 23 21 8Z"/><path d="M23 4v56M15 54 47 10m-5 1 7-4-1 8M16 49l-3 10 9-4"/><path class="hero-craft-gold" d="m35 26 7 2-1 10-6-2Z"/>',
  fan:'<path class="hero-craft-body" d="M32 56 6 19Q31-4 58 19Z"/><path class="hero-craft-gold" d="m6 19 4-5q23-16 44 0l4 5q-26-19-52 0Z"/><path d="m32 56-14-40m14 40V12m0 44 14-40M6 19l26 37 26-37"/><circle class="hero-craft-jewel" cx="32" cy="50" r="2"/>',
  shaku:'<path class="hero-craft-gold" d="M29 4q10-4 12 0l-8 55-9-2Z"/><path d="m32 9-6 43m1 1 7 1"/><path class="hero-craft-body" d="m29 18 5-4 4 4-5 4Z"/>',
  beads:'<path class="hero-craft-cord" d="M32 7C8 7 7 38 27 47h10C57 38 56 7 32 7ZM29 50l-4 10m10-10 4 10"/><g class="hero-craft-bead"><circle cx="32" cy="7" r="4"/><circle cx="41" cy="9" r="4"/><circle cx="48" cy="15" r="4"/><circle cx="51" cy="24" r="4"/><circle cx="49" cy="33" r="4"/><circle cx="44" cy="41" r="4"/><circle cx="37" cy="46" r="4"/><circle cx="27" cy="46" r="4"/><circle cx="20" cy="41" r="4"/><circle cx="15" cy="33" r="4"/><circle cx="13" cy="24" r="4"/><circle cx="16" cy="15" r="4"/><circle cx="23" cy="9" r="4"/></g><g class="hero-craft-bead-glint"><circle cx="31" cy="6" r="1"/><circle cx="40" cy="8" r="1"/><circle cx="47" cy="14" r="1"/><circle cx="50" cy="23" r="1"/><circle cx="48" cy="32" r="1"/><circle cx="43" cy="40" r="1"/><circle cx="36" cy="45" r="1"/><circle cx="26" cy="45" r="1"/><circle cx="19" cy="40" r="1"/><circle cx="14" cy="32" r="1"/><circle cx="12" cy="23" r="1"/><circle cx="15" cy="14" r="1"/><circle cx="22" cy="8" r="1"/></g><circle class="hero-craft-gold" cx="32" cy="49" r="5"/><circle class="hero-craft-bead" cx="32" cy="49" r="2"/><path class="hero-craft-tassel" d="m29 54 3 2 3-2 3 8H26Z"/><path class="hero-craft-cord" d="m30 57-1 5m5-5 1 5m-3-6v7"/>',
  headband:'<path class="hero-craft-body" d="M8 23q24-12 48 0v13q-24-10-48 0Z"/><path d="M10 28q22-10 44 0M15 36 9 56l9-5 3 6 4-23"/><path class="hero-craft-gold" d="m32 22 6 6-6 6-6-6Z"/>',
  helmet:'<path class="hero-craft-body" d="M12 37C12 9 52 9 52 37l7 12-16 1-11-6-11 6-16-1Z"/><path class="hero-craft-gold" d="M29 27C18 21 15 13 15 5q8 15 17 16Q42 16 49 5c-1 10-6 17-14 22Z"/><path d="M32 29v13M14 33h36M9 41l17 2m12 0 17-2M8 46l15 2m18 0 15-2M24 19l-6 17m22-17 6 17"/><circle class="hero-craft-jewel" cx="32" cy="29" r="3"/>',
  crown:'<path class="hero-craft-body" d="m15 43 2-23 9 9 6-21 6 21 9-9 2 23Z"/><path class="hero-craft-gold" d="M14 41h36v8H14Zm10-13 8-21 8 21-8-7Z"/><path d="M19 23v16m26-16v16M18 52h28"/><circle class="hero-craft-jewel" cx="32" cy="35" r="4"/>',
  eboshi:'<path class="hero-craft-body" d="m20 48 1-28 9-16 13 1 2 18-3 25Z"/><path class="hero-craft-gold" d="M17 46h29v5H17Z"/><path d="m24 23 14-13m-15 24 17-17M19 50l-3 12m29-12 4 12"/><path class="hero-craft-jewel" d="m32 32 4 5-4 5-4-5Z"/>',
  armor:'<path class="hero-craft-body" d="m18 12 10-5h8l10 5 13 7-4 17-10-3 2 24H17l2-24-10 3-4-17Z"/><path class="hero-craft-steel" d="m22 12 10 8 10-8-1 30H23Z"/><path d="M19 20 8 24m11 3L7 31m38-11 11 4m-11 3 12 4M23 25h18M23 31h18M23 37h18M18 46h28M18 52h28"/><path class="hero-craft-gold" d="m32 24 5 6-5 6-5-6Z"/><path d="M26 45v12m12-12v12"/>',
  robe:'<path class="hero-craft-body" d="m23 8 9 4 9-4 19 13-7 18-10-6 7 26H14l7-26-10 6-7-18Z"/><path class="hero-craft-gold" d="m23 8 10 12 8-12 3 3-12 20-12-20Z"/><path d="M21 37h22M19 42h26M32 29v28M10 23l8 4m28 0 8-4M23 46l-3 9m21-9 3 9"/><path class="hero-craft-gold" d="m14 25 3 3-3 3-3-3Zm36 0 3 3-3 3-3-3Z"/>',
  hakama:'<path class="hero-craft-body" d="M20 8h24l12 49-19 3-5-23-5 23-19-3Z"/><path class="hero-craft-gold" d="M18 8h28v8H18Z"/><path d="m23 20-9 32m27-32 9 32M28 20l-5 35m13-35 5 35M18 50l8 3m12 0 8-3M32 16v16"/>',
  skirtarmor:'<path class="hero-craft-body" d="M18 10h28l8 45-16 3-6-27-6 27-16-3Z"/><path class="hero-craft-gold" d="M16 9h32v8H16Z"/><path d="M17 23h30M15 31h14m6 0h14M13 39h14m10 0h14M12 47h14m12 0h14M23 21l-5 32m23-32 5 32"/>',
  boots:'<path class="hero-craft-body" d="m12 8 16 1-3 31 4 13-24 5-1-10 9-9Zm24 1 16-1-1 31 9 9-1 10-24-5 4-13Z"/><path class="hero-craft-steel" d="m16 14 8 1-2 20-9 2Zm24 1 8-1 3 23-9-2Z"/><path d="m10 41 15 3M5 51l23-4m11-3 15-3m-18 6 23 4m-45-27 9 2m18 0 9-2"/>',
  sandals:'<path class="hero-craft-body" d="M13 20c-10 3-13 30-7 36s19-1 21-17-5-22-14-19Zm38 0c10 3 13 30 7 36s-19-1-21-17 5-22 14-19Z"/><path d="m15 23-1 12-7 8m7-8 10 6M49 23l1 12 7 8m-7-8-10 6M7 47l16 3m18 0 16-3M8 53l13 2m22 0 13-2"/>'
};
const craftCache=new Map();
function equipmentArt(item){
  let kind=item.slot;
  if(kind==='weapon')kind=item.id==='kusanagi'?'kusanagi':item.weaponType==='fan'&&item.id==='weapon_02'?'shaku':item.weaponType||'sword';
  else if(kind==='head')kind=/鉢巻/.test(item.name)?'headband':/烏帽子/.test(item.name)?'eboshi':/冠|前立/.test(item.name)?'crown':'helmet';
  else if(kind==='upper')kind=/小袖|狩衣|束帯|御衣|玉衣/.test(item.name)?'robe':'armor';
  else if(kind==='lower')kind=/草摺|佩楯|腰鎧/.test(item.name)?'skirtarmor':'hakama';
  else if(kind==='feet')kind=/草鞋|足袋/.test(item.name)?'sandals':'boots';
  const key=kind+':'+item.tier;
  if(!craftCache.has(key)){
    if(craftCache.size>=64)craftCache.delete(craftCache.keys().next().value);
    craftCache.set(key,'<svg class="hero-craft-art" data-craft-kind="'+kind+'" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+(craftPaths[kind]||craftPaths.sword)+'</svg>');
  }
  return craftCache.get(key);
}
function costMarkup(cost){return Object.entries(cost||{}).filter(([,value])=>value>0).map(([key,value])=>'<span>'+esc(resourceNames[key]||key)+' <b>'+num(value)+'</b></span>').join('')||'<span>無料</span>';}
function itemStats(item){return Object.keys(statNames).filter(key=>item?.[key]).map(key=>'<span>'+statNames[key]+' +'+num(item[key])+'</span>').join('');}
function mount(host,initialOptions){
  let options=initialOptions,status=options.getStatus(),tab='training',filter='all',query='',ownedOnly=false,pending=false,disposed=false,renderer=null,timer=0,renderKey='',previewKey='',quality='auto',motion=false,lighting='studio',inspectionView='full',sortieSurface='map',sortieCastle='',renameDraft=null,formationDraft=null,composing=false;
  let artChoice='art',plateState='idle',loadSerial=0,rendererLoading=false,rendererError=false;
  let draft={name:'',palette:status.role==='joko'?'ivory':status.role==='hoo'?'indigo':'crimson',face:0};
  try{quality=global.localStorage.getItem('sengoku-hero-quality')||'auto';if(!['auto','low','high','ultra'].includes(quality))quality='auto';}catch(_){}
  try{const saved=global.localStorage.getItem('sengoku-hero-lighting');if(Object.hasOwn(lightingLabels,saved))lighting=saved;}catch(_){}
  host.classList.add('hero-room');
  host.innerHTML='<div class="hero-room-grid"><section class="hero-stage-card" aria-label="キャラクターの姿と細部"><div class="hero-stage-heading"><span>人物の間<small>CHARACTER ATELIER</small></span><b data-hero-role></b></div><div class="hero-inspection-controls" role="group" aria-label="キャラクターの表示">'+Object.entries(inspectionViews).map(([view,label])=>'<button type="button" data-hero-action="inspect" data-hero-view="'+view+'" aria-pressed="'+(view===(artChoice==='art'?'art':'full'))+'">'+label+'</button>').join('')+'</div><div class="hero-stage" data-hero-stage data-hero-inspection="full" data-hero-lighting="'+lighting+'"><div class="hero-stage-halo" aria-hidden="true"></div><div class="hero-stage-model" data-hero-model></div><img class="hero-role-plate" data-hero-role-plate alt="" decoding="async" hidden></div><div class="hero-stage-name" data-hero-stage-name></div><div class="hero-lighting-controls" role="group" aria-label="人物を照らす光"><span>照明</span>'+Object.entries(lightingLabels).map(([value,label])=>'<button type="button" data-hero-action="lighting" data-hero-lighting="'+value+'" aria-pressed="'+(value===lighting)+'"><i aria-hidden="true"></i>'+label+'</button>').join('')+'</div><div class="hero-view-controls"><label>描画品質<select data-hero-quality aria-label="3Dの描画品質"><option value="auto">自動</option><option value="low">軽量</option><option value="high">高精細</option><option value="ultra">最高精細</option></select></label><button type="button" data-hero-action="rotate" aria-pressed="false">自動回転</button><button type="button" data-hero-action="reset-view">全身・正面に戻す</button></div><p class="hero-view-hint" data-hero-view-hint>左右にドラッグで回転。顔や装束を選ぶと、細部を拡大できます。</p><div class="hero-render-info" data-hero-render-info aria-live="polite"></div><div class="hero-overview" data-hero-overview></div></section><section class="hero-workshop" aria-label="キャラクターの育成と装備"><div data-hero-tabs></div><div data-hero-event-weapon></div><div data-hero-panel></div><p class="hero-feedback" data-hero-feedback role="status" aria-live="polite"></p></section></div>';
  const $=selector=>host.querySelector(selector),listen=[];
  function on(node,type,callback,capture=false){
    node.addEventListener(type,callback,capture);
    listen.push(()=>node.removeEventListener(type,callback,capture));
  }
  const stage=$('[data-hero-stage]'),stageModel=$('[data-hero-model]');
  let plate=$('[data-hero-role-plate]');
  function updatePlate(show){
    const src='assets/heroes/models/'+global.SengokuHero.modelKind(status.role)+'.webp';
    if(plate.getAttribute('src')!==src||plateState==='idle'){
      const next=global.document.createElement('img');
      next.classList.add('hero-role-plate');
      next.setAttribute('data-hero-role-plate','');
      next.setAttribute('decoding','async');
      next.hidden=true;
      stage.insertBefore(next,plate);
      plate.remove();
      plate=next;
      plateState='loading';
      plate.setAttribute('src',src);
    }
    plate.setAttribute('alt',status.roleLabel+'の育成キャラクター');
    plate.hidden=!show||plateState!=='ready';
    stageModel.setAttribute('aria-hidden',String(show));
  }
  on(stage,'load',event=>{
    if(event.target!==plate)return;
    plateState='ready';
    updateRenderInfo();
  },true);
  on(stage,'error',event=>{
    if(event.target!==plate)return;
    plateState='error';
    updateRenderInfo();
  },true);
  function message(text,error=false){const node=$('[data-hero-feedback]');node.textContent=text||'';node.classList.toggle('is-error',error);}
  function writable(){return !pending&&options.canMutate?.()!==false;}
  function disabled(ok=true){return !ok||!writable()?' disabled':'';}
  function patch(selector,html){
    const node=$(selector);if(!node||node.__heroSource===html)return;
    const key=selector==='[data-hero-panel]'?['hero-panel',status.created,tab]:selector;
    // Keep the native input, selection and composition session through resource
    // updates. Only an explicit room/tab switch changes this subtree's identity.
    if(global.SengokuStableDOM?.patch)global.SengokuStableDOM.patch(node,html,{key,preserveInputs:true});
    else node.innerHTML=html;
    node.__heroSource=html;
  }
  function paintEventWeapon(){
    if(disposed)return;
    const sword=global.SengokuSocial?.getTotsukaSword?.();
    const calendar=global.SengokuWorldClock;
    const beads=status.role==='hoo'&&status.hero&&Object.hasOwn(status.hero.inventory,'kyonezu')?global.SengokuHero.getItem('kyonezu'):null;
    let card=beads?'<article class="hero-equipment-slot hero-event-weapon hero-secret-weapon" data-tier="1" aria-label="京念珠の保有状況"><div class="hero-item-art">'+equipmentArt(beads)+'</div><div class="hero-equipment-copy"><span class="hero-slot-label">法皇の秘密武器 · 非売品</span><h3>京念珠 <b>＋'+num(status.hero.inventory.kyonezu)+'</b></h3><div class="hero-item-stats">'+(status.hero.equipment.weapon==='kyonezu'?'装備中':'所持中')+'</div><p>'+esc(beads.description)+'</p></div></article>':'';
    if(sword&&calendar){
      const end=calendar.calendar(sword.expiresElapsedMs);
      const elapsed=calendar.snapshot().clock?.elapsedMs;
      if(Number.isFinite(elapsed)&&elapsed<sword.expiresElapsedMs){
        const months=Math.ceil((sword.expiresElapsedMs-elapsed)/(end.secondsPerMonth*1000));
        const endLabel='第'+end.cycle+'周 '+end.year+'年'+end.month+'月';
        const art=equipmentArt({slot:'weapon',weaponType:'sword',tier:8});
        card+='<article class="hero-equipment-slot hero-event-weapon" data-tier="8" aria-label="十束剣の保有状況"><div class="hero-item-art">'+art+'</div><div class="hero-equipment-copy"><span class="hero-slot-label">占領報酬 · 期間限定武器</span><h3>十束剣</h3><div class="hero-item-stats">所持中は一般兵士の威力が2倍</div><div class="hero-cost">失効予定 '+esc(endLabel)+'（残り約'+num(months)+'か月）</div></div></article>';
      }
    }
    patch('[data-hero-event-weapon]',card);
  }
  function previewModel(){
    return {role:status.role,modelKind:global.SengokuHero.modelKind(status.role),quality,motion,lighting,onStats:updateRenderInfo};
  }
  function closeModel(){
    ++loadSerial;
    rendererLoading=false;
    rendererError=false;
    renderer?.dispose();
    renderer=null;
    previewKey='';
    motion=false;
  }
  function openModel(){
    if(renderer||rendererLoading||rendererError||disposed)return;
    const serial=++loadSerial;
    rendererLoading=true;
    function attach(api){
      if(disposed||artChoice!=='model'||serial!==loadSerial)return;
      if(typeof api?.mount!=='function')throw Error('3D表示を開始できませんでした。');
      renderer=api.mount(stageModel,previewModel());
      if(!renderer)throw Error('3D表示を開始できませんでした。');
      rendererLoading=false;
      renderer.setView?.(inspectionView);
      updateRenderInfo();
    }
    function failed(){
      if(disposed||serial!==loadSerial)return;
      rendererLoading=false;
      rendererError=true;
      updateRenderInfo();
    }
    try{
      if(global.SengokuHeroRenderer)attach(global.SengokuHeroRenderer);
      else Promise.resolve(global.SengokuHeroRoom?.loadRenderer?.()).then(attach).catch(failed);
    }catch(_){failed();}
  }
  function refreshPreview(){
    const model=previewModel(),key=JSON.stringify([model.role,quality,motion,lighting]);
    if(artChoice==='model'){
      if(renderer&&key!==previewKey)renderer.update(model);
      else if(!renderer)openModel();
      previewKey=key;
    }
    const hero=status.hero||draft;
    host.setAttribute('data-hero-role',status.role);
    stage.setAttribute('data-hero-palette',hero.palette);
    patch('[data-hero-role]',esc(status.roleLabel));
    updateRenderInfo();
  }
  function updateRenderInfo(info=renderer?.stats?.()){
    if(disposed)return;
    const requested=artChoice==='model';
    const ready=requested&&info?.mode==='webgl'&&!info.preparing;
    const failed=requested&&(rendererError||info?.mode==='illustration');
    updatePlate(!ready);
    host.classList.toggle('hero-static-preview',!ready);
    host.classList.toggle('hero-art-preview',!requested);
    if(ready&&Object.hasOwn(inspectionViews,info.view))inspectionView=info.view;
    if(ready&&Object.hasOwn(lightingLabels,info.lighting))lighting=info.lighting;
    for(const button of host.querySelectorAll('[data-hero-action="lighting"]')){
      button.disabled=!ready;button.setAttribute('aria-pressed',String(button.getAttribute('data-hero-lighting')===lighting));
    }
    for(const control of host.querySelectorAll('[data-hero-action="rotate"],[data-hero-action="reset-view"],[data-hero-quality]'))control.disabled=!ready;
    $('[data-hero-action="rotate"]').setAttribute('aria-pressed',String(ready&&motion));
    const view=requested?inspectionView:'art';
    for(const button of host.querySelectorAll('[data-hero-view]')){
      const id=button.getAttribute('data-hero-view');
      button.hidden=!ready&&id!=='art'&&id!=='full';
      button.disabled=button.hidden;
      button.setAttribute('aria-pressed',String(id===view));
    }
    stage.setAttribute('data-hero-lighting',ready?lighting:'studio');
    stage.setAttribute('data-hero-inspection',ready?view:'art');
    const hero=status.hero||draft;
    patch('[data-hero-stage-name]','<span>'+esc(status.roleLabel)+'</span><h2>'+esc(hero.name||(['samurai','tokugawa','nabeshima'].includes(status.role)?'名もなき武士':'名もなき公家'))+'</h2>');
    const hint=$('[data-hero-view-hint]');
    const hintText=ready?'左右にドラッグで回転。「顔」「装束」で細部を拡大できます。':'「全身3D」でキャラクターを回転して見ることができます。';
    if(hint.textContent!==hintText)hint.textContent=hintText;
    let text='';
    if(failed)text='3Dモデルを表示できませんでした。「全身3D」で再試行できます。';
    else if(requested&&!ready)text='3Dモデルを読み込んでいます…';
    else if(!requested&&plateState==='error')text='立ち姿を読み込めませんでした。「立ち姿」で再試行できます。';
    else if(!requested&&plateState==='loading')text='立ち姿を読み込んでいます…';
    else if(ready){
      const label=({low:'軽量',high:'高精細',ultra:'最高精細'})[info.quality]||'自動';
      text=num(info.triangles??info.polygons??0)+'ポリゴン · '+label;
    }
    const node=$('[data-hero-render-info]');
    if(node.textContent!==text)node.textContent=text;
  }
  function selectInspection(view){
    if(!Object.hasOwn(inspectionViews,view))return;
    if(view==='art'){
      artChoice='art';
      closeModel();
      if(plateState==='error')plateState='idle';
    }else{
      if(rendererError||renderer?.stats?.().mode==='illustration')closeModel();
      artChoice='model';
      inspectionView=view;
      renderer?.setView?.(view);
    }
    refreshPreview();
  }
  function overview(){
    if(!status.created)return '<div class="hero-promise"><strong>プレイヤー専用のキャラクター</strong><p>名前とテーマカラーを選びます。作成できるのは1人。育てた分身と装備は保存され、同じアカウントで引き継がれます。</p></div>';
    const h=status.hero;return '<div class="hero-level-row"><div><span>CHARACTER LEVEL</span><strong><small>Lv.</small> '+status.level+' <em>/ '+status.maxLevel+'</em></strong></div><b>総合力 '+num(status.stats.power)+'</b></div><div class="hero-xp-label"><span>経験値</span><b>'+num(status.xpInLevel)+' / '+num(status.xpForLevel)+'</b></div><div class="hero-meter" role="progressbar" aria-label="次のレベルへの経験値" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.round(status.progress*100)+'"><i style="width:'+Math.round(status.progress*100)+'%"></i></div><div class="hero-vitals"><div><span>気力</span><b>'+h.stamina+'<small> / 100</small></b><i style="--hero-meter:'+h.stamina+'%;--hero-tone:#72dac0"></i></div><div><span>絆</span><b>'+h.bond+'<small> / 100</small></b><i style="--hero-meter:'+h.bond+'%;--hero-tone:#dbab7d"></i></div></div><div class="hero-stats">'+Object.entries(statNames).map(([key,label])=>'<div><span>'+(key==='vitality'?'体力（現在 / 最大）':label)+'</span><b>'+(key==='vitality'&&status.health?num(status.health.current)+' / '+num(status.health.max):num(status.stats[key]))+'</b></div>').join('')+'</div>';
  }
  function tabs(){if(!status.created)return '<div class="hero-panel-heading"><span>CREATE YOUR CHARACTER</span><h2>一人の分身を生み出す</h2><p>武将の勇姿、公家の威儀。役職にふさわしい装いが、あなたのキャラクターに反映されます。</p></div>';return '<nav class="hero-tabs" aria-label="キャラクターのメニュー">'+[['training','spark','育成'],['equipment','upper','装備'],['shop','bag','商店 '+status.shop.length],['sortie','map','編成・出陣']].map(([id,symbol,label])=>'<button type="button" data-hero-action="tab" data-tab="'+id+'"'+(id===tab?' aria-current="page" class="is-active"':'')+'>'+icon(symbol)+'<span>'+label+'</span></button>').join('')+'</nav>';}
  function creation(){return '<form data-hero-create class="hero-create-form"><label class="hero-label" for="hero-name">キャラクター名 <span>1〜24文字</span></label><input id="hero-name" class="input" name="name" maxlength="48" autocomplete="off" required value="'+esc(draft.name)+'" placeholder="あなたの分身に名前を"><fieldset><legend>テーマカラー</legend><div class="hero-palette-options">'+Object.entries(paletteLabels).map(([value,label])=>'<label class="hero-palette-option" data-palette="'+value+'"><input type="radio" name="palette" value="'+value+'"'+(draft.palette===value?' checked':'')+'><i aria-hidden="true"></i><span>'+label+'</span></label>').join('')+'</div></fieldset><div class="hero-role-note">'+icon(['samurai','tokugawa','nabeshima'].includes(status.role)?'upper':'spark')+'<div><strong>'+esc(status.roleLabel)+'のキャラクター</strong><p>'+(status.role==='joko'?'上皇専用の姿で誕生し、専用武器「草薙の剣」を授かります。':status.role==='hoo'?'法皇専用の姿で誕生し、秘密武器「京念珠」を授かります。':status.role==='tokugawa'?'鎧をまとい、刀「村正」を携えて誕生します。':status.role==='nabeshima'?'鍋島家の専用の装束と冠をまとった姿で誕生します。':status.role!=='samurai'?'冠と公家装束をまとった姿で誕生します。':'兜と鎧をまとい、戦国の山河を歩む武将として誕生します。')+'</p></div></div><button type="submit" class="button gold hero-primary"'+disabled()+'>このキャラクターで始める</button><p class="hero-fineprint">作成は無料。初期装備が付属します。名前は育成画面から変更できます。</p></form>';}
  function healingCard(){
    const q=status.healing;if(!q)return '';
    const canRecover=q.pending&&options.canRecoverHealing?.()===true,blocked=!q.ok||pending||!canRecover&&options.canMutate?.()===false;
    const detail=q.pending?'前回の回復結果を確認します。兵糧を二重には消費しません。':'現在 <strong>'+num(q.current)+'</strong> / 最大 <strong>'+num(q.max)+'</strong>';
    const recovery=q.pending?'':q.hpGain>0?'<p>体力 <strong>+'+num(q.hpGain)+'</strong> で満タンに回復</p><div class="hero-cost">'+costMarkup(q.cost)+'</div><p class="hero-healing-rate">体力1の回復に兵糧1</p>':'<p>体力は満タンです。</p>';
    return '<article class="hero-action-card hero-healing-card"><span class="hero-action-icon">'+icon('heart')+'</span><div><h3>体力回復</h3><p>'+detail+'</p>'+recovery+'</div><button type="button" class="button gold" data-hero-action="heal"'+(blocked?' disabled':'')+'>'+(q.pending?'前回の回復結果を確認':'体力を全回復する')+'</button>'+(q.message&&(q.pending||q.code!=='HERO_HP_FULL')?'<small class="hero-action-reason">'+esc(q.message)+'</small>':'')+'</article>';
  }
  function training(){const t=status.training,c=status.care,h=status.hero;return '<div class="hero-panel-heading"><span>GROW TOGETHER</span><h2>鍛え、慈しみ、ともに強く。</h2><p>気力を整え、鍛錬で経験値を獲得。絆が深まるほど能力も育ちます。</p></div>'+deploymentBanner()+'<div class="hero-training-cards">'+healingCard()+'<article class="hero-action-card"><span class="hero-action-icon">'+icon('weapon')+'</span><div><h3>鍛錬</h3><p>経験値 <strong>+'+num(t.xp)+'</strong> · 気力 −'+t.staminaCost+'</p><div class="hero-cost">'+costMarkup(t.cost)+'</div></div><button type="button" class="button gold" data-hero-action="train"'+disabled(t.ok)+'>鍛錬する</button>'+(t.message?'<small class="hero-action-reason">'+esc(t.message)+'</small>':'')+'</article><article class="hero-action-card"><span class="hero-action-icon">'+icon('heart')+'</span><div><h3>手入れ・世話</h3><p>気力 <strong>+'+c.staminaGain+'</strong> · 絆 <strong>+'+c.bondGain+'</strong></p><div class="hero-cost">'+costMarkup(c.cost)+'</div></div><button type="button" class="button" data-hero-action="care"'+disabled(c.ok)+'>世話をする</button>'+(c.message?'<small class="hero-action-reason">'+esc(c.message)+'</small>':'')+'</article></div><div class="hero-history"><div><b>'+num(h.training)+'</b><span>鍛錬した回数</span></div><div><b>'+num(h.cared)+'</b><span>世話した回数</span></div><div><b>'+num(h.sorties)+'</b><span>出陣した回数</span></div></div><form data-hero-rename class="hero-rename"><label for="hero-rename">キャラクター名</label><div><input id="hero-rename" class="input" name="name" value="'+esc(renameDraft??h.name)+'" maxlength="48" aria-label="変更するキャラクター名"><button class="button" type="submit"'+disabled(!h.deployment)+'>名前を変更</button></div></form>';}
  function equipment(){return '<div class="hero-panel-heading"><span>ARMS & ARMOR</span><h2>五つの装備を、極める。</h2><p>各装備を最大＋'+status.maxUpgrade+'まで強化できます。強化値は装備ごとに保存されます。</p></div>'+deploymentBanner()+'<div class="hero-equipment-list">'+status.equipment.map(row=>'<article class="hero-equipment-slot" data-tier="'+row.item.tier+'"><div class="hero-item-art">'+equipmentArt(row.item)+'</div><div class="hero-equipment-copy"><span class="hero-slot-label">'+row.label+' · '+esc(row.item.rarity)+'</span><h3>'+esc(row.item.name)+' <b>＋'+row.upgrade+'</b></h3><div class="hero-item-stats">'+itemStats(row.item)+'</div><div class="hero-cost">'+costMarkup(row.upgradeQuote.cost)+'</div></div><div class="hero-equipment-actions"><button type="button" class="button gold small" data-hero-action="upgrade" data-slot="'+row.slot+'"'+disabled(row.upgradeQuote.ok)+'>＋'+row.upgradeQuote.nextUpgrade+'へ強化</button><button type="button" class="button small" data-hero-action="inventory" data-slot="'+row.slot+'">装備を選ぶ</button></div>'+(row.upgradeQuote.message?'<small class="hero-action-reason">'+esc(row.upgradeQuote.message)+'</small>':'')+'</article>').join('')+'</div><p class="hero-fineprint">装備欄の数値は装備の基礎能力です。強化・レベル・絆を反映した現在値は左の能力欄に表示します。</p>';}
  function shop(){const needle=query.normalize('NFKC').toLocaleLowerCase('ja-JP').trim(),items=status.shop.filter(item=>(filter==='all'||item.slot===filter)&&(!ownedOnly||item.owned)&&(!needle||[item.name,item.rarity,item.description,slotNames[item.slot]].some(text=>String(text||'').normalize('NFKC').toLocaleLowerCase('ja-JP').includes(needle))));return '<div class="hero-panel-heading"><span>THE ARMORY</span><h2>武具商店 <em>'+status.shop.length+'種</em></h2><p>武器と、頭・上半身・下半身・足の防具を扱います。所持品はここから装備できます。</p></div><div class="hero-shop-tools"><label class="hero-shop-search"><span>装備を探す</span><input type="search" class="input" data-hero-search placeholder="名前・種類で検索" value="'+esc(query)+'"></label><label class="hero-owned-filter"><input type="checkbox" data-hero-owned'+(ownedOnly?' checked':'')+'>所持品のみ</label></div><nav class="hero-slot-tabs" aria-label="装備の部位">'+[['all','すべて'],...Object.entries(slotNames)].map(([id,label])=>'<button type="button" data-hero-action="filter" data-slot="'+id+'" aria-pressed="'+(filter===id)+'">'+label+'</button>').join('')+'</nav><p class="hero-shop-count" role="status">'+items.length+' / '+status.shop.length+'種 · 所持 '+status.shop.filter(item=>item.owned).length+'種</p><div class="hero-shop-grid">'+items.map(item=>'<article data-stable-key="hero-item-'+esc(item.id)+'" class="hero-shop-item'+(item.equipped?' is-equipped':'')+'" data-tier="'+item.tier+'"><div class="hero-shop-item-top"><span>'+esc(item.rarity)+'</span><b>'+esc(slotNames[item.slot])+'</b></div><div class="hero-shop-icon">'+equipmentArt(item)+'</div><h3>'+esc(item.name)+(item.owned?' <small>＋'+item.upgrade+'</small>':'')+'</h3><div class="hero-item-stats">'+itemStats(item)+'</div><p>'+esc(item.description)+'</p><div class="hero-shop-price"><span>'+(['muramasa','kyonezu'].includes(item.id)?'非売品':item.exclusiveRole?esc(global.SengokuHero.roleLabels[item.exclusiveRole]||'役職')+'専用':num(item.buyQuote?.cost?.gold??item.gold)+' 金銭')+'</span><small>Lv.'+item.unlockLevel+'</small></div><button type="button" class="button '+(item.equipped?'':'gold')+'" data-hero-action="'+(item.owned?'equip':'buy')+'" data-id="'+item.id+'"'+disabled(item.owned?!item.equipped&&!status.deployment:item.canBuy)+'>'+(item.equipped?'装備中':item.owned?'装備する':item.exclusiveRole?esc(global.SengokuHero.roleLabels[item.exclusiveRole]||'役職')+'に自動授与':item.canBuy?'購入する':'購入条件を確認')+'</button>'+(!item.owned&&item.reason?'<small class="hero-shop-reason">'+esc(item.reason)+'</small>':'')+'</article>').join('')+(items.length?'':'<p class="hero-empty">条件に合う装備はありません。部位や検索を変更してください。</p>')+'</div>';}
  function deploymentBanner(){if(!status.deployment)return '';const d=status.deployment;return '<div class="hero-deployment-banner">'+icon('map')+'<div><strong>'+esc(d.castleName)+'へ出陣中</strong><span>'+esc(d.surface==='map'?'天下地図':'共通フィールド')+' · 兵士 '+num(d.troops??status.formation?.troops??0)+'人 · <b data-hero-patrol-xp>'+num(d.xpReady)+'</b> 経験値を受取可能</span></div><button class="button small" type="button" data-hero-action="recall"'+disabled()+'>帰還する</button></div>';}
  function formationValue(raw){
    const text=String(raw??'').normalize('NFKC').trim();
    return /^\d+$/.test(text)&&Number.isSafeInteger(Number(text))?Number(text):null;
  }
  function formationPreview(){
    const f=status.formation;if(!f)return '';
    const troops=formationValue(formationDraft??f.troops);
    return troops===null||troops<0||troops>f.maxTroops?'0〜'+num(f.maxTroops)+'人の整数を入力してください。':'変更後：編成 '+num(troops)+'人・本隊待機 '+num(f.availableTroops+f.troops-troops)+'人';
  }
  function paintFormation(){
    const input=$('#hero-formation-troops'),preview=$('[data-hero-formation-preview]');
    if(input&&formationDraft===null&&input.value!==String(status.formation?.troops||0))input.value=String(status.formation?.troops||0);
    if(preview){const text=formationPreview();if(preview.textContent!==text)preview.textContent=text;}
  }
  function formation(){
    const f=status.formation;if(!f)return '';
    return '<section class="hero-formation" aria-labelledby="hero-formation-title"><div class="hero-formation-heading"><h3 id="hero-formation-title">兵士編成</h3><span>兵士とともに出陣</span></div><dl class="hero-formation-counts"><div><dt>配属中</dt><dd>'+num(f.troops)+'<small> 人</small></dd></div><div><dt>本隊待機</dt><dd>'+num(f.availableTroops)+'<small> 人</small></dd></div></dl><form data-hero-formation><label class="hero-label" for="hero-formation-troops">配属後の兵数 <span>上限 '+num(f.maxTroops)+'人</span></label><div class="hero-formation-input"><input id="hero-formation-troops" name="troops" class="input" type="number" inputmode="numeric" min="0" max="'+f.maxTroops+'" step="1" required value="'+esc(formationDraft??String(f.troops))+'" aria-describedby="hero-formation-help"'+disabled(f.canEdit)+'><button type="button" class="button" data-hero-action="formation-all"'+disabled(f.canEdit&&f.maxTroops>0)+'>全兵士</button></div><p class="hero-formation-preview" data-hero-formation-preview role="status">'+formationPreview()+'</p><div class="hero-formation-actions"><button type="submit" class="button gold"'+disabled(f.canEdit)+'>編成を保存</button><button type="button" class="button" data-hero-action="formation-clear"'+disabled(f.canEdit&&f.troops>0)+'>編成解除</button><span>変更時の指令 '+num(f.commandCost)+'</span></div></form>'+(f.reason?'<p class="hero-action-reason">'+esc(f.reason)+'</p>':'')+'<p class="hero-fineprint" id="hero-formation-help">本隊の兵士を配属します。出陣中は変更できません。通常の帰還後も編成は維持され、編成解除で本隊に戻ります。</p></section>';
  }
  function submitFormation(raw){
    status=options.getStatus();const f=status.formation;
    if(!f?.canEdit){message(f?.reason||'今は兵士を編成できません。',true);refresh();return;}
    const troops=formationValue(raw);
    if(troops===null||troops<0||troops>f.maxTroops){message('兵数は0〜'+num(f.maxTroops)+'人の整数で指定してください。',true);paintFormation();return;}
    void mutate('formation',{troops});
  }
  function sortie(){const d=status.deployment,castles=options.getCastles?.()||[],target=sortieCastle||options.getSelectedCastle?.(sortieSurface)||castles[0]?.id;return '<div class="hero-panel-heading"><span>TAKE THE FIELD</span><h2>兵を率いて、天下へ。</h2><p>天下地図と共通フィールドの城へ出陣し、巡察で経験を重ねます。受け取れる経験値は最大10分ぶん。帰還すると経験値が反映されます。</p></div>'+formation()+deploymentBanner()+(d?'<div class="hero-sortie-active"><div class="hero-sortie-orbit">'+global.SengokuHeroMap.badge({...status.hero,role:status.role})+'</div><h3>'+esc(d.castleName)+'を巡察中</h3><p data-hero-patrol-time>'+num(Math.min(d.elapsedSeconds,600))+' / 600 秒</p><button type="button" class="button gold" data-hero-action="show-map" data-surface="'+d.surface+'">出陣先の地図を開く</button><p class="hero-fineprint">帰還後に装備の変更・強化・鍛錬ができます。</p></div>':'<form data-hero-sortie class="hero-sortie-form"><fieldset><legend>出陣する地図</legend><div class="hero-surface-options">'+[['map','天下地図','自分の戦役を巡察'],['field','共通フィールド','領主たちと同じ地図へ']].map(([id,label,detail])=>'<label><input type="radio" name="surface" value="'+id+'"'+(sortieSurface===id?' checked':'')+'>'+icon('map')+'<strong>'+label+'</strong><small>'+detail+'</small></label>').join('')+'</div></fieldset><label class="hero-label" for="hero-destination">出陣先の城</label><select class="select" id="hero-destination" name="castleId">'+castles.map(c=>'<option value="'+esc(c.id)+'"'+(c.id===target?' selected':'')+'>'+esc(c.name)+' · '+esc(c.province||c.region||'')+'</option>').join('')+'</select><div class="hero-role-note">'+icon('spark')+'<div><strong>一人の分身に、一つの出陣先</strong><p>地図には武士・公家の姿を表示。共通フィールドでは、接続している他の領主にも出陣した姿が共有されます。</p></div></div><div class="hero-cost">'+costMarkup({rice:80+status.level*20})+'<span>気力 <b>10</b></span></div><button type="submit" class="button gold hero-primary"'+disabled()+'>この城へ出陣する</button></form>');}
  function refresh(force=false){
    if(disposed)return;status=options.getStatus();
    // Elapsed patrol seconds are painted separately. A clock tick must not
    // stringify every catalog description, recreate 48 cards or reset inputs.
    const key=JSON.stringify([status.created,status.role,status.hero,status.formation,status.training,status.care,status.healing,status.equipment.map(row=>[row.slot,row.item?.id,row.upgrade,row.upgradeQuote]),status.shop.map(item=>[item.id,item.owned,item.equipped,item.upgrade,item.canBuy,item.reason]),tab,filter,query,ownedOnly,formationDraft,pending,options.canMutate?.(),options.canRecoverHealing?.()]);
    if(force||key!==renderKey){
      renderKey=key;patch('[data-hero-tabs]',tabs());
      if(!composing)patch('[data-hero-panel]',!status.created?creation():tab==='equipment'?equipment():tab==='shop'?shop():tab==='sortie'?sortie():training());
      patch('[data-hero-overview]',overview());paintEventWeapon();refreshPreview();$('[data-hero-quality]').value=quality;
    }
    paintFormation();paintPatrol(status.deployment);schedulePatrol();
  }
  async function mutate(action,payload={}){
    if(pending||disposed)return;if(options.canMutate?.()===false&&!(action==='heal'&&options.canRecoverHealing?.()===true)){message('この端末の保存と操作権を確認してから操作できます。',true);return;}
    pending=true;host.setAttribute('aria-busy','true');message('操作を反映しています…');refresh();
    try{const result=await options.mutate(action,payload);if(disposed)return;message(result?.message||(result?.ok?'キャラクターを更新しました。':'操作を完了できませんでした。'),result?.ok!==true);if(result?.ok&&action==='create')tab='training';if(result?.ok&&action==='rename')renameDraft=null;if(result?.ok&&action==='formation')formationDraft=null;if(result?.ok&&action==='buy')message('購入しました。「装備する」で身につけられます。');}
    catch(error){if(!disposed)message(error.message||'操作を完了できませんでした。',true);}
    finally{pending=false;if(!disposed){host.removeAttribute('aria-busy');refresh(true);}}
  }
  on(host,'click',event=>{const button=event.target.closest('[data-hero-action]');if(!button||button.disabled||!host.contains(button))return;const action=button.dataset.heroAction;if(action==='tab'){tab=button.dataset.tab;refresh();}else if(action==='filter'){filter=button.dataset.slot;refresh();}else if(action==='inventory'){tab='shop';filter=button.dataset.slot;ownedOnly=true;query='';refresh();}else if(action==='inspect'){selectInspection(button.dataset.heroView);}else if(action==='lighting'){const value=button.getAttribute('data-hero-lighting');if(Object.hasOwn(lightingLabels,value)&&typeof renderer?.setLighting==='function'){lighting=value;renderer.setLighting(value);try{global.localStorage.setItem('sengoku-hero-lighting',lighting);}catch(_){}updateRenderInfo();}}else if(action==='reset-view'){inspectionView='full';renderer?.resetView();updateRenderInfo();}else if(action==='rotate'){motion=!motion;button.setAttribute('aria-pressed',String(motion));previewKey='';refreshPreview();}else if(action==='show-map')options.navigate?.(button.dataset.surface,status.deployment?.castleId);else if(action==='formation-all'){status=options.getStatus();const f=status.formation;if(f?.canEdit&&writable()){formationDraft=String(f.maxTroops);const input=$('#hero-formation-troops');if(input)input.value=formationDraft;paintFormation();}}else if(action==='formation-clear')submitFormation(0);else if(action==='train'||action==='care'||action==='heal'||action==='recall')void mutate(action);else if(action==='buy'||action==='equip')void mutate(action,{id:button.dataset.id});else if(action==='upgrade')void mutate(action,{slot:button.dataset.slot});});
  on(host,'submit',event=>{const form=event.target;if(!form.matches('[data-hero-create],[data-hero-rename],[data-hero-sortie],[data-hero-formation]'))return;event.preventDefault();if(composing||event.isComposing)return;const data=new FormData(form);if(form.hasAttribute('data-hero-create')){draft={name:String(data.get('name')||'').trim(),palette:String(data.get('palette')||'crimson'),face:draft.face};void mutate('create',draft);}else if(form.hasAttribute('data-hero-rename'))void mutate('rename',{name:String(data.get('name')||'').trim()});else if(form.hasAttribute('data-hero-formation'))submitFormation(data.get('troops'));else void mutate('deploy',{surface:String(data.get('surface')||'map'),castleId:String(data.get('castleId')||'')});});
  function readInput(node){
    if(node.matches('[data-hero-create] input[name="name"]')){draft.name=node.value;if(!composing)refreshPreview();}
    else if(node.matches('[data-hero-rename] input[name="name"]'))renameDraft=node.value;
    else if(node.matches('#hero-formation-troops')){formationDraft=node.value;paintFormation();}
    else if(node.matches('[data-hero-search]')){query=node.value;if(!composing)refresh();}
  }
  on(host,'input',event=>{if(event.isComposing)composing=true;readInput(event.target);});
  on(host,'compositionstart',()=>{composing=true;});
  on(host,'compositionend',event=>{composing=false;readInput(event.target);refresh(true);});
  on(host,'change',event=>{const node=event.target;if(node.disabled)return;if(node.matches('[data-hero-quality]')){quality=['auto','low','high','ultra'].includes(node.value)?node.value:'auto';try{global.localStorage.setItem('sengoku-hero-quality',quality);}catch(_){}renderer?.setQuality(quality);updateRenderInfo();}else if(node.matches('[data-hero-owned]')){ownedOnly=node.checked;refresh();}else if(node.matches('[data-hero-create] input[name="palette"]')){draft.palette=node.value;refreshPreview();}else if(node.matches('[data-hero-sortie] input[name="surface"]'))sortieSurface=node.value;else if(node.matches('#hero-destination'))sortieCastle=node.value;});
  function paintPatrol(d){
    if(!d)return;const max=d.maxPatrolSeconds||status.patrol?.maxPatrolSeconds||600;
    for(const node of host.querySelectorAll('[data-hero-patrol-xp]')){const text=num(d.xpReady);if(node.textContent!==text)node.textContent=text;}
    for(const node of host.querySelectorAll('[data-hero-patrol-time]')){const text=num(Math.min(d.elapsedSeconds,max))+' / '+num(max)+' 秒';if(node.textContent!==text)node.textContent=text;}
  }
  function schedulePatrol(){
    const d=status.deployment,active=!disposed&&!global.document.hidden&&host.isConnected!==false&&d&&d.elapsedSeconds<(d.maxPatrolSeconds||status.patrol?.maxPatrolSeconds||600);
    if(!active){global.clearTimeout(timer);timer=0;return;}if(!timer)timer=global.setTimeout(tick,2000);
  }
  function tick(){
    timer=0;if(disposed||global.document.hidden||host.isConnected===false)return;
    const d=options.getDeployment?options.getDeployment():options.getStatus().deployment;
    if(!d){refresh(true);return;}status.deployment=d;paintPatrol(d);schedulePatrol();
  }
  on(global.document,'visibilitychange',()=>{if(global.document.hidden)schedulePatrol();else{if(status.deployment)tick();else schedulePatrol();}});
  if(global.addEventListener)on(global,'sengoku:totsuka-sword',paintEventWeapon);
  if(global.SengokuWorldClock?.subscribe)listen.push(global.SengokuWorldClock.subscribe(paintEventWeapon));
  paintEventWeapon();
  Promise.resolve(global.SengokuSocial?.refreshTotsukaSword?.()).then(paintEventWeapon).catch(()=>{});
  refresh(true);
  return{update(next){options={...options,...next};refresh();},dispose(){if(disposed)return;disposed=true;global.clearTimeout(timer);timer=0;for(const remove of listen)remove();closeModel();host.removeAttribute('aria-busy');}};
}
const api={mount,costMarkup,itemStats};global.SengokuHeroUI=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
