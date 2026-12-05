'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const stable=require('../stable-dom.js'),Hero=require('../hero-model.js'),HeroMap=require('../hero-map.js');
const source=fs.readFileSync(require.resolve('../hero-ui.js'),'utf8'),tests=[];
const test=(name,run)=>tests.push([name,run]);
async function settle(){for(let i=0;i<8;i++)await Promise.resolve();}
function fixture({created=true,role='samurai',mutate,mode='webgl',lightingPreference=null,viewPreference=null,eventServices={}}={}){
  const {doc,host}=setup(),events=new Map(),timers=new Map(),frames=new Map();let seq=0,writable=true;
  doc.hidden=false;doc.addEventListener=(type,fn)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);};doc.removeEventListener=(type,fn)=>events.get(type)?.delete(fn);
  const hero=created?Hero.create({name:'天翔',palette:role==='joko'?'ivory':'crimson',face:2},role).hero:null;
  const state={turn:0,realtime:{elapsed:0},troops:2400,command:3,resources:{gold:1000000,rice:1000000,wood:1000000,stone:1000000},castles:{edo:{},kiyosu:{}},hero};
  const castles=[{id:'edo',name:'江戸城',province:'武蔵'},{id:'kiyosu',name:'清洲城',province:'尾張'}];
  const calls={status:0,patrol:0,mount:0,update:0,dispose:0,thumbnail:0,resets:0,mutations:[],models:[],qualities:[],views:[],lights:[],preferences:[],navigation:[]};
  let quality='high',view='full',lighting='studio';
  const renderInfo=()=>({mode,quality,view,lighting,triangles:43210});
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
  const win={document:doc,SengokuStableDOM:stable,SengokuHero:Hero,SengokuHeroMap:HeroMap,localStorage:{getItem:key=>key==='sengoku-hero-lighting'?lightingPreference:key==='sengoku-hero-view-mode'?viewPreference:null,setItem(key,value){calls.preferences.push({key,value});}},
    requestAnimationFrame(fn){frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq;},clearTimeout:id=>timers.delete(id),
    SengokuHeroRenderer:{mount(container,model){calls.mount++;calls.models.push(model);lighting=model.lighting;model.onStats?.(renderInfo());return{update(next){calls.update++;calls.models.push(next);},setQuality(value){quality=value==='auto'?'high':value;calls.qualities.push(value);model.onStats?.(renderInfo());},setView(value){view=value;calls.views.push(value);model.onStats?.(renderInfo());},resetView(){view='full';calls.resets++;model.onStats?.(renderInfo());},setLighting(value){lighting=value;calls.lights.push(value);model.onStats?.(renderInfo());return true;},stats:renderInfo,thumbnail(){calls.thumbnail++;return 'data:image/webp;base64,dGVzdA==';},dispose(){calls.dispose++;}};}}
  };
  Object.assign(win,eventServices);
  vm.runInNewContext(source,{window:win,FormData:FormDataFixture,console});
  const ui=win.SengokuHeroUI.mount(host,options);
  function event(node,type,extra={}){return node.dispatchEvent({type,target:node,...extra});}
  function click(selector){const node=host.querySelector(selector);assert(node,selector);event(node,'click');return node;}
  function frame(){const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();}
  function timer(){const [id,row]=timers.entries().next().value||[];if(row){timers.delete(id);row.fn();}}
  function visibility(hidden){doc.hidden=hidden;for(const fn of events.get('visibilitychange')||[])fn();}
  return{ui,doc,host,state,calls,options,win,click,event,frame,timer,timers,frames,visibility,setWritable(value){writable=value;ui.update({});},setMode(next){mode=next;calls.models.at(-1).onStats(renderInfo());},setRole(value){role=value;ui.update({});},get:selector=>host.querySelector(selector)};
}

