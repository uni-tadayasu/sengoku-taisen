'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js'),hints=require('../hints.js'),{createUI}=require('../hints-ui.js'),{setup}=require('./helpers/dom-model.cjs');
const rosterScope={window:{}};vm.createContext(rosterScope);vm.runInContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),rosterScope);
const roster=JSON.parse(JSON.stringify(rosterScope.window.SENGOKU_OFFICERS)),source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const make=options=>new E({officers:roster,seed:17,...options});
function developed(game=make()){
 const s=game.state;s.officers=[...new Set([...s.officers,...roster.map(o=>o.id)])].slice(0,64);s.officerVariants=s.officers.flatMap(id=>D.ranks.filter(rank=>game.canOwnOfficerVariant(id,rank)).map(rank=>id+':'+rank));s.army=s.officers.slice(0,3);s.governors={};s.officerHealth.values=Object.fromEntries(s.officers.map(id=>[id,100]));
 D.buildings.forEach((building,index)=>{s.buildings[building.id]=32;if(s.officers[index+3])s.governors[building.id]=s.officers[index+3];});return game;
}
function appFunction(name){const start=source.indexOf('  function '+name+'('),next=source.indexOf('\n  function ',start+1);assert(start>=0&&next>start,name);return source.slice(start,next);}
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}

test('batched recruitment matches individual quotes across roles and fresh state changes',()=>{
 const ids=roster.map(o=>o.id).concat('missing-officer');
 for(const options of [{},{isAdmin:true},{isStaff:true}]){
  const game=developed(make(options)),same=()=>{const before=JSON.stringify(game.state);assert.deepEqual(game.canRecruitOfficers(ids),ids.map(id=>game.canRecruitOfficer(id)));assert.equal(JSON.stringify(game.state),before);};
  same();game.state.resources.gold=0;same();game.state.resources.gold=100000;game.state.command=0;same();game.state.command=3;game.state.buildings.keep=1;same();game.state.buildings.keep=32;game.state.gameOver=true;same();game.state.gameOver=false;
  game.state.governors={};same();game.state.clan=roster.at(-1).clan;same();
  game.setRoleAccess({isAdmin:false,isStaff:false});same();
 }
});
test('each quote batch computes facility modifiers once and never authorizes a later action',()=>{
 const game=developed(),ids=game.searchOfficers().map(o=>o.id);let keep=0,diplomacy=0;
 const governor=game._governorBonus.bind(game),facility=game._facilityEffect.bind(game);
 game._governorBonus=id=>{if(id==='keep')keep++;return governor(id);};game._facilityEffect=category=>{if(category==='diplomacy')diplomacy++;return facility(category);};
 const quotes=game.canRecruitOfficers(ids);assert.equal(keep,1);assert.equal(diplomacy,1);
 const index=quotes.findIndex(quote=>quote.ok);assert(index>=0);game.state.resources.gold=0;
 assert.equal(game.recruitOfficer(ids[index]).ok,false);assert(!game.state.officers.includes(ids[index]));
 assert.equal(game.canRecruitOfficers([ids[index]])[0].ok,false);assert.equal(keep,3);assert.equal(diplomacy,3);
});
test('hints keep the same recommendations while using current batched recruitment rules',()=>{
 const game=developed();let batches=0;const batch=game.canRecruitOfficers.bind(game);game.canRecruitOfficers=ids=>{batches++;return batch(ids);};
 const context={started:true,writable:true,clockReady:true,saveEnabled:true},first=hints.build(game,context);assert.equal(batches,1);
 game.canRecruitOfficers=undefined;assert.deepEqual(hints.build(game,context),first);
 game.canRecruitOfficers=batch;game.state.resources.gold=0;const changed=hints.build(game,context);game.canRecruitOfficers=undefined;assert.deepEqual(hints.build(game,context),changed);
});
test('facility descriptions do not recalculate the unrelated whole-domain economy',()=>{
 const game=developed();game.income=()=>assert.fail('A facility description must not compute domain income');
 for(const building of D.buildings)assert.equal(typeof game.buildingSummary(building.id),'string');
 assert.match(game.buildingSummary('farm'),/^兵糧 \+/);assert.match(game.buildingSummary('barracks'),/^兵数上限 /);
});

