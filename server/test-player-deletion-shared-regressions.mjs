import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,appoint,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';

// Regression fixtures use real court and moderation routes. They cover shared
// state that is not owned by the player being erased, including live triggers.
let cases=0,calls=0;
async function scope(name,run){
 const h=harness();
 try{await run(h);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);cases++;console.log('PASS '+name);}
 finally{calls+=h.calls;h.close();}
}
async function ban(h,admin,target){
 await h.api('/admin/moderation',post(admin,{targetPlayerId:target.user.id,action:'ban',requestId:crypto.randomUUID(),expectedRevision:0}));
}
async function erase(h,admin,target){
 const result=(await h.api('/admin/moderation/delete',post(admin,{targetPlayerId:target.user.id,confirmPlayerId:target.user.id,requestId:crypto.randomUUID(),expectedRevision:1}))).data;
 assert.equal(result.deleted,true);assert.equal(result.receipt.targetPlayerId,target.user.id);
 assert.equal(h.sql.prepare('SELECT 1 FROM users WHERE id=?').get(target.user.id),undefined);
 return result;
}
async function office(h,admin,person,officeId){
 const d=(await h.api('/admin/court/offices',{token:admin.token})).data;
 await h.api('/admin/court/offices',post(admin,{requestId:crypto.randomUUID(),action:'appoint',officeId,targetPlayerId:person.user.id,expectedRevision:d.revision}));
}
const retirement=async(h,p)=>(await h.api('/court/retirement',{token:p.token})).data.retirement;
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Shared deletion regression tests must not contact real services');};
try{
 for(const ordained of [false,true])await scope('real succession receipts erase the successor identity while preserving the other '+(ordained?'cloistered':'retired')+' emperor',async h=>{
  const admin=await fixture(h,'継承削除の運営',{admin:true}),elder=await fixture(h,'保持する譲位者',{staff:true}),target=await fixture(h,'完全削除する後継者',{staff:true});
  await appoint(h,elder);
  await certifySuccessor(h,admin,(await nominateSuccessor(h,elder,target)).nomination);
  await h.api('/sync/lease',post(elder,{deviceId:elder.deviceId}));
  if(ordained){
   const current=await retirement(h,elder);
   await h.api('/court/retirement/ordain',post(elder,{requestId:crypto.randomUUID(),expectedRevision:current.revision,successionId:current.successionId,confirmed:true}));
  }
  const before=await retirement(h,elder),saved=row(h,elder),holder=h.sql.prepare('SELECT * FROM court_retired_emperors WHERE user_id=?').get(elder.user.id);
  const original=h.sql.prepare('SELECT result_json FROM court_succession_requests WHERE commit_token=?').get(holder.succession_id).result_json;
  assert(original.includes(target.user.id));assert(original.includes(target.user.name));
  await ban(h,admin,target);await erase(h,admin,target);
  const after=await retirement(h,elder),preserved=h.sql.prepare('SELECT * FROM court_retired_emperors WHERE user_id=?').get(elder.user.id);
  assert.equal(after.title,ordained?'法皇':'上皇');assert.equal(after.title,before.title);assert.equal(after.successionId,before.successionId);assert.deepEqual(after.base,before.base);assert.deepEqual(row(h,elder),saved);
  assert.equal(preserved.succession_id,holder.succession_id);assert.equal(preserved.retired_at,holder.retired_at);
  const succession=h.sql.prepare('SELECT * FROM court_succession_requests WHERE commit_token=?').get(holder.succession_id),receipt=JSON.parse(succession.result_json);
  assert.equal(succession.actor_id,elder.user.id);assert.equal(succession.target_id,preserved.successor_id);
  assert.notEqual(receipt.successorPlayerId,target.user.id);assert.equal(receipt.successorPlayerName,'削除済みの領主');
  assert.equal(receipt.successorPlayerId,preserved.successor_id);
  assert.equal(receipt.retiredPlayerId,elder.user.id);assert.equal(receipt.retiredPlayerName,elder.user.name);
  assert(!succession.result_json.includes(target.user.id),succession.result_json);assert(!succession.result_json.includes(target.user.name),succession.result_json);
  assert.equal(h.sql.prepare('SELECT kind FROM court_retirement_holders WHERE user_id=?').get(elder.user.id).kind,ordained?'cloistered-emperor':'retired-emperor');
  if(ordained)assert.equal(h.sql.prepare('SELECT succession_id FROM court_cloistered_emperors WHERE user_id=?').get(elder.user.id).succession_id,holder.succession_id);
 });

 await scope('erasing a retired predecessor anonymizes their actual receipt without changing the surviving emperor',async h=>{
  const admin=await fixture(h,'前帝削除の運営',{admin:true}),target=await fixture(h,'完全削除する前帝',{staff:true}),successor=await fixture(h,'保持する現天皇',{staff:true});
  await appoint(h,target);await certifySuccessor(h,admin,(await nominateSuccessor(h,target,successor)).nomination);
  const succession=h.sql.prepare('SELECT * FROM court_succession_requests WHERE actor_id=?').get(target.user.id),leader=h.sql.prepare('SELECT * FROM court_leader WHERE user_id=?').get(successor.user.id),saved=row(h,successor);assert(leader);
  await ban(h,admin,target);await erase(h,admin,target);
  const retained=h.sql.prepare('SELECT * FROM court_succession_requests WHERE commit_token=?').get(succession.commit_token),receipt=JSON.parse(retained.result_json);
  assert.notEqual(receipt.retiredPlayerId,target.user.id);assert.equal(receipt.retiredPlayerId,retained.actor_id);assert.equal(receipt.retiredPlayerName,'削除済みの領主');
  assert.equal(receipt.successorPlayerId,successor.user.id);assert.equal(receipt.successorPlayerName,successor.user.name);
  assert(!retained.result_json.includes(target.user.id));assert(!retained.result_json.includes(target.user.name));
  assert.deepEqual(h.sql.prepare('SELECT * FROM court_leader WHERE user_id=?').get(successor.user.id),leader);assert.deepEqual(row(h,successor),saved);
  assert.equal((await h.api('/court',{token:successor.token})).data.self.isCourtEmperor,true);
 });

 for(const retained of [false,true])await scope('erasing banned '+(retained?'retained-base court members':'Kyoto staff')+' never removes a surviving external office',async h=>{
  const admin=await fixture(h,'官職削除の運営',{admin:true}),target=await fixture(h,'完全削除する京都参議',retained?{score:35000,startCastle:'inuyama'}:{staff:true}),other=await fixture(h,'保持する外部参議',{startCastle:'himeji'});
  if(retained){
   await office(h,admin,target,'udaijin');
   const preview=(await h.api('/court/membership',{token:target.token})).data.membership;
   assert.equal(preview.joinMode,'retained-base');
   await h.api('/court/membership',post(target,{requestId:crypto.randomUUID(),deviceId:target.deviceId,expectedRevision:preview.expectedRevision,expectedHomeCastleId:preview.homeCastleId,expectedJoinMode:preview.joinMode,expectedOfficeToken:preview.officeAppointmentToken,confirmed:true,houseId:'kujo'}));
   assert(h.sql.prepare('SELECT 1 FROM court_retained_memberships WHERE user_id=?').get(target.user.id));
  }
  assert.equal(h.sql.prepare('SELECT office_id FROM court_kyoto_offices WHERE user_id=?').get(target.user.id).office_id,'sangi');
  await ban(h,admin,target);await office(h,admin,other,'sangi');
  const appointment=h.sql.prepare('SELECT * FROM court_office_appointments WHERE user_id=?').get(other.user.id),saved=row(h,other);assert(appointment);
  await erase(h,admin,target);
  assert.deepEqual(h.sql.prepare('SELECT * FROM court_office_appointments WHERE user_id=?').get(other.user.id),appointment,'Removing the BAN must not temporarily restore the deleted rank and dismiss another holder');
  assert.deepEqual(row(h,other),saved);
  const court=(await h.api('/court',{token:other.token})).data;assert.equal(court.self.title,'参議');assert.equal(court.self.officeJurisdiction,'external');
 });
}finally{globalThis.fetch=network;}
console.log(JSON.stringify({ok:true,cases,localHttpRequests:calls,productionRequests:0}));
