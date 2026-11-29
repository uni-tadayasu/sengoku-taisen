'use strict';
const assert=require('node:assert/strict');
const {harness,deferred,until}=require('./test-court-protection-sync.cjs');
const zero=()=>({production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,recruitCostPercent:0});
function projection(campaignId,{revision=1,at=30000,rice=30}={}){
 return{version:1,campaignId,revision:0,proof:'world-rules-'+revision,asOfElapsedMs:120000,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},worldRules:{version:1,revision,points:[{revision:0,effectiveElapsedMs:0,planId:'neutral',effects:zero()},{revision,effectiveElapsedMs:at,planId:'fixture_rule',effects:{production:{gold:-10,rice,wood:0,stone:0},constructionCostPercent:-20,recruitCostPercent:-15}}]}};
}
const at=(h,elapsedMs)=>h.c.game.applyWorldClock({id:'court-protection-clock',elapsedMs,running:true,speed:1,revision:1});
const tests=[],test=(name,fn)=>tests.push([name,fn]);
test('ordinary players receive rules before clock delivery without palace ownership',async()=>{
 const h=harness({writer:true,courtProjection:projection});try{await h.start();assert.equal(h.c.game.isStaff,false);assert.equal(h.c.game.courtEstateEffects().active,false);assert.equal(h.c.game.getCourtEstateStatus().worldRulesRevision,1);assert(h.clockReads.every(row=>row.estate?.worldRulesRevision===1));at(h,0);at(h,60000);assert.equal(h.c.game.getWorldRuleEffects().production.rice,30);}finally{h.sync.stop();}
});
test('world-rule revisions independently fence delayed responses with equal palace revisions',async()=>{
 const h=harness({writer:true,courtProjection:projection});try{
  await h.start();const wait=deferred();let reached=false;h.server.hook=async(call,result)=>{if(call.route.startsWith('/sync?')&&!reached){reached=true;await wait.promise;}return result;};
  const poll=h.sync.refresh();await until(()=>reached);h.server.courtProjection=projection(h.c.game.state.walking.campaignId,{revision:2,rice:50});assert(h.sync.observeBranchSnapshot(h.snapshot()).ok);assert.equal(h.c.game.getCourtEstateStatus().worldRulesRevision,2);
  wait.resolve();await poll;assert.equal(h.c.game.getCourtEstateStatus().worldRulesRevision,2);assert.equal(h.c.game.getCourtEstateProjection().proof,'world-rules-2');
 }finally{h.sync.stop();}
});
test('discovering a rule that affects already simulated income restores the saved checkpoint',async()=>{
 const h=harness({writer:true});try{
  await h.start();at(h,0);at(h,60000);const previous=h.c.game;h.sync.notifySave();h.server.courtProjection=projection(previous.state.walking.campaignId);
  assert((await h.sync.refresh()).ok);assert.notStrictEqual(h.c.game,previous);assert.equal(h.applied.at(-1).reason,'court-estate-authority');assert.equal(h.applied.at(-1).backupRuntime,true);assert.equal(h.c.game.getCourtEstateStatus().worldRulesRevision,1);
 }finally{h.sync.stop();}
});
test('future rules preserve local progress and never multiply saved assets on arrival',async()=>{
 const h=harness({writer:true});try{
  await h.start();at(h,0);at(h,30000);const previous=h.c.game,assets=JSON.stringify(previous.state.resources);h.sync.notifySave();h.server.courtProjection=projection(previous.state.walking.campaignId,{at:60000});
  assert((await h.sync.refresh()).ok);assert.strictEqual(h.c.game,previous);assert.equal(JSON.stringify(h.c.game.state.resources),assets);assert.equal(h.c.game.getWorldRuleEffects().production.rice,0);
 }finally{h.sync.stop();}
});
test('sync writes advertise engine rules support and recover a rejected old proof',async()=>{
 const h=harness({writer:true,courtProjection:projection});try{
  await h.start();h.c.game.state.resources.gold+=10;h.sync.notifySave();let rejected=false;
  h.server.beforeRequest=call=>{if(call.method==='PUT'&&!rejected){rejected=true;assert.equal(call.data.worldRulesVersion,2);assert.equal(call.data.courtEstateProof,'world-rules-1');h.server.courtProjection=projection(h.c.game.state.walking.campaignId,{revision:2,rice:50});throw Object.assign(Error('refresh world rules'),{status:409,code:'INSEI_RULES_REFRESH_REQUIRED'});}};
  const result=await h.sync.flush();assert(result.conflict);assert.equal(h.c.game.getCourtEstateStatus().worldRulesRevision,2);assert.equal(h.requests.filter(row=>row.method==='PUT').length,1);
 }finally{h.sync.stop();}
});
test('identity invalidation clears transient world rules and exported saves cannot restore them',async()=>{
 const h=harness({writer:true,courtProjection:projection});try{
  await h.start();const saved=h.bridge.getSave();assert.equal(saved.state.worldRules,undefined);assert.equal(saved.state.courtEstateProjection,undefined);h.sync.invalidateAccountAccess({playerId:'court-player-a'});assert.equal(h.c.game.getCourtEstateProjection(),null);assert.deepEqual(h.c.game.getWorldRuleEffects(),zero());
 }finally{h.sync.stop();}
});
test('custom v2 rules reach ordinary players with independent research costs and preserve their saved assets on delivery',async()=>{
 const v2=campaignId=>{const value=projection(campaignId,{rice:125});value.worldRules.version=2;for(const point of value.worldRules.points)point.effects.researchCostPercent=point.revision?-100:0;value.worldRules.points[1].planId='custom_'+'a'.repeat(64);return value;};
 const h=harness({writer:true,courtProjection:v2});try{await h.start();assert.equal(h.c.game.getCourtEstateProjection().worldRules.version,2);at(h,0);at(h,60000);assert.equal(h.c.game.getWorldRuleEffects().researchCostPercent,-100);assert.equal(h.c.game.getWorldRuleEffects().constructionCostPercent,-20);assert.equal(h.c.game.researchCost('commerce').gold,0);assert(h.c.game.costs('farm').gold>0);assert.equal(h.c.game.courtEstateEffects().active,false);}finally{h.sync.stop();}
});
(async()=>{for(const[name,fn]of tests){await fn();console.log('PASS '+name);}console.log(tests.length+' real world-rule cloud/app synchronization scenarios passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
