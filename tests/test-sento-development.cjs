'use strict';
const assert=require('node:assert/strict');
globalThis.window=globalThis;require('../officers-data.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const officers=globalThis.SENGOKU_OFFICERS,ids=D.sentoRules.facilityIds,roles={isSento:true,isDeputy:true},clone=structuredClone;
let count=0;function test(name,run){run();count++;console.log('PASS '+name);}
function rich(options={}){const g=new E({officers,clan:'島津家',seed:517,...options});g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};g._cpuTurn=()=>[];return g;}
function read(g,access=roles){const result=E.fromSave(g.exportSave(),officers,access);result._cpuTurn=()=>[];return result;}
function developed(){const g=rich({isDeputy:true});for(const id of ids)g.state.buildings[id]=20;g.state.buildings.keep=32;g.state.buildings.farm=27;g.state.buildings.wall=27;g.state.command=7;return g;}

test('a developed former town receives twelve independent MAX facilities without changing its assets',()=>{
  const old=developed(),before=clone(old.state),g=read(old);
  assert.deepEqual(g.state.buildings,before.buildings);assert.deepEqual(g.state.resources,before.resources);
  assert.deepEqual(g.state.castles.kagoshima,before.castles.kagoshima);assert.equal(g.state.troops,before.troops);
  assert.deepEqual(g.state.sentoDevelopment,{version:1,buildings:Object.fromEntries(ids.map(id=>[id,200])),jobs:[]});
  for(const id of ids){assert.equal(g.buildingLevel(id),200,id);assert.equal(g.buildingUnlock(id).ok,true,id);assert.equal(g.buildingUnlock(id).requiredLevel,1,id);assert.equal(g.costs(id),null,id);}
  assert.equal(g.commandMax(),28);assert.equal(g.constructionSlots(),27);
});

test('MAX Sento facilities cannot charge resources or start another private stage',()=>{
  const old=developed(),g=read(old),fresh=rich(roles),before=clone(g.state);
  assert.deepEqual(g.costs('farm'),fresh.costs('farm'));assert.equal(g.costs('farm'),null);assert.equal(g.upgrade('farm').ok,false);
  assert.deepEqual(g.state,before);assert.equal(g.state.jobs.length,0);assert.equal(g.state.sentoDevelopment.jobs.length,0);
  assert.equal(read(g).buildingLevel('farm'),200);
});

test('old paid work and new Sento queues for the same facility finish independently on one shared clock',()=>{
  const old=developed();assert(old.upgrade('farm').ok);const g=read(old),oldQueue=clone(g.state.jobs);
  assert.equal(g.constructionJobs().length,0);assert.equal(g.constructionChains(),1);
  g.state.sentoDevelopment.buildings.farm=1; // An older client may still hold a previously paid private queue.
  assert(g.upgrade('farm').ok);assert(g.upgrade('farm').ok);assert.equal(g.constructionJobs().length,2);assert.equal(g.constructionChains(),2);
  assert.deepEqual(g.state.jobs,oldQueue);g._advanceRealtime(90);
  assert.equal(g.state.buildings.farm,27);assert.equal(g.buildingLevel('farm'),2);assert.equal(g.state.jobs[0].remainingSeconds,90);assert.equal(g.state.sentoDevelopment.jobs[0].remainingSeconds,30);
  const restored=read(g);restored._advanceRealtime(90);
  assert.equal(restored.state.buildings.farm,28);assert.equal(restored.buildingLevel('farm'),200);
  assert.deepEqual(restored.state.jobs,[]);assert.deepEqual(restored.state.sentoDevelopment.jobs,[]);assert.equal(restored.state.turn,3);
});

test('paid wall upgrades reach the original castle and Sento independently',()=>{
  const old=developed();assert(old.upgrade('wall').ok);const g=read(old);
  assert.equal(g.upgrade('wall').ok,false);g._advanceRealtime(180);
  assert.equal(g.state.buildings.wall,28);assert.equal(g.state.sentoDevelopment.buildings.wall,200);
  assert.equal(g.state.castles.kagoshima.wall,28);assert.equal(g.state.castles.sento_gosho.wall,200);
});

