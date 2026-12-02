'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const stable=require('../stable-dom.js'),Hero=require('../hero-model.js'),HeroMap=require('../hero-map.js');
const source=fs.readFileSync(require.resolve('../hero-ui.js'),'utf8'),tests=[];
const test=(name,run)=>tests.push([name,run]);
async function settle(){for(let i=0;i<8;i++)await Promise.resolve();}
function fixture({created=true,role='samurai',mutate,mode='webgl',lightingPreference=null,viewPreference=null}={}){
  const {doc,host}=setup(),events=new Map(),timers=new Map(),frames=new Map();let seq=0,writable=true;
  doc.hidden=false;doc.addEventListener=(type,fn)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);};doc.removeEventListener=(type,fn)=>events.get(type)?.delete(fn);
  const hero=created?Hero.create({name:'天翔',palette:role==='joko'?'ivory':'crimson',face:2},role).hero:null;
  const state={turn:0,realtime:{elapsed:0},resources:{gold:1000000,rice:1000000,wood:1000000,stone:1000000},castles:{edo:{},kiyosu:{}},hero};
  const castles=[{id:'edo',name:'江戸城',province:'武蔵'},{id:'kiyosu',name:'清洲城',province:'尾張'}];
  const calls={status:0,patrol:0,mount:0,update:0,dispose:0,thumbnail:0,resets:0,mutations:[],models:[],qualities:[],views:[],lights:[],preferences:[],navigation:[],remembered:[]};
  let quality='high',view='full',lighting='studio';
  const renderInfo=()=>({mode,quality,view,lighting,triangles:mode==='webgl'?43210:43210});
  const options={
    getStatus(){calls.status++;return Hero.status(state.hero,state,role,castles);},
    getDeployment(){calls.patrol++;return Hero.deploymentView(state.hero,state,castles,role);},
    getCastles:()=>castles,getSelectedCastle:surface=>surface==='field'?'kiyosu':'edo',canMutate:()=>writable,
    mutate(action,payload){calls.mutations.push({action,payload});return mutate?mutate(action,payload,state):Promise.resolve({ok:true,message:'反映しました。'});},
    navigate:(surface,id)=>calls.navigation.push({surface,id})
  };
  class FormDataFixture{
    constructor(form){this.values=new Map();for(const node of form.querySelectorAll('input,select,textarea')){const name=node.getAttribute('name');if(!name||node.disabled||node.getAttribute('type')==='radio'&&!node.checked||node.getAttribute('type')==='checkbox'&&!node.checked)continue;this.values.set(name,node.value);}}
    get(name){return this.values.get(name)??null;}
  }
  const win={document:doc,SengokuStableDOM:stable,SengokuHero:Hero,SengokuHeroMap:{...HeroMap,rememberThumbnail(summary,url){calls.remembered.push({summary,url});HeroMap.rememberThumbnail(summary,url);}},localStorage:{getItem:key=>key==='sengoku-hero-lighting'?lightingPreference:key==='sengoku-hero-view-mode'?viewPreference:null,setItem(key,value){calls.preferences.push({key,value});}},
    requestAnimationFrame(fn){frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq;},clearTimeout:id=>timers.delete(id),
    SengokuHeroRenderer:{mount(container,model){calls.mount++;calls.models.push(model);lighting=model.lighting;model.onStats?.(renderInfo());return{update(next){calls.update++;calls.models.push(next);},setQuality(value){quality=value==='auto'?'high':value;calls.qualities.push(value);model.onStats?.(renderInfo());},setView(value){view=value;calls.views.push(value);model.onStats?.(renderInfo());},resetView(){view='full';calls.resets++;model.onStats?.(renderInfo());},setLighting(value){lighting=value;calls.lights.push(value);model.onStats?.(renderInfo());return true;},stats:renderInfo,thumbnail(){calls.thumbnail++;return 'data:image/webp;base64,dGVzdA==';},dispose(){calls.dispose++;}};}}
  };
  vm.runInNewContext(source,{window:win,FormData:FormDataFixture,console});
  const ui=win.SengokuHeroUI.mount(host,options);
  function event(node,type,extra={}){return node.dispatchEvent({type,target:node,...extra});}
  function click(selector){const node=host.querySelector(selector);assert(node,selector);event(node,'click');return node;}
  function frame(){const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();}
  function timer(){const [id,row]=timers.entries().next().value||[];if(row){timers.delete(id);row.fn();}}
  function visibility(hidden){doc.hidden=hidden;for(const fn of events.get('visibilitychange')||[])fn();}
  return{ui,doc,host,state,calls,options,win,click,event,frame,timer,timers,frames,visibility,setWritable(value){writable=value;ui.update({});},setMode(next){mode=next;calls.models.at(-1).onStats(renderInfo());},get:selector=>host.querySelector(selector)};
}

