/* Fresh per-read governor batches keep capacity, research and defense exact. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('../tools/audit-economy.cjs');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function developed(role={}){
 const game=fixture(32,40);game.setRoleAccess(role);
 game.state.officers=officers.map(officer=>officer.id);
 game.state.officerVariants=officers.flatMap(officer=>D.ranks.filter(rank=>game.canOwnOfficerVariant(officer.id,rank)).map(rank=>officer.id+':'+rank));
 game.state.governors=Object.fromEntries(D.buildings.map((building,index)=>[building.id,officers[officers.length-1-index].id]));
 return game;
}
function independent(game,read){
 // Use the established individual governor API instead of the shared rank
 // lookup. This compares the public result, not a second capacity formula.
 const batch=game._governorViews;game._governorViews=()=>undefined;
 try{return read();}finally{game._governorViews=batch;}
}
function operations(game){return{
 capacity:()=>game.troopCapacity(),availableCapacity:()=>game.availableTroopCapacity(),
 defense:()=>game.defensePower(game.state.home),training:()=>game.trainingGain(),
 scout:()=>game.scoutCost(),diplomacy:()=>game.diplomacyCost(),
 research:()=>D.techs.map(tech=>game.researchCost(tech.id)),
 effects:()=>[...new Set(D.buildings.map(building=>building.category))].map(category=>game._facilityEffect(category))
};}
test('capacity, defense, research and diplomacy match individual reads for ordinary and privileged residences',()=>{
 for(const role of [{},{isAdmin:true},{isStaff:true},{isDeputy:true},{isSento:true},{isSento:true,isDeputy:true},{isSecondaryOperator:true}]){
  const game=developed(role);game.effectiveBuildings();
  for(const [name,read]of Object.entries(operations(game))){const expected=independent(game,read),before=JSON.stringify(game.state);assert.deepEqual(read(),expected,name);assert.equal(JSON.stringify(game.state),before,name+' must not alter the save');}
 }
});
test('a full rank collection is read once per capacity or standalone facility calculation',()=>{
 const game=developed(),variants=game.state.officerVariants;let rankReads=0;
 Object.defineProperty(game.state,'officerVariants',{enumerable:true,get(){rankReads++;return variants;}});
 for(const read of [()=>game.troopCapacity(),()=>game._facilityEffect('military'),()=>game._facilityEffect('diplomacy'),()=>game._facilityEffect('research')]){
  const expected=independent(game,read);rankReads=0;assert.deepEqual(read(),expected);assert.equal(rankReads,1);
 }
});
test('each batch reads only distinct relevant governors and ignores unbuilt facility assignments',()=>{
 const game=developed(),military=D.buildings.filter(building=>!building.core&&building.category==='military'),id=game.state.governors[military[0].id];
 game.state.governors[military[1].id]=id;game.state.buildings[military.at(-1).id]=0;
 const wanted=new Set(military.filter(building=>game.state.buildings[building.id]>0).map(building=>game.state.governors[building.id])),actual=[],read=game._governorOfficer.bind(game);
 game._governorOfficer=(id,ranks)=>{actual.push(id);return read(id,ranks);};
 game._facilityEffect('military');assert.deepEqual(new Set(actual),wanted);assert.equal(actual.length,wanted.size);
 actual.length=0;game.state.governors={};game._facilityEffect('military');game.troopCapacity();assert.deepEqual(actual,[]);
});
test('empty appointments and categories without active governors do not scan the rank collection',()=>{
 const game=developed(),variants=game.state.officerVariants;game.state.governors={};let reads=0;
 Object.defineProperty(game.state,'officerVariants',{enumerable:true,get(){reads++;return variants;}});
 game.troopCapacity();game._facilityEffect('military');game._facilityEffect('not-a-category');game._governorViews();assert.equal(reads,0);
});
test('same-length rank edits, shared assignments and facility level changes are fresh on the next read',()=>{
 const game=developed(),id=game.state.governors.barracks,low=officers.find(officer=>!officer.courtNoble&&!officer.secondaryReward&&!officer.cloisteredReward&&officer.politics<50).id;
 game.state.governors.barracks=low;game.state.officerVariants=[low+':D'];
 const initial=game.troopCapacity();game.state.officerVariants[0]=low+':U';assert(game.troopCapacity()>initial);
 game.state.governors.barracks=id;
 const military=D.buildings.find(building=>!building.core&&building.category==='military');game.state.governors[military.id]=low;
 for(const change of [()=>{},()=>game.state.officerVariants[0]=low+':D',()=>game.state.buildings[military.id]=0,()=>game.state.governors[military.id]=id,()=>game.setRoleAccess({isSecondaryOperator:true}),()=>game.setRoleAccess({})]){
  change();for(const [name,read]of Object.entries(operations(game)))assert.deepEqual(read(),independent(game,read),name);
 }
});
test('explicit projected appointments and supplied governor snapshots retain their caller scope',()=>{
 const game=developed(),buildings=game.effectiveBuildings(),assignments={...game.state.governors},military=D.buildings.filter(building=>!building.core&&building.category==='military');
 for(const building of military)assignments[building.id]=game.state.governors.barracks;
 const expected=military.reduce((sum,building)=>sum+buildings[building.id]*building.effect*game.governorBonusFor(building.id,assignments[building.id]),0);
 assert.equal(game._facilityEffect('military',undefined,assignments,buildings),expected);
 const snapshot=game._governorViews(assignments);game._governorViews=()=>assert.fail('A supplied income batch must be reused');
 assert.equal(game._facilityEffect('military',snapshot,assignments,buildings),expected);
});
console.log(`${checks} facility/governor groups passed; a developed capacity read uses 1 rank collection lookup instead of 8.`);