test('Sento holds its completed castle while other paid castle work survives refresh and reload',()=>{
  for(const access of [{isSento:true},roles]){
    const g=rich(access),id='nijo';g.state.castles[id].owner=g.state.clan;
    assert.equal(g.castle('sento_gosho').level,200);assert.equal(g.upgradeCastle('sento_gosho').ok,false);
    const before=clone(g.state.resources),command=g.state.command,cost=g.castleUpgradeCost(id),personal=clone(g.state.buildings),kagoshima=clone(g.state.castles.kagoshima);
    assert(g.upgradeCastle(id).ok);assert.equal(g.state.command,command-1);
    for(const key of D.resources)assert.equal(g.state.resources[key],before[key]-(cost[key]||0));
    assert.equal(g.constructionChains(),1);assert.equal(g.constructionJobs().find(job=>job.id===id).targetLevel,2);
    const paid=clone(g.state);assert.equal(g.upgradeCastle(id).ok,false);assert.deepEqual(g.state,paid);
    g._advanceRealtime(23);assert(g.setRoleAccess(access).ok);assert(g.setRoleAccess(access).ok);
    const pending=clone(g.state.jobs),loaded=read(g,access);assert.deepEqual(loaded.state.jobs,pending);assert.equal(loaded.state.jobs[0].remainingSeconds,cost.seconds-23);assert.equal(loaded.castle(id).level,1);
    loaded._advanceRealtime(cost.seconds-23);assert.equal(loaded.castle(id).level,2);assert.equal(loaded.state.jobs.length,0);assert.equal(loaded.state.stats.castleUpgrades,1);
    const completedDefense=loaded.defensePower(id);loaded.state.castles[id].level=1;assert(completedDefense>loaded.defensePower(id));loaded.state.castles[id].level=2;
    assert.deepEqual(loaded.state.buildings,personal);assert.equal(loaded.state.castles.kagoshima.level,kagoshima.level);
    const finished=read(loaded,access);assert.equal(finished.castle(id).level,2);assert.equal(finished.state.stats.castleUpgrades,1);assert.equal(finished.state.jobs.length,0);
    finished._settleCycle(finished.state.cycle.index+1);assert.equal(finished.castle('sento_gosho').level,200);
  }
});

test('past Sento castle work is superseded while other paid construction is preserved',()=>{
  const g=rich({isSento:true});g.state.sentoDevelopment.buildings.farm=1;assert(g.upgrade('farm').ok);
  const raw=JSON.parse(g.exportSave());raw.state.castles.sento_gosho.level=127;
  raw.state.jobs.push({kind:'castle',id:'sento_gosho',targetLevel:128,total:3,remaining:2,totalSeconds:180,remainingSeconds:110});
  const loaded=E.fromSave(raw,officers,{isSento:true});
  assert.equal(loaded.castle('sento_gosho').level,200);
  assert.equal(loaded.state.jobs.length,0);
  assert.deepEqual(loaded.state.sentoDevelopment.jobs,[]);assert.equal(loaded.buildingLevel('farm'),200);
  assert.deepEqual(loaded.state.resources,raw.state.resources);
  assert.deepEqual(read(loaded,{isSento:true}).state,loaded.state);
});