test('an authenticated emperor preview receives Kusanagi and records a WebP miniature once',()=>{
  const f=fixture({role:'joko'});assert.equal(f.calls.mount,1);
  const preview=f.calls.models[0];assert.equal(preview.role,'joko');assert.equal(preview.equipment.weapon.id,'kusanagi');assert.equal(Object.keys(preview.equipment).length,5);
  assert.equal(f.get('[data-hero-role-plate]').getAttribute('src'),'assets/hero-portraits/joko-2.webp');
  f.event(f.get('[data-hero-role-plate]'),'load');
  f.frame();assert.equal(f.calls.thumbnail,1,'The canonical equipment thumbnail is captured while viewing artwork');
  f.click('[data-hero-view="full"]');
  assert.match(f.get('[data-hero-render-info]').textContent,/43,210ポリゴン.*自動（高精細）.*WebGL/);
  f.frame();assert.equal(f.calls.thumbnail,1);assert.equal(f.calls.remembered[0].summary.equipment.weapon,'kusanagi');assert.equal(f.calls.remembered[0].summary.upgrades.weapon,0);
  f.ui.update({});f.frame();assert.equal(f.calls.thumbnail,1);assert.equal(f.calls.update,0);
  f.ui.dispose();f.ui.dispose();assert.equal(f.calls.dispose,1);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);
});

test('context-loss illustrations are labeled accurately even if old triangle metadata remains',()=>{
  const f=fixture({mode:'illustration'});f.click('[data-hero-view="full"]');assert.match(f.get('[data-hero-render-info]').textContent,/軽量イラスト/);assert.doesNotMatch(f.get('[data-hero-render-info]').textContent,/WebGL/);
  assert.equal(f.get('[data-hero-view="portrait"]').disabled,true);assert.equal(f.get('[data-hero-view="armor"]').disabled,true);assert.equal(f.get('[data-hero-view="full"]').getAttribute('aria-pressed'),'true');
  f.click('[data-hero-view="portrait"]');assert.equal(f.calls.views.length,0,'Unavailable close-ups cannot pretend to inspect a flat fallback');
  const quality=f.get('[data-hero-quality]');assert.equal(quality.disabled,true);quality.value='ultra';f.event(quality,'change');assert.deepEqual(f.calls.qualities,[]);
  for(const selector of ['[data-hero-action="rotate"]','[data-hero-action="reset-view"]','[data-hero-lighting="warm"]']){assert.equal(f.get(selector).disabled,true);f.click(selector);}
  assert.equal(f.calls.resets,0);assert.equal(f.calls.lights.length,0);assert.equal(f.calls.update,0);f.ui.dispose();
});

