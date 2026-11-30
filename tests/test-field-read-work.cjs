'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {fixture,targets}=require('./helpers/field-read-work.cjs');
const source=fs.readFileSync(require.resolve('../field.js'),'utf8');
let passed=0;async function test(name,work){await work();passed++;console.log('PASS '+name);}
(async()=>{
 await test('sixty local refreshes reuse the directory and map while troops and attack permissions stay live',async()=>{
  const f=fixture(source);try{
   await f.controller.refresh();f.controller.openRegionalAttacks();f.input('attack-search','領主');f.reset();
   const before=f.latest(),panel=f.host.querySelector('[data-field-regional-attacks]');
   for(let i=0;i<60;i++){f.state.troops=9000-i;f.controller.update();}
   assert.equal(f.counts.groupBuilds,0);assert.equal(f.counts.regionalSorts,0);assert.equal(f.counts.mapUpdates,0);assert.equal(f.counts.networkReads,0);assert.equal(f.latest(),before);assert.equal(f.host.querySelector('[data-field-regional-attacks]'),panel);
   assert.match(f.host.querySelector('[data-field-detail]').textContent,/8,941/);
   f.writable(false);f.controller.update();assert.match(panel.textContent,/操作端末/);
   f.writable(true);f.state.troops=0;f.controller.update();assert.match(panel.textContent,/本隊の兵|出陣可能|兵数|必要/);
  }finally{f.controller.destroy();}
 });
 await test('new responses invalidate search, regional targets, and map labels without losing selection',async()=>{
  const f=fixture(source,{rows:targets(2)});try{
   await f.controller.refresh();f.controller.openRegionalAttacks();const rows=f.players(),other=rows.find(row=>row.playerId!=='me'),id=other.playerId+':'+other.targetCastleId;
   f.input('attack-search',other.name);await f.click('regional-target',id);const detail=f.host.querySelector('[data-field-detail]');detail.scrollTop=77;
   other.name='新しい領主名';other.defenseTroops=4567;f.replace(rows);f.reset();await f.controller.refresh({background:true});
   assert.equal(f.host.querySelector('[data-field-detail]'),detail);assert.equal(detail.scrollTop,77);assert.match(detail.textContent,/新しい領主名/);assert.match(detail.textContent,/4,567/);
   assert(f.counts.groupBuilds>0);assert(f.counts.mapUpdates>0);assert.equal(f.latest().castles.find(group=>group.id===other.targetCastleId).displayPlayerName,'新しい領主名');
   f.controller.openRegionalAttacks();f.input('attack-search','新しい領主名');assert.equal(f.host.querySelectorAll('[data-field-action="regional-target"]').length,1);
   f.input('search','新しい領主名');assert.match(f.host.querySelector('[data-field-players]').textContent,/新しい領主名/);
  }finally{f.controller.destroy();}
 });
 await test('private relationships invalidate retained public map data even when the public request fails',async()=>{
  const f=fixture(source,{rows:targets(1).slice(0,3)});try{
   await f.controller.refresh();const other=f.players()[1];f.failPublic(true);f.relationships([{targetPlayerId:other.playerId,status:'allied',expiresElapsedMs:600000}]);
   f.reset();await f.controller.refresh({background:true});assert(f.counts.groupBuilds>0);assert(f.counts.mapUpdates>0);
   assert.equal(f.latest().castles.find(group=>group.id===other.targetCastleId).owner,'同盟の領地');
   f.controller.openRegionalAttacks();const row=f.host.querySelectorAll('[data-field-action="regional-target"]').find(row=>row.dataset.targetId===other.playerId+':'+other.targetCastleId);assert.match(row.textContent,/同盟/);
  }finally{f.controller.destroy();}
 });
 await test('selection, account, home and admin changes refresh the map independently of public-data identity',async()=>{
  const f=fixture(source,{rows:targets(2).slice(0,6)});try{
   await f.controller.refresh();const other=f.players()[1];f.controller.openRegionalAttacks();f.reset();await f.click('regional-target',other.playerId+':'+other.targetCastleId);assert.equal(f.counts.mapUpdates,1);assert.equal(f.latest().castles[0].displayPlayerId,other.playerId);
   f.state.home='kiyosu';f.controller.update();assert.equal(f.latest().homeId,'kiyosu');f.controller.update({identity:{id:'me',isAdmin:true}});assert.equal(f.latest().isAdmin,true);
   f.reset();f.controller.update({identity:{id:'someone_else'}});await f.controller.refresh();assert.equal(f.counts.mapMounts,1);assert.equal(f.latest().isAdmin,false);assert.equal(f.host.querySelector('[data-field-regional-attacks]').hidden,true);
  }finally{f.controller.destroy();}
 });
 console.log(`${passed} field directory read-work checks passed. No external requests.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
