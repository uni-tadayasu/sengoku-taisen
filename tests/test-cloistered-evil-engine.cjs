'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const copy=structuredClone,checks=[];
function test(name,run){run();checks.push(name);console.log('PASS '+name);}
function fresh(options={}){const game=new E({officers:[],seed:47,...options});game.state.resources=Object.fromEntries(D.resources.map(key=>[key,1000000]));game._cpuTurn=()=>[];return game;}
function interval(id,startElapsedMs,endElapsedMs){return{id,startedAt:new Date(1700000000000+startElapsedMs).toISOString(),expiresAt:new Date(1700000000000+endElapsedMs).toISOString(),startElapsedMs,endElapsedMs,multiplier:-1};}
function projection(game,intervals=[],asOfElapsedMs=700000){return{version:1,campaignId:game.state.walking.campaignId,revision:1,proof:'verified-cloistered-curse',asOfElapsedMs,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},cloisteredEffects:{version:1,asOfElapsedMs,serverNow:new Date(1700000000000+asOfElapsedMs).toISOString(),intervals}};}
function apply(game,value){assert.equal(game.setCourtEstateProjection(value).ok,true);}
function load(game,options={}){const saved=E.fromSave(game.exportSave(),[],options);saved._cpuTurn=()=>[];return saved;}

test('all twelve Sento facilities, wall and castle start at 200 MAX without changing personal assets or other residences',()=>{
 const ordinary=fresh(),sento=fresh({isSento:true}),muromachi=fresh({isSecondaryOperator:true});
 assert.equal(sento.buildingCatalog().length,12);
 for(const id of D.sentoRules.facilityIds){assert.equal(sento.buildingLevel(id),200);assert.equal(sento.buildingMax(id),200);assert.equal(sento.costs(id),null);assert.equal(sento.upgrade(id).ok,false);}
 assert.equal(sento.state.castles.sento_gosho.level,200);assert.equal(sento.state.castles.sento_gosho.wall,200);
 assert.deepEqual(sento.state.resources,ordinary.state.resources);assert.deepEqual(sento.state.buildings,ordinary.state.buildings);
 assert.equal(sento.state.troops,ordinary.state.troops);assert.equal(sento.state.magatama,ordinary.state.magatama);
 assert(Object.values(muromachi.state.muromachiDevelopment.buildings).every(level=>level===1));
 assert.equal(ordinary.buildingMax(),32);assert.equal(ordinary.state.sentoDevelopment,undefined);
});

test('existing Sento development completes to 200, preserves personal work and remains at MAX after reload or reappointment',()=>{
 const game=fresh();game.state.resources=Object.fromEntries(D.resources.map(key=>[key,E.ASSET_CAP]));
 assert.equal(game.upgrade('farm').ok,true);const personal=copy(game.state.buildings),jobs=copy(game.state.jobs),resources=copy(game.state.resources);
 const appointed=load(game,{isSento:true});
 assert.deepEqual(appointed.state.buildings,personal);assert.deepEqual(appointed.state.jobs,jobs);assert.deepEqual(appointed.state.resources,resources);
 for(const id of D.sentoRules.facilityIds)appointed.state.sentoDevelopment.buildings[id]=id==='farm'?199:20;
 appointed.state.sentoDevelopment.buildings.keep=200;appointed.state.castles.sento_gosho.level=128;appointed.state.castles.sento_gosho.wall=20;
 assert.equal(appointed.upgrade('farm').ok,true);const before=copy(appointed.state.resources);
 const restored=load(appointed,{isSento:true});
 assert(Object.values(restored.state.sentoDevelopment.buildings).every(level=>level===200));assert.deepEqual(restored.state.sentoDevelopment.jobs,[]);
 assert.equal(restored.state.castles.sento_gosho.level,200);assert.equal(restored.state.castles.sento_gosho.wall,200);
 assert.deepEqual(restored.state.resources,before);assert.deepEqual(restored.state.jobs,jobs);assert.deepEqual(restored.state.buildings,personal);
 assert.equal(restored.setSentoAccess(false).ok,true);assert.equal(restored.buildingMax(),32);
 assert(Object.values(restored.state.sentoDevelopment.buildings).every(level=>level===200));
 assert.equal(restored.setSentoAccess(true).ok,true);assert(Object.values(restored.state.sentoDevelopment.buildings).every(level=>level===200));
});

