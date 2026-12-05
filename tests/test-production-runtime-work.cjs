/* Production clocks avoid display forecasts while preserving paid repairs. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('../tools/audit-economy.cjs');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function damage(game,id=game.state.home){
 const row=game.state.castles[id],max=game.castle(id).durability.max;
 row.durability={version:1,current:Math.floor(max/2),max,updatedElapsedMs:game.state.turn*60000+Math.round(game.state.realtime.elapsed*1000)};
}
function observeRepairs(game){
 const original=game.repairQuote.bind(game),calls=[];
 game.repairQuote=options=>{calls.push({turn:game.state.turn,elapsed:game.state.realtime.elapsed,options});return original(options);};
 return calls;
}

test('fractional clock ticks accrue resources without constructing any repair forecast',()=>{
 const game=fixture(8,3),reference=E.fromSave(game.exportSave(),officers);reference._cpuTurn=()=>[];
 for(const id of game.ownedCastleIds())damage(game,id);
 const calls=observeRepairs(game),start=structuredClone(game.state);
 for(let i=0;i<120;i++){game._advanceRealtime(.25);reference._advanceRealtime(.25);}
 assert.equal(calls.length,0,'repair forecasts are unrelated to continuous resource accrual');
 assert.deepEqual(game.state.resources,reference.state.resources);
 assert.deepEqual(game.state.repair.spent,{wood:0,stone:0});
 for(const id of game.ownedCastleIds())assert.deepEqual(game.state.castles[id].durability,start.castles[id].durability);
 const before=structuredClone(game.state),forecast=game.income();
 assert.equal(calls.length,1);assert(forecast.repair.repairedHP>0);
 for(const key of D.resources)assert.equal(forecast.net[key],forecast.operatingNet[key]-forecast.repairUpkeep[key]);
 assert.deepEqual(game.state,before,'viewing the monthly forecast does not spend its materials');
 game._advanceRealtime(30);reference._advanceRealtime(30);
 assert.equal(game.state.repair.settledTurn,1);
 for(const key of ['wood','stone'])assert.equal(reference.state.resources[key]-game.state.resources[key],game.state.repair.spent[key]);
 assert(game.state.repair.spent.wood>0);assert(game.state.repair.spent.stone>0);
 const settled=structuredClone(game.state);assert.equal(game.settleMonthlyRepairs().changed,false);assert.deepEqual(game.state,settled);
});

test('unrecorded healthy castles skip repair options while damaged and malformed records remain checked',()=>{
 const game=fixture(8,15),options=game._castleDurabilityOptions.bind(game);let optionReads=0;
 game._castleDurabilityOptions=(...args)=>{optionReads++;return options(...args);};
 assert.equal(game.repairQuote().requestedHP,0);assert.equal(optionReads,0);
 damage(game);optionReads=0;assert(game.repairQuote().requestedHP>0);assert.equal(optionReads,1);
 const record=game.state.castles[game.state.home].durability;
 record.updatedElapsedMs=120001;assert.equal(game.repairQuote({elapsedMs:60000}).requestedHP,0);
 record.updatedElapsedMs=undefined;assert.throws(()=>game.repairQuote(),/耐久/,'invalid records must still fail validation');
});

test('ownership edits and privileged home changes affect the next production and repair read',()=>{
 const game=fixture(8,3),id=game.ownedCastleIds().find(id=>id!==game.state.home);damage(game,id);
 const initial=game.income();assert(initial.repair.allocations.some(row=>row.id===id));
 game.state.castles[id].owner='別の家';
 const removed=game.income();assert(!removed.repair.allocations.some(row=>row.id===id));assert(removed.gross.gold<initial.gross.gold);
 game.state.castles[id].owner=game.state.clan;assert.deepEqual(game.income(),initial);
 const before=game.state.resources.gold,rate=initial.operatingNet.gold;game._advanceRealtime(1);
 assert.equal(game.state.resources.gold-before,Math.trunc(rate/60+1e-9));
 assert(game.setRoleAccess({isSecondaryOperator:true}).ok);
 const imperial=game.income();assert.equal(game.state.home,D.muromachiBaseId);
 assert.equal(imperial.rankRiceBonus.rankIndex,D.evaluationRanks.length-1);
 game.state.muromachiDevelopment.buildings.market++;
 assert(game.income().gross.gold>imperial.gross.gold,'same-object facility changes are not cached across ticks');
});

test('construction, monthly deficits and material-limited repairs match fractional ticks through reloads',()=>{
 const roles=[{}, {isAdmin:true}, {isDeputy:true}, {isSento:true}, {isSento:true,isDeputy:true}, {isSecondaryOperator:true}];
 for(const role of roles){
  const source=new E({clan:'武田家',officers,seed:75,...role,productionEvidence:false});source._cpuTurn=()=>[];
  source.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
  const completedTown=role.isAdmin||role.isSento;
  if(completedTown)source.state.castles.nijo.owner=source.state.clan;
  const work=completedTown?source.upgradeCastle('nijo'):source.upgrade('farm');
  assert(work.ok);damage(source);source.state.resources.wood=0;source.state.resources.stone=0;
  // Completed Lv200/256 towns can support the smaller army used by other residences.
  const initialTroops=completedTown?10000000:1000000;
  source.state.troops=initialTroops;
  const snapshot=source.exportSave(),load=save=>{const game=E.fromSave(save,officers,{...role,productionEvidence:false});game._cpuTurn=()=>[];return game;};
  const whole=load(snapshot);let parts=load(snapshot);
  whole._advanceRealtime(120);
  for(let i=0;i<480;i++){parts._advanceRealtime(.25);if(i===238)parts=load(parts.exportSave());}
  const a=structuredClone(whole.state),b=structuredClone(parts.state);
  for(const key of D.resources){assert(Math.abs(a.realtime.incomeRemainders[key]-b.realtime.incomeRemainders[key])<1e-7);b.realtime.incomeRemainders[key]=a.realtime.incomeRemainders[key];}
  assert.deepEqual(a,b,JSON.stringify(role));
  assert.equal(whole.state.repair.settledTurn,2);assert(whole.state.stats[completedTown?'castleUpgrades':'upgrades']>0);assert(whole.state.troops<initialTroops);
 }
});
console.log(checks+' production-runtime correctness/work groups passed.');
