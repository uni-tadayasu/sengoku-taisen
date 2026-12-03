'use strict';
// Identical fixtures and fresh response objects for both production sources.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {fixture,targets}=require('../tests/helpers/field-read-work.cjs');
const root=path.resolve(__dirname,'..'),baseline=process.argv[2]&&path.resolve(process.argv[2]);
if(!baseline)throw Error('Pass an absolute previous checkout containing field.js and package.json.');
const rows=targets(4),polls=20;
async function measure(directory){
 const f=fixture(fs.readFileSync(path.join(directory,'field.js'),'utf8'),{rows});
 try{
  await f.controller.refresh();f.controller.openRegionalAttacks();f.input('attack-search','領主');f.reset();
  const started=performance.now();for(let i=0;i<polls;i++){f.state.troops=8000-i;await f.controller.refresh({background:true});}
  const elapsedMs=performance.now()-started;
  assert.match(f.host.querySelector('[data-field-detail]').textContent,/7,981/);assert.equal(f.counts.networkReads,polls*2);
  return{...f.counts,elapsedMs,visibleTargets:f.host.querySelectorAll('[data-field-action="regional-target"]').map(node=>node.dataset.targetId)};
 }finally{f.controller.destroy();}
}
(async()=>{
 await measure(baseline);await measure(root);
 const trials=[];for(let i=0;i<5;i++){
  let before,after;if(i%2){after=await measure(root);before=await measure(baseline);}else{before=await measure(baseline);after=await measure(root);}
  assert.deepEqual(after.visibleTargets,before.visibleTargets);delete before.visibleTargets;delete after.visibleTargets;trials.push({before,after});
 }
 const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)],before={...trials[0].before,elapsedMs:median(trials.map(t=>t.before.elapsedMs))},after={...trials[0].after,elapsedMs:median(trials.map(t=>t.after.elapsedMs))};
 const reductionPercent={};for(const key of ['groupBuilds','regionalSorts','mapUpdates','normalizations','elapsedMs'])reductionPercent[key]=before[key]?100*(1-after[key]/before[key]):0;
 console.log(JSON.stringify({scenario:{baselineVersion:JSON.parse(fs.readFileSync(path.join(baseline,'package.json'),'utf8')).version,loadedTargets:rows.length,polls,pairedTrials:trials.length,comparison:'fresh identical public responses; changing private troops; actual mounted controller in Node DOM',measurement:'operation counts and median Node elapsed time; excludes network latency and browser layout/paint',externalRequests:0},before,after,reductionPercent},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
