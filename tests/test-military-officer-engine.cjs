'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js');
const roster={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),roster);
const officers=JSON.parse(JSON.stringify(roster.window.SENGOKU_OFFICERS));
const fresh=(options={})=>new E({officers,clan:'織田家',seed:1,...options});
const copy=v=>JSON.parse(JSON.stringify(v));
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function stronger(normal,appointed){assert(Math.abs(appointed-normal*1.5)<=1,`${normal} → ${appointed}`);}

test('military appointment is independent authenticated metadata and cannot be imported',()=>{
 const g=fresh({isMilitaryOfficer:true});assert.equal(g.isMilitaryOfficer,true);assert.equal(g.militaryStrengthMultiplier(),1.5);
 assert.equal(g.isAdmin,false);assert.equal(g.isStaff,false);assert.equal(g.isSecondaryOperator,false);
 const saved=JSON.parse(g.exportSave());assert(!JSON.stringify(saved).includes('isMilitaryOfficer'));
 saved.isMilitaryOfficer=true;saved.state.isMilitaryOfficer=true;saved.state.militaryTitle='武官';saved.state.entitlements={isMilitaryOfficer:true};
 assert.equal(E.fromSave(saved,officers).isMilitaryOfficer,false);
 assert.equal(E.fromSave(saved,officers,{isMilitaryOfficer:true}).isMilitaryOfficer,true);
 assert.equal(fresh({isMilitaryOfficer:'true'}).isMilitaryOfficer,false);
 const before=copy(g.state);assert.equal(g.setMilitaryOfficerAccess(true).changed,false);assert.equal(g.setMilitaryOfficerAccess('true').ok,false);
 assert(g.setMilitaryOfficerAccess(false).changed);assert.deepEqual(g.state,before);assert.equal(g.militaryStrengthMultiplier(),1);
 for(const role of ['isAdmin','isStaff','isDeputy','isSento'])assert(fresh({[role]:true,isMilitaryOfficer:true}).isMilitaryOfficer,role+' can hold a supplemental military office');
});
test('appointment strengthens castle and roaming attacks once without changing troops or costs',()=>{
 const g=fresh(),troops=g.state.troops;
 const first=g.previewBattle(g.adjacentTargets()[0].id,'balanced',1000),roaming=g.previewRoamingBattle(g.roamingEncounters()[0].id,'balanced',1000);
 g.setMilitaryOfficerAccess(true);
 const next=g.previewBattle(g.adjacentTargets()[0].id,'balanced',1000),nextRoaming=g.previewRoamingBattle(g.roamingEncounters()[0].id,'balanced',1000);
 stronger(first.attackPower,next.attackPower);stronger(roaming.attackPower,nextRoaming.attackPower);
 assert.equal(next.foodCost,first.foodCost);assert.equal(next.defensePower,first.defensePower);assert.equal(nextRoaming.enemyPower,roaming.enemyPower);assert.equal(g.state.troops,troops);
 g.setMilitaryOfficerAccess(true);assert.equal(g.previewBattle(g.adjacentTargets()[0].id,'balanced',1000).attackPower,next.attackPower);
 g.setMilitaryOfficerAccess(false);assert.equal(g.previewBattle(g.adjacentTargets()[0].id,'balanced',1000).attackPower,first.attackPower);
});
test('army simulations preserve current military authority and remove it after dismissal',()=>{
 const g=fresh(),castleId=g.adjacentTargets()[0].id,before=copy(g.state);
 const normal=g.simulateArmy({castleId,troops:1000});assert(normal.ok);
 for(const appointed of [true,true,false]){
  g.setMilitaryOfficerAccess(appointed);
  for(const {id:tactic} of g.data.tactics){
   const preview=g.previewBattle(castleId,tactic,1000),simulation=g.simulateArmy({castleId,tactic,troops:1000});
   assert(simulation.simulation);assert.equal(simulation.attackPower,preview.attackPower);assert.equal(simulation.winChance,preview.winChance);assert.equal(simulation.foodCost,preview.foodCost);
   assert.deepEqual(g.state,before,'simulating must not alter the live army, troops, progress, or resources');
  }
  const simulated=g.simulateArmy({castleId,troops:1000});
  if(appointed)stronger(normal.attackPower,simulated.attackPower);else assert.equal(simulated.attackPower,normal.attackPower);
 }
});
test('battle analysis includes the military multiplier exactly once and factors reproduce attack power',()=>{
 const g=fresh(),castleId=g.adjacentTargets()[0].id;
 for(const appointed of [false,true,true,false]){
  g.setMilitaryOfficerAccess(appointed);
  for(const {id:tactic} of g.data.tactics){
   const analysis=g.battleAnalysis(castleId,tactic,1000),factors=analysis.factors.filter(factor=>factor.label==='武官');
   assert.deepEqual(factors,appointed?[{label:'武官',multiplier:1.5}]:[]);
   assert.equal(Math.round(analysis.factors.reduce((power,factor)=>power*factor.multiplier,1)),analysis.attackPower);
  }
 }
});
test('only the appointed owners castle and branch defenses receive the bonus',()=>{
 const g=fresh(),s=g.state;s.castles.osaka.owner=s.clan;s.branches=[{id:'osaka_north',parentCastleId:'osaka',direction:'north',level:2,stationedTroops:500}];
 const own=g.defensePower(s.home),outpost=g.defensePower('osaka'),enemy=g.defensePower(g.adjacentTargets()[0].id),branch=g.branchDefense('osaka_north');assert(branch);
 g.setMilitaryOfficerAccess(true);stronger(own,g.defensePower(s.home));stronger(outpost,g.defensePower('osaka'));stronger(branch.power,g.branchDefense('osaka_north').power);assert.equal(g.defensePower(g.adjacentTargets()[0].id),enemy);
 s.castles.osaka.owner='在地衆';const enemyBranch=g.branchDefense('osaka_north').power;g.setMilitaryOfficerAccess(false);assert.equal(g.branchDefense('osaka_north').power,enemyBranch);
});
test('military status at arrival changes cached march power without compounding or persisting authority',()=>{
 for(const [atDeparture,atArrival] of [[false,true],[true,false],[true,true]]){
  const g=fresh({isMilitaryOfficer:atDeparture}),result=g.departRoamingBattle('road_scouts','balanced',1000,{requestId:'military-march',campaignId:g.state.walking.campaignId,sequence:0});assert(result.ok,result.message);
  const march=copy(g.state.march),saved=g.exportSave();assert.equal(march.profile.militaryStrengthMultiplier,atDeparture?1.5:1);
  const restored=E.fromSave(saved,officers,{isMilitaryOfficer:atArrival});restored.state.turn=Math.floor(march.arrivesElapsedMs/60000);restored.state.realtime.elapsed=(march.arrivesElapsedMs%60000)/1000;
  const settled=restored.resolveDueMarches();assert.equal(settled.length,1);const battle=restored.state.marchHistory[0].battle;
  assert.equal(battle.attackPower,Math.round(march.profile.attackPower/(atDeparture?1.5:1)*(atArrival?1.5:1)));
 }
});
test('older marches remain readable and malformed strength metadata is rejected',()=>{
 const g=fresh();assert(g.departAttack(g.adjacentTargets()[0].id,'balanced',1000).ok);const saved=JSON.parse(g.exportSave());delete saved.state.march.profile.militaryStrengthMultiplier;
 assert(E.fromSave(saved,officers));saved.state.march.profile.militaryStrengthMultiplier=999;assert.throws(()=>E.fromSave(saved,officers),/進軍/);
});
console.log(JSON.stringify({ok:true,checks}));