test('new characters show one selected portrait first and use four small role-specific choice thumbnails',()=>{
  for(const role of ['samurai','joko','hoo']){
    const f=fixture({created:false,role});
    assert.equal(f.get('[data-hero-view]').getAttribute('data-hero-view'),'art');
    assert.equal(f.get('[data-hero-view="art"]').getAttribute('aria-pressed'),'true');
    const thumbs=f.host.querySelectorAll('.hero-face-thumbnail');
    assert.equal(thumbs.length,4);
    thumbs.forEach((thumb,index)=>assert.equal(thumb.getAttribute('src'),'assets/hero-portraits/'+role+'-'+index+'-thumb.webp'));
    f.event(thumbs[3],'error');
    assert(f.get('.hero-face-sample .hero-miniature'),'A failed thumbnail restores a local appearance sample');
    let plate=f.get('[data-hero-role-plate]');
    assert.equal(plate.getAttribute('src'),'assets/hero-portraits/'+role+'-0.webp');
    assert.equal(plate.hidden,true,'Keep the model visible until the painting loads');
    const old=plate;
    f.event(f.get('input[name="face"][value="3"]'),'change');
    plate=f.get('[data-hero-role-plate]');
    assert.equal(plate.getAttribute('src'),'assets/hero-portraits/'+role+'-3.webp');
    f.event(old,'load');f.event(old,'error');
    assert.equal(plate.hidden,true,'Detached artwork never wins against the current request');
    f.event(plate,'load');
    assert.equal(plate.hidden,false);
    assert.equal(f.get('[data-hero-model]').getAttribute('aria-hidden'),'true');
    assert.match(plate.getAttribute('alt'),/静謐/);
    assert.match(f.get('[data-hero-stage-name]').textContent,/静謐の人物画/);
    f.event(f.get('input[name="palette"][value="jade"]'),'change');
    assert.equal(plate.hidden,true);
    assert.equal(f.calls.models.at(-1).palette,'jade');
    assert.equal(f.calls.models.at(-1).hero.face,3);
    assert.match(f.get('[data-hero-stage-name]').textContent,/翡翠の装束/);
    assert.equal(f.calls.mutations.length,0);
    f.ui.dispose();
  }
});

test('paintings survive context changes, retry failed downloads, and stop automatic rotation',()=>{
  const f=fixture({role:'joko',viewPreference:'model'}),state=JSON.stringify(f.state.hero);
  assert.equal(f.get('[data-hero-role-plate]').hasAttribute('src'),false);
  f.click('[data-hero-action="rotate"]');
  assert.equal(f.calls.models.at(-1).motion,true);
  f.click('[data-hero-view="art"]');
  assert.equal(f.calls.models.at(-1).motion,false);
  let plate=f.get('[data-hero-role-plate]');
  assert.equal(plate.getAttribute('src'),'assets/hero-portraits/joko-2.webp');
  f.event(plate,'load');f.setMode('illustration');f.setMode('webgl');
  assert.equal(plate.hidden,false);
  assert.equal(f.get('[data-hero-view="art"]').getAttribute('aria-pressed'),'true');
  assert.equal(f.get('[data-hero-lighting="warm"]').disabled,true);
  f.click('[data-hero-view="armor"]');
  assert.equal(plate.hidden,true);assert.equal(f.get('[data-hero-action="rotate"]').disabled,false);
  assert.deepEqual(f.calls.views,['armor']);
  assert.equal(f.calls.models.at(-1).equipment.weapon.id,'kusanagi');
  assert.equal(JSON.stringify(f.state.hero),state);assert.equal(f.calls.mutations.length,0);f.ui.dispose();

  const g=fixture({mode:'illustration'});
  plate=g.get('[data-hero-role-plate]');g.event(plate,'error');
  assert.equal(plate.hidden,true);
  assert.equal(g.get('[data-hero-view="full"]').getAttribute('aria-pressed'),'true');
  assert.match(g.get('[data-hero-render-info]').textContent,/再試行/);
  g.frame();g.ui.update({});g.frame();
  assert.equal(g.get('[data-hero-role-plate]'),plate,'A failed image is retried only by request');
  g.click('[data-hero-view="art"]');
  const retry=g.get('[data-hero-role-plate]');assert.notEqual(plate,retry);
  g.event(retry,'load');assert.equal(retry.hidden,false);assert.equal(g.calls.thumbnail,0);g.ui.dispose();
});

