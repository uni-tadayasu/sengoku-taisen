'use strict';
const assert=require('node:assert/strict');
globalThis.window=globalThis;require('../officers-data.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const officers=globalThis.SENGOKU_OFFICERS,role={isSecondaryOperator:true},copy=structuredClone;
let checks=0;function test(name,fn){fn();checks++;console.log('PASS '+name);}
function fresh(options={}){const g=new E({officers,clan:'上杉家',seed:125,...options});g.state.resources={gold:10000000,rice:10000000,wood:10000000,stone:10000000};g._cpuTurn=()=>[];return g;}
function restore(g,options=role){const loaded=E.fromSave(g.exportSave(),officers,options);loaded._cpuTurn=()=>[];return loaded;}
function projection(g,intervals=[],horizon=900000){return{version:1,campaignId:g.state.walking.campaignId,revision:1,proof:'verified-muromachi-test',asOfElapsedMs:horizon,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},muromachiEffects:{version:1,asOfElapsedMs:horizon,serverNow:'2026-11-30T14:00:00.000Z',intervals}};}
function interval(kind,startElapsedMs=30000,endElapsedMs=630000){return{kind,startedAt:'2026-11-30T14:00:00.000Z',expiresAt:'2026-11-30T14:10:00.000Z',startElapsedMs,endElapsedMs,multiplier:kind==='ritual'?1.5:.5};}

