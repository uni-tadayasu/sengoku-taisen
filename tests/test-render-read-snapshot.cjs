/* Synchronous render reads share work without retaining mutable campaign data. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E}=require('../engine.js');
const {fixture,officers}=require('../tools/audit-economy.cjs');
const methods=['evaluation','income','maintenance','troopCapacity','ownedCastleIds','armyStats','armyHealth','collection','branchFacilityBonuses'];
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
const mutation=value=>{if(value&&typeof value==='object'){if(Array.isArray(value))value.splice(0);else for(const key of Object.keys(value))if(value[key]&&typeof value[key]==='object')mutation(value[key]);else value[key]=null;}};

test('ordinary and privileged renders return independent values and leave saves unchanged',()=>{
 for(const role of [{},{isAdmin:true},{isStaff:true},{isDeputy:true},{isSento:true},{isSecondaryOperator:true}]){
  const game=new E({officers,seed:17,...role}),expected=Object.fromEntries(methods.map(name=>[name,game[name]()])),before=structuredClone(game.state);
  game.withReadSnapshot(()=>{
   for(const name of methods){const first=game[name]();assert.deepEqual(first,expected[name],name);mutation(first);assert.deepEqual(game[name](),expected[name],name+' caller must not poison another view');}
   game.withReadSnapshot(()=>{for(const name of methods)assert.deepEqual(game[name](),expected[name]);});
  });
  assert.deepEqual(game.state,before);
 }
});

test('rank reads are coalesced only inside a single read-only render',()=>{
 const game=fixture(16,15),roster=game.roster;let reads=0;
 Object.defineProperty(game,'roster',{get(){reads++;return roster;}});
 game.withReadSnapshot(()=>{for(let i=0;i<40;i++){game.evaluation();game.income();}});
 assert.equal(reads,1,'income and evaluation share the same score projection');
 game.evaluation();assert.equal(reads,2,'the next ordinary call must re-evaluate');
 game.withReadSnapshot(()=>game.evaluation());assert.equal(reads,3,'the next render has its own read set');
});

test('same-length edits, new state, roles and simulation time are fresh on the next render',()=>{
 const game=fixture(8,3),id=officers.find(row=>row.politics<75&&row.skill==='merchant').id;
 game.state.officers.push(id);game.state.officerVariants=[id+':D'];game.state.governors={market:id};
 const initial=game.withReadSnapshot(()=>game.income().gross.gold);
 game.state.officerVariants[0]=id+':U';assert(game.withReadSnapshot(()=>game.income().gross.gold)>initial);
 game.state.governors={};assert(game.withReadSnapshot(()=>game.income().gross.gold)<initial);
 game.withReadSnapshot(()=>game.evaluation());game.setRoleAccess({isSecondaryOperator:true});
 assert.equal(game.withReadSnapshot(()=>game.evaluation().appointmentRank),true);
 const previous=game.state;game.state=structuredClone(game.state);game.state.resources.gold=0;
 assert.notEqual(game.state,previous);assert.deepEqual(game.withReadSnapshot(()=>game.income()),game.income());
 game.tick(.5);assert.deepEqual(game.withReadSnapshot(()=>game.armyHealth()),game.armyHealth());
});

test('exception cleanup, nested readers and multiple engines are isolated',()=>{
 const first=fixture(8,3),second=fixture(16,6),wanted=second.income();
 first.withReadSnapshot(()=>{first.income();assert.deepEqual(second.withReadSnapshot(()=>second.income()),wanted);});
 assert.throws(()=>first.withReadSnapshot(()=>{first.income();throw Error('render failed');}),/render failed/);
 first.state.buildings.market++;assert.deepEqual(first.withReadSnapshot(()=>first.income()),first.income());
 const snapshot=first.state;
 first.withReadSnapshot(()=>{first.income();first.state=structuredClone(snapshot);first.state.buildings.market++;assert.deepEqual(first.income(),first.withReadSnapshot(()=>first.income()));});
});

test('explicit governor, army and historical previews bypass default-view results',()=>{
 const game=fixture(8,3),id=game.state.officers[0],assigned={market:id},expected=game.income({governors:assigned}),army=game.armyStats([id]);
 game.withReadSnapshot(()=>{game.income();game.armyStats();assert.deepEqual(game.income({governors:assigned}),expected);assert.deepEqual(game.armyStats([id]),army);delete assigned.market;assert.deepEqual(game.income({governors:assigned}),game.income({governors:{}}));});
});

(async()=>{
 const game=fixture(8,3),before=game.income().gross.gold;
 const result=game.withReadSnapshot(async()=>{game.income();await Promise.resolve();game.state.buildings.market++;assert(game.income().gross.gold>before,'cache must end before the async continuation');});
 await result;checks++;console.log('PASS an async callback cannot retain its read cache across an await');
 console.log(checks+' render read-snapshot correctness groups passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
