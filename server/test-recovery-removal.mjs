import assert from 'node:assert/strict';
import {harness,settleFieldMarch,syncFieldWriter} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';

let passed=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);passed++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const attackBody=(h,actor,target,castleId,extra={})=>({requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision,targetPlayerId:target.user.id,targetCastleId:castleId,troops:1000,tactic:'balanced',...extra});
async function force(won,run){const previous=crypto.getRandomValues;crypto.getRandomValues=function(value){return value instanceof Uint32Array&&value.length===1?value.fill(won?0:0xffffffff):previous.call(crypto,value);};try{return await run();}finally{crypto.getRandomValues=previous;}}

await scope('four completed attacks in thirty minutes create neither reconstruction nor post-battle protection',async h=>{
 const actor=await fixture(h,'連戦の攻め手',{startCastle:'inuyama'}),target=await fixture(h,'連戦の守り手',{startCastle:'kiyosu'});
 h.sql.prepare('UPDATE users SET created_at=? WHERE id IN (?,?)').run(h.now-86400001,actor.user.id,target.user.id);
 const began=h.now;
 for(let i=0;i<4;i++){
  if(i){h.now+=60001;await syncFieldWriter(h,actor);}
  const departure=(await force(i%2===0,()=>h.api('/field/attack',post(actor,attackBody(h,actor,target,'kiyosu'))))).data;
  const battle=await settleFieldMarch(h,actor,departure);assert.equal(battle.won,i%2===0);
  const protection=(await h.api('/protection',{token:target.token})).data;
  assert.equal(protection.recoveryActive,false);assert.equal(protection.recoveryUntil,0);assert.equal(protection.beginnerActive,false);
  assert.equal(h.sql.prepare('SELECT COALESCE(MAX(recovery_until),0) AS until FROM pvp_protection WHERE user_id=?').get(target.user.id).until,0);
  const listed=(await h.api('/field?limit=100',{token:actor.token})).data.targets.find(t=>t.playerId===target.user.id&&t.targetCastleId==='kiyosu');
  assert.equal(listed.protectionUntil,0);assert.equal(listed.attackable,true,'a completed battle never starts defender protection');
  assert.equal(listed.protectedUntilElapsedMs,0);assert.equal(battle.defenderProtectedUntilElapsedMs,0);assert.equal(listed.attackReason,'');
 }
 assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM field_battles WHERE defender_id=?').get(target.user.id).n,4);
 assert(h.now-began<1800000,'all four battles were completed inside the former thirty-minute window');
 h.now+=60001;await syncFieldWriter(h,actor);
 const listed=(await h.api('/field?limit=100',{token:actor.token})).data.targets.find(t=>t.playerId===target.user.id&&t.targetCastleId==='kiyosu');
 assert.equal(listed.attackable,true);assert.equal(listed.protectionUntil,0);
});

await scope('a legacy reconstruction deadline does not block a defended branch or restore itself after battle',async h=>{
 const actor=await fixture(h,'支拠点の攻め手',{startCastle:'sakamoto'}),target=await fixture(h,'旧復興保護の支城主',{startCastle:'kiyosu',holdings:['nijo']});
 const branch={id:'nijo_north',parentCastleId:'nijo',direction:'north',level:3,fallen:false};
 updateSave(h,target,state=>{state.branches=[structuredClone(branch)];});
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,updated_at) VALUES(?,?,1,?,?)').run(target.user.id,save(h,target).state.walking.campaignId,JSON.stringify({branches:[branch],jobs:[]}),h.now);
 const legacyUntil=h.now+7200000;
 h.sql.prepare('INSERT INTO pvp_protection(user_id,beginner_until,recovery_until,revision) VALUES(?,0,?,1)').run(target.user.id,legacyUntil);
 const listed=(await h.api('/field?limit=100',{token:actor.token})).data.targets.find(t=>t.playerId===target.user.id&&t.targetCastleId==='nijo');
 assert.equal(listed.protectionUntil,0);assert.equal(listed.attackable,false);assert.match(listed.attackReason,/支拠点/);
 const listedBranch=listed.branches.find(value=>value.id===branch.id);assert.equal(listedBranch.attackable,true);assert.doesNotMatch(listedBranch.attackReason,/復興/);
 const departure=(await force(true,()=>h.api('/field/attack',post(actor,attackBody(h,actor,target,'nijo',{targetBranchId:branch.id}))))).data;
 const battle=await settleFieldMarch(h,actor,departure);
 assert.equal(battle.battleMode,'branch');assert.equal(battle.branchId,branch.id);assert.equal(battle.branchFallen,true);
 const me=(await h.api('/field/me?deviceId='+target.deviceId,{token:target.token})).data;
 assert.equal(me.protection.recoveryActive,false);assert.equal(me.protection.recoveryUntil,0);
 assert.equal(h.sql.prepare('SELECT recovery_until FROM pvp_protection WHERE user_id=?').get(target.user.id).recovery_until,legacyUntil);
});

console.log(JSON.stringify({passed,calls}));