test('only explicit inspection choices persist locally and remain selected through context recovery',()=>{
  const f=fixture();f.setMode('illustration');
  const plate=f.get('[data-hero-role-plate]');f.event(plate,'load');f.setMode('webgl');
  assert.equal(plate.hidden,false);assert.equal(f.calls.preferences.length,0);
  f.click('[data-hero-view="full"]');
  assert.equal(plate.hidden,true);
  assert.equal(f.get('[data-hero-quality]').disabled,false);
  assert.deepEqual(f.calls.preferences.at(-1),{key:'sengoku-hero-view-mode',value:'model'});
  f.click('[data-hero-view="art"]');
  assert.deepEqual(f.calls.preferences.at(-1),{key:'sengoku-hero-view-mode',value:'art'});f.ui.dispose();
});

test('detail cameras preserve workshop inputs and remain read-only through background updates',()=>{
  const f=fixture();f.frame();f.click('[data-hero-action="tab"][data-tab="shop"]');
  const input=f.get('[data-hero-search]');input.value='太刀';input.focus();input.setSelectionRange(1,2);f.event(input,'input');
  const updates=f.calls.update;f.setWritable(false);
  f.click('[data-hero-view="portrait"]');assert.deepEqual(f.calls.views,['portrait']);
  assert.equal(f.get('[data-hero-view="portrait"]').getAttribute('aria-pressed'),'true');assert.equal(f.get('[data-hero-view="full"]').getAttribute('aria-pressed'),'false');
  assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-inspection'),'portrait');
  f.state.resources.gold=0;f.ui.update({});
  assert.equal(f.get('[data-hero-search]'),input);assert.equal(input.value,'太刀');assert.equal(input.selectionStart,1);assert.equal(input.selectionEnd,2);
  assert.equal(f.get('[data-hero-view="portrait"]').getAttribute('aria-pressed'),'true');
  f.click('[data-hero-view="armor"]');assert.deepEqual(f.calls.views,['portrait','armor']);
  f.click('[data-hero-action="reset-view"]');assert.equal(f.calls.resets,1);assert.equal(f.get('[data-hero-view="full"]').getAttribute('aria-pressed'),'true');
  assert.equal(f.calls.update,updates,'Camera selection never rebuilds the character model');assert.equal(f.calls.mutations.length,0,'Camera inspection cannot spend, save or change appearance');assert.equal(f.timers.size,0);f.ui.dispose();
});

test('studio lighting is a local viewing preference and does not change or rebuild the character',()=>{
  const f=fixture({lightingPreference:'warm',viewPreference:'model'});f.frame();
  assert.equal(f.calls.models[0].lighting,'warm');assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-lighting'),'warm');
  f.click('[data-hero-action="tab"][data-tab="shop"]');const search=f.get('[data-hero-search]');
  search.value='太刀';search.focus();search.setSelectionRange(1,2);f.event(search,'input');f.setWritable(false);
  const before=JSON.stringify(f.state.hero),updates=f.calls.update;
  f.click('[data-hero-action="lighting"][data-hero-lighting="moon"]');f.frame();
  assert.deepEqual(f.calls.lights,['moon']);assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-lighting'),'moon');
  assert.equal(f.get('[data-hero-action="lighting"][data-hero-lighting="moon"]').getAttribute('aria-pressed'),'true');
  assert.equal(f.get('[data-hero-action="lighting"][data-hero-lighting="warm"]').getAttribute('aria-pressed'),'false');
  assert.equal(f.calls.update,updates);assert.equal(f.calls.thumbnail,1,'Lighting never replaces the canonical map miniature');
  assert.equal(JSON.stringify(f.state.hero),before);assert.equal(f.calls.mutations.length,0);
  assert.equal(f.get('[data-hero-search]'),search);assert.equal(search.value,'太刀');assert.equal(search.selectionStart,1);assert.equal(search.selectionEnd,2);
  assert.deepEqual(f.calls.preferences,[{key:'sengoku-hero-lighting',value:'moon'}]);
  f.state.resources.gold=0;f.ui.update({});assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-lighting'),'moon');f.ui.dispose();
  const invalid=fixture({lightingPreference:'unrecognized'});assert.equal(invalid.calls.models[0].lighting,'studio');invalid.ui.dispose();
});