test('the hoou owns visible Kyonezu beads with distinct art and no purchase or new power control',()=>{
  const fresh=fixture({created:false,role:'hoo'});assert.match(fresh.host.textContent,/秘密武器「京念珠」を授かります/);assert.equal(fresh.get('.hero-secret-weapon'),null);assert.equal(fresh.calls.mutations.length,0);fresh.ui.dispose();
  const owner=fixture({role:'hoo'}),heroBefore=JSON.stringify(owner.state.hero);
  const possession=owner.get('.hero-secret-weapon');assert(possession);assert.match(possession.textContent,/京念珠/);assert.match(possession.textContent,/法皇の秘密武器/);assert.match(possession.textContent,/非売品/);assert.match(possession.textContent,/装備中/);assert(possession.querySelector('[data-craft-kind="beads"]'));assert.equal(possession.querySelector('button'),null);
  owner.click('[data-hero-action="tab"][data-tab="equipment"]');assert(owner.get('.hero-equipment-list [data-craft-kind="beads"]'));owner.click('[data-hero-action="tab"][data-tab="shop"]');
  const card=owner.get('[data-stable-key="hero-item-kyonezu"]');assert(card);assert.equal(card.querySelector('.hero-shop-price span').textContent,'非売品');assert.equal(card.querySelector('[data-id="kyonezu"]').getAttribute('data-hero-action'),'equip');assert(card.querySelector('[data-id="kyonezu"]').disabled);assert(card.querySelector('[data-craft-kind="beads"]'));
  assert.equal(JSON.stringify(owner.state.hero),heroBefore);assert.equal(owner.calls.mutations.length,0);Hero.applyRole(owner.state.hero,'samurai');owner.setRole('samurai');assert.equal(owner.get('.hero-secret-weapon'),null);assert.equal(owner.get('[data-stable-key="hero-item-kyonezu"]'),null);owner.ui.dispose();
  for(const role of ['samurai','court','joko','tokugawa','nabeshima']){const visitor=fixture({role});visitor.click('[data-hero-action="tab"][data-tab="shop"]');assert.equal(visitor.get('[data-stable-key="hero-item-kyonezu"]'),null);assert.equal(visitor.get('.hero-secret-weapon'),null);visitor.ui.dispose();}
});

test('Sento residence alone retains court presentation and grants neither imperial weapon',()=>{
  const role=Hero.roleFor({isSento:true}),f=fixture({role});assert.equal(role,'court');assert.equal(f.get('.hero-secret-weapon'),null);assert(!Object.hasOwn(f.state.hero.inventory,'kyonezu'));assert(!Object.hasOwn(f.state.hero.inventory,'kusanagi'));assert.equal(f.get('[data-hero-role-plate]').getAttribute('src'),'assets/heroes/models/court.webp');f.click('[data-hero-action="tab"][data-tab="shop"]');assert.equal(f.get('[data-stable-key="hero-item-kyonezu"]'),null);f.ui.dispose();
});

test('equipment shop displays the reviewed discounted purchase quote',()=>{
 const f=fixture(),original=f.options.getStatus,item=Hero.catalog.find(row=>!row.exclusiveRole&&row.gold>1000),quoted=Math.ceil(item.gold*.85);
 f.options.getStatus=()=>{const value=original();value.shop=value.shop.map(row=>row.id===item.id?{...row,buyQuote:{...row.buyQuote,cost:{gold:quoted}}}:row);return value;};
 f.ui.update({});f.click('[data-hero-action="tab"][data-tab="shop"]');
 const card=f.get('[data-stable-key="hero-item-'+item.id+'"]');assert(card);assert.equal(card.querySelector('.hero-shop-price span').textContent,quoted.toLocaleString('ja-JP')+' 金銭');f.ui.dispose();
});

test('full health recovery shows the rice-only quote and submits once until the result arrives',async()=>{
  let complete;
  const f=fixture({mutate(action,payload,state){
    assert.equal(action,'heal');assert.deepEqual({...payload},{});
    return new Promise(resolve=>{complete=()=>{const q=Hero.healingQuote(state.hero,state,'samurai');state.resources.rice-=q.cost.rice;state.hero.hp=q.max;state.hero.revision++;resolve({ok:true,message:'体力を全回復しました。'});};});
  }});
  f.state.hero.hp=0;f.state.hero.xp=Hero.MAX_XP;f.state.resources.gold=0;f.state.resources.wood=0;f.state.resources.stone=0;f.state.command=0;f.ui.update({});
  const q=Hero.healingQuote(f.state.hero,f.state,'samurai'),card=f.get('.hero-healing-card'),button=f.get('[data-hero-action="heal"]'),rice=f.state.resources.rice;
  assert.equal(button.disabled,false);assert.match(card.textContent,/体力回復/);assert.match(card.textContent,/現在 0 \/ 最大/);assert(card.textContent.includes(q.max.toLocaleString('ja-JP')));assert.match(card.textContent,/兵糧/);assert.doesNotMatch(card.textContent,/金銭|指令|気力/);
  assert.match(f.get('.hero-stats').textContent,/体力（現在 \/ 最大）/);
  button.focus();f.click('[data-hero-action="heal"]');f.click('[data-hero-action="heal"]');assert.equal(f.calls.mutations.length,1);assert.equal(button.disabled,true);assert.equal(f.state.hero.hp,0);assert.equal(f.state.resources.rice,rice);assert.equal(f.get('[data-hero-action="heal"]'),button);
  complete();await settle();assert.equal(f.state.hero.hp,q.max);assert.equal(f.state.resources.rice,rice-q.cost.rice);assert.equal(button.disabled,true);assert.match(card.textContent,/満タン/);assert.match(f.get('[data-hero-feedback]').textContent,/全回復/);f.ui.dispose();
});