test('the curse reverses each fully modified production rate and still charges ordinary upkeep',()=>{
 const game=fresh(),base=game.income(),p=projection(game,[interval('curse-a',0,600000)]);apply(game,p);
 const cursed=game.income();assert.equal(cursed.cloisteredProductionMultiplier,-1);
 for(const key of D.resources){assert.equal(cursed.gross[key],-base.gross[key]);assert.equal(cursed.rawNet[key],-base.gross[key]-base.troopUpkeep[key]-base.facilityUpkeep[key]-base.governorSalary[key]);}
 assert.deepEqual(cursed.troopUpkeep,base.troopUpkeep);assert.deepEqual(cursed.facilityUpkeep,base.facilityUpkeep);assert.deepEqual(cursed.governorSalary,base.governorSalary);
 p.worldRules={version:2,revision:1,points:[{revision:1,effectiveElapsedMs:0,planId:'adjusted',effects:{production:{gold:50,rice:100,wood:25,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:0}}]};
 apply(game,p);for(const key of D.resources)assert.equal(game.income().gross[key],-Math.floor(base.gross[key]*(100+p.worldRules.points[0].effects.production[key])/100));
});

test('long catch-up splits exactly at curse start and expiry, including repeated overlap',()=>{
 const game=fresh(),p=projection(game,[interval('curse-a',5000,20000),interval('curse-b',10000,25000)]),baseline=game.income().operatingNet;
 apply(game,p);const sampled=load(game,{courtEstateProjection:p});
 sampled._advanceRealtime(5);const reversed=sampled.income().operatingNet;assert.equal(sampled.getCloisteredProductionMultiplier(),-1);
 sampled._advanceRealtime(15);assert.equal(sampled.getCloisteredProductionMultiplier(),-1);
 sampled._advanceRealtime(5);assert.equal(sampled.getCloisteredProductionMultiplier(),1);sampled._advanceRealtime(5);
 game._advanceRealtime(30);
 for(const key of D.resources){assert(Math.abs(game.state.resources[key]+game.state.realtime.incomeRemainders[key]-(1000000+baseline[key]*10/60+reversed[key]*20/60))<1e-7);assert.equal(game.state.resources[key],sampled.state.resources[key]);assert(Math.abs(game.state.realtime.incomeRemainders[key]-sampled.state.realtime.incomeRemainders[key])<1e-7);}
 assert.equal(game.getCloisteredProductionMultiplier(4999),1);assert.equal(game.getCloisteredProductionMultiplier(5000),-1);assert.equal(game.getCloisteredProductionMultiplier(24999),-1);assert.equal(game.getCloisteredProductionMultiplier(25000),1);
});

test('negative production stops at zero and expiry resumes the normal positive rate',()=>{
 const game=fresh();game.state.resources=Object.fromEntries(D.resources.map(key=>[key,1]));apply(game,projection(game,[interval('curse-a',0,20000)]));
 game._advanceRealtime(20);for(const key of D.resources)assert.equal(game.state.resources[key],0);
 game._advanceRealtime(20);assert(game.state.resources.gold>0);assert(game.state.resources.rice>0);assert(D.resources.every(key=>game.state.resources[key]>=0));
});

test('authority survives trusted snapshots but cannot be forged in save data, and past curse changes trigger replay',()=>{
 const game=fresh(),p=projection(game,[interval('curse-a',10000,30000)]);apply(game,p);game._advanceRealtime(20);
 const saved=JSON.parse(game.exportSave());assert(!JSON.stringify(saved).includes('cloisteredEffects'));
 saved.cloisteredEffects=p.cloisteredEffects;saved.state.cloisteredEffects=p.cloisteredEffects;saved.state.courtEstateProjection=p;
 const untrusted=E.fromSave(saved,[]),trusted=E.fromSave(saved,[],{courtEstateProjection:p});
 assert.equal(untrusted.getCloisteredProductionMultiplier(),1);assert.equal(trusted.getCloisteredProductionMultiplier(),-1);
 const changed=copy(p);changed.cloisteredEffects.intervals[0].startElapsedMs=15000;
 assert.equal(game.courtEstateProjectionRequiresReplay(changed,{fromElapsedMs:0}),true);
 const future=copy(p);future.cloisteredEffects.intervals.push(interval('curse-b',30000,40000));assert.equal(game.courtEstateProjectionRequiresReplay(future,{fromElapsedMs:0}),false);
 const returned=game.getCourtEstateProjection();returned.cloisteredEffects.intervals[0].multiplier=1;assert.equal(game.getCloisteredProductionMultiplier(),-1);
 for(const mutate of [p=>p.cloisteredEffects.intervals[0].multiplier=1,p=>p.cloisteredEffects.intervals[0].endElapsedMs=-1,p=>p.cloisteredEffects.intervals[0].startedAt='invalid',p=>p.cloisteredEffects.intervals[0].id='']){const bad=copy(p);mutate(bad);assert.equal(game.setCourtEstateProjection(bad).code,'COURT_ESTATE_PROJECTION_INVALID');}
});

test('browser and server use the identical engine',()=>{assert.equal(fs.readFileSync(require.resolve('../engine.js'),'utf8'),fs.readFileSync(require.resolve('../server/game-engine.js'),'utf8'));});
console.log(JSON.stringify({ok:true,checks:checks.length}));