function uiFixture(){
 const {doc,host}=setup();host.id='main';let now=5000,calls=0,lastStatus='';
 const markup='<section data-hint-entry><strong data-hint-title></strong><p data-hint-reason></p></section><button data-action="train">訓練</button>';
 const scope={game:make(),document:doc,window:{},currentView:'town',startPending:false,saveEnabled:true,saveWarning:'',activeModal:'',evaluationOwnerId:'lord-one',lastRealtime:0,saveCounter:0,courtManagementRequested:false,
  syncAccess:{linked:true,ready:true,writable:true,banned:false,rolePending:false,reason:'writer',message:''},mutationActions:new Set(['train']),courtController:null,fieldController:null,roamingController:null,covertController:null,
  $:selector=>doc.querySelector(selector),num:String,performance:{now:()=>now},Date,Promise,
  state:()=>scope.game.state,canMutate:()=>scope.syncAccess.ready&&scope.syncAccess.writable&&!scope.syncAccess.banned&&!scope.syncAccess.rolePending,hasResources:cost=>D.resources.every(key=>scope.game.state.resources[key]>=(cost?.[key]||0)),
  refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshEvaluationUI(){},renderHeader(){},nav(){},refreshJobTimers(){},syncWorldMap(){},destroyWorldMap(){},queueWorldProgress(){},
  replaceMainContents:html=>{host.innerHTML=html;},patchHTML:(node,html)=>{node.innerHTML=html;},fieldOptions:()=>({})
 };
 for(const name of ['Town','Facilities','Map','Field','Roaming','Covert','Court','Officers','Army','Research','Council','Crests','StartSelection'])scope['render'+name]=()=>markup;
 const ui=createUI({document:doc,now:()=>now,viewport(){},bridge:()=>({getHints(){calls++;lastStatus=scope.canMutate()?'ready':'blocked';return{scope:'lord-one',status:lastStatus,title:lastStatus,summary:lastStatus,items:[]};}})});
 scope.window={SengokuHintsUI:ui,SengokuSocial:{getUser:()=>({id:'lord-one'})},SengokuBridge:{primeProgress(){}},SengokuDesktopFit:{refresh(){}},SengokuStrategy:{refreshAccess(){}}};
 scope.syncDomesticResidence=()=>scope.game.domesticBaseId?.()||scope.game.state.home;vm.createContext(scope);vm.runInContext(['render','refreshLiveControls','setSyncAccess'].map(appFunction).join('\n'),scope);
 return{scope,doc,host,markup,calls:()=>calls,status:()=>lastStatus,advance:()=>{now+=2100;}};
}
test('a screen render evaluates fresh hints once, including after the throttle interval',()=>{
 const f=uiFixture();f.scope.render();assert.equal(f.calls(),1);f.advance();f.scope.render();assert.equal(f.calls(),2);assert.equal(f.doc.querySelector('[data-hint-title]').textContent,'ready');
});
test('one full-screen paint shares header, content and control projections, then reads fresh state',()=>{
 const f=uiFixture(),c=f.scope,game=c.game,roster=game.roster,values=[];let reads=0;
 Object.defineProperty(game,'roster',{get(){reads++;return roster;}});
 const read=()=>{const income=game.income();values.push(income.gross.gold);return income;};
 c.renderHeader=()=>game.withReadSnapshot(read);
 c.renderTown=()=>{read();return f.markup;};
 const controls=c.refreshLiveControls;c.refreshLiveControls=options=>game.withReadSnapshot(()=>{read();return controls(options);});
 const before=JSON.stringify(game.state);
 c.render();assert.equal(reads,1,'the rank projection is shared across all three paint regions');
 assert.equal(new Set(values).size,1);assert.equal(JSON.stringify(game.state),before,'painting must not change a campaign');
 const first=values[0];values.length=0;game.state.buildings.market++;c.render();
 assert.equal(reads,2,'a subsequent paint creates a new read set');assert.equal(new Set(values).size,1);assert(values[0]>first,'in-place changes are reflected on the next paint');
 values.length=0;game.income();assert.equal(reads,3,'an action outside the paint cannot reuse its projections');
});
test('independent control refreshes still update hints and respect their normal throttle',()=>{
 const f=uiFixture();f.scope.render();f.scope.refreshLiveControls();assert.equal(f.calls(),1);f.advance();f.scope.refreshLiveControls();assert.equal(f.calls(),2);
});
test('an access transition immediately updates hints once and keeps action guards current',()=>{
 const f=uiFixture();f.scope.render();f.scope.setSyncAccess({writable:false,reason:'follower'});assert.equal(f.calls(),2);assert.equal(f.status(),'blocked');assert.equal(f.doc.querySelector('[data-action="train"]').disabled,true);
 f.scope.setSyncAccess({writable:true,reason:'writer'});assert.equal(f.calls(),3);assert.equal(f.status(),'ready');assert.equal(f.doc.querySelector('[data-action="train"]').disabled,false);
 f.advance();f.scope.setSyncAccess({banned:true,writable:false,reason:'banned',message:'利用停止中です。'});assert.equal(f.calls(),4);assert.equal(f.status(),'blocked');
});
test('controller and initial-selection render branches do not double-evaluate hints',()=>{
 for(const [view,hostId,controller]of [['field','shared-field','fieldController'],['roaming','roaming-field','roamingController'],['covert','covert-field','covertController']]){
  const f=uiFixture();f.host.innerHTML=f.markup+'<div id="'+hostId+'"></div>';f.scope.currentView=view;f.scope[controller]={update(){},refresh(){}};f.scope.render();assert.equal(f.calls(),1,view);
 }
 const f=uiFixture();f.scope.startPending=true;f.scope.render();assert.equal(f.calls(),1,'initial selection');
});
test('an authoritative effect change uses the real preserved render and updates its header once',()=>{
 const f=uiFixture(),c=f.scope,stable=require('../stable-dom.js');let headers=0,modals=0,queued=0;
 c.window.SengokuStableDOM=stable;c.window.scrollX=c.window.scrollY=0;c.window.scrollTo=point=>{c.window.scrollX=point.left;c.window.scrollY=point.top;};
 c.interactionEpoch=0;c.interactionRestores=new WeakMap();f.doc.getElementById=id=>f.doc.querySelector('#'+id);
 c.renderHeader=()=>headers++;c.refreshActiveModal=()=>modals++;c.queueWorldProgress=()=>queued++;
 c.renderTown=()=>f.markup+'<input id="rule-draft" value=""><img src="town.webp" alt="城下町">';
 c.replaceMainContents=html=>stable.patch(f.host,html,{key:'town'});
 vm.runInContext(['interactionLocator','locateInteraction','preserveInteraction','trustedCourtEstateProjection','applyCourtEstateProjection'].map(appFunction).join('\n'),c);
 c.game.applyWorldClock({id:'render-work-clock',elapsedMs:0,running:true,speed:1,revision:1});
 c.game.applyWorldClock({id:'render-work-clock',elapsedMs:60000,running:true,speed:1,revision:1});
 c.render();headers=0;
 const input=f.doc.querySelector('#rule-draft'),image=f.doc.querySelector('img');input.value='途中の入力';input.focus();input.setSelectionRange(1,3);f.host.scrollTop=125;
 const campaignId=c.game.state.walking.campaignId,zero={production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,recruitCostPercent:0},active={production:{gold:-10,rice:30,wood:0,stone:0},constructionCostPercent:-20,recruitCostPercent:-15};
 const projection=revision=>({version:1,campaignId,revision:0,proof:'render-rules-'+revision,asOfElapsedMs:120000,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},worldRules:{version:1,revision,points:[{revision:0,effectiveElapsedMs:0,planId:'neutral',effects:zero},{revision,effectiveElapsedMs:30000,planId:'fixture_rule',effects:active}]}});
 const metadata=revision=>({source:'cloud',playerId:'lord-one',courtEstateCampaignId:campaignId,courtEstateProjection:projection(revision)});
 const first=c.applyCourtEstateProjection(metadata(1));assert(first.ok&&first.changed);assert.equal(headers,1);assert.equal(modals,1);assert.equal(queued,1);
 assert.strictEqual(f.doc.querySelector('#rule-draft'),input);assert.strictEqual(f.doc.activeElement,input);assert.equal(input.value,'途中の入力');assert.equal(input.selectionStart,1);assert.equal(input.selectionEnd,3);assert.equal(f.host.scrollTop,125);assert.strictEqual(f.doc.querySelector('img'),image);
 const repeated=c.applyCourtEstateProjection(metadata(1));assert(repeated.ok);assert.equal(headers,1);assert.equal(modals,1);
 const newer=c.applyCourtEstateProjection(metadata(2));assert(newer.ok&&newer.changed);assert.equal(headers,1,'a new proof with unchanged effects keeps the mounted view');assert.equal(modals,1);assert.equal(queued,2);
 assert.equal(c.applyCourtEstateProjection({...metadata(3),source:'import'}).ignored,true);assert.equal(headers,1);
});
console.log(checks+' render-work checks passed.');