test('healing quote updates for rice shortage and deployment without replacing focus, and failures remain retryable',async()=>{
  const f=fixture({mutate:async()=>({ok:false,message:'兵糧の同期を確認してください。'})});
  f.state.hero.hp=10;const q=Hero.healingQuote(f.state.hero,f.state,'samurai');f.state.resources.rice=q.cost.rice-1;f.ui.update({});
  const button=f.get('[data-hero-action="heal"]');assert(button.disabled);assert.match(f.get('.hero-healing-card').textContent,/兵糧/);f.click('[data-hero-action="heal"]');assert.equal(f.calls.mutations.length,0);
  f.state.resources.rice=q.cost.rice;f.ui.update({});assert.equal(button.disabled,false);button.focus();f.ui.update({});assert.equal(f.get('[data-hero-action="heal"]'),button);assert.equal(f.doc.activeElement,button);
  f.click('[data-hero-action="heal"]');await settle();assert.equal(f.state.hero.hp,10);assert.equal(button.disabled,false);assert.match(f.get('[data-hero-feedback]').textContent,/兵糧の同期/);
  f.state.hero.deployment={surface:'field',castleId:'edo',startedElapsedMs:0};f.ui.update({});assert(button.disabled);assert.match(f.get('.hero-healing-card').textContent,/帰還/);
  f.state.hero.deployment=null;f.setWritable(false);assert(button.disabled);f.click('[data-hero-action="heal"]');assert.equal(f.calls.mutations.length,1);f.ui.dispose();
});

test('a pending healing receipt remains available to confirm even when current health is full',async()=>{
  const f=fixture(),normal=f.options.getStatus;
  f.options.getStatus=()=>{const s=normal();return{...s,healing:{...s.healing,ok:true,pending:true,message:'前回の回復の受付を確認してください。'}};};f.ui.update({canRecoverHealing:()=>true});f.setWritable(false);
  const card=f.get('.hero-healing-card'),button=f.get('[data-hero-action="heal"]');assert.equal(button.disabled,false);assert.equal(button.textContent,'前回の回復結果を確認');assert.match(card.textContent,/二重には消費しません/);assert(f.get('[data-hero-action="train"]').disabled);
  f.click('[data-hero-action="heal"]');await settle();assert.equal(f.calls.mutations[0].action,'heal');f.ui.dispose();
});

test('new and saved characters initially show only their role model poster, including after previous 3D use',()=>{
  for(const created of [false,true])for(const [role,kind] of Object.entries({samurai:'samurai',court:'court',joko:'retired-emperor',hoo:'cloistered-emperor',tokugawa:'tokugawa',nabeshima:'nabeshima'})){
    const f=fixture({created,role,viewPreference:'model'});
    assert.equal(f.calls.mount,0);assert.equal(f.calls.thumbnail,0);assert.equal(f.get('input[name="face"]'),null);
    assert.equal(f.get('[data-hero-view="art"]').getAttribute('aria-pressed'),'true');
    const plate=f.get('[data-hero-role-plate]');assert.equal(plate.getAttribute('src'),'assets/heroes/models/'+kind+'.webp');
    f.event(plate,'load');assert.equal(plate.hidden,false);
    f.click('[data-hero-view="full"]');assert.equal(f.calls.mount,1);assert.equal(f.calls.models[0].role,role);
    assert.equal(f.calls.models[0].modelKind,kind);assert.match(f.get('[data-hero-render-info]').textContent,/43,210ポリゴン/);
    f.ui.update({});f.frame();assert.equal(f.calls.mount,1);assert.equal(f.calls.thumbnail,0);
    f.click('[data-hero-view="art"]');assert.equal(f.calls.dispose,1);assert.equal(plate.hidden,false);
    f.ui.dispose();assert.equal(f.calls.dispose,1);assert.equal(f.frames.size,0);
  }
});

