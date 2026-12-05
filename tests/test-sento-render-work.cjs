'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:Engine,SENGOKU_DATA:data}=require('../engine.js');
const {setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
const rosterScope={window:{}};vm.createContext(rosterScope);vm.runInContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),rosterScope);
const officers=JSON.parse(JSON.stringify(rosterScope.window.SENGOKU_OFFICERS));
function declaration(name){
 const start=source.indexOf('  function '+name+'(');assert(start>=0,name);
 // A first-line early return or nested callback can also end with a brace.
 // Compile candidates to identify the complete declaration without executing it.
 for(let end=source.indexOf('\n',start);end>=0;end=source.indexOf('\n',end+1)){
  const text=source.slice(start,end);if(!text.trimEnd().endsWith('}'))continue;
  try{new vm.Script(text);return text;}catch(error){if(!(error instanceof SyntaxError))throw error;}
 }
 assert.fail('Unclosed function '+name);
}
function constant(name){
 const start=source.indexOf('  const '+name),first=source.indexOf('\n',start);assert(start>=0,name);
 if(source.slice(start,first).endsWith(';'))return source.slice(start,first);
 const end=source.indexOf('\n  };',start);assert(end>start,name);return source.slice(start,end+5);
}
// Load the production declarations without app startup, listeners or network
// modules. Town rendering and every helper it calls remain the shipped code.
const declarations=[...source.matchAll(/^  function (\w+)\(/gm)].map(match=>declaration(match[1]));
const code=['$','esc','num','paths','resNames','resIcons','categoryNames','townSections'].map(constant).concat(declarations).join('\n');
function fixture(roles={isSento:true,isDeputy:true}){
 const game=new Engine({officers,seed:130,...roles}),{doc,host}=setup();host.id='main';
 const dialog=doc.createElement('dialog');dialog.id='modal';dialog.innerHTML='<div id="modal-content"></div><div id="modal-footer"></div>';doc.body.appendChild(dialog);
 doc.getElementById=id=>doc.querySelector('#'+id);
 for(const key of Object.keys(game.state.resources))game.state.resources[key]=1000000;
 game.state.command=10;game._cpuTurn=()=>[];
 const window={SengokuManagement:require('../management-model.js'),SengokuStableDOM:require('../stable-dom.js'),scrollX:0,scrollY:0,scrollTo(point){this.scrollX=point.left;this.scrollY=point.top;}};
 const c={game,data,state:()=>game.state,roster:officers,window,document:doc,settings:{townFacilitiesExpanded:true,townLegendExpanded:true,tips:true},syncAccess:{linked:false,ready:true,writable:true,rolePending:false,banned:false},startPending:false,saveEnabled:true,saveWarning:'',branchBookingPending:false,staffBaseReady:false,staffBaseId:data.staffBaseId||'kyoto_gosho',currentView:'town',townSection:'town-facilities-section',facilityQuery:'',facilityCategory:'all',facilityState:'all',facilitySort:'default',facilityLayout:'cards',facilityPage:1,activeModal:'',activeModalContext:null,worldCatchingUp:false,worldSettlementPending:false,fieldActionPending:false,walkingActionPending:false,strategyActionPending:false,evaluationOwnerId:'',courtNobles:null,interactionEpoch:0,interactionRestores:new WeakMap(),Date,JSON,Math,Number,Set,Map,performance,console};
 vm.createContext(c);vm.runInContext(code,c);
 // Modal presentation is captured at its boundary; its actual content,
 // availability, resource quotes and construction chains are generated above.
 c.modal=(title,subtitle,html,footer)=>{c.lastModal={title,subtitle,html,footer};};
 return{c,game,doc,host,draw(){c.replaceMainContents(c.renderTown());}};
}
function spy(object,name){let calls=0;const original=object[name].bind(object);object[name]=(...args)=>{calls++;return original(...args);};return()=>calls;}
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}

