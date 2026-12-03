import assert from 'node:assert/strict';
import {harness,syncFieldWriter} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine} from './game-runtime.js';

const route='/edo/contributions',cap=GameEngine.ASSET_CAP;
const h=harness();
const request=(actor,resource,amount)=>({
  resource,amount,campaignId:save(h,actor).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision
});
const requestAll=actor=>({
  mode:'all',campaignId:save(h,actor).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision
});
const receive=(actor,body,expected=200)=>h.api(route,post(actor,body,expected));
const holdings=state=>({...state.resources,magatama:state.magatama});

try{
  const owner=await fixture(h,'江戸の領主',{admin:true});
  const neighbor=await fixture(h,'犬山の領主',{startCastle:'inuyama'});
  const untouched=row(h,neighbor).save_json,original=save(h,owner).state,expected=holdings(original);
  for(const [index,resource] of ['gold','rice','wood','stone','magatama'].entries()){
    const amount=17+index,body=request(owner,resource,amount);
    const first=(await receive(owner,body)).data;
    expected[resource]+=amount;
    assert.equal(first.idempotent,false);assert.equal(first.receipt.amount,amount);assert.equal(first.receipt.resource,resource);
    assert.deepEqual(holdings(first.save.state),expected);assert.equal(first.save.state.command,original.command);
    const replay=(await receive(owner,body)).data;
    assert.equal(replay.idempotent,true);assert.deepEqual(replay.receipt,first.receipt);assert.equal(replay.revision,first.revision);
    assert.deepEqual(holdings(replay.save.state),expected);
    const reused=await receive(owner,{...body,amount:amount+1},409);
    assert.equal(reused.data.error.code,'REQUEST_ID_REUSED');
  }

  const next=request(owner,'gold',26),race=await Promise.all([receive(owner,next),receive(owner,next)]);
  assert.deepEqual(race.map(r=>r.data.idempotent).sort(),[false,true]);
  assert.deepEqual(race[0].data.receipt,race[1].data.receipt);expected.gold+=26;
  const synced=(await h.api('/sync?deviceId='+owner.deviceId,{token:owner.token})).data;
  assert.deepEqual(holdings(synced.save.state),expected);
  const roundtrip=await syncFieldWriter(h,owner);
  assert.deepEqual(holdings(roundtrip.save.state),expected);
  assert.equal(row(h,neighbor).save_json,untouched,'An NPC contribution never debits a real player');

  const fresh=request(owner,'stone',1),before=row(h,owner);
  for(const patch of [{resource:'food'},{resource:'__proto__'},{amount:0},{amount:-1},{amount:1.5},{amount:'10'},{amount:null},{amount:Number.MAX_SAFE_INTEGER+1}]){
    const response=await receive(owner,{...fresh,...patch},400);
    assert.equal(response.data.error.code,'INVALID_INPUT');
  }
  assert(!(await receive(owner,{...fresh,campaignId:save(h,neighbor).state.walking.campaignId},null)).response.ok);
  assert.equal((await receive(owner,{...fresh,expectedRevision:fresh.expectedRevision-1},409)).data.error.code,'REVISION_CONFLICT');
  assert.equal((await receive(owner,{...fresh,deviceId:'other-device-not-writer'},409)).data.error.code,'LEASE_REQUIRED');
  assert.equal(row(h,owner).save_json,before.save_json);assert.equal(row(h,owner).revision,before.revision);

  updateSave(h,owner,state=>{state.magatama=cap-1;});
  const excessive=await receive(owner,request(owner,'magatama',2),null);
  assert(!excessive.response.ok);assert.equal(excessive.data.error.code,'ASSET_LIMIT');assert.equal(save(h,owner).state.magatama,cap-1);
  await receive(owner,request(owner,'magatama',1));assert.equal(save(h,owner).state.magatama,cap);
  const full=await receive(owner,request(owner,'magatama',1),null);
  assert(!full.response.ok);assert.equal(full.data.error.code,'ASSET_LIMIT');
  assert.equal(row(h,neighbor).save_json,untouched);

  updateSave(h,owner,state=>{Object.assign(state.resources,{gold:0,rice:cap,wood:cap-7,stone:53});state.magatama=cap-1;});
  const allBody=requestAll(owner),allBefore=row(h,owner),allState=save(h,owner).state;
  const fullBalances={gold:cap,rice:cap,wood:cap,stone:cap,magatama:cap};
  const receiptCount=()=>h.sql.prepare('SELECT COUNT(*) AS n FROM reward_requests WHERE actor_id=?').get(owner.user.id).n;
  const receiptsBefore=receiptCount();
  const allRace=await Promise.all([receive(owner,allBody),receive(owner,allBody)]);
  assert.deepEqual(allRace.map(result=>result.data.idempotent).sort(),[false,true]);
  const allReceipt=allRace[0].data.receipt;
  assert.deepEqual(allReceipt,{kind:'edo_contribution',requestId:allBody.requestId,mode:'all',
    amounts:{gold:cap,rice:0,wood:7,stone:cap-53,magatama:1},balances:fullBalances,cap});
  assert.deepEqual(allRace[1].data.receipt,allReceipt);
  assert.equal(row(h,owner).revision,allBefore.revision+1);assert.equal(receiptCount(),receiptsBefore+1);
  assert.deepEqual(holdings(save(h,owner).state),fullBalances);
  assert.equal(save(h,owner).state.command,allState.command);assert.equal(save(h,owner).state.troops,allState.troops);
  assert.equal(row(h,neighbor).save_json,untouched);
  const allFullBefore=row(h,owner),atCapacity=await receive(owner,requestAll(owner),409);
  assert.equal(atCapacity.data.error.code,'ASSET_LIMIT');
  assert.equal(row(h,owner).save_json,allFullBefore.save_json);assert.equal(row(h,owner).revision,allFullBefore.revision);
  assert.equal(receiptCount(),receiptsBefore+1);

  // A lost-response retry returns the original receipt even after spending.
  // A fresh request is required to replenish newly consumed assets.
  updateSave(h,owner,state=>{state.resources.gold-=11;state.magatama-=3;});
  const afterSpending=row(h,owner),retriedAll=(await receive(owner,allBody)).data;
  assert.equal(retriedAll.idempotent,true);assert.deepEqual(retriedAll.receipt,allReceipt);
  assert.equal(row(h,owner).save_json,afterSpending.save_json);assert.equal(row(h,owner).revision,afterSpending.revision);
  assert.deepEqual(holdings(retriedAll.save.state),{...fullBalances,gold:cap-11,magatama:cap-3});
  const freshAll=requestAll(owner);
  for(const patch of [{resource:'gold'},{amount:1},{mode:'single'},{mode:null},{amounts:{gold:1}},{balances:fullBalances},{cap:1}]){
    assert.equal((await receive(owner,{...freshAll,...patch},400)).data.error.code,'INVALID_INPUT');
  }
  assert.equal((await receive(owner,{...freshAll,campaignId:save(h,neighbor).state.walking.campaignId},409)).data.error.code,'CAMPAIGN_CHANGED');
  assert.equal((await receive(owner,{...freshAll,expectedRevision:freshAll.expectedRevision-1},409)).data.error.code,'REVISION_CONFLICT');
  assert.equal((await receive(owner,{...freshAll,deviceId:'other-device-not-writer'},409)).data.error.code,'LEASE_REQUIRED');
  assert.equal((await receive(owner,{...request(owner,'gold',1),requestId:allBody.requestId},409)).data.error.code,'REQUEST_ID_REUSED');
  assert.equal((await receive(owner,{...freshAll,requestId:next.requestId},409)).data.error.code,'REQUEST_ID_REUSED');
  assert.equal(row(h,owner).save_json,afterSpending.save_json);assert.equal(row(h,owner).revision,afterSpending.revision);
  const refilledAll=(await receive(owner,freshAll)).data;
  assert.deepEqual(refilledAll.receipt.amounts,{gold:11,rice:0,wood:0,stone:0,magatama:3});
  assert.deepEqual(holdings(refilledAll.save.state),fullBalances);
  assert.deepEqual(holdings((await syncFieldWriter(h,owner)).save.state),fullBalances);
  assert.equal(row(h,neighbor).save_json,untouched);

  const denied=await receive(neighbor,request(neighbor,'gold',42),403);
  assert.equal(denied.data.error.code,'EDO_RESIDENCE_REQUIRED');assert.equal(row(h,neighbor).save_json,untouched);
  assert.equal((await receive(neighbor,requestAll(neighbor),403)).data.error.code,'EDO_RESIDENCE_REQUIRED');
  const current=(await h.api('/admin/deputy',{token:owner.token})).data;
  await h.api('/admin/deputy',post(owner,{action:'appoint',targetPlayerId:neighbor.user.id,requestId:crypto.randomUUID(),expectedRevision:current.revision}));
  const deputyBefore=row(h,neighbor).save_json;
  assert.equal((await receive(neighbor,request(neighbor,'gold',42),403)).data.error.code,'EDO_RESIDENCE_REQUIRED');
  assert.equal((await receive(neighbor,requestAll(neighbor),403)).data.error.code,'EDO_RESIDENCE_REQUIRED');
  assert.equal(row(h,neighbor).save_json,deputyBefore);
  console.log('PASS exact and atomic all-asset NPC contributions, full and mixed balances, repeated and concurrent replay, limits, writer guards and protected role eligibility');
}finally{
  h.close();
}
