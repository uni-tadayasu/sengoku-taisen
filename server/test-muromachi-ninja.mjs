import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,updateSave} from './test-court-support.mjs';

const ROOT='/muromachi/action',amounts={gold:11,rice:22,wood:33,stone:44};
const transfer=statements=>statements.some(item=>item.sql.startsWith('INSERT INTO muromachi_requests'));
const assets=(h,p)=>({...save(h,p).state.resources});
const invoke=(h,p,body,expected=200)=>h.api(ROOT,post(p,body,expected));
const command=(h,p,target,termId,extra={})=>({action:'ninja',targetPlayerId:target.user.id,amounts:{...amounts},termId,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,confirmed:true,...extra});
let scenarios=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h){
 const admin=await fixture(h,'忍者任命の運営',{admin:true}),actor=await fixture(h,'忍者の上皇'),target=await fixture(h,'忍者の対象',{startCastle:'inuyama'});
 const appointment=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{action:'appoint',targetPlayerId:actor.user.id,requestId:crypto.randomUUID(),expectedRevision:appointment.revision}));
 await h.api('/sync/lease',post(actor,{deviceId:actor.deviceId}));h.sql.prepare('UPDATE world_clock SET running=0').run();
 const termId=(await h.api('/muromachi',{token:actor.token})).data.muromachi.termId;
 return{admin,actor,target,termId};
}