test('ordinary and Sento town draws read construction queues a bounded number of times',()=>{
 for(const roles of [{},{isSento:true,isDeputy:true}]){
  const f=fixture(roles),queueReads=spy(f.game,'constructionJobs');
  // A count must not build every owned castle's durability/defence model.
  f.game.ownedCastles=()=>assert.fail('Town ownership totals need only IDs');
  const html=f.c.renderTown();assert.equal(queueReads(),roles.isSento&&roles.isDeputy?2:3);
  const buildings=f.game.buildingCatalog(),visible=buildings;
  for(const building of visible)assert(html.includes(f.c.buildingCard(building)),building.id+' keeps the standalone card output');
  assert.equal((html.match(/class="building-card /g)||[]).length,visible.length);
 }
});

test('each new town draw sees completed queues, current Sento levels and changed roles',()=>{
 const f=fixture(),farm=()=>f.host.querySelector('.building-card[data-id="farm"]');f.game.state.sentoDevelopment.buildings.farm=1;f.draw();
 const original=farm(),consolePanel=f.host.querySelector('#town-console');original.focus();consolePanel.scrollTop=140;
 assert.equal(original.querySelector('.building-level').textContent,'Lv.1/200');
 assert(f.game.upgrade('farm').ok);assert(f.game.upgrade('farm').ok);f.draw();
 assert.strictEqual(farm(),original);assert.strictEqual(f.doc.activeElement,original);assert.equal(consolePanel.scrollTop,140);
 assert(farm().querySelector('.job-label'));assert.match(f.host.textContent,/Lv\.2/);assert.match(f.host.textContent,/Lv\.3/);
 f.game._advanceRealtime(60);f.draw();assert.equal(farm().querySelector('.building-level').textContent,'Lv.2/200');assert(farm().querySelector('.job-label'));
 f.game._advanceRealtime(300);f.draw();assert.equal(farm().querySelector('.building-level').textContent,'Lv.3/200');assert.equal(farm().querySelector('.job-label'),null);
 f.game.state.buildings.farm=9;assert(f.game.setSentoAccess(false).ok);f.draw();assert.equal(farm().querySelector('.building-level').textContent,'Lv.9/32');assert.equal(f.host.querySelector('[data-action="insei"]'),null);
 assert(f.game.setSentoAccess(true).ok);f.draw();assert.equal(farm().querySelector('.building-level').textContent,'Lv.200/200');assert(f.host.querySelector('[data-action="insei"]'));
});

test('facility modal reuses its reviewed queue and refreshes its next-stage quote after completion',()=>{
 const f=fixture();f.game.state.sentoDevelopment.buildings.farm=1;assert(f.game.upgrade('farm').ok);assert(f.game.upgrade('farm').ok);
 const reads=spy(f.game,'constructionJobs');f.c.buildingModal('farm');assert.equal(reads(),1);
 assert.match(f.c.lastModal.html,/次の増築を予約 · Lv\.4へ/);assert.match(f.c.lastModal.html,/data-job-clock="building:farm:personal:2"/);assert.match(f.c.lastModal.html,/data-job-clock="building:farm:personal:3"/);
 assert(f.c.lastModal.html.includes(f.c.costHtml(f.game.costs('farm'))));
 f.game._advanceRealtime(300);f.c.buildingModal('farm');assert.match(f.c.lastModal.title,/Lv\.3 \/ 200/);assert.match(f.c.lastModal.html,/Lv\.4へ増築/);assert(!f.c.lastModal.html.includes('data-job-clock="building:farm:personal:2"'));
 f.game.state.sentoDevelopment.buildings.farm=100;f.c.buildingModal('farm');assert.match(f.c.lastModal.title,/Lv\.100 \/ 200/);assert.match(f.c.lastModal.html,/Lv\.101へ増築/);assert(f.game.facilityUpkeep('farm').gold>0);
});

test('retained-residence checks avoid castle models while responding to each ownership and access change',()=>{
 const f=fixture(),castle=f.game.castle;f.game.castle=()=>assert.fail('Ownership checks must not construct durability models');
 assert.equal(f.c.retainedResidenceAvailable(),true);
 const home=f.game.state.castles.kagoshima;home.owner='他家';assert.equal(f.c.retainedResidenceAvailable(),false);home.owner=f.game.state.clan;assert.equal(f.c.retainedResidenceAvailable(),true);
 for(const key of ['rolePending','banned']){f.c.syncAccess[key]=true;assert.equal(f.c.retainedResidenceAvailable(),false);f.c.syncAccess[key]=false;assert.equal(f.c.retainedResidenceAvailable(),true);}
 f.c.startPending=true;assert.equal(f.c.retainedResidenceAvailable(),false);f.c.startPending=false;
 f.game.castle=castle;f.game.setSentoAccess(false);assert.equal(f.c.retainedResidenceAvailable(),false);
});

console.log(checks+' Sento rendering work and freshness checks passed.');
