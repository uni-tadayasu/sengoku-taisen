/* Budget candidate scoring matches the full ledger without rebuilding it. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('../tools/audit-economy.cjs');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function developed(role={}){
 const game=new E({officers,seed:4915,...role});
 game.state.officers=officers.map(row=>row.id);game.state.officerVariants=officers.flatMap(row=>D.ranks.filter(rank=>game.canOwnOfficerVariant(row.id,rank)).map(rank=>row.id+':'+rank));
 game.state.army=officers.slice(0,3).map(row=>row.id);
 for(const building of D.buildings)game.state.buildings[building.id]=1;
 if(game.state.sentoDevelopment)for(const id of Object.keys(game.state.sentoDevelopment.buildings))game.state.sentoDevelopment.buildings[id]=3;
 if(game.state.muromachiDevelopment)for(const id of Object.keys(game.state.muromachiDevelopment.buildings))game.state.muromachiDevelopment.buildings[id]=4;
 return game;
}

test('candidate gold matches complete ledgers across law multipliers, roles and removals',()=>{
 for(const role of [{},{isAdmin:true},{isDeputy:true},{isSento:true},{isSecondaryOperator:true}]){
  const game=developed(role),assignments=Object.fromEntries(D.buildings.map((row,index)=>[row.id,officers[index+3].id])),before=structuredClone(game.state);
  for(const percent of [-75,0,13,100])for(const multiplier of [.5,1,1.5]){
   const neutral=game.getWorldRuleEffects();game.getWorldRuleEffects=()=>({...neutral,production:{...neutral.production,gold:percent}});game.getMuromachiProductionMultiplier=()=>multiplier;
   const original=game.income({governors:assignments}),read=game._governorBudgetGoldReader(assignments,original);
   for(let keep=0;keep<=64;keep+=4){const proposed=Object.fromEntries(Object.entries(assignments).filter((_,index)=>index<keep));assert.equal(read(proposed),game.income({governors:proposed}).rawNet.gold,JSON.stringify({role,percent,multiplier,keep}));}
  }
  assert.deepEqual(game.state,before);
 }
});

test('whole-gold rounding, duplicate salary recipients and missing officers retain full-ledger behavior',()=>{
 const game=fixture(8,3),id=game.state.officers[0],assignments={market:id,mint:id,farm:'missing'};
 const read=game._governorBudgetGoldReader(assignments,game.income({governors:assignments}));
 for(const proposal of [assignments,{market:id},{mint:id},{farm:'missing'},{}])assert.equal(read(proposal),game.income({governors:proposal}).rawNet.gold);
});

test('a deficit with all 64 facilities needs only its initial and final full ledgers',()=>{
 const game=developed();game.state.troops=50000;const before=structuredClone(game.state),income=game.income.bind(game);let fullLedgers=0;
 game.income=function(...args){fullLedgers++;return income(...args);};
 const plan=game.planGovernorAssignments();assert(plan.ok);assert(plan.budgetLimitedCount>40);assert.equal(fullLedgers,2);
 const final=income({governors:plan.governors});assert.equal(plan.projectedNetGold,final.net.gold);assert.equal(plan.projectedRawNetGold,final.rawNet.gold);assert.equal(plan.monthlySalary,final.governorSalary.gold);assert.deepEqual(game.state,before);
});
console.log(checks+' governor budget-work groups passed.');
