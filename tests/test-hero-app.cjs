'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const H=require('../hero-model.js'),M=require('../hero-map.js'),{SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
function fn(name){const match=new RegExp('  (?:async )?function '+name+'\\(').exec(source);assert(match,name);const start=match.index,first=source.indexOf('\n',start);if(source.slice(start,first).endsWith('}'))return source.slice(start,first);const end=source.indexOf('\n  }',start);assert(end>start,name);return source.slice(start,end+4);}
const tests=[],test=(name,run)=>tests.push([name,run]);
function fixture({created=true,linked=false}={}){
 const game=new E({seed:123,officers:[]});game.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};if(created)game.createHero({name:'千代',palette:'jade',face:2});
 const storage=new Map([['save',game.exportSave()]]),events=[],paints=[];let owner='player-one';
 const c={game,data:D,SengokuEngine:E,roster:[],roleEpoch:1,heroActionPending:false,maintenanceCatchupPending:false,saveEnabled:true,startPending:false,worldCatchingUp:false,fieldActionPending:false,walkingActionPending:false,strategyActionPending:false,worldSettlementPending:false,
  syncAccess:{linked,ready:true,writable:true,rolePending:false,message:'同期を確認してください。',leaseExpiresAt:new Date(Date.now()+60000).toISOString()},
  saveKey:'save',lastLocalSaveRaw:null,lastLocalSaveGame:null,localCampaignRefreshPending:false,saveWarning:'',selectedCastle:'kiyosu',
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},CustomEvent:class{constructor(type){this.type=type;}},
  window:{SENGOKU_AT_TITLE:false,SengokuHero:H,SengokuHeroMap:M,SengokuSocial:{getUser:()=>({id:owner})},dispatchEvent:event=>events.push(event.type)},
  refreshHeroSurfaces:options=>paints.push(options),toast:()=>{},Date,Math,Object,JSON,Promise,String,Number,console};
 c.state=()=>c.game.state;
 vm.createContext(c);vm.runInContext(['confirmedWorldClock','clockIsApplied','canMutate','syncMessage','changedLocalCampaign','save','heroWritable','heroActionScope','applyHeroAction'].map(fn).join('\n'),c);
 return{c,storage,events,paints,setOwner:value=>{owner=value;}};
}
test('all live write guards reject character changes before spending or saving',async()=>{
 const blockers=[c=>{c.saveEnabled=false;},c=>{c.startPending=true;},c=>{c.heroActionPending=true;},c=>{c.maintenanceCatchupPending=true;},c=>{c.worldCatchingUp=true;},c=>{c.fieldActionPending=true;},c=>{c.walkingActionPending=true;},c=>{c.strategyActionPending=true;},c=>{c.worldSettlementPending=true;},c=>{c.syncAccess={...c.syncAccess,linked:true,writable:false};},c=>{c.syncAccess={...c.syncAccess,linked:true,ready:false};},c=>{c.syncAccess.banned=true;},c=>{c.syncAccess.rolePending=true;},c=>{c.syncAccess={...c.syncAccess,linked:true,leaseExpiresAt:new Date(Date.now()-1000).toISOString()};},c=>{c.window.SENGOKU_AT_TITLE=true;},c=>{c.window.SengokuWorldClock={snapshot:()=>({ready:false})};}];
 for(const block of blockers){const f=fixture(),c=f.c;block(c);const before=JSON.stringify(c.game.state),saved=f.storage.get('save');assert.equal((await c.applyHeroAction('train')).ok,false);assert.equal(JSON.stringify(c.game.state),before);assert.equal(f.storage.get('save'),saved);assert.deepEqual(f.events,[]);}
});
test('one creation and exact argument forwarding persist through the usual game-saved event',async()=>{
 const f=fixture({created:false}),c=f.c;assert.equal((await c.applyHeroAction('create',{name:'白雲',palette:'ivory',face:3,isSecondaryOperator:true})).ok,true);assert.equal(c.game.state.hero.name,'白雲');assert.equal(c.game.getHeroStatus().role,'samurai');assert.equal(c.game.state.hero.palette,'ivory');assert.equal(c.game.state.hero.face,3);
 assert.equal((await c.applyHeroAction('create',{name:'二人目'})).ok,false);assert.equal((await c.applyHeroAction('rename',{name:'青雲'})).ok,true);assert.equal(c.game.state.hero.name,'青雲');
 assert.equal((await c.applyHeroAction('train')).ok,true);assert.equal((await c.applyHeroAction('care')).ok,true);assert.equal((await c.applyHeroAction('upgrade',{slot:'head'})).ok,true);assert.equal(c.game.state.hero.inventory.head_01,1);
 c.game.state.hero.xp=H.MAX_XP;assert.equal((await c.applyHeroAction('buy',{id:'weapon_15'})).ok,true);assert.equal((await c.applyHeroAction('equip',{id:'weapon_15'})).ok,true);assert.equal(c.game.state.hero.equipment.weapon,'weapon_15');
 assert.equal(f.events.length,7);assert(f.events.every(event=>event==='sengoku:game-saved'));assert.equal(JSON.parse(f.storage.get('save')).state.hero.equipment.weapon,'weapon_15');assert.equal(c.heroActionPending,false);
});
test('local storage failure restores character, resources and log as one transaction',async()=>{
 for(const action of ['train','upgrade','deploy','formation']){const f=fixture(),c=f.c,before=JSON.stringify(c.game.state),saved=f.storage.get('save');c.localStorage.setItem=()=>{throw Error('quota');};const result=await c.applyHeroAction(action,{slot:'head',surface:'field',castleId:'osaka',troops:1000});assert.equal(result.ok,false);assert.equal(JSON.stringify(c.game.state),before);assert.equal(f.storage.get('save'),saved);assert.deepEqual(f.events,[]);assert.equal(c.saveEnabled,false);assert.equal(c.heroActionPending,false);}
});
test('unknown commands, invalid items and wrong slots cannot invoke arbitrary engine methods',async()=>{
 const f=fixture(),c=f.c,before=JSON.stringify(c.game.state);for(const [action,payload]of [['constructor',{}],['_pay',{gold:1}],['buy',{id:'missing'}],['equip',{id:'head_08'}],['upgrade',{slot:'__proto__'}],['deploy',{surface:'field',castleId:'__proto__'}]])assert.equal((await c.applyHeroAction(action,payload)).ok,false);assert.equal(JSON.stringify(c.game.state),before);assert.deepEqual(f.events,[]);
});
test('a failed cloud upload keeps the durable departure and prevents a duplicate resource charge',async()=>{
 const f=fixture({linked:true}),c=f.c;let flushes=0;c.window.SengokuCloudSync={flushConfirmed:async()=>{flushes++;return{ok:false,pending:true};},isSaveConfirmed:()=>false};const rice=c.game.state.resources.rice,result=await c.applyHeroAction('deploy',{surface:'field',castleId:'osaka'});
 assert.equal(result.ok,true);assert.equal(result.saved,'local');assert.equal(result.remotePending,true);assert.match(result.message,/この端末に保存/);assert.equal(c.game.state.resources.rice,rice-100);assert.equal(JSON.parse(f.storage.get('save')).state.hero.deployment.castleId,'osaka');
 assert.equal((await c.applyHeroAction('deploy',{surface:'field',castleId:'osaka'})).ok,false);assert.equal(c.game.state.resources.rice,rice-100);assert.equal(flushes,1);assert.equal(c.heroActionPending,false);
});
test('confirmed cloud departure and return refresh the shared marker and claim patrol XP once',async()=>{
 const f=fixture({linked:true}),c=f.c;let flushes=0;c.window.SengokuCloudSync={flushConfirmed:async()=>{flushes++;return{ok:true,confirmed:true};},isSaveConfirmed:()=>true};const departed=await c.applyHeroAction('deploy',{surface:'map',castleId:'azuchi'});assert.equal(departed.saved,'cloud');assert.equal(departed.remotePending,false);assert.equal(f.paints.at(-1).shared,true);
 c.game._advanceRealtime(30);const expected=c.game.getHeroStatus().deployment.xpReady,returned=await c.applyHeroAction('recall');assert.equal(returned.ok,true);assert.equal(returned.saved,'cloud');assert.equal(c.game.state.hero.xp,expected);assert.equal(c.game.state.hero.deployment,null);assert.equal((await c.applyHeroAction('recall')).ok,false);assert.equal(c.game.state.hero.xp,expected);assert.equal(flushes,2);
});
test('in-flight uploads lock duplicate hero actions and cannot claim confirmation for another account',async()=>{
 const f=fixture({linked:true}),c=f.c;let complete;c.window.SengokuCloudSync={flushConfirmed:()=>new Promise(resolve=>{complete=resolve;}),isSaveConfirmed:()=>true};const first=c.applyHeroAction('deploy',{surface:'field',castleId:'osaka'});assert.equal(c.heroActionPending,true);assert.equal((await c.applyHeroAction('recall')).ok,false);f.setOwner('player-two');complete({ok:true,confirmed:true});const result=await first;assert.equal(result.saved,'local');assert.equal(result.remotePending,true);assert.match(result.message,/領主または物語/);assert.equal(c.heroActionPending,false);assert.equal(f.paints.at(-1).shared,false);
});
test('local formation moves a finite troop balance, supports release and rolls back failed persistence',async()=>{
 const f=fixture(),c=f.c,initial=c.game.state.troops,command=c.game.state.command;
 const assigned=await c.applyHeroAction('formation',{troops:1000});assert(assigned.ok,assigned.message);
 assert.equal(c.game.state.hero.troops,1000);assert.equal(c.game.state.troops,initial-1000);assert.equal(c.game.state.command,command-1);
 assert.equal(JSON.parse(f.storage.get('save')).state.hero.troops,1000);
 assert((await c.applyHeroAction('formation',{troops:1000})).ok);assert.equal(c.game.state.command,command-1);
 assert((await c.applyHeroAction('formation',{troops:0})).ok);assert.equal(c.game.state.troops,initial);assert.equal(c.game.state.hero.troops,0);
 const before=JSON.stringify(c.game.state);c.localStorage.setItem=()=>{throw Error('quota');};
 assert.equal((await c.applyHeroAction('formation',{troops:500})).ok,false);assert.equal(JSON.stringify(c.game.state),before);assert.equal(c.heroActionPending,false);
});
test('linked formation uses one authoritative transfer without a speculative troop debit',async()=>{
 const f=fixture({linked:true}),c=f.c,before=JSON.stringify(c.game.state),requests=[];let complete;
 c.requestBranches=(route,options)=>{requests.push({route,data:options.data});return new Promise(resolve=>{complete=resolve;});};
 const pending=c.applyHeroAction('formation',{troops:1000});assert.equal(c.heroActionPending,true);assert.equal(JSON.stringify(c.game.state),before);
 assert.equal((await c.applyHeroAction('formation',{troops:1000})).ok,false);assert.equal(requests.length,1);
 assert.equal(requests[0].route,'/branches/transfer-troops');assert.equal(requests[0].data.from,'army');assert.equal(requests[0].data.to,'hero');assert.equal(requests[0].data.troops,1000);assert.equal(requests[0].data.expectedHeroTroops,0);
 const committed=E.fromSave(c.game.exportSave(),[],{}),result=committed.transferTroops('army','hero',1000);assert(result.ok,result.message);c.game=committed;complete({ok:true,result});
 const answer=await pending;assert.equal(answer.saved,'cloud');assert.equal(c.game.state.hero.troops,1000);assert.equal(c.heroActionPending,false);assert.equal(f.paints.at(-1).shared,true);
 c.requestBranches=async()=>{throw Error('編成前の兵数が更新されました。');};const unchanged=JSON.stringify(c.game.state);
 const rejected=await c.applyHeroAction('formation',{troops:500});assert.equal(rejected.ok,false);assert.match(rejected.message,/兵数が更新/);assert.equal(JSON.stringify(c.game.state),unchanged);assert.equal(c.heroActionPending,false);
});
test('repeated hero rendering preserves the mounted room and leaving or opening the title disposes it',()=>{
 const counts={update:0,dispose:0,field:0},main={dataset:{}},room={},shared={},c={window:{SENGOKU_AT_TITLE:false},document:{body:{dataset:{}}},startPending:false,currentView:'hero',heroController:{update:()=>counts.update++,dispose:()=>counts.dispose++},fieldController:{update:()=>counts.field++},courtController:null,covertController:null,roamingController:null,
  $:key=>({'#main':main,'#hero-room':room,'#shared-field':shared}[key]),syncDomesticResidence(){},renderHeader(){},nav(){},refreshLiveControls(){},refreshJobTimers(){},refreshHeroSortieControls(){},heroOptions:()=>({}),fieldOptions:()=>({}),Promise};
 vm.createContext(c);const start=source.indexOf('  function render(){'),end=source.indexOf('\n  function destroyHeroRoom',start);vm.runInContext(fn('destroyHeroRoom')+'\n'+source.slice(start,end),c);c.render();c.render();assert.equal(counts.update,2);assert.equal(counts.dispose,0);assert.equal(c.$('#hero-room'),room);
 c.currentView='field';c.render();assert.equal(counts.dispose,1);assert.equal(counts.field,1);assert.equal(c.heroController,null);
 c.heroController={dispose:()=>counts.dispose++};c.window.SENGOKU_AT_TITLE=true;c.render();assert.equal(counts.dispose,2);assert.equal(c.heroController,null);
});
test('sortie summaries escape names, reflect a single deployment and route self markers into the room',()=>{
 const f=fixture(),c=f.c;c.game.state.hero.name='星&雲';c.esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));c.num=v=>String(Math.floor(Number(v)||0));let view='',modalCalls=0;c.go=next=>{view=next;};c.modal=()=>{modalCalls++;};vm.runInContext(['heroSortieMarkup','showFieldHero'].map(fn).join('\n'),c);
 const idle=c.heroSortieMarkup('map','azuchi');assert.match(idle,/星&amp;雲/);assert.match(idle,/data-action="hero-deploy"/);assert.match(idle,/data-castle="azuchi"/);c.game.deployHero('field','osaka');const deployed=c.heroSortieMarkup('map','azuchi');assert.match(deployed,/共通フィールド/);assert.match(deployed,/data-action="hero-recall"/);assert.doesNotMatch(deployed,/data-action="hero-deploy"/);
 c.showFieldHero({...M.fromGame(c.game),isSelf:true});assert.equal(view,'hero');assert.equal(modalCalls,0);c.showFieldHero({...M.fromGame(c.game),isSelf:false,playerId:'other'});assert.equal(modalCalls,1);
});
test('hero is an accepted navigation/hash destination and new campaigns preserve its identity and equipment',()=>{
 assert.equal((source.match(/\['town','facilities','map','field','hero','roaming'/g)||[]).length,4);assert(source.includes("['hero','crown','育成キャラクター']"));assert(source.includes("hero:renderHero"));assert(source.includes("candidate.state.hero=window.SengokuHero.normalize"));assert(source.includes("deployment:null},{state:candidate.state,role:window.SengokuHero.roleFor(candidate)}"));assert(source.includes("syncMusic:()=>{if(window.SENGOKU_AT_TITLE===true)destroyHeroRoom();syncMusic();}"));
});
(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} hero app integration groups passed; no network or external writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
