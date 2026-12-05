'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const Management=require('../management-model.js');
const copy=structuredClone;
const expectedIds=['keep','farm','market','lumber','quarry','barracks','wall','academy','rice_paddy','guardhouse','library','tea_house'];
const tests=[];const test=(name,run)=>tests.push([name,run]);
function fresh(options={}){const g=new E({officers:[],seed:17,...options});g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};g._cpuTurn=()=>[];return g;}
function projection(g){return{version:1,campaignId:g.state.walking.campaignId,revision:1,proof:'verified-sento-cap-test',asOfElapsedMs:300000,accessWindows:[{fromElapsedMs:0,toElapsedMs:null}],enhancementWindows:[{fromElapsedMs:0,toElapsedMs:null}],base:{id:'kyoto_gosho',revision:1,createdElapsedMs:0,initial:{castleLevel:27,buildings:Object.fromEntries(D.buildings.map(b=>[b.id,b.id==='farm'?30:b.id==='dojo'?28:b.core?8:3]))},history:[],jobs:[]}};}

test('Sento exposes exactly twelve facilities capped at level 200 while other residences retain their32-level catalogue',()=>{
 const normal=fresh(),sento=fresh({isSento:true});
 assert.equal(normal.buildingCatalog().length,64);assert(normal.buildingCatalog().every(b=>normal.buildingMax(b.id)===32));
 assert.deepEqual(sento.buildingCatalog().map(b=>b.id),expectedIds);assert.deepEqual(D.sentoRules,{facilityIds:expectedIds,limit:200});
 assert.equal(sento.buildingMax(),200);assert(sento.buildingCatalog().every(b=>sento.buildingMax(b.id)===200));
 assert.equal(sento.state.home,'sento_gosho');assert.deepEqual(sento.state.sentoDevelopment,{version:1,buildings:Object.fromEntries(expectedIds.map(id=>[id,200])),jobs:[]});assert.equal(sento.buildingMax('gold_mine'),0);assert.equal(sento.buildingMax('unknown'),0);
});

test('all twelve facilities keep charging, queueing and completing beyond20,32 and100',()=>{
 for(const id of expectedIds)for(const level of [20,32,100]){
  const g=fresh({isSento:true});g.state.resources={gold:E.ASSET_CAP,rice:E.ASSET_CAP,wood:E.ASSET_CAP,stone:E.ASSET_CAP};g.state.sentoDevelopment.buildings.keep=100;g.state.sentoDevelopment.buildings[id]=level;g.state.command=g.commandMax();
  const before=copy(g.state.resources),cost=g.costs(id);assert(cost&&cost.gold>0,id);assert.equal(g.buildingMax(id),200);
  assert(g.upgrade(id).ok,id);assert.equal(g.state.sentoDevelopment.jobs[0].targetLevel,level+1);
  for(const key of D.resources)assert.equal(g.state.resources[key],before[key]-(cost[key]||0));
  assert(g.upgrade(id).ok,id);assert.equal(g.state.sentoDevelopment.jobs[1].targetLevel,level+2);
  g._advanceRealtime(360);assert.equal(g.state.sentoDevelopment.buildings[id],level+2);assert.equal(g.buildingLevel(id),level+2);assert.equal(g.state.sentoDevelopment.jobs.length,0);
  assert.deepEqual(g.facilityUpkeep(id),Object.fromEntries(D.resources.map(key=>[key,D.maintenance.facilityLevel[key]*(level+2)])));
  const saved=E.fromSave(g.exportSave(),[],{isSento:true});assert.equal(saved.buildingLevel(id),200);assert.equal(saved.costs(id),null);assert.equal(saved.upgrade(id).ok,false);
 }
});

test('Muromachi and Sento finish their last paid stage and migrate legacy levels and queued work',()=>{
 for(const [role,bank] of [[{isSecondaryOperator:true},'muromachiDevelopment'],[{isSento:true},'sentoDevelopment']]){
  const g=fresh(role),development=g.state[bank];
  for(const key of D.resources)g.state.resources[key]=D.assetCap;
  development.buildings.keep=200;development.buildings.farm=199;
  g.state.command=g.commandMax();
  assert(g.upgrade('farm').ok);
  const paid=copy(g.state);
  assert.equal(g.upgrade('farm').ok,false);
  assert.deepEqual(g.state,paid);
  const save=JSON.parse(g.exportSave()),legacy=save.state[bank],lastPaid=copy(legacy.jobs[0]);
  legacy.buildings.wall=270;save.state.castles[g.state.home].wall=270;
  legacy.jobs.push({...lastPaid,targetLevel:201});
  const repaired=E.fromSave(save,[],role);
  assert.equal(repaired.buildingLevel('keep'),200);
  assert.equal(repaired.buildingLevel('wall'),200);
  assert.equal(repaired.state.castles[g.state.home].wall,200);
  assert.equal(repaired.buildingLevel('farm'),role.isSento?200:199);
  assert.deepEqual(repaired.state[bank].jobs,role.isSento?[]:[lastPaid]);
  repaired._advanceRealtime(lastPaid.remainingSeconds);
  assert.equal(repaired.buildingLevel('farm'),200);
  assert.equal(repaired.costs('farm'),null);
  assert.equal(repaired.upgrade('farm').ok,false);
  assert.deepEqual(E.fromSave(repaired.exportSave(),[],role).state[bank],repaired.state[bank]);
 }
});

