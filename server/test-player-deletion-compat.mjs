import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {harness} from './test-support.mjs';
import {fixture,post} from './test-court-support.mjs';

let cases=0,calls=0;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const body=(target,extra={})=>({targetPlayerId:target.user.id,confirmedPlayerId:target.user.id,expectedRevision:1,requestId:crypto.randomUUID(),...extra});
const remove=(h,actor,request,expected=200)=>h.api('/admin/moderation/delete',post(actor,request,expected));
const ban=(h,admin,target)=>h.api('/admin/moderation',post(admin,{targetPlayerId:target.user.id,action:'ban',expectedRevision:0,requestId:crypto.randomUUID()}));
const receipt=(h,request)=>h.sql.prepare('SELECT * FROM player_deletion_requests WHERE request_id=?').get(request.requestId);
const present=(h,target)=>!!h.sql.prepare('SELECT id FROM users WHERE id=?').get(target.user.id);
async function role(h,admin,target,path,action='appoint'){
 const current=(await h.api(path,{token:admin.token})).data;
 return h.api(path,post(admin,{targetPlayerId:target.user.id,action,expectedRevision:current.revision,requestId:crypto.randomUUID()}));
}
async function setup(h){return{admin:await fixture(h,'互換確認の運営',{admin:true}),target:await fixture(h,'互換確認の削除対象',{startCastle:'inuyama'})};}
async function scope(name,run){const h=harness();try{await run(h);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);cases++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Deletion compatibility tests must not contact production');};
try{
 await scope('legacy hashes and old receipts replay through both confirmation field spellings',async h=>{
  const{admin,target}=await setup(h);await ban(h,admin,target);
  const request={targetPlayerId:target.user.id,confirmPlayerId:target.user.id,expectedRevision:1,requestId:crypto.randomUUID()};
  const first=(await remove(h,admin,request)).data;assert.equal(first.receipt.deleted,true);assert.equal(first.receipt.reason,'');
  const stored=receipt(h,request);assert.equal(stored.request_hash,digest(['delete-player-v1',target.user.id,target.user.id,1]));
  const oldReceipt=JSON.parse(stored.result_json);delete oldReceipt.deleted;delete oldReceipt.reason;
  h.sql.prepare('UPDATE player_deletion_requests SET result_json=? WHERE request_id=?').run(JSON.stringify(oldReceipt),request.requestId);
  const alias={...request,confirmedPlayerId:request.confirmPlayerId,reason:''};delete alias.confirmPlayerId;
  const replay=(await remove(h,admin,alias)).data;assert.equal(replay.idempotent,true);assert.equal(replay.deleted,true);assert.equal(replay.receipt.deleted,true);
  for(const [key,value] of Object.entries(oldReceipt))assert.deepEqual(replay.receipt[key],value);assert.equal(receipt(h,request).result_json,JSON.stringify(oldReceipt));
  assert.equal((await remove(h,admin,{...request,confirmedPlayerId:target.user.id})).data.idempotent,true);
  assert.equal((await remove(h,admin,{...alias,reason:'別のメモ'},409)).data.error.code,'REQUEST_ID_REUSED');
  const health=(await h.api('/health')).data;assert.equal(health.features.playerDeletion,true);assert.equal(health.features.permanentPlayerDeletion,true);
 });

 await scope('new confirmation and bounded memo are stored once, with strict alias agreement',async h=>{
  const{admin,target}=await setup(h);await ban(h,admin,target);const request=body(target,{reason:'確認'.repeat(150)});
  for(const extra of [{confirmPlayerId:admin.user.id},{reason:'あ'.repeat(301)},{reason:7},{unknown:true}])await remove(h,admin,{...request,...extra},400);
  assert(present(h,target));assert.equal(receipt(h,request),undefined);
  const first=(await remove(h,admin,{...request,confirmPlayerId:target.user.id})).data;
  assert.equal(first.deleted,true);assert.equal(first.receipt.deleted,true);assert.equal(first.receipt.reason,request.reason);assert.equal(first.cleanupPendingObjects,0);
  assert.equal(receipt(h,request).request_hash,digest(['delete-player-v1',target.user.id,target.user.id,1,request.reason]));
  const legacy={...request,confirmPlayerId:target.user.id};delete legacy.confirmedPlayerId;
  assert.deepEqual((await remove(h,admin,legacy)).data.receipt,first.receipt);
  assert.equal((await remove(h,admin,{...request,reason:''},409)).data.error.code,'REQUEST_ID_REUSED');
 });

 await scope('only main or current secondary can erase; pending images stay recoverable after dismissal',async h=>{
  const{admin,target}=await setup(h),limited=await fixture(h,'制限付きサブ運営',{startCastle:'himeji'}),secondary=await fixture(h,'全管理するサブサブ運営',{startCastle:'odawara'}),ordinary=await h.session('互換確認の一般領主');
  await role(h,admin,limited,'/admin/deputy');await role(h,admin,secondary,'/admin/secondary-operator');await ban(h,admin,target);
  const request=body(target,{reason:'権限を確認済み'}),detail='/admin/moderation/target?playerId='+target.user.id;
  assert.equal((await h.api(detail,{token:limited.token})).data.canDelete,false);assert.equal((await h.api(detail,{token:secondary.token})).data.canDelete,true);
  await remove(h,ordinary,request,403);assert.equal((await remove(h,limited,request,403)).data.error.code,'ADMIN_REQUIRED');assert(present(h,target));
  await remove(h,secondary,body(secondary),400);await remove(h,secondary,body(admin),400);
  const key='avatars/'+target.user.id+'/pending-compat.jpg';h.sql.prepare("INSERT INTO user_avatars(user_id,version,object_key,content_type,byte_length,updated_at) VALUES(?,?,?,'image/jpeg',1,?)").run(target.user.id,'a'.repeat(64),key,h.now);await h.bucket.put(key,new Uint8Array([1]));
  h.bucket.beforeDelete=()=>{throw Error('temporary storage failure');};
  const erased=(await remove(h,secondary,request)).data;assert.equal(erased.cleanupPendingObjects,1);assert.equal(erased.receipt.deleted,true);assert(!present(h,target));
  const before=receipt(h,request);await role(h,admin,secondary,'/admin/secondary-operator','dismiss');await remove(h,secondary,request,403);
  h.bucket.beforeDelete=null;const deletes=h.bucket.deletes.length;
  await h.api('/admin/moderation/bans',{token:limited.token});assert.equal(h.bucket.deletes.length,deletes);assert(h.bucket.objects.has(key));
  await h.api('/admin/moderation/bans',{token:admin.token});assert(!h.bucket.objects.has(key));assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM player_deletion_objects').get().n,0);assert.deepEqual(receipt(h,request),before);
 });

 await scope('a secondary demoted to a limited deputy before commit cannot erase or retain a receipt',async h=>{
  const{admin,target}=await setup(h),secondary=await fixture(h,'権限競合の担当者',{startCastle:'himeji'});
  await role(h,admin,secondary,'/admin/secondary-operator');await ban(h,admin,target);const request=body(target);let intercepted=false;
  h.beforeBatch=async statements=>{if(!statements.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests')))return;h.beforeBatch=null;intercepted=true;await role(h,admin,secondary,'/admin/secondary-operator','dismiss');await role(h,admin,secondary,'/admin/deputy');};
  assert.equal((await remove(h,secondary,request,403)).data.error.code,'ADMIN_REQUIRED');assert(intercepted);assert(present(h,target));assert.equal(receipt(h,request),undefined);
 });

 await scope('a target that becomes the principal during a secondary request remains protected',async h=>{
  const{admin,target}=await setup(h),secondary=await fixture(h,'主運営保護の担当者',{startCastle:'himeji'});
  await role(h,admin,secondary,'/admin/secondary-operator');await ban(h,admin,target);const request=body(target);let intercepted=false;
  h.beforeBatch=async statements=>{if(!statements.some(s=>s.sql.startsWith('INSERT INTO player_deletion_requests')))return;h.beforeBatch=null;intercepted=true;h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(target.user.id);};
  await remove(h,secondary,request,409);assert(intercepted);assert(present(h,target));assert.equal(receipt(h,request),undefined);
 });
}finally{globalThis.fetch=network;}
console.log(JSON.stringify({passed:cases,localHttpCalls:calls,productionRequests:0}));