const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Ninja transaction tests must not contact production');};
try{
 await scope('new ninja commands require the current writer and revision before changing either player',async h=>{
  const {actor,target,termId}=await setup(h),body=command(h,actor,target,termId),before=[row(h,actor),row(h,target)];
  for(const [extra,code]of [[{deviceId:'other-device'},'LEASE_REQUIRED'],[{expectedRevision:body.expectedRevision-1},'REVISION_CONFLICT'],[{expectedRevision:undefined},'MUROMACHI_NINJA_REVIEW_REQUIRED'],[{deviceId:undefined},'MUROMACHI_NINJA_REVIEW_REQUIRED']])assert.equal((await invoke(h,actor,{...body,...extra},409)).data.error.code,code);
  for(const expectedRevision of [-1,1.5,'1',null])assert.equal((await invoke(h,actor,{...body,expectedRevision},400)).data.error.code,'INVALID_INPUT');
  assert.deepEqual([row(h,actor),row(h,target)],before);assert.equal(count(h,'muromachi_requests'),0);
  h.sql.prepare('UPDATE player_saves SET lease_expires_at=0 WHERE user_id=?').run(actor.user.id);const expired=[row(h,actor),row(h,target)];
  assert.equal((await invoke(h,actor,body,409)).data.error.code,'LEASE_REQUIRED');assert.deepEqual([row(h,actor),row(h,target)],expired);
 });
 await scope('legacy pending and reordered quantities recover the original receipt without a new debit',async h=>{
  const {actor,target,termId}=await setup(h),body=command(h,actor,target,termId),first=(await invoke(h,actor,body)).data,accepted=[row(h,actor),row(h,target)];
  const reordered={stone:44,wood:33,rice:22,gold:11},legacyDigest=createHash('sha256').update(JSON.stringify(['muromachi-v1','ninja',termId,target.user.id,reordered])).digest('hex');
  h.sql.prepare('UPDATE muromachi_requests SET request_hash=? WHERE actor_id=? AND request_id=?').run(legacyDigest,actor.user.id,body.requestId);
  const legacy={...body,amounts:reordered};delete legacy.expectedRevision;
  const replay=(await invoke(h,actor,legacy)).data;assert(replay.idempotent);assert.deepEqual(replay.receipt,first.receipt);assert.deepEqual([row(h,actor),row(h,target)],accepted);
  assert.equal((await invoke(h,actor,{...legacy,amounts:{...reordered,gold:12}},409)).data.error.code,'REQUEST_ID_REUSED');
  assert.equal((await invoke(h,actor,{...legacy,requestId:crypto.randomUUID()},409)).data.error.code,'MUROMACHI_NINJA_REVIEW_REQUIRED');assert.equal(count(h,'muromachi_requests'),1);assert.deepEqual([row(h,actor),row(h,target)],accepted);
 });
 await scope('insufficient resources, capacity and invalid target saves never partially transfer',async h=>{
  const {actor,target,termId}=await setup(h);updateSave(h,target,s=>s.resources.rice=1);let body=command(h,actor,target,termId),before=[row(h,actor),row(h,target)];
  assert.equal((await invoke(h,actor,body,409)).data.error.code,'MUROMACHI_RESOURCE_SHORTAGE');assert.deepEqual([row(h,actor),row(h,target)],before);
  updateSave(h,target,s=>s.resources.rice=100);updateSave(h,actor,s=>s.resources.gold=100000000);body=command(h,actor,target,termId);before=[row(h,actor),row(h,target)];
  assert.equal((await invoke(h,actor,body,409)).data.error.code,'MUROMACHI_RESOURCE_SHORTAGE');assert.deepEqual([row(h,actor),row(h,target)],before);
  for(const invalid of ['{','{}',JSON.stringify({...save(h,target),state:{...save(h,target).state,resources:{...amounts,rice:-1}}})]){
   h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(invalid,target.user.id);const actorBefore=row(h,actor);
   assert.equal((await invoke(h,actor,body,409)).data.error.code,'MUROMACHI_SAVE_REQUIRED');assert.deepEqual(row(h,actor),actorBefore);assert.equal(row(h,target).save_json,invalid);
  }
  assert.equal(count(h,'muromachi_requests'),0);
 });
 for(const change of ['target-save','target-ban','writer','clock','term'])await scope('commit-time '+change+' race cannot accept a ninja transfer',async h=>{
  const {admin,actor,target,termId}=await setup(h),body=command(h,actor,target,termId),before=[assets(h,actor),assets(h,target)];
  h.beforeBatch=statements=>{if(!transfer(statements))return;h.beforeBatch=null;
   if(change==='target-save')h.sql.prepare('UPDATE player_saves SET revision=revision+1 WHERE user_id=?').run(target.user.id);
   if(change==='target-ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)').run(target.user.id,admin.user.id,h.now,h.now);
   if(change==='writer')h.sql.prepare('UPDATE player_saves SET writer_device_id=? WHERE user_id=?').run('next-device',actor.user.id);
   if(change==='clock')h.sql.prepare('UPDATE world_clock SET revision=revision+1').run();
   if(change==='term')h.sql.prepare('UPDATE secondary_operator_state SET term_id=?,revision=revision+1 WHERE id=1').run(crypto.randomUUID());
  };
  await invoke(h,actor,body,409);assert.deepEqual([assets(h,actor),assets(h,target)],before);assert.equal(count(h,'muromachi_requests'),0);
 });
 await scope('parallel distinct commands conflict and parallel identical commands commit once',async h=>{
  const {actor,target,termId}=await setup(h);const initial=[assets(h,actor),assets(h,target)];
  for(const identical of [false,true]){
   const body=command(h,actor,target,termId);let entered=0,release;const barrier=new Promise(resolve=>release=resolve);
   h.beforeBatch=async statements=>{if(!transfer(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
   const pair=await Promise.all([invoke(h,actor,body,null),invoke(h,actor,identical?body:{...body,requestId:crypto.randomUUID()},null)]);
   assert.deepEqual(pair.map(result=>result.response.status).sort(),identical?[200,200]:[200,409]);
   if(identical)assert.deepEqual(pair.map(result=>result.data.idempotent).sort(),[false,true]);
  }
  assert.equal(count(h,'muromachi_requests'),2);for(const key of Object.keys(amounts)){assert.equal(assets(h,actor)[key],initial[0][key]+2*amounts[key]);assert.equal(assets(h,target)[key],initial[1][key]-2*amounts[key]);}
 });
 await scope('an accepted receipt remains recoverable after the appointment ends',async h=>{
  const {admin,actor,target,termId}=await setup(h),body=command(h,actor,target,termId),first=(await invoke(h,actor,body)).data;
  const appointment=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
  await h.api('/admin/secondary-operator',post(admin,{action:'dismiss',targetPlayerId:actor.user.id,requestId:crypto.randomUUID(),expectedRevision:appointment.revision}));
  const before=[assets(h,actor),assets(h,target)],replay=(await invoke(h,actor,{...body,expectedRevision:undefined})).data;
  assert(replay.idempotent);assert.deepEqual(replay.receipt,first.receipt);assert.equal(replay.muromachi.available,false);assert.deepEqual([assets(h,actor),assets(h,target)],before);assert.equal(count(h,'muromachi_requests'),1);
  await invoke(h,actor,{...body,requestId:crypto.randomUUID()},403);
 });
 console.log(JSON.stringify({ok:true,scenarios,calls,productionRequests:0}));
}finally{globalThis.fetch=network;}