test('Sento holders share facility slots with other castles and refuse unaffordable or unauthorized upgrades atomically',()=>{
  const g=rich(roles);g.state.castles.nijo.owner=g.state.clan;assert(g.upgradeCastle('nijo').ok);assert.equal(g.upgrade('farm').ok,false);assert.equal(g.constructionChains(),1);
  const full=clone(g.state);assert.equal(g.upgrade('market').ok,false);assert.deepEqual(g.state,full);assert.equal(read(g).constructionChains(),1);
  for(const setup of [g=>{g.state.resources.gold=0;},g=>{g.state.command=0;}]){
    const blocked=rich(roles);blocked.state.castles.nijo.owner=blocked.state.clan;setup(blocked);const before=clone(blocked.state);assert.equal(blocked.upgradeCastle('nijo').ok,false);assert.deepEqual(blocked.state,before);
  }
  const ordinary=rich();ordinary.state.castles.sento_gosho.owner=ordinary.state.clan;const before=clone(ordinary.state);
  assert.equal(ordinary.upgradeCastle('sento_gosho').ok,false);assert.deepEqual(ordinary.state,before);
});

test('ordination, repeated role refresh, reload and world-cycle settlement never initialize completed Sento stages again',()=>{
  const g=read(developed());assert.equal(g.upgrade('farm').ok,false);g._advanceRealtime(60);
  for(let repeat=0;repeat<3;repeat++){assert(g.setRoleAccess(roles).ok);assert.equal(g.buildingLevel('farm'),200);}
  const before=clone(g.state.sentoDevelopment),restored=read(g);assert.deepEqual(restored.state.sentoDevelopment,before);
  restored._settleCycle(restored.state.cycle.index+1);assert.deepEqual(restored.state.sentoDevelopment,before);assert.equal(restored.state.home,'sento_gosho');assert.equal(restored.state.castles.kagoshima.owner,restored.state.clan);
});

test('leaving Sento keeps paid imperial work progressing and re-entry restores it without replacing the original town',()=>{
  const g=read(developed());g.state.sentoDevelopment.buildings.farm=1;assert(g.upgrade('farm').ok);g._advanceRealtime(30);const privateBuildings=clone(g.state.buildings);
  assert(g.setSentoAccess(false).ok);assert.equal(g.state.home,'kagoshima');assert.equal(g.buildingLevel('farm'),27);assert.equal(g.constructionJobs().length,0);
  const away=read(g,{isDeputy:true});away._advanceRealtime(30);
  assert.equal(away.state.sentoDevelopment.buildings.farm,2);assert.deepEqual(away.state.sentoDevelopment.jobs,[]);assert.deepEqual(away.state.buildings,privateBuildings);
  assert(away.setSentoAccess(true).ok);assert.equal(away.buildingLevel('farm'),200);assert.equal(away.state.home,'sento_gosho');assert.deepEqual(away.state.buildings,privateBuildings);
});

test('old Sento saves migrate once without treating their inherited level twenty as newly earned Sento construction',()=>{
  const old=rich(roles),raw=JSON.parse(old.exportSave());delete raw.state.sentoDevelopment;
  for(const id of ids)raw.state.buildings[id]=20;
  raw.state.buildings.farm=27;raw.state.command=5;
  const g=E.fromSave(raw,officers,roles);assert.equal(g.buildingLevel('farm'),200);assert.equal(g.state.buildings.farm,27);assert.equal(g.state.command,5);
  assert.equal(g.upgrade('farm').ok,false);g._cpuTurn=()=>[];g._advanceRealtime(60);assert.equal(read(g).buildingLevel('farm'),200);assert.equal(read(g).state.buildings.farm,27);
});

test('a governor at a new Sento facility survives save loading when the former town has no matching facility',()=>{
  const g=rich(roles),officer=g.state.officers.find(id=>!g.state.army.includes(id));assert(officer);assert.equal(g.state.buildings.library,0);
  assert(g.assignGovernor('library',officer).ok);const loaded=read(g);assert.equal(loaded.state.governors.library,officer);
  assert(loaded.setSentoAccess(false).ok);const departed=read(loaded,{isDeputy:true});assert.equal(departed.state.governors.library,officer);
  assert(departed.setSentoAccess(true).ok);assert.equal(departed.state.governors.library,officer);
});