test('changing a verified role updates a mounted model and poster with no change to the character save',()=>{
  const f=fixture(),old=f.get('[data-hero-role-plate]'),save=JSON.stringify(f.state.hero);
  f.click('[data-hero-view="full"]');f.setRole('court');
  const current=f.get('[data-hero-role-plate]');assert.notEqual(old,current);
  assert.equal(current.getAttribute('src'),'assets/heroes/models/court.webp');
  assert.equal(f.calls.mount,1);assert.equal(f.calls.models.at(-1).modelKind,'court');
  f.click('[data-hero-view="art"]');f.event(old,'load');f.event(old,'error');assert.equal(current.hidden,true);
  f.event(current,'load');assert.equal(current.hidden,false);
  assert.equal(JSON.stringify(f.state.hero),save);assert.equal(f.calls.mutations.length,0);f.ui.dispose();
});

test('model failure shows the poster and disables 3D-only controls until an explicit retry',()=>{
  const f=fixture({mode:'illustration'}),plate=f.get('[data-hero-role-plate]');
  f.event(plate,'load');f.click('[data-hero-view="full"]');assert.equal(plate.hidden,false);
  assert.match(f.get('[data-hero-render-info]').textContent,/再試行/);
  for(const selector of ['[data-hero-view="portrait"]','[data-hero-view="armor"]','[data-hero-action="rotate"]','[data-hero-action="reset-view"]','[data-hero-lighting="warm"]']){
    assert.equal(f.get(selector).disabled,true);f.click(selector);
  }
  const quality=f.get('[data-hero-quality]');assert.equal(quality.disabled,true);quality.value='ultra';f.event(quality,'change');assert.deepEqual(f.calls.qualities,[]);
  f.ui.update({});assert.equal(f.calls.mount,1);f.click('[data-hero-view="full"]');assert.equal(f.calls.mount,2);
  f.setMode('webgl');assert.equal(plate.hidden,true);assert.equal(quality.disabled,false);f.ui.dispose();
});

test('failed poster downloads retry on demand and never start a 3D download',()=>{
  const f=fixture(),old=f.get('[data-hero-role-plate]');f.event(old,'error');f.ui.update({});f.frame();
  assert.match(f.get('[data-hero-render-info]').textContent,/再試行/);assert.equal(f.calls.mount,0);
  f.click('[data-hero-view="art"]');const retry=f.get('[data-hero-role-plate]');assert.notEqual(old,retry);
  f.event(retry,'load');assert.equal(retry.hidden,false);assert.equal(f.calls.mount,0);f.ui.dispose();
});

test('a renderer script completing after leaving 3D never creates a WebGL context',async()=>{
  const f=fixture(),api=f.win.SengokuHeroRenderer;delete f.win.SengokuHeroRenderer;
  let resolve,loads=0;f.win.SengokuHeroRoom={loadRenderer(){loads++;return new Promise(ok=>{resolve=ok;});}};
  f.click('[data-hero-view="full"]');f.click('[data-hero-view="full"]');assert.equal(loads,1);
  f.click('[data-hero-view="art"]');resolve(api);await settle();assert.equal(f.calls.mount,0);
  f.click('[data-hero-view="full"]');f.ui.dispose();resolve(api);await settle();assert.equal(f.calls.mount,0);
});

