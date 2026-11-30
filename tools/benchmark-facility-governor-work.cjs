/* Compare identical local governor/capacity reads; never contacts a live game. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('./audit-economy.cjs');
if(!process.argv[2])throw Error('Pass the absolute path to the prior engine.js file.');
const Previous=require(path.resolve(process.argv[2])).SengokuEngine;
const game=fixture(32,100);
game.state.officers=officers.map(officer=>officer.id);
game.state.officerVariants=officers.flatMap(officer=>D.ranks.filter(rank=>game.canOwnOfficerVariant(officer.id,rank)).map(rank=>officer.id+':'+rank));
game.state.governors=Object.fromEntries(D.buildings.map((building,index)=>[building.id,officers[officers.length-1-index].id]));
const before=new Previous({clan:'武田家',officers,seed:4915});before.state=structuredClone(game.state);
const operations={troopCapacity:engine=>engine.troopCapacity(),militaryFacilities:engine=>engine._facilityEffect('military'),researchQuote:engine=>engine.researchCost(D.techs[0].id),scoutingCost:engine=>engine.scoutCost()};
const trials=7,iterations=300,median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
function measure(read){const start=performance.now();for(let i=0;i<iterations;i++)read();return(performance.now()-start)/iterations;}
function rankReads(engine,read){
 const descriptor=Object.getOwnPropertyDescriptor(engine.state,'officerVariants');let count=0;
 Object.defineProperty(engine.state,'officerVariants',{configurable:true,enumerable:true,get(){count++;return descriptor.value;}});
 try{read(engine);return count;}finally{Object.defineProperty(engine.state,'officerVariants',descriptor);}
}
const measurements={};
for(const [name,read]of Object.entries(operations)){
 assert.deepEqual(read(game),read(before),name+' must preserve the public result');
 for(let i=0;i<60;i++){read(before);read(game);}
 const old=[],current=[];
 for(let round=0;round<trials;round++){
  if(round%2===0)old.push(measure(()=>read(before)));
  current.push(measure(()=>read(game)));
  if(round%2===1)old.push(measure(()=>read(before)));
 }
 const beforeMs=median(old),afterMs=median(current);
 measurements[name]={beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs),rankCollectionReads:{before:rankReads(before,read),after:rankReads(game,read)}};
}
assert.deepEqual(game.exportSnapshot().state,before.exportSnapshot().state,'Measurements must not mutate campaign state');
console.log(JSON.stringify({scenario:{officers:officers.length,variants:game.state.officerVariants.length,governors:D.buildings.length,facilityLevel:32,castles:100,trials,iterationsPerTrial:iterations,metric:'milliseconds per read; alternating local Node samples; operation counts are deterministic',externalRequests:0,scope:'Developed synthetic campaign only; not device FPS or whole-site latency.'},measurements},null,2));
