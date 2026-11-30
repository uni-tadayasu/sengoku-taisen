'use strict';
// Real engine, attack picker and mounted attack views; no live account or network.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const StableDOM=require('../stable-dom.js');
const {SengokuEngine:Engine,SENGOKU_DATA:Data}=require('../engine.js');
const Planner=require('../army-planner.js');
const Health=require('../officer-health.js');
const TravelUI=require('../travel-ui.js');
const appSource=fs.readFileSync(require.resolve('../app.js'),'utf8');
const fieldSource=fs.readFileSync(require.resolve('../field.js'),'utf8');
const pickerScope={SengokuArmyPlanner:Planner,SengokuEngine:Engine,SENGOKU_DATA:Data};
pickerScope.window=pickerScope;
vm.runInNewContext(fs.readFileSync(require.resolve('../attack-army.js'),'utf8'),pickerScope);
const Picker=pickerScope.SengokuAttackArmy;
const copy=value=>JSON.parse(JSON.stringify(value));
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roster=Array.from({length:12},(_,i)=>({id:'picker_general_'+i,name:'選択武将'+i,clan:'織田家',region:'東海',lead:45+i*4,valor:44+i*4,intellect:43+i*4,politics:50,rank:'D',rarity:'D',skill:['commander','cavalry','infantry','ranged','strategist','medic'][i%6],description:'出陣画面の編成検証'}));
function game(){
 const g=new Engine({officers:roster,clan:'織田家',seed:17});
 g.state.officers=roster.map(o=>o.id);g.state.officerVariants=roster.map(o=>o.id+':D');
 g.state.army=roster.slice(0,3).map(o=>o.id);g.state.governors={};g.state.troops=20000;
 g.state.resources.rice=1000000;g.state.officerHealth.values=Object.fromEntries(roster.map(o=>[o.id,100]));
 for(let slot=0;slot<5;slot++)assert(g.saveArmyPreset(slot,'保存部隊'+(slot+1),[roster[slot+3].id]).ok);
 return g;
}
function appFunction(name){
 const start=appSource.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));
 assert(start>=0,'production app function exists: '+name);
 const firstEnd=appSource.indexOf('\n',start);
 if(appSource.slice(start,firstEnd).endsWith('}'))return appSource.slice(start,firstEnd);
 const end=appSource.indexOf('\n  }',start);assert(end>start,name);
 return appSource.slice(start,end+4);
}
function facade(g=game(),picker=Picker){
 const calls={save:0,header:0,render:0,notices:[],sounds:[]};
 const ctx={game:g,startPending:false,saveEnabled:true,writable:true,saveOk:true,activeModal:'',roleEpoch:0,
  state:()=>ctx.game.state,canMutate:()=>ctx.writable,requireWritable:()=>ctx.writable,
  syncMessage:()=>'操作端末を確認してください。',save(){calls.save++;return ctx.saveOk;},
  renderHeader(){calls.header++;},render(){calls.render++;},refreshLiveControls(){},refreshActiveModal(){},
  toast:(message,error)=>calls.notices.push({message,error}),playNote:type=>calls.sounds.push(type),
  window:{SengokuAttackArmy:picker,SengokuHintsUI:{refresh(){}},SengokuTravelUI:{refresh(){}},SengokuSocial:{getUser:()=>({id:'self'})}},
  JSON,Date,Math,console};
 vm.createContext(ctx);vm.runInContext(appFunction('applyAttackArmy'),ctx);
 return{c:ctx,calls,apply:choice=>ctx.applyAttackArmy(choice)};
}
const rules={targetCastles:true,occupiedTerritoryBattles:true,specialBaseBattles:true,branchBattles:true,maxTroops:100000000};
const target={playerId:'rival',name:'相手領主',clan:'斎藤家',homeCastleId:'odawara',homeCastleName:'小田原城',targetCastleId:'odawara',targetCastleName:'小田原城',attackable:true,battleMode:'raid',capturable:false,defenseTroops:1000,defensePower:1400,level:1,branches:[]};
function fieldFixture(){
 const {doc,host}=setup(),g=game(),app=facade(g),listeners=new Map(),posts=[],choices=[];
 doc.hidden=false;const add=host.addEventListener.bind(host);
 host.addEventListener=(type,handler)=>{listeners.set(type,handler);add(type,handler);};
 let pending=false;
 const scope={document:doc,setTimeout:()=>1,clearTimeout(){},SengokuStableDOM:StableDOM,SengokuEngine:Engine,SENGOKU_DATA:Data,
  SengokuAttackArmy:Picker,SengokuOfficerHealthUI:Health,
  SengokuWorldMap:{mount(){return{update(){},destroy(){}};}},SengokuDesktopFit:{refresh(){}}};
 scope.window=scope;vm.runInNewContext(fieldSource,scope);
 const controller=scope.SengokuField.mount(host,{stateKey:'attack-army-surface',identity:{id:'self'},
  getGame:()=>g,getState:()=>g.state,getSyncStatus:()=>({writable:app.c.writable,fieldPending:pending}),
  onArmySelect:choice=>{choices.push(copy(choice));return app.apply(choice);},
  onMessage:(message,error)=>app.calls.notices.push({message,error}),
  request:async(route,options)=>{
   if(options.method==='POST'){posts.push({route,data:copy(options.data)});return{ok:true,battle:{id:'surface-test-receipt',won:false,troops:options.data.troops,attackerPlayerId:'self',defenderPlayerId:'rival'}};}
   if(route.startsWith('/field/me'))return{rules,self:{homeCastleId:g.state.home},attack:{ready:true,availableTroops:g.state.troops,minTroops:300,maxTroops:100000000,command:g.state.command,rice:g.state.resources.rice},relationships:[],battles:[]};
   return{rules,targets:[target],total:1};
  }});
 const node=selector=>host.querySelector(selector);
 async function click(action,extra=''){
  const button=node('[data-field-action="'+action+'"]'+extra);assert(button,'field button exists: '+action+extra);
  await listeners.get('click')({target:button,stopPropagation(){},preventDefault(){}});
 }
 function input(kind,value){const field=node('[data-field-input="'+kind+'"]');assert(field,kind);field.value=String(value);const type=field.tagName==='SELECT'?'change':'input';listeners.get(type)({type,target:field,stopPropagation(){},preventDefault(){}});return field;}
 return{doc,host,g,app,controller,posts,choices,node,click,input,listeners,setPending:value=>{pending=value;},
  async open(){await controller.refresh();await click('select-player');},destroy:()=>controller.destroy()};
}
function battleFixture(branch=false){
 const {doc,host}=setup(),g=game(),app=facade(g),ctx=app.c,advice=[];
 Object.assign(ctx,{document:doc,data:Data,SengokuEngine:Engine,battleTarget:'inuyama',battleBranchTarget:'',battleSourceCastleId:'',battleTactic:'balanced',battleTroops:1000,
  battleAdviceReserves:{reserveTroops:0,reserveRice:0},esc,num:value=>Math.floor(Number(value)||0).toLocaleString('ja-JP'),icon:()=>'',syncMusic(){},durabilityMarkup:()=>'',campaignCastleOwnerAppearance:()=>({}),
  $:selector=>host.querySelector(selector),patchHTML:(node,html,options)=>node&&StableDOM.patch(node,html,options),
  renderBattleAdvisor(){advice.push(copy(g.state.army));},mountBattleAdvisor(){advice.push(copy(g.state.army));},
  modal(title,subtitle,body,footer,id){ctx.activeModal=id;host.innerHTML='<dialog id="modal" open><header class="modal-header"><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></header><section>'+body+'</section><footer>'+footer+'</footer></dialog>';}});
 Object.assign(ctx.window,{SengokuOfficerHealthUI:Health,SengokuTravelUI:TravelUI,SengokuBranches:{name:()=> '犬山城の北支拠点'}});
 const previewKinds=[],previewArguments=[],basePreview=g.previewBattle.bind(g);
 g.previewBattle=(...args)=>{previewKinds.push('castle');previewArguments.push(args);return basePreview(...args);};
 g.previewBranchBattle=(id,tactic,troops,sourceCastleId)=>{previewKinds.push('branch');previewArguments.push([id,tactic,troops,sourceCastleId]);return{...basePreview('inuyama',tactic,troops,sourceCastleId),branchLevel:2,enemyTroops:800};};
 vm.runInContext(['campaignAttackSources','campaignSourceOptions','campaignMarchContext','campaignTargetMarchStatus','currentBattlePreview','refreshBattleSource','selectBattleSource','battleTroopTools','selectBattleTroops','renderBattleArmy','battleModal','battlePreview','updateBattlePreview','selectBattleArmy'].map(appFunction).join('\n'),ctx);
 ctx.battleModal('inuyama',false,branch?'inuyama_north':'');
 return{doc,host,g,app,c:ctx,advice,previewKinds,previewArguments,node:selector=>host.querySelector(selector)};
}
const tests=[];const test=(name,run)=>tests.push([name,run]);