test('large Sento stages retain higher effects, command capacity and valid saves within the residence castle limit',()=>{
 const g=fresh({isSento:true});g.state.sentoDevelopment.buildings.keep=100;g.state.sentoDevelopment.buildings.farm=100;g.state.command=g.commandMax();
 assert.equal(g.commandMax(),15);assert.equal(g.constructionSlots(),14);assert.equal(g.effectiveBuildings().farm,100);assert.equal(g.castleLevelLimit('sento_gosho'),200);
 const lower=fresh({isSento:true});lower.state.sentoDevelopment.buildings.farm=20;assert(g.income().gross.rice>lower.income().gross.rice);
 const saved=E.fromSave(g.exportSave(),[],{isSento:true});assert.equal(saved.state.command,15);assert.equal(saved.buildingLevel('keep'),200);
 assert(saved.setSentoAccess(false).ok);assert(saved.state.command<=saved.commandMax());assert.equal(saved.buildingMax('farm'),32);assert.equal(saved.state.sentoDevelopment.buildings.farm,200);
 g.state.sentoDevelopment.buildings.farm=200;const before=copy(g.state);assert.equal(g.costs('farm'),null);assert.equal(g.upgrade('farm').ok,false);assert.deepEqual(g.state,before);
});

test('Sento walls beyond32 retain their durability and saved history after leaving office',()=>{
 const g=fresh({isSento:true});g.state.sentoDevelopment.buildings.wall=100;g.state.castles.sento_gosho.wall=100;
 const options={castleId:'sento_gosho',level:1};assert.equal(E.durabilityMax({...options,wall:100})-E.durabilityMax({...options,wall:32}),68*500);
 const loaded=E.fromSave(g.exportSave(),[],{isSento:true});assert.equal(loaded.state.castles.sento_gosho.wall,200);assert.equal(loaded.castle('sento_gosho').durability.max,E.durabilityMax({castleId:'sento_gosho',level:200,wall:200}));
 assert(loaded.setSentoAccess(false).ok);const departed=E.fromSave(loaded.exportSave(),[]);assert.equal(departed.state.sentoDevelopment.buildings.wall,200);assert.equal(departed.canOwnCastle('sento_gosho'),false);assert(departed.setSentoAccess(true).ok);assert.equal(departed.buildingLevel('wall'),200);
 const forged=JSON.parse(g.exportSave());forged.state.castles.kagoshima.wall=33;assert.throws(()=>E.fromSave(forged,[],{isSento:true}));
 assert.equal(E.durabilityMax({castleId:'kiyosu',level:1,wall:100}),E.durabilityMax({castleId:'kiyosu',level:1,wall:32}));
 g.state.sentoDevelopment.buildings.wall=200;g.state.castles.sento_gosho.troops=E.ASSET_CAP;g._advanceMonth({settleRepairs:false});assert.equal(g.state.castles.sento_gosho.troops,E.ASSET_CAP);
 assert.equal(fresh().facilityUpkeep('wall',100),null);assert.equal(g.facilityUpkeep('gold_mine',100),null);
});

test('the other fifty-two facilities cannot be quoted, built or queued for Sento',()=>{
 const g=fresh({isSento:true});g.state.sentoDevelopment.buildings.keep=20;g.state.command=5;
 for(const building of D.buildings.filter(b=>!expectedIds.includes(b.id))){
  const before=copy(g.state);assert.equal(g.buildingUnlock(building.id).ok,false);assert.equal(g.costs(building.id,0),null);assert.equal(g.upgrade(building.id).ok,false);assert.deepEqual(g.state,before);
 }
});

test('legacy private development and paid work survive while Sento receives its own MAX stages',()=>{
 const normal=fresh();normal.state.buildings.keep=32;normal.state.buildings.farm=27;normal.state.buildings.gold_mine=5;normal.state.command=7;
 assert(normal.upgrade('farm').ok);assert(normal.upgrade('gold_mine').ok);const original=copy(normal.state);
 const g=E.fromSave(normal.exportSave(),[],{isSento:true});g._cpuTurn=()=>[];
 assert.deepEqual(g.state.buildings,original.buildings);assert.deepEqual(g.state.resources,original.resources);assert.deepEqual(g.state.jobs,original.jobs);
 assert.equal(g.buildingLevel('farm'),200);assert.equal(g.buildingLevel('gold_mine'),0);assert.equal(g.commandMax(),28);assert.equal(g.constructionSlots(),27);assert.equal(g.constructionJobs().length,0);
 assert.equal(g.effectiveBuildings().farm,200);assert.equal(g.effectiveBuildings().gold_mine,0);
 g._advanceRealtime(180);assert.equal(g.state.buildings.farm,28);assert.equal(g.state.buildings.gold_mine,6);assert.equal(g.state.jobs.length,0);
 assert.equal(g.effectiveBuildings().farm,200);assert.equal(g.effectiveBuildings().gold_mine,0);
 const reload=E.fromSave(g.exportSave(),[],{isSento:true});assert.equal(reload.state.buildings.farm,28);assert.equal(reload.buildingLevel('farm'),200);assert.equal(reload.state.sentoDevelopment.buildings.farm,200);
 assert(reload.setSentoAccess(false).ok);assert.equal(reload.state.buildings.farm,28);assert.equal(reload.state.buildings.gold_mine,6);assert.equal(reload.buildingLevel('farm'),28);assert.equal(reload.buildingCatalog().length,64);
});

