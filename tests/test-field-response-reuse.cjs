'use strict';
// Refresh the actual mounted field with cloned responses, not a cached HTTP
// reply. Every poll still reaches both public and private read endpoints.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {fixture,targets}=require('./helpers/field-read-work.cjs');
const source=fs.readFileSync(require.resolve('../field.js'),'utf8');
async function run(){
 const f=fixture(source,{rows:targets(2)});
 try{
  await f.controller.refresh();f.controller.openRegionalAttacks();f.input('attack-search','領主');f.reset();
  const before=f.latest(),panel=f.host.querySelector('[data-field-regional-attacks]');
  for(let i=0;i<20;i++){f.state.troops=8000-i;await f.controller.refresh({background:true});}
  assert.equal(f.counts.networkReads,40,'public directory and private army are still read on every refresh');
  assert.equal(f.counts.groupBuilds,0);assert.equal(f.counts.regionalSorts,0);assert.equal(f.counts.mapUpdates,0);
  assert.equal(f.latest(),before);assert.equal(f.host.querySelector('[data-field-regional-attacks]'),panel);
  assert.match(f.host.querySelector('[data-field-detail]').textContent,/7,981/,'private army stays live even when public rows are unchanged');
  f.writable(false);f.controller.update();assert.match(panel.textContent,/操作端末/);f.writable(true);f.controller.update();
  console.log('PASS unchanged public responses retain indexes and map; every private read and access update remains live');

  const rows=f.players(),other=rows.find(row=>row.playerId!=='me'&&row.targetCastleId!==f.state.home),id=other.playerId+':'+other.targetCastleId;
  f.input('attack-search',other.name);await f.click('regional-target',id);
  other.name='応答更新の領主';other.defenseTroops=4567;other.defensePower=8910;f.replace(rows);f.reset();
  await f.controller.refresh({background:true});assert(f.counts.groupBuilds>0);assert(f.counts.mapUpdates>0);
  assert.match(f.host.querySelector('[data-field-detail]').textContent,/応答更新の領主/);assert.match(f.host.querySelector('[data-field-detail]').textContent,/4,567/);
  f.reset();await f.controller.refresh({background:true});assert.equal(f.counts.groupBuilds,0);assert.equal(f.counts.mapUpdates,0);
  console.log('PASS changed contents invalidate the retained response immediately and become the new comparison baseline');

  f.failPublic(true);f.relationships([{targetPlayerId:other.playerId,status:'allied',expiresElapsedMs:600000}]);f.reset();
  await f.controller.refresh({background:true});assert(f.counts.groupBuilds>0);
  assert.equal(f.latest().castles.find(row=>row.id===other.targetCastleId).owner,'同盟の領地');
  assert.match(f.host.querySelector('[data-field-feedback]').textContent,/failed/);
  f.reset();await f.controller.refresh({background:true});assert.equal(f.counts.groupBuilds,0);assert.equal(f.counts.mapUpdates,0);
  assert.equal(f.counts.networkReads,2,'a failed public read must still be retried');
  f.failPublic(false);f.relationships([]);f.reset();await f.controller.refresh({background:true});assert(f.counts.groupBuilds>0);
  assert.notEqual(f.latest().castles.find(row=>row.id===other.targetCastleId).owner,'同盟の領地');
  console.log('PASS private relationship changes, failed reads, retries and later removals do not reuse stale public appearance');
 }finally{f.controller.destroy();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