test('catalog specimens distinguish ceremonial and martial weapons while preserving all item actions',()=>{
  const f=fixture({role:'joko'});f.click('[data-hero-action="tab"][data-tab="equipment"]');
  assert(f.get('.hero-equipment-slot .hero-craft-art[data-craft-kind="kusanagi"]'));
  f.click('[data-hero-action="tab"][data-tab="shop"]');assert.equal(f.host.querySelectorAll('.hero-shop-item').length,48);
  for(const [id,kind]of [['kusanagi','kusanagi'],['weapon_01','sword'],['weapon_02','shaku'],['weapon_03','spear'],['weapon_04','staff'],['weapon_05','bow'],['weapon_06','naginata'],['weapon_08','fan']]){
    const card=f.get('[data-stable-key="hero-item-'+id+'"]');assert(card.querySelector('[data-craft-kind="'+kind+'"]'));assert(card.querySelector('[data-id="'+id+'"]'));
  }
  f.click('[data-hero-action="filter"][data-slot="weapon"]');assert.equal(f.host.querySelectorAll('.hero-shop-item').length,16);f.ui.dispose();
});

test('pending actions run once, keep save state visible, and unlock after completion',async()=>{
  let complete;const f=fixture({mutate:()=>new Promise(resolve=>{complete=resolve;})});
  const train=f.click('[data-hero-action="train"]');f.event(train,'click');
  assert.equal(f.calls.mutations.length,1);assert.equal(f.host.getAttribute('aria-busy'),'true');assert(f.get('[data-hero-action="train"]').disabled);
  f.state.hero.training++;f.state.hero.revision++;complete({ok:true,message:'鍛錬しました。'});await settle();
  assert.equal(f.host.hasAttribute('aria-busy'),false);assert.equal(f.get('[data-hero-action="train"]').disabled,false);assert.match(f.get('[data-hero-feedback]').textContent,/鍛錬しました/);
  f.setWritable(false);f.event(train,'click');assert.equal(f.calls.mutations.length,1);f.ui.dispose();
});

test('leaving during a pending mutation does not redraw or recreate a renderer',async()=>{
  let complete;const f=fixture({mutate:()=>new Promise(resolve=>{complete=resolve;})});f.click('[data-hero-action="train"]');
  f.ui.dispose();const models=f.calls.models.length;complete({ok:true});await settle();
  assert.equal(f.calls.dispose,1);assert.equal(f.calls.models.length,models);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);
});

test('a rename draft and caret survive background affordability changes and a failed request',async()=>{
  const f=fixture({mutate:async()=>({ok:false,message:'保存を確認してください。'})});
  const input=f.get('#hero-rename');input.value='新しい分身';input.focus();input.setSelectionRange(2,4);f.event(input,'input');
  f.state.resources.gold=0;f.ui.update({});assert.equal(f.get('#hero-rename'),input);assert.equal(input.value,'新しい分身');assert.equal(f.doc.activeElement,input);assert.equal(input.selectionStart,2);assert.equal(input.selectionEnd,4);
  f.event(f.get('[data-hero-rename]'),'submit');await settle();assert.equal(f.calls.mutations[0].payload.name,'新しい分身');assert.equal(f.get('#hero-rename').value,'新しい分身');assert.match(f.get('[data-hero-feedback]').textContent,/保存を確認/);f.ui.dispose();
});