test('the real app saves a selected preset without remounting gameplay or spending battle assets',()=>{
 const f=facade(),before=copy(f.c.game.state),choice={kind:'preset',slot:4,tactic:'balanced'},r=f.apply(choice);
 assert.equal(r.ok,true,r.message);assert.equal(r.changed,true);assert.deepEqual(copy(f.c.game.state.army),before.progress.presets[4].army);
 assert.equal(f.calls.save,1);assert.equal(f.calls.render,0);assert(f.calls.header>=1);
 assert.deepEqual(copy(f.c.game.state.resources),before.resources);assert.equal(f.c.game.state.command,before.command);assert.equal(f.c.game.state.troops,before.troops);
 assert.deepEqual(copy(f.c.game.state.progress.presets),before.progress.presets,'all five saved formations survive quick selection');
 const again=f.apply(choice);assert.equal(again.ok,true);assert.equal(again.changed,false);assert.equal(f.calls.save,1,'same selection is not repeatedly saved');
});
test('the app refuses read-only, pending startup and unavailable saving before invoking a mutation',()=>{
 for(const condition of ['writable','saveEnabled','startPending']){
  let applies=0;const f=facade(game(),{apply(){applies++;throw Error('guard must reject first');}});
  if(condition==='startPending')f.c.startPending=true;else f.c[condition]=false;
  const before=JSON.stringify(f.c.game.state),r=f.apply({kind:'auto',tactic:'balanced'});
  assert.equal(r.ok,false,condition);assert.equal(applies,0,condition);assert.equal(f.calls.save,0,condition);assert.equal(JSON.stringify(f.c.game.state),before,condition);
 }
});
test('failed local persistence restores the complete state including removed governors and logs',()=>{
 const f=facade(game(),{apply(g){g.state.army=[g.state.officers[5]];delete g.state.governors.market;g.state.log.unshift({text:'temporary formation'});g.state.resources.rice-=1;return{ok:true,changed:true,message:'temporary'};}});
 f.c.game.state.governors.market=f.c.game.state.officers[5];f.c.saveOk=false;
 const before=JSON.stringify(f.c.game.state),r=f.apply({kind:'preset',slot:2});
 assert.equal(r.ok,false);assert.equal(f.calls.save,1);assert.equal(JSON.stringify(f.c.game.state),before);assert.equal(f.calls.render,0);
});
test('field preset selection preserves the target, troop input and tactic while invalidating the prior confirmation',async()=>{
 const f=fieldFixture();try{
  await f.open();const troops=f.input('troops','1234');f.input('tactic','siege');await f.click('confirm-attack');assert(f.node('.field-confirm'));
  troops.focus();troops.setSelectionRange(1,3);const detail=f.node('[data-field-detail]');detail.scrollTop=183;
  await f.click('army-preset','[data-army-preset="4"]');
  assert.equal(f.node('.field-confirm'),null);assert.equal(f.node('[data-field-input="troops"]').value,'1234');assert.equal(f.node('[data-field-input="tactic"]').value,'siege');
  assert.strictEqual(f.node('[data-field-input="troops"]'),troops);assert.strictEqual(f.doc.activeElement,troops);assert.equal(detail.scrollTop,183);
  assert.deepEqual(copy(f.g.state.army),f.g.state.progress.presets.find(p=>p.slot===4).army);assert.equal(f.posts.length,0);assert.equal(f.app.calls.save,1);
  await f.click('confirm-attack');await f.click('attack');assert.equal(f.posts.length,1);
  assert.deepEqual(f.posts[0],{route:'/field/attack',data:{targetPlayerId:'rival',targetCastleId:'odawara',troops:1234,tactic:'siege'}});
 }finally{f.destroy();}
});
test('individual officer selection updates the attack panel and never dispatches soldiers',async()=>{
 const f=fieldFixture();try{
  await f.open();await f.click('confirm-attack');assert(f.node('.field-confirm'));
  const select=f.node('[data-attack-army-slot="0"]');assert(select,'commander dropdown exists');
  select.value=roster[9].id;await f.listeners.get('change')({type:'change',target:select,stopPropagation(){},preventDefault(){}});
  assert.equal(f.g.state.army[0],roster[9].id);assert.equal(f.node('.field-confirm'),null);assert.equal(f.posts.length,0);assert.equal(f.app.calls.save,1);
  assert.equal(f.choices.at(-1).kind,'officer');assert.equal(f.choices.at(-1).slot,0);assert.equal(f.choices.at(-1).id,roster[9].id);
  assert(f.node('[data-officer-health="'+roster[9].id+'"]'),'new commander health is visible');
 }finally{f.destroy();}
});
test('an externally synchronized army change invalidates an old field confirmation without sending an attack',async()=>{
 const f=fieldFixture();try{
  await f.open();await f.click('confirm-attack');assert(f.node('.field-confirm'));
  const draft=f.node('[data-attack-army-slot="0"]');draft.value=roster[9].id;f.controller.update();
  assert.equal(draft.value,roster[9].id,'an unchanged field update preserves the native picker draft');
  assert(f.g.assignArmy([roster[8].id]).ok);f.controller.update();
  assert.equal(f.node('.field-confirm'),null);assert.equal(f.posts.length,0);assert.equal(f.app.calls.save,0);
  assert.equal(f.node('[data-attack-army-slot="0"]').value,roster[8].id,'the dropdown must reflect the synchronized commander');
  assert.equal(f.node('[data-attack-army-slot="1"]').value,'','a removed deputy must not remain selected');
 }finally{f.destroy();}
});
test('field quick selection refuses read-only and in-flight operations even when the controls were previously enabled',async()=>{
 for(const kind of ['readonly','pending']){
  const f=fieldFixture();try{
   await f.open();const before=JSON.stringify(f.g.state);
   if(kind==='readonly')f.app.c.writable=false;else f.setPending(true);
   await f.click('army-auto');assert.equal(JSON.stringify(f.g.state),before,kind);assert.equal(f.app.calls.save,0,kind);assert.equal(f.posts.length,0,kind);
  }finally{f.destroy();}
 }
});
test('field quick formations and troop splitting prepare three independent armies and close the fourth slot',async()=>{
 const f=fieldFixture();try{
  await f.open();const initial=f.g.state.troops,targets=f.g.adjacentTargets().slice(0,3),marches=[];assert.equal(targets.length,3);
  for(let index=0;index<3;index++){
   await f.click('army-preset','[data-army-preset="'+index+'"]');
   const before=JSON.stringify(f.g.state);await f.click(index<2?'split-troops':'all-troops');
   assert.equal(JSON.stringify(f.g.state),before,'choosing troop allocation only edits the draft');
   const troops=Number(f.node('[data-field-input="troops"]').value),expected=Math.floor(f.g.state.troops/(3-index));
   assert.equal(troops,expected);const departed=f.g.departAttack(targets[index].id,'balanced',troops);assert(departed.accepted,departed.message);marches.push(departed.march);
   f.controller.update();
   assert.match(f.node('[data-field-march-capacity]').textContent,new RegExp((index+1)+' / 3部隊'));
  }
  assert.equal(marches.reduce((sum,row)=>sum+row.troops,0),initial);assert.equal(f.g.getMarchStatuses().length,3);
  assert.equal(new Set(marches.flatMap(m=>m.profile.army)).size,3,'each accepted march retains its own selected commander');
  assert.equal(f.node('[data-field-action="army-auto"]').disabled,true);assert.equal(f.node('[data-field-action="confirm-attack"]').disabled,true);
  const before=JSON.stringify(f.g.state);await f.click('army-preset','[data-army-preset="4"]');assert.equal(JSON.stringify(f.g.state),before);assert.equal(f.posts.length,0);
 }finally{f.destroy();}
});
for(const branch of [false,true])test((branch?'branch':'castle')+' attack refreshes its preview, selected officers and health after quick selection',()=>{
 const f=battleFixture(branch),old=f.node('#battle-troops');assert(f.node('#battle-army-picker'));
 f.c.battleTroops=1234;f.c.battleTactic='siege';f.c.updateBattlePreview();
 f.c.selectBattleArmy({kind:'preset',slot:4,tactic:'siege'});
 assert.deepEqual(copy(f.g.state.army),f.g.state.progress.presets.find(p=>p.slot===4).army);
 assert.equal(f.c.battleTarget,'inuyama');assert.equal(f.c.battleBranchTarget,branch?'inuyama_north':'');assert.equal(f.c.battleTroops,1234);assert.equal(f.c.battleTactic,'siege');
 assert.strictEqual(f.node('#battle-troops'),old);assert.equal(f.app.calls.save,1);assert.equal(f.app.calls.render,0);
 assert.equal(f.previewKinds.at(-1),branch?'branch':'castle');assert.deepEqual(f.advice.at(-1),copy(f.g.state.army));
 assert(f.node('[data-officer-health="'+f.g.state.army[0]+'"]'),'health reflects the selected formation');
 const heading=f.node('#battle-troop-count').parentElement;assert(heading.textContent.includes(f.g.officer(f.g.state.army[0]).name),'troop comparison names reflect the selected formation');
});
test('CPU attack troop split and full-force controls change the draft without saving or dispatching',()=>{
 const f=battleFixture(),before=JSON.stringify(f.g.state);
 f.c.selectBattleTroops(true);assert.equal(f.c.battleTroops,6666);assert.equal(f.node('#battle-troops').value,'6666');
 f.c.selectBattleTroops(false);assert.equal(f.c.battleTroops,20000);assert.equal(f.node('#battle-troops').value,'20000');
 assert.equal(JSON.stringify(f.g.state),before);assert.equal(f.app.calls.save,0);assert.equal(f.g.getMarchStatuses().length,0);
});
test('unchanged battle ticks preserve an uncommitted native officer selection while actual army updates reconcile it',()=>{
 const f=battleFixture();f.c.updateBattlePreview();
 const select=f.node('[data-attack-army-slot="0"]'),originalArmy=copy(f.g.state.army);select.focus();select.value=roster[9].id;
 f.c.updateBattlePreview();
 assert.strictEqual(f.node('[data-attack-army-slot="0"]'),select);assert.strictEqual(f.doc.activeElement,select);
 assert.equal(select.value,roster[9].id,'an unchanged live refresh must not reset a native picker before its change event');
 assert.deepEqual(copy(f.g.state.army),originalArmy);assert.equal(f.app.calls.save,0);
 assert(f.g.assignArmy([roster[8].id]).ok);f.c.updateBattlePreview();
 assert.equal(f.node('[data-attack-army-slot="0"]').value,roster[8].id,'an actual authoritative army change must be reflected');
});

test('the battle dialog selects an occupied departure and keeps its choice through army refreshes',()=>{
 for(const branch of [false,true]){
  const f=battleFixture(branch);f.g.state.castles.nagoya.owner=f.g.state.clan;const before=JSON.stringify(f.g.state);f.c.updateBattlePreview();
  const select=f.node('#battle-source');assert(select);assert.match(select.textContent,/名古屋城 · 占領領地/);select.value='nagoya';assert(f.c.selectBattleSource(select));
  assert.equal(f.c.battleSourceCastleId,'nagoya');assert.equal(f.previewArguments.at(-1)[3],'nagoya');assert.equal(f.c.currentBattlePreview().travel.sourceCastleId,'nagoya');assert.match(f.node('#battle-preview').textContent,/名古屋城/);assert.equal(JSON.stringify(f.g.state),before,'choosing the origin is a draft-only change');
  f.c.updateBattlePreview();assert.equal(f.node('#battle-source'),select);assert.equal(select.value,'nagoya');
  select.value='';assert(f.c.selectBattleSource(select));assert.equal(f.previewArguments.at(-1)[3],undefined,'automatic routing omits an explicit source');
 }
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log('Attack army surfaces: '+tests.length+' scenarios passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
