const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {SengokuEngine, SENGOKU_DATA} = require('../engine.js');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const rosterContext = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../officers-data.js'), 'utf8'), rosterContext);
const roster = rosterContext.window.SENGOKU_OFFICERS;
const SAVE = 'sengoku-tento-save-v2', BACKUP = 'sengoku-cloud-backups-v1';
const plain = value => JSON.parse(JSON.stringify(value));
let count = 0;
async function test(name, run) { await run(); count++; console.log('PASS '+name); }

// Run the complete application bootstrap and its real event handlers. Only the
// browser surface and timers are replaced; saves and engine transitions are real.
function browser(initialSave, {atTitle=false,withResidency=false,linked=false}={}) {
  const stored = new Map(initialSave === undefined ? [] : [[SAVE, initialSave]]);
  if(linked)stored.set('sengoku-online-identity-v1',JSON.stringify({id:'muromachi-title-fixture',token:'test-token'}));
  const nodes = new Map(), handlers = new Map(), events = [];
  const staticIds = new Set(['main','calendar','resources','clan-panel','sound-button','navigation','save-indicator','save-import','modal','modal-content','toast']);
  let failSave = false;
  class Node {
    constructor(id) { this.id=id;this.dataset={};this.style={};this.value='';this.scrollTop=0;this.disabled=false;this.open=false;this._html='';this.classList={add(){},remove(){},toggle(){}}; }
    set innerHTML(value) { this._html=value; if(this.id==='modal-content')for(const id of [...nodes.keys()])if(!staticIds.has(id))nodes.delete(id); }
    get innerHTML(){return this._html;}
    setAttribute(){} addEventListener(){} querySelectorAll(){return [];} querySelector(){return null;}
    insertAdjacentHTML(_where,html){this._html=html+this._html;} contains(){return false;}
    showModal(){this.open=true;} close(){this.open=false;} focus(){} matches(){return false;}
  }
  for(const id of staticIds)nodes.set(id,new Node(id));
  function query(selector) {
    if(!selector.startsWith('#'))return null;
    const id=selector.slice(1);if(nodes.has(id))return nodes.get(id);
    const html=nodes.get('modal-content').innerHTML+nodes.get('main').innerHTML;
    if(!html.includes(`id="${id}"`))return null;
    const node=new Node(id), select=html.match(new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`));
    if(select){const options=[...select[1].matchAll(/<option\s+value="([^"]*)"([^>]*)>/g)];node.value=(options.find(m=>/\bselected\b/.test(m[2]))||options[0])?.[1]||'';}
    nodes.set(id,node);return node;
  }
  const document = {hidden:false,activeElement:null,querySelector:query,querySelectorAll:()=>[],getElementById:id=>query('#'+id),addEventListener:(type,fn)=>{if(!handlers.has(type))handlers.set(type,[]);handlers.get(type).push(fn);}};
  const c = {SENGOKU_AT_TITLE:atTitle,document,console,SengokuEngine,SENGOKU_DATA,SENGOKU_OFFICERS:roster,Date,Math,URL,Blob,URLSearchParams,
    localStorage:{getItem:key=>stored.has(key)?stored.get(key):null,setItem:(key,value)=>{if(failSave&&key===SAVE)throw Error('storage full');stored.set(key,value);}},
    navigator:{},location:{hash:'#town',protocol:'https:'},history:{replaceState(){}},performance:{now:()=>1000},
    setInterval:()=>1,setTimeout:()=>1,clearTimeout(){},scrollTo(){},scrollX:0,scrollY:0,
    addEventListener(){},dispatchEvent:event=>events.push(event.type),CustomEvent:class{constructor(type){this.type=type;}}
  };
  c.window=c;vm.createContext(c);
  if(withResidency)vm.runInContext(fs.readFileSync(path.join(__dirname,'../residency.js'),'utf8'),c);
  vm.runInContext(source,c);
  async function event(type,target){for(const listener of handlers.get(type)||[])await listener({target});}
  async function click(action,id){const node={disabled:false,dataset:{action,id},closest(selector){return selector.includes('[data-action]')?this:null;}};await event('click',node);}
  return {c,stored,events,nodes,query,click,event,failNextSave:()=>{failSave=true;}};
}

// Mount the production title in the same VM as the real application. The app
// still uses its existing lightweight gameplay nodes; title updates run through
// the actual bridge, role transitions and cloud-save application below.
function mountTitle(b) {
  const {doc,host}=require('./helpers/dom-model.cjs').setup();
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  host.innerHTML=html.slice(html.indexOf('<a href="#launch-enter"'),html.indexOf('<noscript>'));
  const document=b.c.document,query=document.querySelector;
  document.querySelector=selector=>query(selector)||(selector.startsWith('#')?doc.querySelector(selector):null);
  document.getElementById=id=>document.querySelector('#'+id);
  document.body=doc.body;document.readyState='complete';
  document.documentElement={classList:doc.body.classList};
  b.c.requestAnimationFrame=callback=>{callback();return 1;};
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../boot.js'),'utf8'),b.c);
  return {name:doc.querySelector('#title-resume-name'),detail:doc.querySelector('#title-resume-detail'),title:doc.querySelector('#launch-screen')};
}

function seasonedCampaign() {
  const game = new SengokuEngine({clan:'織田家', difficulty:'hard', startCastle:'kiyosu', officers:roster, seed:18});
  const s = game.state;
  const officer = s.officers[1];
  game._grantOfficerVariant(officer, 'SSS');
  game.setOfficerRole(officer, 'siege');
  Object.assign(s.progress.officers[officer], {sorties:28, wins:14});
  assert(game.assignArmy([officer, s.officers[0]]).ok);
  assert(game.saveArmyPreset(1, '移転前の軍団').ok);
  assert(game.assignGovernor('farm', s.officers[3]).ok);
  s.buildings.farm = 8;
  s.tech.commerce = 3;
  s.resources.gold = 9541;
  s.resources.rice = 91;
  s.troops = 800;
  s.magatama = 12;
  s.castles.inuyama.owner = s.clan;
  return game;
}

async function reviewMove(b, castleId) {
  await b.click('relocate-open');
  const choice = b.query('#relocate-castle-select');
  assert(choice, 'relocation must open its own castle selector');
  choice.value = castleId;
  await b.event('change', choice);
  await b.click('relocate-review');
  assert.match(b.nodes.get('modal-content').innerHTML, /data-action="relocate-confirm"/);
}

(async()=>{
await test('every ordinary castle can be the sole first home, independently of the house',()=>{
  const available=SENGOKU_DATA.castles.filter(c=>!c.majorCity&&!c.imperialResidence&&c.id!=='kagoshima');assert.equal(available.length,123);
  for(const castle of available){const g=new SengokuEngine({clan:'織田家',startCastle:castle.id,officers:roster,seed:7});assert.equal(g.state.home,castle.id);assert.deepEqual(g.ownedCastles().map(c=>c.id),[castle.id]);assert.deepEqual(g.state.captureRewards,[castle.id]);assert.equal(g.state.castles[castle.id].troops,1200);}
  for(const clan of SENGOKU_DATA.clans){const g=new SengokuEngine({clan:clan.name,startCastle:'himeji',officers:roster});assert.equal(g.state.clan,clan.name);assert.equal(g.state.home,'himeji');assert(g.state.officers.every(id=>g.officer(id).clan===clan.name));}
});
await test('ordinary players cannot start at the five major cities or unknown/inherited castle keys',()=>{
  for(const id of ['edo','kyoto_gosho','sento_gosho','nijo','osaka','nagoya','missing','',null,123,{},'toString','__proto__','constructor'])assert.throws(()=>new SengokuEngine({startCastle:id,officers:roster}));
});
await test('verified operators always begin with Edo and the exclusive Ieyasu U',()=>{
  for(const request of ['himeji','kiyosu','edo','toString']){const g=new SengokuEngine({clan:'武田家',startCastle:request,officers:roster,isAdmin:true});assert.equal(g.state.home,'edo');assert.deepEqual(g.ownedCastles().map(c=>c.id),['edo']);assert(g.ownsVariant('of_b0616adde162','U'));assert.equal(g.officer('of_b0616adde162','U').name,'德川家康');}
});
await test('verified Sento residents begin at the dedicated palace while ordinary imports cannot claim it',()=>{
  for(const request of ['himeji','sento_gosho']){
    const game=new SengokuEngine({clan:'伊達家',startCastle:request,officers:roster,isSento:true});
    assert.equal(game.isSento,true);assert.equal(game.state.home,'sento_gosho');assert.equal(game.state.clan,'伊達家');
    const imported=SengokuEngine.fromSave(game.exportSave(),roster);assert.equal(imported.isSento,false);assert.notEqual(imported.state.home,'sento_gosho');
  }
});
await test('selected homes round-trip and existing legacy campaigns keep their holdings and resources',()=>{
  const selected=new SengokuEngine({clan:'上杉家',startCastle:'himeji',officers:roster,seed:19});
  const restored=SengokuEngine.fromSave(selected.exportSave(),roster);assert.deepEqual(plain(restored.state),plain(selected.state));
  const legacy=new SengokuEngine({clan:'織田家',officers:roster,seed:37});legacy.state.resources.gold+=912;legacy.state.castles.himeji.owner=legacy.state.clan;legacy.state.captureRewards.push('himeji');
  const result=SengokuEngine.fromSave(legacy.exportSave(),roster);assert.deepEqual(plain(result.state),plain(legacy.state));assert.equal(result.state.home,'kiyosu');assert.equal(result.ownedCastles().length,2);
});
await test('the five major-city flags restrict only new starts and preserve existing metropolitan campaigns',()=>{
  assert.deepEqual(SENGOKU_DATA.majorCityIds,['edo','kyoto_gosho','nijo','osaka','nagoya']);
  assert.deepEqual(SENGOKU_DATA.castles.filter(c=>c.majorCity).map(c=>c.id).sort(),[...SENGOKU_DATA.majorCityIds].sort());
  for(const id of ['nijo','osaka','nagoya']){
    const legacy=new SengokuEngine({clan:'徳川家',officers:roster,seed:43});legacy.state.home=id;legacy.state.castles[id].owner=legacy.state.clan;legacy.state.castles[id].level=13;legacy.state.resources.gold=662211;
    const loaded=SengokuEngine.fromSave(legacy.exportSave(),roster);assert.deepEqual(plain(loaded.state),plain(legacy.state));assert(loaded.canOwnCastle(id));
  }
});
await test('a fresh title and a returning title defer all town markup until gameplay entry',async()=>{
  const fresh=browser(undefined,{atTitle:true});
  assert.equal(fresh.nodes.get('main').innerHTML,'');assert.equal(fresh.nodes.get('calendar').innerHTML,'');assert.equal(fresh.nodes.get('navigation').innerHTML,'');
  fresh.c.SengokuBridge.setSyncAccess({linked:true,ready:false,writable:false,reason:'initializing'});assert.equal(fresh.nodes.get('main').innerHTML,'');
  fresh.c.SengokuBridge.refreshPremiumAppearance();fresh.c.SengokuBridge.renderGameplay();assert.equal(fresh.nodes.get('main').innerHTML,'');
  fresh.c.SENGOKU_AT_TITLE=false;fresh.c.SengokuBridge.renderGameplay();assert.match(fresh.nodes.get('main').innerHTML,/はじまりの城を選ぶ/);
  fresh.c.SengokuBridge.openStartSelection();assert.equal(fresh.nodes.get('modal').open,true);
  const saved=new SengokuEngine({officers:roster,clan:'織田家',startCastle:'kiyosu',seed:8});
  const resume=browser(saved.exportSave(),{atTitle:true});assert.equal(resume.c.SengokuBridge.hasStarted(),true);
  assert(resume.c.SengokuBridge.getLocalCommander().officerId,'a public-profile visit can still read the local commander before entry');
  assert.equal(resume.nodes.get('main').innerHTML,'');assert.equal(resume.nodes.get('resources').innerHTML,'');
  resume.c.SENGOKU_AT_TITLE=false;resume.c.SengokuBridge.renderGameplay();resume.c.SengokuBridge.openStartSelection();
  assert.match(resume.nodes.get('main').innerHTML,/清洲城/);assert.match(resume.nodes.get('main').innerHTML,/town-scene-image/);assert.equal(resume.nodes.get('modal').open,false);
  resume.c.SENGOKU_AT_TITLE=true;const old=resume.nodes.get('main').innerHTML;
  const other=new SengokuEngine({officers:roster,clan:'毛利家',startCastle:'himeji',seed:9});assert(resume.c.SengokuBridge.applyCloudSave(other.exportSave(),{reason:'initial'}).ok);
  assert.equal(resume.c.SengokuBridge.getState().home,'himeji');assert.equal(resume.nodes.get('main').innerHTML,old);
  resume.c.SENGOKU_AT_TITLE=false;resume.c.SengokuBridge.renderGameplay();assert.match(resume.nodes.get('main').innerHTML,/姫路城/);
});
await test('an upper-emperor login refreshes the mounted title after authentication and cloud replacement without changing campaign ownership',()=>{
  const game=new SengokuEngine({clan:'織田家',officers:roster,isSecondaryOperator:true,seed:23});
  game.setRoleAccess({isSecondaryOperator:true});
  game.state.resources.gold=45678;game.state.castles.muromachi_dono.level=79;
  game.state.castles.himeji.owner=game.state.clan;game.state.castles.himeji.troops=4321;
  const original=game.exportSave(),b=browser(original,{atTitle:true,linked:true}),bridge=b.c.SengokuBridge,title=mountTitle(b);
  assert.equal(bridge.getRoleAccess().pending,true);
  assert.equal(bridge.getState().home,'kiyosu','the unverified runtime keeps the existing safe fallback');
  assert.match(title.name.textContent,/確認中/);
  assert.doesNotMatch(title.name.textContent,/織田家|清洲城|天皇家|室町殿/);
  assert.equal(b.stored.get(SAVE),original,'the boot projection must never overwrite the actual saved residence');
  const expected=SengokuEngine.fromSave(original,roster,{isSecondaryOperator:true,retainerSupport:null});
  bridge.setRoleAccess({isSecondaryOperator:true});
  assert.equal(title.name.textContent,'天皇家 · 室町殿','role verification refreshes the open title without navigation');
  assert.equal(b.c.SENGOKU_AT_TITLE,true);assert.equal(b.nodes.get('main').innerHTML,'');
  assert.equal(bridge.getState().clan,'織田家');assert.equal(bridge.getState().home,'muromachi_dono');
  assert.deepEqual(plain(bridge.getState().castles),plain(expected.state.castles));
  assert.deepEqual(plain(bridge.getState().resources),plain(expected.state.resources));
  assert.equal(b.stored.get(SAVE),original);
  const beforeDisplay=plain(bridge.getState());
  bridge.renderGameplay();b.c.SengokuTitle.refresh();
  assert.deepEqual(plain(bridge.getState()),beforeDisplay,'repainting identity must not mutate save or ownership fields');
  bridge.setSyncAccess({linked:true,ready:true,writable:false,reason:'follower'});
  bridge.setSyncAccess({linked:true,ready:false,writable:false,rolePending:true,reason:'auth'});
  assert.match(title.name.textContent,/確認中/,'a meaningful synchronization access change refreshes the title');
  assert.doesNotMatch(title.name.textContent,/天皇家|室町殿|清洲城/);
  bridge.setRoleAccess({isSecondaryOperator:true});
  bridge.setSyncAccess({linked:true,ready:true,writable:false,reason:'follower'});
  const extra=roster.find(officer=>!expected.state.officers.includes(officer.id)&&!officer.courtNoble&&!officer.cloisteredReward&&!officer.secondaryReward);
  expected._grantOfficerVariant(extra.id,'D');expected.state.castles.muromachi_dono.level=80;expected.state.resources.gold=56789;
  assert(bridge.applyCloudSave(expected.exportSave(),{isSecondaryOperator:true,reason:'initial'}).ok);
  assert.equal(title.name.textContent,'天皇家 · 室町殿');
  assert.match(title.detail.textContent,new RegExp('家臣 '+expected.state.officers.length+'名'),'cloud replacement refreshes progress while the title stays open');
  assert.equal(b.c.SENGOKU_AT_TITLE,true);assert.equal(b.nodes.get('main').innerHTML,'');
  assert.deepEqual(plain(bridge.getState().castles),plain(expected.state.castles));
  assert.deepEqual(plain(bridge.getState().resources),plain(expected.state.resources));
  assert.equal(JSON.parse(b.stored.get(SAVE)).state.clan,'織田家');
  assert.equal(JSON.parse(b.stored.get(SAVE)).state.castles.himeji.owner,'織田家');
  b.c.SengokuTitle.enter();
  const town=b.nodes.get('main').innerHTML,header=b.nodes.get('clan-panel').innerHTML;
  assert.match(town,/<h1>室町殿<\/h1>/);
  assert.match(town,/山城国 · 天皇家 · 上皇専用の独立拠点 · 城郭 Lv\.80/);
  assert.match(town,/data-town-scene-type>独立拠点<\/span>/);
  assert.doesNotMatch(town,/山城国 · 織田家|織田家の本拠/);
  assert.match(header,/<b>天皇家<\/b>/);assert.match(header,/<small>上皇 · 九条家 · 室町殿<\/small>/,'the public affiliation and preserved pedigree remain separate');
  assert.doesNotMatch(header,/織田家|織田信長/);
  const beforeRerender=plain(bridge.getState()),storedBeforeRerender=b.stored.get(SAVE);
  bridge.renderGameplay();
  assert.deepEqual(plain(bridge.getState()),beforeRerender);assert.equal(b.stored.get(SAVE),storedBeforeRerender);
  b.c.SengokuTitle.home();bridge.setRoleAccess({pending:true});
  assert.match(title.name.textContent,/確認中/);
  bridge.setRoleAccess({isSecondaryOperator:false});
  assert.equal(title.name.textContent,'織田家 · 清洲城','confirmed revocation removes the fixed upper-emperor title');
  assert.equal(bridge.getRoleAccess().isSecondaryOperator,false);assert.notEqual(bridge.getState().home,'muromachi_dono');
});
await test('first bootstrap remains unsaved and opens an explicit 123-castle choice with recovery access',async()=>{
  const b=browser();assert.equal(b.c.SengokuBridge.hasStarted(),false);assert.equal(b.c.SengokuBridge.getSave(),null);assert(!b.stored.has(SAVE));assert.equal(b.events.length,0);
  assert.match(b.nodes.get('main').innerHTML,/はじまりの城を選ぶ/);b.c.SengokuBridge.openStartSelection();await b.click('choose-residency-mode','local');
  const html=b.nodes.get('modal-content').innerHTML;assert.match(html,/以前の領主を復元/);assert.match(html,/data-action="open-recovery"/);assert.equal(b.query('#new-start-castle').value,'');for(const id of SENGOKU_DATA.majorCityIds)assert(!html.includes(`<option value="${id}"`));assert.match(html,/本拠にする城を一つ選択 · 123城/);
  await b.click('start-new');assert.equal(b.c.SengokuBridge.hasStarted(),false);assert(!b.stored.has(SAVE));
});
await test('a first ordinary campaign requires a chosen house and never substitutes a previously selected castle for a blank field',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();await b.click('choose-residency-mode','local');
  assert.doesNotMatch(b.nodes.get('modal-content').innerHTML,/class="clan-choice active"/,'no house or starting commander is chosen on the player’s behalf');assert.match(b.nodes.get('modal-content').innerHTML,/仕える家を選んでください/);
  b.query('#new-start-castle').value='himeji';await b.click('start-new');
  assert.equal(b.c.SengokuBridge.hasStarted(),false);assert(!b.stored.has(SAVE),'a castle alone cannot silently select the Oda house');
  await b.click('choose-clan','武田家');assert.equal(b.query('#new-start-castle').value,'himeji');
  b.query('#new-start-castle').value='';await b.click('start-new');
  assert.equal(b.c.SengokuBridge.hasStarted(),false);assert(!b.stored.has(SAVE),'a blank visible selection cannot fall back to the earlier castle draft');
  b.query('#new-start-castle').value='himeji';await b.click('start-new');
  assert.equal(b.c.SengokuBridge.hasStarted(),true);assert.equal(b.c.SengokuBridge.getSave().state.home,'himeji');assert.equal(b.c.SengokuBridge.getSave().state.clan,'武田家');
});
await test('deferring the first castle choice keeps the main view and header unstarted without a provisional commander or castle',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();await b.click('close');b.c.SengokuBridge.renderGameplay();
  assert.equal(b.c.SengokuBridge.hasStarted(),false);assert.equal(b.c.SengokuBridge.getLocalCommander(),null);assert.equal(b.c.SengokuBridge.getSave(),null);assert(!b.stored.has(SAVE));
  assert.match(b.nodes.get('main').innerHTML,/はじまりの城を選ぶ/);assert.match(b.nodes.get('clan-panel').innerHTML,/本拠はまだ確定していません/);
  for(const id of ['main','clan-panel','resources'])assert.doesNotMatch(b.nodes.get(id).innerHTML,/清洲城|織田信長|織田家/,id+' must not present the provisional engine as an accepted campaign');
});
await test('registering an ordinary identity before choosing a castle never uploads the provisional Oda campaign',async()=>{
  const b=browser(),bridge=b.c.SengokuBridge,requests=[];let writer=null;
  const snapshot=()=>({ok:true,user:{id:'new-name-only',name:'名前だけの領主',clan:'浪人',isAdmin:false,isStaff:false},save:null,revision:0,serverTime:new Date().toISOString(),writerDeviceId:writer,leaseExpiresAt:writer?new Date(Date.now()+30000).toISOString():null,writable:Boolean(writer)});
  const request=async(route,options={})=>{requests.push({route,method:options.method||'GET'});if(route==='/presence'||route==='/sync/release')return{ok:true};if(route==='/sync/lease'){writer=options.data.deviceId;return snapshot();}if(route.startsWith('/sync?'))return snapshot();throw Error('Unexpected campaign write '+route);};
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../cloud-sync.js'),'utf8'),b.c);
  const sync=b.c.SengokuCloudSync.create({bridge:()=>bridge,storage:b.c.localStorage,device:{id:'new-name-only-device',name:'test'},setTimeout:()=>1,clearTimeout(){}});
  await sync.start({id:'new-name-only',request});await sync.flush();await sync.refresh();
  assert.equal(sync.getStatus().writable,true);assert.equal(sync.getStatus().awaitingStart,true);assert.equal(bridge.hasStarted(),false);assert.equal(bridge.getSave(),null);assert.equal(bridge.getLocalCommander(),null);assert(!b.stored.has(SAVE));assert.equal(requests.filter(row=>row.method==='PUT').length,0);
  bridge.openStartSelection();assert.equal(b.query('#new-start-castle').value,'');assert.doesNotMatch(b.nodes.get('modal-content').innerHTML,/class="clan-choice active"/);await b.click('close');bridge.renderGameplay();assert.match(b.nodes.get('main').innerHTML,/はじまりの城を選ぶ/);sync.stop();
});
await test('registration opens without a castle or clock and cancel returns to the uncommitted choices',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();
  b.c.SengokuWorldClock={snapshot:()=>({ready:false,message:'確認中'})};
  b.query('#new-difficulty').value='hard';
  assert.equal(b.query('#new-start-castle').value,'');
  assert.match(b.nodes.get('modal-content').innerHTML,/data-action="open-lord-registration"/);
  let returnToChoices,opened=false;
  b.nodes.set('community-modal',{addEventListener:(event,fn)=>{assert.equal(event,'close');returnToChoices=fn;}});
  b.c.SengokuSocial={open(tab){assert.equal(tab,'profile');opened=true;}};
  await b.click('open-lord-registration');
  assert(opened);assert.equal(b.query('#modal').open,false);assert(!b.stored.has(SAVE));
  returnToChoices();
  assert.equal(b.query('#modal').open,true);assert.equal(b.query('#new-difficulty').value,'hard');
  assert.equal(b.c.SengokuBridge.hasStarted(),false);assert(!b.stored.has(SAVE));
});
await test('a personal campaign at an occupied online castle displays personal starting facts',async()=>{
  const b=browser(),castle=SENGOKU_DATA.castles.find(row=>row.id==='himeji');
  const occupied={castleId:castle.id,castleName:castle.name,region:castle.region,available:false,lord:{name:'共有の領主'},retainerCount:3};
  b.c.SengokuResidency={loadDirectory:async()=>({capacity:123,occupied:123,full:true,castles:[occupied]}),choiceMode:()=>'retainer',choices:()=>[occupied]};
  b.c.SengokuBridge.openStartSelection();await b.click('choose-residency-mode','local');
  b.query('#new-start-castle').value='himeji';await b.click('choose-clan','武田家');
  const preview=b.nodes.get('modal-content').innerHTML;assert.match(preview,/守備兵 1,200人/);
  assert.doesNotMatch(preview,/共有の領主|入城時の継承順/);assert(!b.stored.has(SAVE));
});
await test('confirmed first start persists the selected castle before exposing a save to sync',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();await b.click('choose-residency-mode','local');b.query('#new-start-castle').value='himeji';await b.click('choose-clan','武田家');
  assert.equal(b.query('#new-start-castle').value,'himeji');b.query('#new-difficulty').value='hard';assert(!b.stored.has(SAVE));
  await b.click('start-new');assert.equal(b.c.SengokuBridge.hasStarted(),true);
  const save=b.c.SengokuBridge.getSave();assert.equal(save.state.home,'himeji');assert.equal(save.state.clan,'武田家');assert.equal(save.state.difficulty,'hard');assert.equal(Object.values(save.state.castles).filter(c=>c.owner===save.state.clan).length,1);assert.deepEqual(plain(save.state),JSON.parse(b.stored.get(SAVE)).state);assert.deepEqual(b.events,['sengoku:game-saved']);assert(!b.stored.has(BACKUP));
});
await test('opening or cancelling a new story preserves the existing save, and a failed commit rolls back',async()=>{
  const old=new SengokuEngine({clan:'伊達家',officers:roster,seed:12});old.state.resources.gold=12345;const b=browser(old.exportSave()),saved=b.stored.get(SAVE),state=plain(b.c.SengokuBridge.getState());
  assert.equal(b.c.SengokuBridge.hasStarted(),true);b.c.SengokuBridge.openStartSelection();assert.equal(b.nodes.get('modal').open,false);
  await b.click('new-game');await b.click('choose-residency-mode','local');b.query('#new-start-castle').value='himeji';await b.click('close');assert.equal(b.stored.get(SAVE),saved);assert.deepEqual(plain(b.c.SengokuBridge.getState()),state);
  await b.click('new-game');await b.click('choose-residency-mode','local');b.query('#new-start-castle').value='himeji';b.failNextSave();await b.click('start-new');assert.equal(b.stored.get(SAVE),saved);assert.deepEqual(plain(b.c.SengokuBridge.getState()),state);assert.equal(b.nodes.get('modal').open,true);
});
await test('a failed first durable write leaves the player in the unconfirmed selection',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();await b.click('choose-residency-mode','local');b.query('#new-start-castle').value='himeji';b.failNextSave();await b.click('start-new');assert.equal(b.c.SengokuBridge.hasStarted(),false);assert.equal(b.c.SengokuBridge.getSave(),null);assert(!b.stored.has(SAVE));assert.equal(b.events.length,0);
});
await test('an unreadable local save never uploads its starter fallback and a verified cloud save can recover it',async()=>{
  for(const hasRemote of [false,true]){
    const original='{unreadable-old-save',b=browser(original),bridge=b.c.SengokuBridge;
    assert.throws(()=>bridge.getSave(),/仮の進行は同期しません/);assert.equal(b.stored.get(SAVE),original);
    const g=new SengokuEngine({clan:'伊達家',officers:roster,seed:32});g.assignArmy([g.state.officers[2],g.state.officers[0]]);g.assignGovernor('farm',g.state.officers[3]);
    const remote=hasRemote?JSON.parse(g.exportSave()):null,requests=[];let writer=null;
    const snapshot=()=>({ok:true,user:{id:'recovery-fixture',isAdmin:false,isStaff:false},save:plain(remote),revision:remote?4:0,serverTime:new Date().toISOString(),writerDeviceId:writer,leaseExpiresAt:writer?new Date(Date.now()+30000).toISOString():null,writable:Boolean(writer)});
    const request=async(route,options={})=>{requests.push({route,method:options.method||'GET'});if(route==='/presence'||route==='/sync/release')return{ok:true};if(route==='/sync/lease'){writer=options.data.deviceId;return snapshot();}if(route.startsWith('/sync?'))return snapshot();throw Error('Unexpected save write '+route);};
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../cloud-sync.js'),'utf8'),b.c);
    const sync=b.c.SengokuCloudSync.create({bridge:()=>bridge,storage:b.c.localStorage,device:{id:'recovery-fixture-tab',name:'test'},setTimeout:()=>1,clearTimeout(){}});
    await sync.start({id:'recovery-fixture',request});assert.equal(requests.filter(r=>r.method==='PUT').length,0,'A starter fallback can never replace a cloud campaign');
    if(hasRemote){assert.equal(sync.getStatus().writable,true);assert.deepEqual(plain(bridge.getState().army),plain(g.state.army));assert.deepEqual(plain(bridge.getState().governors),plain(g.state.governors));assert.equal(JSON.parse(b.stored.get(BACKUP))[0].save,original);}
    else{assert.equal(sync.getStatus().writable,false);assert.equal(b.stored.get(SAVE),original);}
    sync.stop();
  }
});
await test('a cloud campaign replaces only the provisional draft and ends first-start selection',()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();const remote=new SengokuEngine({clan:'毛利家',startCastle:'himeji',officers:roster,seed:22});remote.state.resources.gold=21119;
  assert.equal(b.c.SengokuBridge.applyCloudSave(remote.exportSave(),{reason:'initial',backup:true}).ok,true);assert.equal(b.c.SengokuBridge.hasStarted(),true);assert.equal(b.c.SengokuBridge.getSave().state.resources.gold,21119);assert.equal(b.c.SengokuBridge.getState().home,'himeji');assert.equal(b.nodes.get('modal').open,false);assert(!b.stored.has(BACKUP));assert.equal(b.events.length,0);
});
await test('operator recovery preview is non-mutating, then confirmed recovery restores Edo without an extra choice',()=>{
  const b=browser(),before=plain(b.c.SengokuBridge.getState());
  assert.equal(b.c.SengokuBridge.prepareNewRecoverySave({isAdmin:false}).ok,false);const preview=b.c.SengokuBridge.prepareNewRecoverySave({isAdmin:true,clan:'徳川家'});assert.equal(preview.ok,true);assert.equal(preview.save.state.home,'edo');assert(preview.save.state.officerVariants.includes('of_b0616adde162:U'));assert.deepEqual(plain(b.c.SengokuBridge.getState()),before);assert(!b.stored.has(SAVE));assert.equal(b.c.SengokuBridge.hasStarted(),false);
  assert.equal(b.c.SengokuBridge.applyRecoverySave(preview.save,{isAdmin:true}).ok,true);assert.equal(b.c.SengokuBridge.hasStarted(),true);assert.equal(b.c.SengokuBridge.getState().home,'edo');
});
await test('operator identity changes an open first-start chooser to the fixed Edo choice',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();b.c.SengokuBridge.setAdminAccess(true);const html=b.nodes.get('modal-content').innerHTML;assert.match(html,/本拠 · 江戸城固定/);assert.equal(b.query('#new-start-castle'),null);await b.click('start-new');assert.equal(b.c.SengokuBridge.getState().home,'edo');assert.equal(Object.values(b.c.SengokuBridge.getState().castles).filter(c=>c.owner===b.c.SengokuBridge.getState().clan).length,1);
});
await test('the upper emperor keeps the fixed Muromachi start without choosing an ordinary house or castle',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();b.c.SengokuBridge.setRoleAccess({isSecondaryOperator:true});
  assert.equal(b.query('#new-start-castle'),null);assert.match(b.nodes.get('modal-content').innerHTML,/上皇専用本拠 · 室町殿固定/);
  await b.click('start-new');assert.equal(b.c.SengokuBridge.hasStarted(),true);assert.equal(b.c.SengokuBridge.getSave().state.home,'muromachi_dono');assert.equal(b.c.SengokuBridge.getRoleAccess().isSecondaryOperator,true);
});
await test('the dedicated Sento choice keeps the personal house and offers no ordinary castle selector',async()=>{
  const b=browser();b.c.SengokuBridge.openStartSelection();b.c.SengokuBridge.setRoleAccess({isSento:true});
  const html=b.nodes.get('modal-content').innerHTML;assert.match(html,/仙洞御所固定/);assert.match(html,/現在の家名を引き継ぎます/);assert.equal(b.query('#new-start-castle'),null);
  await b.click('start-new');assert.equal(b.c.SengokuBridge.getState().home,'sento_gosho');assert.equal(b.c.SengokuBridge.getRoleAccess().isSento,true);
});
await test('the move selector excludes fixed homes, and reviewing or cancelling keeps the complete campaign',async()=>{
  const b = browser(seasonedCampaign().exportSave(), {withResidency:true}), original = b.stored.get(SAVE);
  assert(b.nodes.get('main').innerHTML.includes('data-action="relocate-open"'));
  await b.click('relocate-open');
  const selector = b.nodes.get('modal-content').innerHTML;
  assert.match(selector, /<option value="himeji"/);
  for(const id of ['kiyosu', 'kagoshima', 'sento_gosho', ...SENGOKU_DATA.majorCityIds]) assert(!selector.includes(`<option value="${id}"`));
  assert.equal([...selector.matchAll(/<option value="[^"]+"/g)].length, 122);
  await b.click('close');
  await reviewMove(b, 'himeji');
  const confirmation = b.nodes.get('modal-content').innerHTML;
  for(const text of ['清洲城','姫路城','武将','研究','施設','戦役']) assert(confirmation.includes(text), text);
  assert.equal(b.stored.get(SAVE), original);
  await b.click('relocate-back');
  assert.equal(b.query('#relocate-castle-select').value, 'himeji');
  await b.click('close');
  assert.equal(b.stored.get(SAVE), original);
  assert.deepEqual(plain(b.c.SengokuBridge.getState()), JSON.parse(original).state);
});
await test('the town and profile offer relocation only to established ordinary players', async()=>{
  const checkUnavailable = async b=>{
    assert(!b.c.SengokuBridge.canShowRelocation());
    assert(!b.c.SengokuResidency.compact().includes('data-action="relocate-open"'));
    assert(!b.nodes.get('main').innerHTML.includes('data-action="relocate-open"'));
    await b.click('relocate-open');
    assert.equal(b.query('#relocate-castle-select'), null);
  };
  await checkUnavailable(browser(undefined, {withResidency:true}));
  for(const role of [{isAdmin:true},{isStaff:true},{isDeputy:true},{isSento:true}]) {
    const b = browser(seasonedCampaign().exportSave(), {withResidency:true});
    assert(b.c.SengokuResidency.compact().includes('data-action="relocate-open"'));
    b.c.SengokuBridge.setRoleAccess(role);
    await checkUnavailable(b);
  }
});

await test('confirmed local moves and reload keep trained officers and depleted assets on every return',async()=>{
  const game = seasonedCampaign(), original = plain(game.state);
  const baseline = new SengokuEngine({clan:original.clan, difficulty:original.difficulty, startCastle:'himeji', officers:roster}).state;
  const campaignIds = new Set([original.walking.campaignId]);
  let b = browser(game.exportSave(), {withResidency:true});
  for(const destination of ['himeji','inuyama','kiyosu']) {
    await reviewMove(b, destination);
    await b.click('relocate-confirm');
    assert.equal(b.query('#modal').open, false);
    const stored = JSON.parse(b.stored.get(SAVE)).state;
    assert.equal(stored.home, destination);
    assert.deepEqual(stored, plain(b.c.SengokuBridge.getState()));
    assert.equal(stored.clan, original.clan);
    assert.equal(stored.difficulty, original.difficulty);
    for(const key of ['officers','officerVariants','army']) assert.deepEqual(stored[key], original[key]);
    for(const key of ['officers','presets']) assert.deepEqual(stored.progress[key], original.progress[key]);
    assert.deepEqual(stored.governors, {});
    assert.deepEqual(stored.buildings, baseline.buildings);
    assert.deepEqual(stored.tech, baseline.tech);
    assert.deepEqual(Object.keys(stored.castles).filter(id=>stored.castles[id].owner===stored.clan), [destination]);
    assert.equal(stored.resources.gold, baseline.resources.gold);
    assert.equal(stored.resources.rice, original.resources.rice);
    assert.equal(stored.troops, original.troops);
    assert.equal(stored.magatama, original.magatama);
    assert(!campaignIds.has(stored.walking.campaignId));
    campaignIds.add(stored.walking.campaignId);
    b = browser(b.stored.get(SAVE), {withResidency:true});
    assert.deepEqual(plain(b.c.SengokuBridge.getState()), stored);
  }
});

await test('a failed local relocation write cannot retire or replace the playable campaign',async()=>{
  const b = browser(seasonedCampaign().exportSave(), {withResidency:true}), original = b.stored.get(SAVE);
  await reviewMove(b, 'himeji');
  b.failNextSave();
  await b.click('relocate-confirm');
  assert.equal(b.stored.get(SAVE), original);
  assert.deepEqual(plain(b.c.SengokuBridge.getState()), JSON.parse(original).state);
  assert(b.query('#modal').open);
});
await test('an older local tab cannot undo a completed move when it autosaves or confirms its own move',async()=>{
  const prior = seasonedCampaign().exportSave();
  const moving = browser(prior, {withResidency:true});
  const stale = browser(prior, {withResidency:true});
  await reviewMove(stale, 'inuyama');
  await reviewMove(moving, 'himeji');
  await moving.click('relocate-confirm');
  const latest = moving.stored.get(SAVE);
  assert.equal(JSON.parse(latest).state.home, 'himeji');
  stale.stored.set(SAVE, latest);
  stale.c.document.hidden = true;
  await stale.event('visibilitychange', stale.c.document);
  assert.equal(JSON.parse(stale.stored.get(SAVE)).state.home, 'himeji');
  await stale.click('relocate-confirm');
  assert.equal(stale.stored.get(SAVE), latest);
});
console.log(`${count} castle selection, relocation and durable-start checks passed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