test('verified Kyoto enhancements retain their higher levels and facilities outside the Sento catalogue',()=>{
 const g=fresh({isSento:true});g.state.buildings.keep=32;g.state.buildings.farm=32;g.state.buildings.dojo=32;
 g.state.sentoDevelopment.buildings.farm=11;const raw=copy(g.state.buildings);assert.equal(g.buildingLevel('farm'),11);assert.equal(g.effectiveBuildings().dojo,0);
 assert(g.setCourtEstateProjection(projection(g)).ok);assert.equal(g.effectiveBuildings().farm,30);assert.equal(g.effectiveBuildings().dojo,28);assert.equal(g.effectiveCastleLevel(g.state.home),200);assert.equal(g.courtEstateEffects().enhancements.castleLevel,27);
 assert.equal(g.buildingLevel('farm'),11);assert.equal(g.buildingLevel('dojo'),0);assert.deepEqual(g.state.buildings,raw);
 assert(g.setCourtEstateProjection(null).ok);assert.equal(g.effectiveBuildings().farm,11);assert.equal(g.effectiveBuildings().dojo,0);assert.deepEqual(g.state.buildings,raw);
});

test('own economic and combat effects use residence progress independently of legacy personal imports',()=>{
 const legacy=fresh({isSento:true}),capped=fresh({isSento:true});
 for(const b of D.buildings){legacy.state.buildings[b.id]=32;capped.state.buildings[b.id]=b.core?1:0;}
 for(const id of expectedIds){legacy.state.sentoDevelopment.buildings[id]=40;capped.state.sentoDevelopment.buildings[id]=40;}
 // Evaluation retains historical personal progress; compare rice before its rank bonus.
 assert.deepEqual(legacy.effectiveBuildings(),capped.effectiveBuildings());
 for(const key of ['gold','wood','stone'])assert.equal(legacy.income().gross[key],capped.income().gross[key]);assert.equal(legacy.income().rankRiceBonus.baseRice,capped.income().rankRiceBonus.baseRice);
 assert.equal(legacy.troopCapacity(),capped.troopCapacity());assert.equal(legacy.defensePower(legacy.state.home),capped.defensePower(capped.state.home));
 assert.equal(legacy.researchCost('commerce').gold,capped.researchCost('commerce').gold);assert.equal(legacy.diplomacyCost().gold,capped.diplomacyCost().gold);
});

test('facility ledger filters a full global catalogue and shows active Sento levels',()=>{
 const g=fresh({isSento:true});g.state.buildings.farm=32;g.state.buildings.gold_mine=32;g.state.sentoDevelopment.buildings.farm=20;
 const rows=Management.facilityRows(g,D.buildings);assert.equal(rows.length,12);assert.deepEqual(rows.map(row=>row.building.id),expectedIds);assert(rows.every(row=>row.maximum===200));
 const farm=rows.find(row=>row.building.id==='farm');assert.equal(farm.level,20);assert.equal(farm.status,'funded');assert(farm.cost.gold>0);
 assert.equal(Management.facilityRows(fresh(),D.buildings).length,64);
});

test('ordination reward stays out of ordinary acquisition and only owns its fixed U variant',()=>{
 const special={id:'special_goshirakawa_hoo',name:'後白河法皇',rank:'U',rarity:'U',cloisteredReward:true,clan:'仙洞御所',lead:100,valor:100,intellect:100,politics:100,skill:'commander'};
 const g=fresh({officers:[special],isSento:true});assert.deepEqual(g.state.officers,[]);assert(D.ranks.every(rank=>!g.gachaPool(rank).length));assert.equal(g.canRecruitOfficer(special.id).ok,false);assert.match(g.canRecruitOfficer(special.id).reason,/法皇への就任/);
 assert.equal(g.canOwnOfficerVariant(special.id,'U'),true);assert.equal(g.canOwnOfficerVariant(special.id,'D'),false);assert.equal(g.collection().totalVariants,1);
 g._grantOfficerVariant(special.id,'U');const view=g.officer(special.id);for(const stat of ['lead','valor','intellect','politics'])assert.equal(view[stat],100);
 const restored=E.fromSave(g.exportSave(),[special],{isSento:true});assert(restored.ownsVariant(special.id,'U'));assert.equal(restored.collection().variants,1);
 const forged=JSON.parse(g.exportSave());forged.state.officerVariants.push(special.id+':D');assert.throws(()=>E.fromSave(forged,[special],{isSento:true}));
});

for(const [name,run] of tests){run();console.log('PASS '+name);}console.log(tests.length+' Sento construction and ordination-reward scenarios passed.');