test('dedicated keep controls command capacity even with a legacy staffService marker',()=>{
  const g=rich(roles);g.state.sentoDevelopment.buildings.keep=20;g.state.command=5;g.state.staffService={baseId:'kyoto_gosho'};
  const loaded=read(g);assert.equal(loaded.state.buildings.keep,2);assert.equal(loaded.state.command,5);assert.equal(loaded.commandMax(),28);
  const departed=read(g,{isDeputy:true});assert.equal(departed.state.command,3);assert.equal(departed.state.sentoDevelopment.buildings.keep,20);
});

test('imperial castle work uses its earned slots while preserving former-town paid queues across reload and departure',()=>{
  const old=rich({isDeputy:true});assert(old.upgrade('farm').ok);assert(old.upgrade('market').ok);
  const g=read(old);g.state.sentoDevelopment.buildings.keep=20;g.state.command=5;
  const castles=D.castles.filter(c=>g.canOwnCastle(c.id)&&c.id!=='sento_gosho').slice(0,2);
  for(const castle of castles){g.state.castles[castle.id].owner=g.state.clan;assert(g.upgradeCastle(castle.id).ok,castle.id);}
  assert.equal(g.state.buildings.keep,2);assert.equal(g.constructionChains(),4);assert.equal(g.state.jobs.length,4);assert.equal(g.upgrade('farm').ok,false);
  const loaded=read(g);assert.equal(loaded.constructionChains(),4);assert.equal(loaded.state.jobs.length,4);
  const departed=read(loaded,{isDeputy:true});assert.equal(departed.constructionSlots(),2);assert.equal(departed.state.jobs.length,4);assert.equal(read(departed,{isDeputy:true}).state.jobs.length,4);
  departed._advanceRealtime(60);assert.equal(departed.state.buildings.farm,3);assert.equal(departed.state.buildings.market,3);assert.equal(departed.state.jobs.length,0);
});

test('Sento development records never grant imperial residence or deputy authority when imported without verified roles',()=>{
  const g=rich(roles),raw=JSON.parse(g.exportSave());raw.state.isSento=true;raw.state.isDeputy=true;
  const imported=E.fromSave(raw,officers);
  assert.equal(imported.isSento,false);assert.equal(imported.isDeputy,false);assert(!imported.ownedCastleIds().includes('sento_gosho'));assert(!imported.ownedCastleIds().includes('kagoshima'));
  assert.equal(imported.state.sentoDevelopment.buildings.farm,200);assert.equal(imported.buildingLevel('farm'),2);
});

test('strict development normalization rejects unknown fields, wrong stages, malformed queues and partial waiting jobs',()=>{
  const g=rich(roles);g.state.sentoDevelopment.buildings.farm=1;assert(g.upgrade('farm').ok);assert(g.upgrade('farm').ok);const valid=clone(g.state.sentoDevelopment);
  const mutations=[d=>{d.extra=true;},d=>{d.version=2;},d=>{d.buildings.farm=0;},d=>{d.buildings.farm=Number.MAX_SAFE_INTEGER+1;},d=>{delete d.buildings.wall;},d=>{d.buildings.dojo=1;},d=>{d.jobs[0].kind='castle';},d=>{d.jobs[0].targetLevel=3;},d=>{d.jobs[0].remainingSeconds=61;},d=>{d.jobs[0].totalSeconds=90;},d=>{d.jobs[0].remaining=2;},d=>{d.jobs[1].remainingSeconds=30;},d=>{d.jobs[0].extra=true;}];
  assert.equal(E.normalizeSentoDevelopment(undefined),undefined);
  const normalized=E.normalizeSentoDevelopment(valid);assert.deepEqual(normalized,valid);normalized.buildings.farm=8;assert.equal(valid.buildings.farm,1);
  for(const mutate of mutations){const invalid=clone(valid);mutate(invalid);assert.throws(()=>E.normalizeSentoDevelopment(invalid));const save=JSON.parse(g.exportSave());save.state.sentoDevelopment=invalid;assert.throws(()=>E.fromSave(save,officers,roles));}
});
console.log(count+' independent Sento development scenarios passed.');
