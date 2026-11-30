/* Synthetic synchronous render/appointment reads. Never contacts player data. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js'),{officers}=require('./audit-economy.cjs');
if(!process.argv[2])throw Error('Pass the absolute path to the previous engine.js.');
const Previous=require(path.resolve(process.argv[2])).SengokuEngine;
function gamePair(level,troops){
 const current=new E({officers,clan:'織田家',seed:4915});
 current.state.officers=officers.map(row=>row.id);current.state.officerVariants=officers.flatMap(row=>D.ranks.filter(rank=>current.canOwnOfficerVariant(row.id,rank)).map(rank=>row.id+':'+rank));
 current.state.army=officers.slice(0,3).map(row=>row.id);current.state.governors=Object.fromEntries(D.buildings.map((row,index)=>[row.id,officers[index+3].id]));
 for(const building of D.buildings)current.state.buildings[building.id]=level;
 current.state.troops=troops;
 const previous=new Previous({officers,clan:'織田家',seed:4915});previous.state=structuredClone(current.state);
 return {current,previous};
}
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
function benchmark(pair,read,iterations){
 assert.deepEqual(read(pair.current,true),read(pair.previous,false),'same input must produce the same output');
 for(let i=0;i<3;i++){read(pair.current,true);read(pair.previous,false);}
 const before=[],after=[],sample=(game,scope)=>{const start=performance.now();for(let i=0;i<iterations;i++)read(game,scope);return(performance.now()-start)/iterations;};
 for(let trial=0;trial<7;trial++){if(trial%2===0)before.push(sample(pair.previous,false));after.push(sample(pair.current,true));if(trial%2===1)before.push(sample(pair.previous,false));}
 const beforeMs=median(before),afterMs=median(after);return {beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs)};
}
function fullLedgers(game){const original=game.income;let reads=0;game.income=function(...args){reads++;return original.apply(this,args);};try{game.planGovernorAssignments();return reads;}finally{game.income=original;}}
const budget=gamePair(1,50000),render=gamePair(16,12000);
const appointments=benchmark(budget,game=>game.planGovernorAssignments(),2);
appointments.fullLedgerCalls={before:fullLedgers(budget.previous),after:fullLedgers(budget.current)};
appointments.fullLedgerReductionPercent=100*(1-appointments.fullLedgerCalls.after/appointments.fullLedgerCalls.before);
const renderRead=(game,scope)=>{const read=()=>{let rows=[];for(let i=0;i<20;i++)rows.push([game.income(),game.evaluation(),game.troopCapacity()]);return rows;};return scope?game.withReadSnapshot(read):read();};
const renderBurst=benchmark(render,renderRead,30);
console.log(JSON.stringify({scenario:{officers:officers.length,variants:render.current.state.officerVariants.length,facilities:D.buildings.length,trials:7,metric:'milliseconds per operation; alternating local Node samples',budget:'All facilities level 1; 50,000 main-army soldiers; automatic payroll pruning.',render:'20 identical income/evaluation/capacity reads in one synchronous read-only render; facility level 16. Synthetic stress case, not a measured browser frame.',scope:'No live players, network, browser FPS or whole-site latency measurements.'},automaticGovernorBudget:appointments,synchronousRenderBurst:renderBurst},null,2));
