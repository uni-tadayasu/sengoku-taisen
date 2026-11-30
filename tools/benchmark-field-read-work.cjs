'use strict';
// Compare the actual mounted controller against a previous source checkout.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const {fixture,targets}=require('../tests/helpers/field-read-work.cjs');
const root=path.resolve(__dirname,'..'),baseline=process.argv[2]&&path.resolve(process.argv[2]);
if(!baseline)throw Error('Pass an absolute previous checkout containing field.js.');
const inputs={rows:targets(4)},updates=60;
async function run(directory){
 const f=fixture(fs.readFileSync(path.join(directory,'field.js'),'utf8'),inputs);try{
  await f.controller.refresh();f.controller.openRegionalAttacks();f.input('attack-search','領主');f.reset();
  const started=performance.now();for(let i=0;i<updates;i++){f.state.troops=9000-i;f.controller.update();}const elapsedMs=performance.now()-started;
  assert.match(f.host.querySelector('[data-field-detail]').textContent,/8,941/);
  return{...f.counts,elapsedMs,visibleTargets:f.host.querySelectorAll('[data-field-action="regional-target"]').map(node=>node.dataset.targetId)};
 }finally{f.controller.destroy();}
}
(async()=>{
 const before=await run(baseline),after=await run(root);assert.deepEqual(after.visibleTargets,before.visibleTargets);
 const reductions={};for(const key of ['groupBuilds','regionalSorts','mapUpdates','normalizations'])reductions[key]=before[key]?100*(1-after[key]/before[key]):0;
 delete before.visibleTargets;delete after.visibleTargets;
 console.log(JSON.stringify({scenario:{baselineVersion:JSON.parse(fs.readFileSync(path.join(baseline,'package.json'),'utf8')).version,loadedTargets:inputs.rows.length,localRefreshes:updates,regionalSearch:'領主',measurement:'actual controller in deterministic Node DOM; operation counts; wall time is illustrative and excludes browser layout/paint',externalRequests:0},before,after,reductionPercent:reductions},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
