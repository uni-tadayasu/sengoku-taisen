'use strict';
// Real navigation, town template, artwork, troop form, click handler and engine.
// All saves and identities are local fixtures; no network is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:data}=require('../engine.js');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const rosterScope={window:{}};vm.createContext(rosterScope);vm.runInContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),rosterScope);
const roster=JSON.parse(JSON.stringify(rosterScope.window.SENGOKU_OFFICERS));
function declaration(name,kind='function'){
 const start=kind==='function'?source.search(new RegExp('^  (?:async )?function '+name+'\\(','m')):source.indexOf('  const '+name);assert(start>=0,name);
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
  const text=source.slice(start,end);if(!/[};]$/.test(text.trimEnd()))continue;
  try{new vm.Script(text);return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 assert.fail('Unclosed declaration '+name);
}
const declarations=[...source.matchAll(/^  (?:async )?function (\w+)\(/gm)].map(match=>declaration(match[1]));
const code=['$','esc','num','paths','resNames','resIcons','categoryNames','townSections','mutationActions'].map(name=>declaration(name,'const')).concat(declarations).join('\n');
function fixture(options={}){
 const {doc,host}=setup();host.id='main';doc.documentElement={classList:{contains:()=>false}};doc.getElementById=id=>doc.querySelector('#'+id);
 const modal=doc.createElement('dialog');modal.id='modal';modal.innerHTML='<div id="modal-content"></div>';doc.body.appendChild(modal);
 const handlers=new Map();doc.addEventListener=(type,listener)=>handlers.set(type,listener);
 let owner='u_retained_residence',phase='day',writable=true;
 const c={game:new E({officers:roster,seed:771,isDeputy:true,isSento:true,...options}),SengokuEngine:E,SENGOKU_DATA:data,data,roster,document:doc,
  settings:{tips:false},syncAccess:{linked:false,ready:true,writable:true,rolePending:false,banned:false},startPending:false,saveEnabled:true,saveWarning:'',branchBookingPending:false,staffBaseReady:false,staffBaseId:'kyoto_gosho',currentView:'town',townSection:'town-overview',roleEpoch:1,interactionEpoch:0,activeModal:'',activeModalContext:null,worldCatchingUp:false,worldSettlementPending:false,fieldActionPending:false,walkingActionPending:false,strategyActionPending:false,evaluationOwnerId:'',courtNobles:null,
  selectedCastle:'',mapRegion:'all',facilityQuery:'',facilityCategory:'all',facilityState:'all',facilitySort:'default',facilityLayout:'cards',facilityPage:1,history:{state:null,replaceState(_state,_title,hash){c.hash=hash;}},console,Date,JSON,Math,Number,String,Set,Map,performance,
  SengokuSocial:{getUser:()=>({id:owner,name:'試験領主'})},SengokuMusic:{daypart:()=>phase},SengokuPremiumRuntime:{getAppearance:()=>({town:'sakura-town',ownedProducts:['sakura-town']})},scrollTo(){},SengokuStableDOM:require('../stable-dom.js')};
 c.window=c;c.state=()=>c.game.state;vm.createContext(c);vm.runInContext(code,c);
 for(const file of ['premium-catalog.js','artwork.js','branches.js','management-model.js'])vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),c);
 const writes=[],notes=[];
 Object.assign(c,{syncMusic(){},closeModal(){modal.open=false;c.activeModal='';c.activeModalContext=null;},refreshLiveControls(){},refreshActiveModal(){},renderHeader(){},preserveInteraction:(_node,draw)=>draw(),playNote(){},toast:message=>notes.push(message),canMutate:()=>writable,requireWritable:()=>writable,syncMessage:()=>writable?'':'この端末は閲覧中です。',save(){writes.push(c.game.exportSave());return true;},
  modal(title,_subtitle,html,_footer,kind,context){c.modalTitle=title;c.modalSubtitle=_subtitle;modal.open=true;c.activeModal=kind;c.activeModalContext=context;doc.querySelector('#modal-content').innerHTML=html+_footer;},
  heading(title,_label,subtitle,id){const upgrade=id?c.homeCastleUpgrade(id):null;return '<header class="page-heading"><h1>'+title+'</h1><p>'+subtitle+'</p>'+(upgrade?upgrade.action+upgrade.detail:'')+'</header>';},
  governorAssignmentEntry:()=>'',premiumLord:()=>'',walkingEntry:()=>'',staffBaseNotice:()=>'',officerCrest:()=>'',clanCrest:()=>'',logItems:()=>'',castleReleaseAction:()=>'',
  render(){host.innerHTML=c.currentView==='facilities'?c.renderFacilities():c.renderTown();}});
 const start=source.indexOf("  document.addEventListener('click',async event=>"),end=source.indexOf("  document.addEventListener('input'",start);vm.runInContext(source.slice(start,end),c);
 for(const key of Object.keys(c.game.state.resources))c.game.state.resources[key]=1000000;c.game._cpuTurn=()=>[];
 const click=async(action,id,root=host)=>{const node=root.querySelectorAll('[data-action]').find(n=>n.dataset.action===action&&(id===undefined||n.dataset.id===id));assert(node,'Missing '+action+' '+id);await handlers.get('click')({target:node});};
 return{c,doc,host,modal,writes,notes,click,clickNode:node=>handlers.get('click')({target:node}),game:()=>c.game,setOwner:value=>{owner=value;},setPhase:value=>{phase=value;},setWritable:value=>{writable=value;},draw:()=>c.render()};
}
const stateJson=game=>JSON.stringify(game.state),tests=[],test=(name,run)=>tests.push([name,run]);
test('Sento town opens the existing dispatch view without changing the campaign',async()=>{
 const f=fixture(),before=stateJson(f.game());f.draw();const entry=f.host.querySelector('[data-stable-key="sento-covert-entry"]'),button=entry?.querySelector('[data-view="covert"]');assert(entry);assert(button);assert.match(button.textContent,/公家を派遣する/);
 const views=[];f.c.go=view=>views.push(view);await f.clickNode(button);assert.deepEqual(views,['covert']);
 assert.equal(stateJson(f.game()),before);assert.equal(f.writes.length,0);
 const ordinary=fixture({isSento:false,isDeputy:false});assert.doesNotMatch(ordinary.c.townCourtShortcut(),/sento-covert-entry/);
});
test('both residence buttons display the real castle town and return without changing the campaign',async()=>{
 const f=fixture(),g=f.game(),before=stateJson(g);f.draw();assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'sento_gosho');
 await f.click('visit-retained-residence','kagoshima');assert.equal(f.c.currentView,'town');assert.equal(f.c.hash,'#town');assert.equal(f.modal.open,false);assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'kagoshima');assert.match(f.host.querySelector('.town-scene-image').getAttribute('src'),/kagoshima-town/);assert.match(f.host.querySelector('[data-town-caption-title]').textContent,/鹿児島城/);assert(f.host.querySelector('[data-branch-troop-panel="kagoshima"]'));assert.equal(f.writes.length,0);assert.equal(stateJson(g),before);
 await f.click('visit-retained-residence','sento_gosho');assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'sento_gosho');assert.equal(g.state.home,'sento_gosho');assert.equal(g.isSento,true);assert.equal(g.isDeputy,true);assert.equal(stateJson(g),before);
});
test('the Kagoshima castle details link opens Kagoshima town instead of redirecting to Sento',async()=>{
 const f=fixture(),before=stateJson(f.game());f.c.castleUpgradeModal('kagoshima');const content=f.doc.querySelector('#modal-content');assert(content.querySelector('[data-action="visit-retained-residence"][data-id="kagoshima"]'));
 await f.click('visit-retained-residence','kagoshima',content);assert.equal(f.c.currentView,'town');assert.equal(f.modal.open,false);assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'kagoshima');assert.equal(stateJson(f.game()),before);assert.equal(f.writes.length,0);
});
test('Kagoshima town queues only the targeted castle upgrade and retains both residences',async()=>{
 const f=fixture(),g=f.game();f.c.visitRetainedResidence('kagoshima');const before=JSON.stringify(g.state.sentoDevelopment),sento=JSON.stringify(g.state.castles.sento_gosho),level=g.castle('kagoshima').level;
 const control=f.host.querySelector('#home-castle-level-up');assert.equal(control.dataset.id,'kagoshima');await f.click('upgrade-castle','kagoshima');assert.equal(f.writes.length,1);assert.equal(g.state.jobs.filter(j=>j.kind==='castle'&&j.id==='kagoshima').length,1);assert.equal(JSON.stringify(g.state.sentoDevelopment),before);assert.equal(JSON.stringify(g.state.castles.sento_gosho),sento);assert.equal(g.state.home,'sento_gosho');assert(g.isSento&&g.isDeputy);assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'kagoshima');
 const seconds=g.state.jobs.find(j=>j.id==='kagoshima').totalSeconds;for(let t=0;t<seconds;t+=5)g.tick(Math.min(5,seconds-t));f.draw();assert.equal(g.castle('kagoshima').level,level+1);assert.equal(f.host.querySelector('#home-castle-level-up').dataset.id,'kagoshima');assert.equal(g.state.home,'sento_gosho');
});
test('the real troop form starts at Kagoshima and transfers only the reviewed endpoints',async()=>{
 const f=fixture();f.c.visitRetainedResidence('kagoshima');let g=f.game();const beforeKago=g.castle('kagoshima').troops,beforeSento=g.castle('sento_gosho').troops,development=JSON.stringify(g.state.sentoDevelopment);
 const form=f.host.querySelector('[data-branch-troop-form]');assert.equal(form.dataset.branchTroopParent,'kagoshima');assert.equal(form.querySelector('[data-branch-troop-field="to"]').value,'castle:kagoshima');
 form.querySelector('[data-branch-troop-field="from"]').value='castle:kagoshima';form.querySelector('[data-branch-troop-field="to"]').value='castle:sento_gosho';form.querySelector('[data-branch-troop-field="troops"]').value='100';await f.c.submitBranchTroops(form);g=f.game();
 assert.equal(f.writes.length,1);assert.equal(g.castle('kagoshima').troops,beforeKago-100);assert.equal(g.castle('sento_gosho').troops,beforeSento+100);assert.equal(g.state.home,'sento_gosho');assert(g.isSento&&g.isDeputy);assert.equal(JSON.stringify(g.state.sentoDevelopment),development);assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'kagoshima');
});
test('Kagoshima presents its complete domestic interface and independent facility levels',async()=>{
 const f=fixture(),g=f.game();g.state.buildings.keep=9;f.c.visitRetainedResidence('kagoshima');
 assert(f.host.querySelector('.retained-domestic-panel'));assert.match(f.host.querySelector('.retained-domestic-panel').textContent,/64施設/);
 const keep=f.host.querySelector('[data-action="building"][data-id="keep"]');assert.equal(keep.dataset.domesticBase,'kagoshima');
 await f.clickNode(keep);assert.match(f.c.modalTitle,/Lv.9 \/ 32/);assert.match(f.c.modalSubtitle,/鹿児島城/);assert.equal(f.c.activeModalContext.domesticBaseId,'kagoshima');
 const before=JSON.parse(g.exportSave()),cost=g.costs('keep');await f.click('upgrade','keep',f.modal);
 assert.equal(g.state.jobs.find(j=>j.kind==='building'&&j.id==='keep').targetLevel,10);assert.deepEqual(g.state.sentoDevelopment,before.state.sentoDevelopment);assert.equal(g.state.command,before.state.command-1);assert.equal(f.writes.length,1);
 for(const key of data.resources)assert.equal(g.state.resources[key],before.state.resources[key]-(cost[key]||0));
 f.c.go('facilities');assert.equal(g.domesticBaseId(),'kagoshima');assert.match(f.host.textContent,/鹿児島城の普請帳/);assert.match(f.host.textContent,/64種類/);assert.doesNotMatch(f.host.textContent,/仙洞御所の普請帳/);
 f.c.visitRetainedResidence('sento_gosho');assert.equal(g.domesticBaseId(),'sento_gosho');await f.click('building','keep');assert.match(f.c.modalTitle,/Lv.200 \/ 200/);assert.match(f.c.modalSubtitle,/仙洞御所/);
});
test('a retained facility order charges once while the same-named maximum Sento facility stays unchanged',async()=>{
 const f=fixture(),g=f.game(),before=JSON.parse(g.exportSave());f.c.visitRetainedResidence('kagoshima');await f.click('building','farm');const cost=g.costs('farm');await f.click('upgrade','farm',f.modal);
 f.c.visitRetainedResidence('sento_gosho');await f.click('building','farm');assert.equal(g.costs('farm'),null);assert.equal(f.modal.querySelector('[data-action="upgrade"]'),null);assert.equal(f.c.upgradeDurableBuilding('farm','sento_gosho').ok,false);
 assert.equal(g.state.jobs.filter(j=>j.kind==='building'&&j.id==='farm').length,1);assert.deepEqual(g.state.sentoDevelopment,before.state.sentoDevelopment);assert.equal(f.writes.length,1);
 for(const key of data.resources)assert.equal(g.state.resources[key],before.state.resources[key]-(cost[key]||0));
 assert.equal(g.state.home,'sento_gosho');assert.equal(g.state.command,before.state.command-1);
});
test('a stale facility button cannot mutate a different residence or a different player',async()=>{
 for(const change of ['residence','owner','role']){
  const f=fixture();f.c.visitRetainedResidence('kagoshima');await f.click('building','farm');const old=f.modal.querySelector('[data-action="upgrade"]'),before=stateJson(f.game());assert.equal(old.dataset.domesticBase,'kagoshima');
  if(change==='residence')f.c.visitRetainedResidence('sento_gosho');else if(change==='owner')f.setOwner('u_changed');else f.c.roleEpoch++;
  await f.clickNode(old);assert.equal(stateJson(f.game()),before);assert.equal(f.writes.length,0);assert.match(f.notes.at(-1),/拠点が変わりました/);
 }
});
test('failed local persistence restores the Kagoshima order, resource payment and command',()=>{
 const f=fixture();f.c.visitRetainedResidence('kagoshima');const before=stateJson(f.game());f.c.save=()=>false;
 const result=f.c.upgradeDurableBuilding('farm','kagoshima');assert.equal(result.ok,false);assert.equal(stateJson(f.game()),before);assert.equal(f.game().domesticBaseId(),'kagoshima');
});
test('Kagoshima governor auto-placement sends the selected residence and applies only its catalog',async()=>{
 const f=fixture(),g=f.game();g.state.buildings.keep=32;g.state.buildings.gold_mine=1;f.c.visitRetainedResidence('kagoshima');
 let payload;const request=f.c.requestBranches;f.c.requestBranches=async(route,options)=>{payload=options.data;return request(route,options);};let result;f.c.governorAssignmentResult=value=>{result=value;};
 await f.c.autoAssignGovernors();assert.equal(payload.domesticBaseId,'kagoshima');assert(result?.ok);assert(result.assignments.some(a=>a.buildingId==='gold_mine'));assert.equal(f.game().domesticBaseId(),'kagoshima');assert.equal(f.game().state.home,'sento_gosho');assert.equal(f.writes.length,1);
});
test('display context survives same-account synchronization and resets for an owner, campaign or privilege change',()=>{
 for(const change of ['none','owner','campaign','privilege']){
  const f=fixture();f.c.visitRetainedResidence('kagoshima');const old=f.game();f.c.game=E.fromSave(old.exportSave(),roster,{isSento:true,isDeputy:true});if(change==='owner')f.setOwner('u_other');if(change==='campaign')f.c.game.state.walking.campaignId='new-campaign';if(change==='privilege')f.c.roleEpoch++;f.draw();assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,change==='none'?'kagoshima':'sento_gosho');assert.equal(f.writes.length,0);
 }
});
test('daylight and appearance refresh keep the selected Kagoshima scene even while canonical home is Sento',()=>{
 const f=fixture();f.c.visitRetainedResidence('kagoshima');const image=f.host.querySelector('.town-scene-image'),before=stateJson(f.game());f.setPhase('night');f.c.refreshTownArt(true);assert.equal(f.host.querySelector('.town-scene-image'),image);assert.match(image.getAttribute('src'),/kagoshima-town-night/);assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'kagoshima');assert.match(f.host.querySelector('[data-town-caption-title]').textContent,/鹿児島城/);assert.equal(stateJson(f.game()),before);
});
test('pending, revoked, unowned and unrelated residence navigation never grants access or writes progress',()=>{
 for(const options of [{isDeputy:false},{isSento:false},{isAdmin:true},{isDeputy:false,isSento:false}]){const f=fixture(options);assert.equal(f.c.retainedResidenceMarkup('sento_gosho'),'');assert.equal(f.c.visitRetainedResidence('kagoshima'),false);assert.equal(f.writes.length,0);}
 for(const mode of ['pending','banned','unowned','unstarted']){const f=fixture();f.c.visitRetainedResidence('kagoshima');if(mode==='pending')f.c.syncAccess.rolePending=true;else if(mode==='banned')f.c.syncAccess.banned=true;else if(mode==='unowned')f.game().state.castles.kagoshima.owner='other';else f.c.startPending=true;assert.equal(f.c.retainedResidenceMarkup('kagoshima'),'');assert.equal(f.c.visitRetainedResidence('kagoshima'),false);f.draw();assert.equal(f.host.querySelector('.town-scene').dataset.townCastle,'sento_gosho');assert.equal(f.writes.length,0);}
 const f=fixture();assert.equal(f.c.visitRetainedResidence('edo'),false);assert.equal(f.c.retainedResidenceMarkup('edo'),'');assert.equal(f.writes.length,0);
});
module.exports={fixture};
if(require.main===module)(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' retained residence town/navigation scenarios passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
