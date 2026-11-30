/* Reuse only immutable candidate inputs; each user action still reads live state. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {officers}=require('../tools/audit-economy.cjs');
const {battleFixture,scenarios,readCounts}=require('../tools/benchmark-battle-advice.cjs');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function frozen(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);for(const item of Object.values(value))frozen(item);}return value;}
function sameAsIndependentReads(game,options){
  const before=JSON.stringify(game.state),result=game.adviseBattle(options);
  assert.deepEqual(result,game._adviseBattle(options));
  assert.equal(JSON.stringify(game.state),before);
  return result;
}

test('all tactics, branches and roaming advice retain the exact independently calculated answer',()=>{
  for(const role of [{},{isAdmin:true},{isDeputy:true},{isSento:true}]){
    const game=new E({officers,seed:4915,...role});
    game.state.troops=500000;game.state.resources.rice=E.ASSET_CAP;
    game.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:20,fallen:false}];
    frozen(game.state);game.random=()=>{throw Error('Advice cannot draw RNG');};
    for(const options of scenarios)for(const style of ['balanced','conserve','rapid'])sameAsIndependentReads(game,{...options,style});
  }
});

test('hundreds of troop candidates use one army and military-facility read per advice',()=>{
  for(const options of scenarios){
    const game=battleFixture(),independent=readCounts(game,options,()=>game._adviseBattle(options)),batched=readCounts(game,options);
    assert.deepEqual(batched.result,independent.result);assert(batched.result.ok);
    assert(independent.counts.armyStats>100);assert.equal(batched.counts.armyStats,1);
    assert.equal(batched.counts._facilityEffect,1);
    assert(batched.counts.officer<=9);assert(batched.counts._attackTravel<=2);
    assert(batched.counts.branch<=D.tactics.length+3);assert(batched.counts.troopCapacity<=2);
  }
});

test('an automatic strategy shares combat reads across different targets without changing its exact decision',()=>{
  const game=battleFixture(),policy=game.compileStrategy('兵を温存').policy,before=JSON.stringify(game.state);
  const independent=readCounts(game,null,()=>game._planStrategy(policy)),batched=readCounts(game,null,()=>game.planStrategy(policy));
  assert.equal(batched.result.action,'attack');assert.deepEqual(batched.result,independent.result);
  assert(independent.counts.armyStats>100);assert.equal(batched.counts.armyStats,1);assert.equal(batched.counts._facilityEffect,1);
  assert(batched.counts._attackTravel<independent.counts._attackTravel/10);
  assert.equal(JSON.stringify(game.state),before);
  game.state.castles[batched.result.castleId].troops=E.ASSET_CAP;
  assert.deepEqual(game.planStrategy(policy),game._planStrategy(policy));
  assert.equal(game.executeStrategy(policy,batched.result).code,'STRATEGY_CHANGED');
});

test('rank, health, army, facility, target and source edits are visible on the next advice',()=>{
  const game=battleFixture(),options={mode:'castle',targetId:'saga',sourceCastleId:game.state.home};
  const initial=sameAsIndependentReads(game,options);
  const id=game.state.army[0],variant=game.state.officerVariants.findIndex(value=>value===id+':U');
  if(variant>=0)game.state.officerVariants[variant]=id+':D';
  sameAsIndependentReads(game,options);
  game.state.officerHealth.values[id]=0;sameAsIndependentReads(game,options);
  game.state.army[0]=game.state.officers[20];sameAsIndependentReads(game,options);
  game.state.buildings.dojo++;sameAsIndependentReads(game,options);
  game.state.castles.saga.troops=E.ASSET_CAP;
  const tougher=sameAsIndependentReads(game,options);assert.notDeepEqual(tougher,initial);
  game.state.castles[game.state.home].owner='在地衆';
  assert.equal(sameAsIndependentReads(game,options).ok,false);
  game.state=structuredClone(battleFixture().state);sameAsIndependentReads(game,options);
  game.setAdminAccess(true);sameAsIndependentReads(game,{...options,sourceCastleId:undefined});
});

test('roaming capacity, deployment availability and branch lifecycle are never retained between requests',()=>{
  const game=battleFixture(),options={mode:'roaming',targetId:'road_scouts',deploymentUnit:{unitId:'wild_1_kiyosu_0',castleId:'kiyosu',encounterId:'road_scouts',deploymentRevision:1,slot:0,troops:400,available:true}};
  assert(sameAsIndependentReads(game,options).ok);
  options.deploymentUnit.troops=800;sameAsIndependentReads(game,options);
  options.deploymentUnit.available=false;assert.equal(sameAsIndependentReads(game,options).ok,false);
  game.state.branches[0].fallen=true;assert.equal(sameAsIndependentReads(game,scenarios[1]).code,'BRANCH_FALLEN');
  game.state.branches[0].fallen=false;game.state.branches[0].stationedTroops=500000;sameAsIndependentReads(game,scenarios[1]);
  game.state.resources.rice=0;assert.equal(sameAsIndependentReads(game,scenarios[0]).ok,false);
});

test('a failed read releases its scope before a manual forecast or the next advice',()=>{
  const game=battleFixture(),options=scenarios[0],route=game._attackTravel;
  game._attackTravel=()=>{throw Error('interrupted preview');};
  assert.throws(()=>game.adviseBattle(options),/interrupted preview/);game._attackTravel=route;
  const initial=game.previewBattle('saga','balanced',10000);
  game.state.castles.saga.troops*=2;
  const changed=game.previewBattle('saga','balanced',10000);
  assert(changed.defensePower>initial.defensePower);sameAsIndependentReads(game,options);
  const other=battleFixture();other.state.castles.saga.troops=9000000;
  assert.notDeepEqual(other.adviseBattle(options),game.adviseBattle(options));
});

test('unavailable advice stays lazy and never authorizes a battle',()=>{
  for(const mutate of [game=>game.state.command=0,game=>game.state.troops=299,game=>game.state.gameOver=true]){
    const game=battleFixture();mutate(game);
    const measured=readCounts(game,scenarios[0]);assert.equal(measured.result.ok,false);assert.equal(measured.counts.armyStats,0);
  }
  const game=battleFixture(),before=JSON.stringify(game.state);
  for(const options of [null,[],{},...scenarios.map(options=>({...options,targetId:'missing'}))])sameAsIndependentReads(game,options);
  assert.equal(JSON.stringify(game.state),before);
  assert.equal(game.previewBattle(Symbol('missing')).ok,false);
  assert.equal(game.previewBattle('saga','balanced',1000,Symbol('source')).ok,false);
});

console.log(checks+' battle-advice read correctness/performance groups passed.');
