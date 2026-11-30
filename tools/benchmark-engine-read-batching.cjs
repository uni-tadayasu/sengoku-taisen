/* Same-state synthetic measurements. Optional argv[2]: prior engine.js file. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('./audit-economy.cjs'),management=require('../management-model.js');
const game=fixture(16,100);
game.state.officers=officers.map(officer=>officer.id);
game.state.officerVariants=officers.flatMap(officer=>D.ranks.filter(rank=>game.canOwnOfficerVariant(officer.id,rank)).map(rank=>officer.id+':'+rank));
game.state.army=officers.slice(0,3).map(officer=>officer.id);
game.state.governors=Object.fromEntries(D.buildings.map((building,index)=>[building.id,officers[index+3].id]));
const Previous=process.argv[2]?require(path.resolve(process.argv[2])).SengokuEngine:null;
const previous=Previous?new Previous({clan:'武田家',officers,seed:4915}):null;
if(previous)previous.state=structuredClone(game.state);
const operations={evaluation:engine=>engine.evaluation(),income:engine=>engine.income(),facilityLedger:engine=>management.facilityRows(engine,D.buildings)};
const trials=9,iterations=300,median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const measure=run=>{const start=performance.now();for(let i=0;i<iterations;i++)run();return(performance.now()-start)/iterations;};
const measurements={};
for(const [name,read]of Object.entries(operations)){
  if(previous)assert.deepEqual(read(game),read(previous),name+' must return exactly the same result');
  for(let warmup=0;warmup<60;warmup++){read(game);if(previous)read(previous);}
  const after=[],before=[];
  for(let trial=0;trial<trials;trial++){
    if(previous&&trial%2===0)before.push(measure(()=>read(previous)));
    after.push(measure(()=>read(game)));
    if(previous&&trial%2===1)before.push(measure(()=>read(previous)));
  }
  const afterMs=median(after),beforeMs=previous?median(before):null;
  measurements[name]={...(previous?{beforeMs}:{}),afterMs,...(previous?{reductionPercent:100*(1-afterMs/beforeMs)}:{})};
}
console.log(JSON.stringify({scenario:{officers:officers.length,variants:game.state.officerVariants.length,castles:100,facilityLevel:16,governors:D.buildings.length,trials,iterationsPerTrial:iterations,unit:'milliseconds/read',comparison:'same normalized state; alternating baseline/current samples; local Node runtime; no live players, network or physical-device timing'},measurements},null,2));
