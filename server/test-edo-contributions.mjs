import assert from 'node:assert/strict';
import {harness,syncFieldWriter} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine} from './game-runtime.js';

const route='/edo/contributions',cap=GameEngine.ASSET_CAP;
const h=harness();
const request=(actor,resource,amount)=>({
  resource,amount,campaignId:save(h,actor).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:actor.deviceId,expectedRevision:row(h,actor).revision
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

  const denied=await receive(neighbor,request(neighbor,'gold',42),403);
  assert.equal(denied.data.error.code,'EDO_RESIDENCE_REQUIRED');assert.equal(row(h,neighbor).save_json,untouched);
  const current=(await h.api('/admin/deputy',{token:owner.token})).data;
  await h.api('/admin/deputy',post(owner,{action:'appoint',targetPlayerId:neighbor.user.id,requestId:crypto.randomUUID(),expectedRevision:current.revision}));
  const deputyBefore=row(h,neighbor).save_json;
  assert.equal((await receive(neighbor,request(neighbor,'gold',42),403)).data.error.code,'EDO_RESIDENCE_REQUIRED');
  assert.equal(row(h,neighbor).save_json,deputyBefore);
  console.log('PASS exact NPC contributions for all five assets, repeated and concurrent replay, limits, writer guards and protected role eligibility');
}finally{
  h.close();
}
