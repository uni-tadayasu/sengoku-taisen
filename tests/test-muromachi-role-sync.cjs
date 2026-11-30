'use strict';
// Exercise the real cloud coordinator, application authority boundary and engine.
// The existing harness uses an in-memory service; no request leaves this process.
const assert=require('node:assert/strict');
const {SengokuEngine:E}=require('../engine.js');
const {harness,deferred,until}=require('./test-court-protection-sync.cjs');
const copy=structuredClone;
function secondaryHarness(appointed=false){
 const h=harness();h.server.secondary=appointed;
 if(appointed)h.server.save=JSON.parse(E.fromSave(h.server.save,h.c.game.roster,{isSecondaryOperator:true}).exportSave());
 const baseRole=h.bridge.getRoleAccess;h.bridge.getRoleAccess=()=>({...baseRole(),isSecondaryOperator:h.c.game.isSecondaryOperator,canAdminAll:h.c.game.canAdminAll});
 h.server.hook=(_call,result)=>result.user?{...result,user:{...result.user,isSecondaryOperator:h.server.secondary}}:result;
 const baseSnapshot=h.snapshot;h.snapshot=()=>{const value=baseSnapshot();value.user.isSecondaryOperator=h.server.secondary;return value;};
 return h;
}
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('a private secondary appointment reaches engine and cloud-save metadata without borrowing another role',async()=>{
  const h=secondaryHarness(true);try{
   assert((await h.start()).ok);assert.equal(h.c.game.isSecondaryOperator,true);assert.equal(h.c.game.canAdminAll,true);assert.equal(h.c.game.state.home,'muromachi_dono');
   assert.equal(h.c.game.isAdmin,false);assert.equal(h.c.game.isStaff,false);assert.equal(h.c.game.isSento,false);assert.equal(h.c.game.evaluation().rankName,'正一位');
   assert.equal(h.applied[0].isSecondaryOperator,true);const exported=JSON.parse(h.c.game.exportSave());assert.equal(exported.state.isSecondaryOperator,undefined);assert.equal(E.fromSave(exported,h.c.game.roster).isSecondaryOperator,false);
  }finally{h.sync.stop();}
 });
 await test('branch acknowledgements reject both stale appointment and stale dismissal before applying authority',async()=>{
  for(const appointed of [false,true]){
   const h=secondaryHarness(appointed);try{
    await h.start();const snapshot=h.snapshot(),before=copy(h.c.game.state),epoch=h.c.roleEpoch;
    const current={...snapshot,branchResolvedElapsedMs:1000};assert(h.sync.observeBranchSnapshot(current).ok);assert.equal(h.c.game.branchResolvedElapsedMs,1000);
    const stale={...snapshot,user:{...snapshot.user,isSecondaryOperator:!appointed},branchResolvedElapsedMs:2000};
    assert.equal(h.sync.observeBranchSnapshot(stale).ok,false);assert.equal(h.c.game.branchResolvedElapsedMs,1000);assert.equal(h.c.game.isSecondaryOperator,appointed);assert.equal(h.c.roleEpoch,epoch);assert.deepEqual(h.c.game.state,before);
   }finally{h.sync.stop();}
  }
 });
 await test('an older in-flight private poll cannot reverse a separately confirmed secondary appointment',async()=>{
  const h=secondaryHarness();try{
   await h.start();const gate=deferred();let reached=false;
   h.server.hook=async(call,result)=>{const reply=result.user?{...result,user:{...result.user,isSecondaryOperator:h.server.secondary}}:result;if(call.route.startsWith('/sync?')&&!reached){reached=true;await gate.promise;}return reply;};
   const flight=h.sync.refresh();await until(()=>reached);h.server.secondary=true;h.c.setRoleAccess({isSecondaryOperator:true});assert.equal(h.c.game.isSecondaryOperator,true);
   assert(h.sync.observeBranchSnapshot(h.snapshot()).ok);const epoch=h.c.roleEpoch;gate.resolve();await flight;
   assert.equal(h.c.game.isSecondaryOperator,true);assert.equal(h.c.game.state.home,'muromachi_dono');assert.equal(h.c.roleEpoch,epoch);
  }finally{h.sync.stop();}
 });
 await test('disconnection, account revalidation and suspension immediately remove secondary authority',async()=>{
  for(const action of ['disconnect','pending','ban']){
   const h=secondaryHarness(true);try{
    await h.start();const before=h.c.roleEpoch;
    if(action==='disconnect')h.sync.stop();else if(action==='pending')h.sync.invalidateAccountAccess({playerId:'court-player-a'});else h.sync.suspendAccount({playerId:'court-player-a'});
    assert.equal(h.c.game.isSecondaryOperator,false,action);assert.equal(h.c.game.canAdminAll,false,action);assert.notEqual(h.c.game.state.home,'muromachi_dono',action);assert(h.c.roleEpoch>before);
    assert.equal(h.sync.observeBranchSnapshot(h.snapshot()).ok,false);
   }finally{h.sync.stop();}
  }
 });
 console.log(count+' Muromachi cloud authority scenarios passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