test('detail cameras preserve workshop inputs and remain read-only through background updates',()=>{
  const f=fixture();f.click('[data-hero-view="full"]');f.frame();f.click('[data-hero-action="tab"][data-tab="shop"]');
  const input=f.get('[data-hero-search]');input.value='太刀';input.focus();input.setSelectionRange(1,2);f.event(input,'input');
  const updates=f.calls.update;f.setWritable(false);
  f.click('[data-hero-view="portrait"]');assert.deepEqual(f.calls.views,['full','portrait']);
  assert.equal(f.get('[data-hero-view="portrait"]').getAttribute('aria-pressed'),'true');assert.equal(f.get('[data-hero-view="full"]').getAttribute('aria-pressed'),'false');
  assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-inspection'),'portrait');
  f.state.resources.gold=0;f.ui.update({});
  assert.equal(f.get('[data-hero-search]'),input);assert.equal(input.value,'太刀');assert.equal(input.selectionStart,1);assert.equal(input.selectionEnd,2);
  assert.equal(f.get('[data-hero-view="portrait"]').getAttribute('aria-pressed'),'true');
  f.click('[data-hero-view="armor"]');assert.deepEqual(f.calls.views,['full','portrait','armor']);
  f.click('[data-hero-action="reset-view"]');assert.equal(f.calls.resets,1);assert.equal(f.get('[data-hero-view="full"]').getAttribute('aria-pressed'),'true');
  assert.equal(f.calls.update,updates,'Camera selection never rebuilds the character model');assert.equal(f.calls.mutations.length,0,'Camera inspection cannot spend, save or change appearance');assert.equal(f.timers.size,0);f.ui.dispose();
});

