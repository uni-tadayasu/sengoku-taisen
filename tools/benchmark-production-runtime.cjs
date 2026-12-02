/* Compare the same synthetic campaign to an explicit prior engine.js file. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js'),{officers}=require('./audit-economy.cjs');
if(!process.argv[2])throw Error('Pass the absolute path to the prior engine.js (v5.64.1).');
const Previous=require(path.resolve(process.argv[2])).SengokuEngine;
const copy=structuredClone;
function damage(game){for(const id of game.ownedCastleIds()){
 const row=game.state.castles[id],max=game.castle(id).durability.max;
 row.durability={version:1,current:Math.floor(max/2),max,updatedElapsedMs:0};
}}
function pair(role={},developed=false){
 const options={clan:'武田家',officers,seed:4915,...role,productionEvidence:false};
 const current=new E(options),previous=new Previous(options);
 if(developed){
  for(const building of D.buildings)current.state.buildings[building.id]=building.requiredKeep<=16?16:0;
  let owned=1;for(const castle of D.castles)if(owned<100&&current.canOwnCastle(castle.id)&&current.state.castles[castle.id].owner!==current.state.clan){current.state.castles[castle.id].owner=current.state.clan;owned++;}
  current.state.officers=officers.filter(officer=>!officer.courtNoble&&!officer.cloisteredReward&&!officer.secondaryReward).map(officer=>officer.id);
  current.state.officerVariants=current.state.officers.flatMap(id=>D.ranks.filter(rank=>current.canOwnOfficerVariant(id,rank)).map(rank=>id+':'+rank));
  current.state.governors=Object.fromEntries(D.buildings.map((building,index)=>[building.id,current.state.officers[index+3]]));
 }
 current.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
 damage(current);previous.state=copy(current.state);current._cpuTurn=previous._cpuTurn=()=>[];
 if(role.isStaff){
  const buildings={...current.state.buildings,farm:8,market:6};
  const base={id:'kyoto_gosho',revision:1,castleLevel:3,buildings,initial:{castleLevel:3,buildings:{...buildings}},history:[],jobs:[],updatedElapsedMs:0,accessSinceElapsedMs:0,personalClan:'武田家',protected:true};
  assert(current.applyStaffBase(copy(base)).ok);assert(previous.applyStaffBase(copy(base)).ok);
 }
 return{current,previous};
}
function equal(a,b,label){assert.deepEqual(a.state,b.state,label+' state');assert.deepEqual(a.income(),b.income(),label+' full UI ledger');}
const verified=[];
for(const [name,role]of Object.entries({ordinary:{},administrator:{isAdmin:true},deputy:{isDeputy:true},staff:{isStaff:true},sento:{isSento:true},dualResidence:{isSento:true,isDeputy:true},muromachi:{isSecondaryOperator:true}})){
 const {current,previous}=pair(role);
 for(const game of [current,previous]){
  if(!role.isStaff)assert(game.upgrade('farm').ok);
  game.state.resources.wood=0;game.state.resources.stone=0;game.state.troops=1000000;
 }
 equal(current,previous,name+' before');
 for(const seconds of [.25,1.75,57.75,.25,60,180]){
  assert.deepEqual(current._advanceRealtime(seconds),previous._advanceRealtime(seconds),name+' clock result');equal(current,previous,name+' +'+seconds+'s');
 }
 for(const game of [current,previous]){assert(game.setRoleAccess({}).ok);game.state.buildings.market++;}
 equal(current,previous,name+' after role change');current._advanceRealtime(.5);previous._advanceRealtime(.5);equal(current,previous,name+' after resumed production');
 verified.push(name);
}
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)],trials=9,ticksPerBatch=120,batchesPerTrial=5,ticksPerTrial=ticksPerBatch*batchesPerTrial;
const measurements={};
for(const [name,developed]of [['ordinaryDamagedHome',false],['developedDamagedEmpire',true]]){
 const {current,previous}=pair({},developed),snapshot=copy(current.state);
 const run=game=>{let elapsed=0;for(let batch=0;batch<batchesPerTrial;batch++){game.state=copy(snapshot);const start=performance.now();for(let i=0;i<ticksPerBatch;i++)game._advanceRealtime(.25);elapsed+=performance.now()-start;}return elapsed/ticksPerTrial;};
 for(let warm=0;warm<3;warm++){run(previous);run(current);}
 const before=[],after=[];for(let trial=0;trial<trials;trial++){if(trial%2===0)before.push(run(previous));after.push(run(current));if(trial%2===1)before.push(run(previous));}
 equal(current,previous,name);
 const count=game=>{game.state=copy(snapshot);const original=game.repairQuote;let calls=0;game.repairQuote=function(...args){calls++;return original.apply(this,args);};try{for(let i=0;i<ticksPerBatch;i++)game._advanceRealtime(.25);}finally{game.repairQuote=original;}return calls;};
 const beforeMs=median(before),afterMs=median(after);
 measurements[name]={castles:current.ownedCastleIds().length,officers:current.state.officers.length,variants:current.state.officerVariants.length,beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs),repairForecastCalls:{before:count(previous),after:count(current)}};
}
console.log(JSON.stringify({scenario:{unit:'milliseconds/quarter-second clock tick',trials,ticksPerTrial,batchesPerTrial,ticksPerBatch,elapsedSecondsPerBatch:30,comparison:'same state; alternating samples; median local Node time; damaged holdings; no live players or network; month boundaries verified separately; setup excluded; forecast counts cover one 30-second batch',baseline:'8c4b0157dcf391e9f16d4050e05dbdf5cea27a65 (v5.64.1)'},correctness:{identicalStateAndFullIncome:verified,checks:'fractional progress, monthly boundaries, construction, deficits, scarce repair materials and role revocation'},measurements},null,2));