test('verified secondary operator owns only its reserved base and has the fixed top court rank',()=>{
 const g=fresh(role);assert.equal(g.state.home,'muromachi_dono');assert.equal(g.isAdmin,false);assert.equal(g.isSento,false);assert.equal(g.isStaff,false);assert.equal(g.canAdminAll,true);assert.equal(g.evaluation().rankName,'正一位');assert.equal(g.evaluation().appointmentRank,true);
 assert.equal(g.canOwnCastle('edo'),false);assert.equal(g.canOwnCastle('sento_gosho'),false);assert.equal(g.canOwnCastle('muromachi_dono'),true);assert.equal(g.canReleaseCastle('muromachi_dono'),false);assert.equal(g.relocateResidence('kiyosu',{role:'lord'}).ok,false);
 assert.equal(g.buildingCatalog().length,8);assert.deepEqual(g.buildingCatalog().map(v=>v.id),D.muromachiRules.facilityIds);assert.equal(g.buildingMax('gold_mine'),0);assert.equal(g.buildingMax('keep'),200);
});
test('old saves acquire the new map slot without granting access or damaging existing holdings',()=>{
 const original=fresh(),raw=JSON.parse(original.exportSave());delete raw.state.castles.muromachi_dono;
 const loaded=E.fromSave(raw,officers);assert.equal(loaded.isSecondaryOperator,false);assert(loaded.state.castles.muromachi_dono);assert.deepEqual(loaded.state.resources,original.state.resources);assert.equal(loaded.state.home,original.state.home);assert(!loaded.attackTargets().some(row=>row.id==='muromachi_dono'));
});
test('appointment, repeated refresh and revocation preserve the ordinary campaign and private facility bank',()=>{
 const g=fresh(),home=g.state.home,buildings=copy(g.state.buildings);g.state.buildings.farm=24;const personal=copy(g.state.buildings);
 assert(g.setRoleAccess(role).ok);assert.equal(g.state.home,'muromachi_dono');assert.equal(g.buildingLevel('farm'),1);assert.deepEqual(g.state.buildings,personal);
 assert(g.upgrade('farm').ok);g._advanceRealtime(60);assert.equal(g.buildingLevel('farm'),2);assert(g.setRoleAccess(role).ok);assert.equal(restore(g).buildingLevel('farm'),2);
 assert(g.setRoleAccess({}).ok);assert.equal(g.state.home,home);assert.equal(g.isSecondaryOperator,false);assert.equal(g.canAdminAll,false);assert.equal(g.buildingLevel('farm'),24);assert.equal(g.state.muromachiDevelopment.buildings.farm,2);
 assert(g.setRoleAccess(role).ok);assert.equal(g.buildingLevel('farm'),2);assert.deepEqual(g.state.buildings,personal);assert(buildings);
});
test('untrusted save fields cannot restore office, privileges, rank or reserved land',()=>{
 const g=fresh(role),raw=JSON.parse(g.exportSave());raw.state.isSecondaryOperator=true;raw.state.canAdminAll=true;raw.state.rankName='正一位';raw.state.muromachiEffects={intervals:[interval('ritual')]};
 const loaded=E.fromSave(raw,officers);assert.equal(loaded.isSecondaryOperator,false);assert.notEqual(loaded.state.home,'muromachi_dono');assert.notEqual(loaded.evaluation().rankName,'正一位');assert.equal(loaded.canOwnCastle('muromachi_dono'),false);assert.equal(loaded.getMuromachiProductionMultiplier(),1);assert.equal(loaded.state.isSecondaryOperator,undefined);
});
test('eight facility upgrades exceed former level limits and survive save/reload with correct paid queues',()=>{
 const g=fresh(role);g.state.muromachiDevelopment.buildings.keep=64;g.state.muromachiDevelopment.buildings.farm=64;g.state.command=3;
 const personal=copy(g.state.buildings),cost=g.costs('farm'),before=copy(g.state.resources);assert(g.upgrade('farm').ok);for(const key of D.resources)assert.equal(g.state.resources[key],before[key]-(cost[key]||0));
 const loaded=restore(g);assert.equal(loaded.state.muromachiDevelopment.jobs[0].targetLevel,65);loaded._advanceRealtime(180);assert.equal(loaded.buildingLevel('farm'),65);assert.deepEqual(loaded.state.buildings,personal);assert.equal(restore(loaded).buildingLevel('farm'),65);
 const legacy=JSON.parse(loaded.exportSave());legacy.state.castles.muromachi_dono.level=501;
 const current=E.fromSave(legacy,officers,role);assert.equal(current.state.castles.muromachi_dono.level,200);assert.equal(current.upgradeCastle('muromachi_dono').ok,false);assert.equal(current.buildingLevel('farm'),65);
});
test('old private and new residence work finish independently, including a saved dismissal',()=>{
 const g=fresh();assert(g.upgrade('farm').ok);const previous=g.state.buildings.farm;assert(g.setRoleAccess(role).ok);assert(g.upgrade('farm').ok);g._advanceRealtime(30);assert(g.setRoleAccess({}).ok);
 const loaded=restore(g,{});loaded._advanceRealtime(30);assert.equal(loaded.state.buildings.farm,previous+1);assert.equal(loaded.state.muromachiDevelopment.buildings.farm,2);assert.equal(loaded.state.muromachiDevelopment.jobs.length,0);
});
test('developed residence command capacity survives native marches and exact cancellation refunds',()=>{
 const g=fresh(role);g.state.muromachiDevelopment.buildings.keep=64;g.state.command=g.commandMax();assert.equal(g.state.command,11);
 const before=copy(g.state.resources),troops=g.state.troops,result=g.departAttack('kiyosu','balanced',1000);assert(result.ok,result.message);assert.equal(result.march.commandBefore,11);
 const loaded=restore(g);assert.equal(loaded.state.command,10);assert.equal(loaded.state.march.commandBefore,11);assert(loaded._cancelMarch('保存後の取消検証'));assert.equal(loaded.state.command,11);assert.equal(loaded.state.troops,troops);assert.deepEqual(loaded.state.resources,before);
 assert.equal(restore(loaded).state.command,11);
});
test('roaming receipts retain high command totals after save and dismissal while malformed deltas reject',()=>{
 const g=fresh(role);g.state.muromachiDevelopment.buildings.keep=64;g.state.command=g.commandMax();
 const request={requestId:'muromachi-high-command',campaignId:g.state.walking.campaignId,sequence:g.state.roaming.sequence},result=g.battleRoaming('road_scouts','balanced',1000,request);assert(result.ok,result.message);assert.equal(result.battle.commandBefore,11);assert.equal(result.battle.commandAfter,10);
 const loaded=restore(g),before=copy(loaded.state);assert(loaded.battleRoaming('road_scouts','balanced',1000,request).idempotent);assert.deepEqual(loaded.state,before);
 for(const value of [11,-1,Number.MAX_SAFE_INTEGER]){const raw=JSON.parse(g.exportSave());raw.state.roaming.history[0].commandAfter=value;assert.throws(()=>E.fromSave(raw,officers,role));}
 assert(loaded.setRoleAccess({}).ok);const dismissed=restore(loaded,{});assert.equal(dismissed.state.roaming.history[0].commandBefore,11);assert.equal(dismissed.state.command,dismissed.commandMax());
});
test('legacy Kyoto staff markers preserve the new residence command capacity and governors',()=>{
 const staff=fresh({isStaff:true}),saved=JSON.parse(staff.exportSave());assert.equal(saved.state.staffService.baseId,'kyoto_gosho');
 const g=E.fromSave(saved,officers,role);g.state.muromachiDevelopment.buildings.keep=64;g.state.command=11;g.state.governors={academy:g.state.officers[0]};g.state.army=g.state.army.filter(id=>id!==g.state.governors.academy);
 const loaded=restore(g);assert.equal(loaded.state.command,11);assert.equal(loaded.state.governors.academy,g.state.governors.academy);assert.equal(loaded.buildingLevel('keep'),64);
});
test('ceremony multiplies residence production once and leaves stored resources and occupied-land output unchanged',()=>{
 const g=fresh(role);g.state.realtime.elapsed=30;const stock=copy(g.state.resources),base=copy(g.income().gross);assert(g.setCourtEstateProjection(projection(g,[interval('ritual'),interval('ritual')])).ok);
 for(const key of D.resources)assert.equal(g.income().gross[key],Math.floor(base[key]*1.5));assert.deepEqual(g.state.resources,stock);
 g.state.castles.kiyosu.owner=g.state.clan;const enhanced=g.income().gross;g.setCourtEstateProjection(null);const normal=g.income().gross;
 for(const key of D.resources)assert.equal(enhanced[key]-normal[key],Math.floor(base[key]*.5));
});
test('samurai suppression halves every production resource once without reducing existing stock',()=>{
 const g=fresh();g.state.realtime.elapsed=30;const stock=copy(g.state.resources),normal=copy(g.income());assert(g.setCourtEstateProjection(projection(g,[interval('suppression'),interval('suppression')])).ok);
 for(const key of D.resources)assert.equal(g.income().gross[key],Math.floor(normal.gross[key]*.5));assert.deepEqual(g.state.resources,stock);assert.deepEqual(g.income().troopUpkeep,normal.troopUpkeep);assert.deepEqual(g.income().facilityUpkeep,normal.facilityUpkeep);
});
test('offline catchup splits exact start and expiry times and agrees with explicit split simulation',()=>{
 for(const kind of ['ritual','suppression']){
  const a=fresh(kind==='ritual'?role:{}),b=restore(a,kind==='ritual'?role:{}),rows=[interval(kind,30250,630250)];
  assert(a.setCourtEstateProjection(projection(a,rows)).ok);assert(b.setCourtEstateProjection(projection(b,rows)).ok);
  a._advanceRealtime(700);b._advanceRealtime(30.25);assert.equal(b.getMuromachiProductionMultiplier(),kind==='ritual'?1.5:.5);b._advanceRealtime(600);assert.equal(b.getMuromachiProductionMultiplier(),1);b._advanceRealtime(69.75);
  assert.deepEqual(a.state.resources,b.state.resources);assert.deepEqual(a.state.realtime.incomeRemainders,b.state.realtime.incomeRemainders);assert.equal(a.getMuromachiProductionMultiplier(),1);
 }
});
test('changed historical intervals require authoritative replay, malformed or saved effects grant nothing',()=>{
 const g=fresh(role);g.state.turn=1;assert(g.setCourtEstateProjection(projection(g,[])).ok);const next=projection(g,[interval('ritual',30000,630000)]);assert.equal(g.courtEstateProjectionRequiresReplay(next,{fromElapsedMs:0}),true);
 const bad=copy(next);bad.muromachiEffects.intervals[0].multiplier=3;assert.equal(g.setCourtEstateProjection(bad).ok,false);assert.equal(g.getMuromachiProductionMultiplier(),1);
 assert(g.setCourtEstateProjection(next).ok);const imported=restore(g);assert.equal(imported.getMuromachiProductionMultiplier(),1);assert.equal(JSON.parse(g.exportSave()).state.muromachiEffects,undefined);
});
console.log(JSON.stringify({ok:true,checks}));