test('Japanese search composition keeps its native input and then filters all 48 items',()=>{
  const f=fixture();f.click('[data-hero-action="tab"][data-tab="shop"]');
  assert.equal(f.host.querySelectorAll('.hero-shop-item').length,48);
  const input=f.get('[data-hero-search]');input.focus();f.event(input,'compositionstart');input.value='武';f.event(input,'input',{isComposing:true});
  f.state.resources.gold=0;f.ui.update({});assert.equal(f.get('[data-hero-search]'),input);assert.equal(f.doc.activeElement,input);assert.equal(f.host.querySelectorAll('.hero-shop-item').length,48);
  input.value='武器';f.event(input,'compositionend');assert.equal(f.get('[data-hero-search]'),input);assert.equal(input.value,'武器');assert.equal(f.doc.activeElement,input);assert.equal(f.host.querySelectorAll('.hero-shop-item').length,16);f.ui.dispose();
});

test('idle characters schedule no polling and patrol ticks avoid rebuilding shop quotes and cards',()=>{
  const f=fixture();f.frame();assert.equal(f.timers.size,0);
  f.click('[data-hero-action="tab"][data-tab="shop"]');
  f.state.hero.deployment={surface:'field',castleId:'edo',startedElapsedMs:0};f.state.hero.revision++;f.ui.update({});
  const cards=f.host.querySelectorAll('.hero-shop-item'),first=cards[0];f.calls.status=0;f.calls.patrol=0;
  for(let i=0;i<20;i++){f.state.realtime.elapsed+=2;f.timer();}
  assert.equal(f.calls.status,0,'Patrol updates use their small projection, not the 48-item shop model');assert.equal(f.calls.patrol,20);assert.equal(f.host.querySelectorAll('.hero-shop-item')[0],first);assert.equal(f.calls.update,0);
  f.visibility(true);assert.equal(f.timers.size,0);f.visibility(false);assert.equal(f.timers.size,1);
  f.state.realtime.elapsed=600;f.timer();assert.equal(f.timers.size,0,'Capped patrol rewards do not require further polling');f.ui.dispose();
});

test('the selected sortie destination survives background updates and is submitted once',async()=>{
  const f=fixture();f.click('[data-hero-action="tab"][data-tab="sortie"]');
  const target=f.get('#hero-destination');target.value='kiyosu';f.event(target,'change');
  const surface=f.get('input[name="surface"][value="field"]');for(const input of f.host.querySelectorAll('input[name="surface"]'))input.checked=input===surface;f.event(surface,'change');
  f.state.resources.gold=0;f.ui.update({});assert.equal(f.get('#hero-destination'),target);assert.equal(target.value,'kiyosu');
  f.event(f.get('[data-hero-sortie]'),'submit');await settle();assert.equal(f.calls.mutations.length,1);assert.equal(f.calls.mutations[0].action,'deploy');assert.deepEqual({...f.calls.mutations[0].payload},{surface:'field',castleId:'kiyosu'});f.ui.dispose();
});

test('creation uses native form values, escapes display names and never submits during IME input',async()=>{
  const f=fixture({created:false});const name=f.get('#hero-name');name.value='天翔 <朱雀>';f.event(name,'input');assert.equal(f.get('[data-hero-stage-name]').querySelector('script'),null);
  f.event(name,'compositionstart');f.event(f.get('[data-hero-create]'),'submit');assert.equal(f.calls.mutations.length,0);
  f.event(name,'compositionend');f.event(f.get('[data-hero-create]'),'submit');await settle();assert.equal(f.calls.mutations.length,1);assert.equal(f.calls.mutations[0].action,'create');assert.equal(f.calls.mutations[0].payload.name,'天翔 <朱雀>');f.ui.dispose();
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} hero UI groups passed`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
