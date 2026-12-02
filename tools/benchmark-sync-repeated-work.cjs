'use strict';
// Actual coordinator paths, deterministic JSON and no production requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {loadTracked,follower}=require('../tests/test-sync-repeated-read-work.cjs');
const {client,largeSave}=require('../tests/test-sync-snapshot-reuse.cjs');
const root=path.resolve(__dirname,'..'),baseline=process.argv[2]&&path.resolve(process.argv[2]);
if(!baseline)throw Error('Pass a previous checkout containing cloud-sync.js.');
const read=directory=>fs.readFileSync(path.join(directory,'cloud-sync.js'),'utf8');
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function poll(directory,iterations){
 const api=loadTracked(read(directory)),view=await follower(api);
 for(let i=0;i<20;i++)await view.sync.refresh();
 api.work.normalizations=api.work.hashes=0;const before=view.counts(),start=performance.now();
 for(let i=0;i<iterations;i++)assert((await view.sync.refresh()).ok);
 const ms=performance.now()-start,after=view.counts(),result={msPerRead:ms/iterations,requests:after.reads-before.reads,authorityChecks:after.roleReads-before.roleReads,canonicalizations:api.work.normalizations};
 assert.equal(result.requests,iterations);assert.equal(result.authorityChecks,iterations);assert.equal(after.applies,before.applies);view.sync.stop();return result;
}
async function checkpoints(directory,iterations){
 const api=loadTracked(read(directory)),view=await client(api);api.work.normalizations=api.work.hashes=0;const start=performance.now();
 for(let i=0;i<iterations;i++){view.mutate(state=>{state.resources.gold++;});view.persist();view.sync.notifySave();}
 const ms=performance.now()-start,result={msPerAction:ms/iterations,canonicalizations:api.work.normalizations,checksums:api.work.hashes};
 const pending=JSON.parse(view.storage.getItem('sengoku-sync-pending-v1'));assert.deepEqual(pending.snapshot,view.current());assert.equal(pending.local,pending.durable);view.sync.stop();return result;
}
(async()=>{
 const samples={before:{poll:[],checkpoint:[]},after:{poll:[],checkpoint:[]}};
 for(let trial=0;trial<7;trial++)for(const side of trial%2?['after','before']:['before','after']){
  const directory=side==='before'?baseline:root;samples[side].poll.push(await poll(directory,200));samples[side].checkpoint.push(await checkpoints(directory,50));
 }
 const report={scenario:{baselineVersion:'5.64.1',comparison:'same 66 KB synthetic campaign; actual local cloud coordinator; seven alternating paired trials',saveBytes:Buffer.byteLength(JSON.stringify(largeSave())),externalRequests:0,unit:'milliseconds per operation; Node VM CPU, not device or server latency'},measurements:{}};
 for(const [key,field]of [['poll','msPerRead'],['checkpoint','msPerAction']]){
  const before=samples.before[key][0],after=samples.after[key][0],beforeMs=median(samples.before[key].map(row=>row[field])),afterMs=median(samples.after[key].map(row=>row[field]));
  report.measurements[key]={before:{...before,[field]:beforeMs},after:{...after,[field]:afterMs},cpuReductionPercent:100*(1-afterMs/beforeMs)};
 }
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