test('studio lighting is a local viewing preference and does not change or rebuild the character',()=>{
  const f=fixture({lightingPreference:'warm',viewPreference:'model'});f.click('[data-hero-view="full"]');f.frame();
  assert.equal(f.calls.models[0].lighting,'warm');assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-lighting'),'warm');
  f.click('[data-hero-action="tab"][data-tab="shop"]');const search=f.get('[data-hero-search]');
  search.value='太刀';search.focus();search.setSelectionRange(1,2);f.event(search,'input');f.setWritable(false);
  const before=JSON.stringify(f.state.hero),updates=f.calls.update;
  f.click('[data-hero-action="lighting"][data-hero-lighting="moon"]');f.frame();
  assert.deepEqual(f.calls.lights,['moon']);assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-lighting'),'moon');
  assert.equal(f.get('[data-hero-action="lighting"][data-hero-lighting="moon"]').getAttribute('aria-pressed'),'true');
  assert.equal(f.get('[data-hero-action="lighting"][data-hero-lighting="warm"]').getAttribute('aria-pressed'),'false');
  assert.equal(f.calls.update,updates);assert.equal(f.calls.thumbnail,0,'Lighting never generates a field miniature');
  assert.equal(JSON.stringify(f.state.hero),before);assert.equal(f.calls.mutations.length,0);
  assert.equal(f.get('[data-hero-search]'),search);assert.equal(search.value,'太刀');assert.equal(search.selectionStart,1);assert.equal(search.selectionEnd,2);
  assert.deepEqual(f.calls.preferences,[{key:'sengoku-hero-lighting',value:'moon'}]);
  f.state.resources.gold=0;f.ui.update({});assert.equal(f.get('[data-hero-stage]').getAttribute('data-hero-lighting'),'moon');f.ui.dispose();
  const invalid=fixture({lightingPreference:'unrecognized'});invalid.click('[data-hero-view="full"]');assert.equal(invalid.calls.models[0].lighting,'studio');invalid.ui.dispose();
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

test('Muramasa appears as personal equipment without a management title and stays out of other shops',()=>{
  const owner=fixture({role:'tokugawa'});
  assert.match(owner.get('[data-hero-role]').textContent,/武士/);
  owner.click('[data-hero-action="tab"][data-tab="equipment"]');
  assert.match(owner.get('[data-hero-panel]').textContent,/村正/);
  assert.doesNotMatch(owner.host.textContent,/運営専用|管理者専用/);
  owner.click('[data-hero-action="tab"][data-tab="shop"]');
  const card=owner.get('[data-stable-key="hero-item-muramasa"]');
  assert.match(card.textContent,/村正/);assert.doesNotMatch(card.textContent,/運営|管理者|上皇/);
  assert.equal(card.querySelector('[data-id="muramasa"]').disabled,true);
  owner.ui.dispose();
  const other=fixture();other.click('[data-hero-action="tab"][data-tab="shop"]');
  assert.equal(other.get('[data-stable-key="hero-item-muramasa"]'),null);
  assert.doesNotMatch(other.host.textContent,/村正/);other.ui.dispose();
});
test('temporary occupation weapon follows the holder and shared calendar without overwriting any equipment',()=>{
  const {calendar,CALENDAR}=require('../world-clock.js');
  const acquiredElapsedMs=235000,expiresElapsedMs=acquiredElapsedMs+CALENDAR.monthsPerCycle*CALENDAR.secondsPerMonth*1000;
  for(const created of [true,false]){
    let held=null,elapsedMs=acquiredElapsedMs,onSword,onClock;
    const services={
      addEventListener(type,fn){if(type==='sengoku:totsuka-sword')onSword=fn;},
      removeEventListener(type){if(type==='sengoku:totsuka-sword')onSword=null;},
      SengokuWorldClock:{calendar,snapshot:()=>({clock:{elapsedMs}}),subscribe(fn){onClock=fn;return ()=>{onClock=null;};}},
      SengokuSocial:{getTotsukaSword:()=>held,refreshTotsukaSword:()=>Promise.resolve(held)}
    };
    const f=fixture({created,role:'joko',eventServices:services}),save=JSON.stringify(f.state.hero);
    assert.equal(f.get('.hero-event-weapon'),null);
    held={acquiredElapsedMs,expiresElapsedMs};onSword();
    assert.match(f.get('.hero-event-weapon').textContent,/十束剣.*一般兵士の威力が2倍.*第2周 1560年4月/);
    if(created){
      f.click('[data-hero-action="tab"][data-tab="equipment"]');
      assert(f.get('[data-craft-kind="kusanagi"]'));
      f.click('[data-hero-action="tab"][data-tab="shop"]');
      assert.equal(f.host.querySelectorAll('.hero-shop-item').length,48);
    }
    held=null;onSword();assert.equal(f.get('.hero-event-weapon'),null);
    held={acquiredElapsedMs,expiresElapsedMs};onSword();
    elapsedMs=expiresElapsedMs-1;onClock();assert(f.get('.hero-event-weapon'));
    elapsedMs=expiresElapsedMs;onClock();assert.equal(f.get('.hero-event-weapon'),null);
    assert.equal(JSON.stringify(f.state.hero),save);f.ui.dispose();assert.equal(onClock,null);assert.equal(onSword,null);
  }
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
  assert.equal(f.calls.dispose,0);assert.equal(f.calls.models.length,models);assert.equal(f.frames.size,0);assert.equal(f.timers.size,0);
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

test('troop formation preserves drafts, fills all troops without sending, and applies each change once',async()=>{
  let complete,delay=true;
  const f=fixture({mutate(action,payload,state){
    assert.equal(action,'formation');
    const apply=()=>{state.troops+=state.hero.troops-payload.troops;state.hero.troops=payload.troops;state.hero.revision++;state.command--;return{ok:true,message:'兵士を編成しました。'};};
    if(delay){delay=false;return new Promise(resolve=>{complete=()=>resolve(apply());});}
    return Promise.resolve(apply());
  }});
  f.state.hero.troops=600;f.ui.update({});f.click('[data-hero-action="tab"][data-tab="sortie"]');
  assert.match(f.get('[data-hero-action="tab"][data-tab="sortie"]').textContent,/編成・出陣/);
  const input=f.get('#hero-formation-troops');assert.equal(input.value,'600');assert.equal(input.getAttribute('max'),'3000');
  assert.match(f.get('.hero-formation-counts').textContent,/配属中600 人本隊待機2,400 人/);
  input.value='1200';input.focus();f.event(input,'input');
  f.state.troops=2000;f.ui.update({});assert.equal(f.get('#hero-formation-troops'),input);assert.equal(input.value,'1200');assert.equal(f.doc.activeElement,input);
  assert.equal(input.getAttribute('max'),'2600');assert.match(f.get('[data-hero-formation-preview]').textContent,/編成 1,200人・本隊待機 1,400人/);
  f.click('[data-hero-action="formation-all"]');assert.equal(input.value,'2600');assert.equal(f.calls.mutations.length,0);
  const form=f.get('[data-hero-formation]');f.event(form,'submit');f.event(form,'submit');assert.equal(f.calls.mutations.length,1);assert.deepEqual({...f.calls.mutations[0].payload},{troops:2600});
  assert(input.disabled);assert(f.get('[data-hero-action="formation-all"]').disabled);assert(f.get('[data-hero-action="formation-clear"]').disabled);
  complete();await settle();assert.equal(input.value,'2600');assert.equal(f.state.troops,0);assert.equal(f.state.hero.troops,2600);assert.equal(input.disabled,false);
  f.click('[data-hero-action="formation-clear"]');await settle();assert.equal(f.calls.mutations.length,2);assert.deepEqual({...f.calls.mutations[1].payload},{troops:0});
  assert.equal(f.state.hero.troops,0);assert.equal(f.state.troops,2600);assert.equal(input.value,'0');assert(f.get('[data-hero-action="formation-clear"]').disabled);f.ui.dispose();
});

test('formation rejects invalid amounts and stale availability, and respects write access, command and deployment locks',async()=>{
  const f=fixture();f.click('[data-hero-action="tab"][data-tab="sortie"]');
  let input=f.get('#hero-formation-troops'),form=f.get('[data-hero-formation]');
  for(const value of ['', '-1', '1.5', '1e3', 'NaN', '9007199254740992', '2401']){
    input.value=value;f.event(input,'input');f.event(form,'submit');await settle();assert.equal(f.calls.mutations.length,0,value);assert.match(f.get('[data-hero-feedback]').textContent,/整数/);
  }
  input.value='2000';f.event(input,'input');f.state.troops=1500;f.event(form,'submit');assert.equal(f.calls.mutations.length,0,'The submit validates the latest available troops');
  f.setWritable(false);assert(input.disabled);input.value='100';f.event(form,'submit');assert.equal(f.calls.mutations.length,0);
  f.setWritable(true);f.state.command=0;f.ui.update({});assert(input.disabled);f.event(form,'submit');assert.equal(f.calls.mutations.length,0);assert.match(f.get('[data-hero-panel]').textContent,/指令/);
  f.state.command=3;f.state.hero.troops=600;f.state.hero.deployment={surface:'field',castleId:'edo',startedElapsedMs:0};f.state.hero.revision++;f.ui.update({});
  input=f.get('#hero-formation-troops');form=f.get('[data-hero-formation]');assert(input.disabled);assert(f.get('[data-hero-action="formation-clear"]').disabled);f.event(form,'submit');assert.equal(f.calls.mutations.length,0);
  assert.match(f.get('.hero-deployment-banner').textContent,/兵士 600人/);assert.match(f.get('#hero-formation-help').textContent,/帰還後も編成は維持/);
  f.state.hero.deployment=null;f.state.hero.revision++;f.ui.update({});assert.equal(f.get('#hero-formation-troops').disabled,false);assert.match(f.get('.hero-formation-counts').textContent,/配属中600 人/);f.ui.dispose();
});

test('a failed formation keeps the entered amount while an untouched input follows current troop changes',async()=>{
  const f=fixture({mutate:async()=>({ok:false,message:'最新の兵数を確認してください。'})});f.click('[data-hero-action="tab"][data-tab="sortie"]');
  const input=f.get('#hero-formation-troops');f.state.hero.troops=200;f.state.hero.revision++;f.ui.update({});assert.equal(input.value,'200');
  input.value='500';f.event(input,'input');f.event(f.get('[data-hero-formation]'),'submit');await settle();
  assert.equal(input.value,'500');assert.match(f.get('[data-hero-feedback]').textContent,/最新の兵数/);
  f.state.troops=100000000;f.ui.update({});assert.equal(input.getAttribute('max'),'100000000');f.click('[data-hero-action="formation-all"]');assert.equal(input.value,'100000000');f.ui.dispose();
});

test('creation uses native form values, escapes display names and never submits during IME input',async()=>{
  const f=fixture({created:false});const name=f.get('#hero-name');name.value='天翔 <朱雀>';f.event(name,'input');assert.equal(f.get('[data-hero-stage-name]').querySelector('script'),null);
  f.event(name,'compositionstart');f.event(f.get('[data-hero-create]'),'submit');assert.equal(f.calls.mutations.length,0);
  f.event(name,'compositionend');f.event(f.get('[data-hero-create]'),'submit');await settle();assert.equal(f.calls.mutations.length,1);assert.equal(f.calls.mutations[0].action,'create');assert.equal(f.calls.mutations[0].payload.name,'天翔 <朱雀>');f.ui.dispose();
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} hero UI groups passed`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
