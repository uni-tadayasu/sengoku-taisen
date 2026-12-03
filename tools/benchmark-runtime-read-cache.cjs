/* Compare real officer health reads against an explicit prior engine source. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),{performance}=require('node:perf_hooks');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js'),{fixture,officers}=require('./audit-economy.cjs');
if(!process.argv[2])throw Error('Pass the absolute path to the prior engine.js source.');
// Compile with the repository's directory so unchanged relative model imports
// are resolved identically even when the baseline source is saved in scratch.
const filename=path.resolve(__dirname,'../engine-runtime-baseline.cjs'),baseline=new Module(filename,module);
baseline.filename=filename;baseline.paths=module.paths;baseline._compile(fs.readFileSync(process.argv[2],'utf8'),filename);
const Previous=baseline.exports.SengokuEngine;
const current=fixture(16,8);
current.state.officers=officers.map(row=>row.id);
current.state.officerVariants=officers.flatMap(row=>D.ranks.filter(rank=>current.canOwnOfficerVariant(row.id,rank)).map(rank=>row.id+':'+rank));
current.state.officerHealth={version:1,asOfElapsedMs:0,values:Object.fromEntries(current.state.officers.map((id,index)=>[id,index%101]))};
current.state.realtime.elapsed=12.345;
const previous=new Previous({clan:'武田家',officers,seed:4915});previous.state=structuredClone(current.state);
const page=current.state.officers.slice(0,8),trials=9,iterations=200,median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
const operations={
 eightCardHealthPass:game=>game.withReadSnapshot(()=>page.map(id=>game.officerHealth(id))),
 fullRosterVariantLookups:game=>game.withReadSnapshot(()=>game.state.officers.map(id=>game.ownedRanks(id)))
};
const measurements={};
for(const [name,read]of Object.entries(operations)){
 assert.deepEqual(read(current),read(previous));
 for(let i=0;i<50;i++){read(previous);read(current);}
 const before=[],after=[],sample=game=>{const start=performance.now();for(let i=0;i<iterations;i++)read(game);return(performance.now()-start)/iterations;};
 for(let trial=0;trial<trials;trial++){if(trial%2===0)before.push(sample(previous));after.push(sample(current));if(trial%2===1)before.push(sample(previous));}
 const beforeMs=median(before),afterMs=median(after);measurements[name]={beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs)};
}
console.log(JSON.stringify({scenario:{officers:officers.length,variants:current.state.officerVariants.length,pageCards:page.length,trials,iterationsPerTrial:iterations,unit:'milliseconds per synchronous read pass',comparison:'identical state and results; alternating local Node samples; eight-card health pass follows the roster/appointment UI page size; full-roster variant pass is a synthetic index workload, not a complete browser frame',scope:'No live players, network, whole-site latency or physical-device measurements.'},measurements},null,2));
