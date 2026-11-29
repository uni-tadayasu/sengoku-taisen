import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,appoint,makeImperial,nominateSuccessor,certifySuccessor,acceptReaccession,count} from './test-court-support.mjs';
import {readCourtProtection} from './court-protection.js';
import {messageRegister} from './message-addressing.js';
const PATH='/court/interim-abdication';
let checks=0,calls=0,maxBindings=0;
async function scope(name,run){const h=harness(),batch=h.db.batch.bind(h.db);h.db.batch=statements=>{for(const s of statements){maxBindings=Math.max(maxBindings,s.params.length);assert(s.params.length<=100,'D1 bind limit');}return batch(statements);};try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function regent(h,admin,target,action='appoint'){const state=(await h.api('/admin/court/regent',{token:admin.token})).data;return(await h.api('/admin/court/regent',post(admin,{action,targetPlayerId:target.user.id,expectedRevision:state.revision,requestId:crypto.randomUUID()}))).data;}
async function setup(h,{withRegent=true}={}){const admin=await fixture(h,'譲位制度の太政大臣',{admin:true}),emperor=await fixture(h,'譲位する天皇',{staff:true}),acting=await fixture(h,'別プレイヤーの摂政',{startCastle:'inuyama'});await appoint(h,emperor);if(withRegent)await regent(h,admin,acting);return{admin,emperor,acting};}
const state=async(h,p)=>(await h.api(PATH,{token:p.token})).data.interimAbdication;
async function body(h,p){const v=await state(h,p);return{requestId:crypto.randomUUID(),sourceAppointmentToken:v.sourceAppointmentToken||crypto.randomUUID(),regentAppointmentToken:v.regent?.appointmentToken||crypto.randomUUID(),expectedRetirementKind:v.retirementPreview.kind,confirmed:true};}
const commit=(h,p,b,expected=200)=>h.api(PATH,post(p,b,expected));
const retirement=async(h,p)=>(await h.api('/court/retirement',{token:p.token})).data.retirement;
const isCommit=statements=>statements.some(s=>s.sql.includes('INSERT INTO court_interim_abdication_requests'));
async function ordain(h,p){const r=await retirement(h,p),b={requestId:crypto.randomUUID(),expectedRevision:r.revision,successionId:r.successionId,confirmed:true};return{body:b,...(await h.api('/court/retirement/ordain',post(p,b))).data};}
const crown=h=>h.sql.prepare('SELECT * FROM court_leader').get();
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Interim abdication tests must not contact a live service');};
try{
 await scope('only a current Emperor with another active Regent may abdicate',async h=>{
  const {admin,emperor,acting}=await setup(h,{withRegent:false});await h.api(PATH,{expected:401});
  assert.equal((await state(h,emperor)).reasonCode,'COURT_REGENT_REQUIRED');await commit(h,emperor,await body(h,emperor),403);
  await regent(h,admin,acting);assert.equal((await state(h,emperor)).canAbdicate,true);
  for(const p of [admin,acting]){const v=await state(h,p);assert.equal(v.canAbdicate,false);assert.equal(v.sourceAppointmentToken,null);assert.equal(v.regent.appointmentToken,null);await commit(h,p,await body(h,emperor),403);}
  h.sql.prepare('UPDATE court_regent SET user_id=? WHERE id=1').run(emperor.user.id);
  assert.equal((await state(h,emperor)).regent,null);await commit(h,emperor,await body(h,emperor),403);assert.equal(count(h,'court_interim_abdication_requests'),0);
 });
 await scope('confirmed abdication vacates the real crown, preserves the Regent and resources, and creates a display-only provisional Emperor',async h=>{
  const {emperor,acting}=await setup(h),before=row(h,emperor),regentBefore=h.sql.prepare('SELECT * FROM court_regent').get(),users=count(h,'users'),b=await body(h,emperor),accepted=(await commit(h,emperor,b)).data;
  assert.equal(accepted.needsSync,true);assert.equal(accepted.receipt.actorId,emperor.user.id);assert.deepEqual(accepted.receipt.retirement,{kind:'retired-emperor',title:'上皇'});assert.equal(accepted.retirement.title,'上皇');assert.equal(accepted.retirement.canOrdain,true);assert.equal(crown(h),undefined);assert.equal(count(h,'users'),users);assert.equal(count(h,'court_succession_requests'),0);assert.deepEqual(row(h,emperor),before);assert.deepEqual(h.sql.prepare('SELECT * FROM court_regent').get(),regentBefore);
  assert.equal(accepted.interimAbdication.provisional.title,'仮の天皇');assert.equal(accepted.interimAbdication.provisional.regent.id,acting.user.id);assert(!Object.hasOwn(accepted.interimAbdication.provisional,'id'));
  const info=(await h.api('/court',{token:acting.token})).data;assert.equal(info.self.title,'摂政');assert.equal(info.self.canActForEmperor,true);assert.equal(info.provisionalEmperor.title,'仮の天皇');assert.equal(info.provisionalEmperor.regent.id,acting.user.id);
  const synced=(await h.api('/sync/lease',post(emperor,{deviceId:emperor.deviceId}))).data;assert.equal(synced.user.isSento,true);assert.equal(synced.save.state.home,'sento_gosho');assert.deepEqual(synced.save.state.resources,JSON.parse(before.save_json).state.resources);assert.equal(synced.user.courtLineage.class,'imperial');
 });
 await scope('confirmation, known fields and receipt-only queries are validated without side effects',async h=>{
  const{emperor}=await setup(h),b=await body(h,emperor);
  for(const invalid of [{...b,confirmed:false},{...b,expectedRetirementKind:'cloistered-emperor'},{...b,regentAppointmentToken:'bad token'},{...b,successorId:'fake'}])await commit(h,emperor,invalid,400);
  await h.api(PATH+'?receipt=1',{token:emperor.token,expected:400});await h.api(PATH+'?receipt=1&receipt=1',post(emperor,b,400));await h.api(PATH+'?unknown=1',post(emperor,b,400));
  assert.equal((await h.api(PATH+'?receipt=1',post(emperor,b,404))).data.error.code,'COURT_INTERIM_RECEIPT_PENDING');assert.equal(count(h,'court_interim_abdication_requests'),0);assert(crown(h));
 });
 await scope('interim retirement can ordain and grants canonical reward, badge, palace, protection and independent status',async h=>{
  const{emperor,acting}=await setup(h);await commit(h,emperor,await body(h,emperor));const result=await ordain(h,emperor);assert.equal(result.retirement.kind,'cloistered-emperor');assert.equal(result.retirement.shogunateIndependent,true);assert.equal(result.retirement.reward.earned,true);assert.equal(count(h,'court_ordination_requests'),0);assert.equal(count(h,'court_interim_ordination_requests'),1);
  const replay=(await h.api('/court/retirement/ordain',post(emperor,result.body))).data;assert(replay.idempotent);assert.deepEqual(replay.receipt,result.receipt);assert.equal(count(h,'court_interim_ordination_requests'),1);
  const profile=(await h.api('/players?q='+encodeURIComponent(emperor.user.name))).data.players.find(p=>p.id===emperor.user.id);assert.deepEqual(profile.courtOffice,{title:'法皇',kind:'cloistered-emperor'});assert(profile.cityHonors.some(x=>x.id==='cloistered_emperor'));
  assert.equal((await readCourtProtection(h.db,emperor.user.id)).protected,true);const estate=(await h.api('/court/estate',{token:emperor.token,expected:403})).data;assert.equal(estate.error.code,'COURT_ESTATE_REQUIRED');assert.equal(h.sql.prepare('SELECT imperial_enhancements FROM court_estate_accounts WHERE user_id=?').get(emperor.user.id).imperial_enhancements,1);
  const r=await messageRegister(h.db,acting.user,{kind:'person',id:emperor.user.id},h.now,async ids=>new Map(ids.map(id=>[id,0])),(status,code,message)=>{throw Object.assign(Error(message),{status,code});});assert.equal(await r.write('ここで待って'),'ここで待っていただけますか');
  const sync=(await h.api('/sync/lease',post(emperor,{deviceId:emperor.deviceId}))).data;assert(sync.save.state.officers.includes('special_goshirakawa_hoo'));
 });
 await scope('a filled shared retirement seat returns the abdicator to royal ancestry and original campaign',async h=>{
  const{admin,emperor,acting}=await setup(h),next=await fixture(h,'次代の天皇',{staff:true});const n=await nominateSuccessor(h,emperor,next);await certifySuccessor(h,admin,n.nomination);await ordain(h,emperor);
  h.sql.prepare('DELETE FROM court_lineages WHERE user_id=?').run(next.user.id);const b=await body(h,next);assert.equal(b.expectedRetirementKind,'imperial');const accepted=(await commit(h,next,b)).data;assert.equal(accepted.retirement.kind,'imperial');assert.equal(accepted.retirement.canRelocate,true);assert.equal(accepted.retirement.canOrdain,false);assert.equal((await retirement(h,emperor)).kind,'cloistered-emperor');
  const me=(await h.api('/me',{token:next.token})).data.user;assert.equal(me.courtLineage.class,'imperial');assert.equal(me.courtLineage.imperialHouseName,null);const synced=(await h.api('/sync/lease',post(next,{deviceId:next.deviceId}))).data;assert.equal(synced.user.isSento,false);assert.notEqual(synced.save.state.home,'sento_gosho');assert.notEqual(synced.save.state.home,'kyoto_gosho');assert.equal((await state(h,acting)).provisional.regent.id,acting.user.id);
 });
 await scope('a newly occupied shared slot rejects stale retirement outcome confirmation',async h=>{
  const{emperor}=await setup(h),b=await body(h,emperor),other=await fixture(h,'直前に退位した皇族'),target=await fixture(h,'その後継者');
  h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;const nonce=crypto.randomUUID();h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(other.user.id,crypto.randomUUID(),target.user.id,'fixture',nonce,crypto.randomUUID(),'{}',h.now);h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(other.user.id,nonce,target.user.id,h.now);};
  assert.equal((await commit(h,emperor,b,409)).data.error.code,'COURT_INTERIM_CHANGED');assert.equal(count(h,'court_interim_abdication_requests'),0);assert.equal(crown(h).user_id,emperor.user.id);assert.equal((await state(h,emperor)).retirementPreview.kind,'imperial');
 });
 await scope('regent replacement and role changes before commit invalidate stale authority atomically',async h=>{
  const{emperor,acting}=await setup(h),b=await body(h,emperor);
  h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;h.sql.prepare('UPDATE court_regent SET appointment_token=? WHERE id=1').run(crypto.randomUUID());};
  await commit(h,emperor,b,409);assert.equal(crown(h).user_id,emperor.user.id);assert.equal(count(h,'court_interim_abdication_requests'),0);
  const fresh=await body(h,emperor);h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM court_regent WHERE user_id=?').run(acting.user.id);};
  await commit(h,emperor,fresh,409);assert.equal(count(h,'court_provisional_emperor'),0);assert.equal(count(h,'court_interim_retirements'),0);
 });
 await scope('an Emperor replacement before commit leaves the replacement crown intact',async h=>{
  const{emperor}=await setup(h),b=await body(h,emperor),next=await fixture(h,'直前の新天皇',{staff:true});makeImperial(h,next);
  h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;const term=h.sql.prepare('SELECT term_id FROM staff_members WHERE user_id=?').get(next.user.id).term_id;h.sql.prepare('UPDATE court_leader SET user_id=?,term_id=?,appointment_token=? WHERE id=1').run(next.user.id,term,crypto.randomUUID());};
  await commit(h,emperor,b,409);assert.equal(crown(h).user_id,next.user.id);assert.equal(count(h,'court_interim_abdication_requests'),0);assert(h.sql.prepare('SELECT * FROM staff_members WHERE user_id=?').get(emperor.user.id));
 });
 await scope('two simultaneous confirmations commit one abdication without two retirement seats',async h=>{
  const{emperor}=await setup(h),b=await body(h,emperor);let entered=0,release;const barrier=new Promise(r=>release=r);h.beforeBatch=async statements=>{if(!isCommit(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
  const responses=await Promise.all([b,{...b,requestId:crypto.randomUUID()}].map(x=>commit(h,emperor,x,null)));assert.deepEqual(responses.map(x=>x.response.status).sort(),[200,409]);assert.equal(count(h,'court_interim_abdication_requests'),1);assert.equal(count(h,'court_interim_retirements'),1);assert.equal(count(h,'court_provisional_emperor'),1);
 });
 await scope('transaction rollback and lost response recovery cannot leave a partial or duplicate abdication',async h=>{
  const{emperor}=await setup(h),b=await body(h,emperor),before=row(h,emperor);
  h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_interim_fixture SET value=1'));};
  await commit(h,emperor,b,500);assert.equal(count(h,'court_interim_abdication_requests'),0);assert.equal(count(h,'court_interim_retirements'),0);assert.equal(count(h,'court_provisional_emperor'),0);assert(crown(h));assert.deepEqual(row(h,emperor),before);
  h.afterBatch=statements=>{if(!isCommit(statements))return;h.afterBatch=null;throw Error('fixture lost interim response');};await commit(h,emperor,b,500);assert.equal(crown(h),undefined);
  const recovered=(await h.api(PATH+'?receipt=1',post(emperor,b))).data;assert.equal(recovered.idempotent,true);assert.equal(recovered.receipt.actorId,emperor.user.id);assert.equal(count(h,'court_interim_abdication_requests'),1);assert.equal(count(h,'court_provisional_emperor'),1);
  await commit(h,emperor,{...b,regentAppointmentToken:crypto.randomUUID()},409);
 });
 await scope('an eligible real accession clears provisional display and a replay never restores it',async h=>{
  const{emperor}=await setup(h),b=await body(h,emperor);await commit(h,emperor,b);const next=await fixture(h,'自ら即位する皇族',{staff:true});makeImperial(h,next);const preview=(await h.api('/court/accession',{token:next.token})).data.accession;
  assert.equal(preview.canAccede,true);await h.api('/court/accession',post(next,{requestId:crypto.randomUUID(),expectedTermId:preview.termId,confirmed:true}));assert.equal(crown(h).user_id,next.user.id);assert.equal(count(h,'court_provisional_emperor'),0);assert.equal((await state(h,emperor)).provisional,null);
  const replay=(await commit(h,emperor,b)).data;assert(replay.idempotent);assert.equal(replay.interimAbdication.provisional,null);assert.equal(crown(h).user_id,next.user.id);assert.equal((await retirement(h,emperor)).kind,'retired-emperor');
 });
 await scope('a formerly provisional retiree may return through certified succession and permanently leave the old seat',async h=>{
  const{admin,emperor}=await setup(h);const b=await body(h,emperor);await commit(h,emperor,b);const ordained=await ordain(h,emperor),next=await fixture(h,'正式継承する天皇',{staff:true});await appoint(h,next);
  await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:emperor.user.id,requestId:crypto.randomUUID()}));const n=await nominateSuccessor(h,next,emperor);assert.equal(n.nomination.retirement.kind,'retired-emperor');await acceptReaccession(h,emperor,await certifySuccessor(h,admin,n.nomination));
  assert.equal(crown(h).user_id,emperor.user.id);assert.equal((await retirement(h,emperor)).kind,'none');assert.equal((await retirement(h,next)).kind,'retired-emperor');assert.equal(count(h,'court_interim_retirements'),0);assert.equal(count(h,'court_retirement_holders'),1);
  const replay=(await h.api('/court/retirement/ordain',post(emperor,ordained.body))).data;assert(replay.idempotent);assert.equal(replay.retirement.kind,'none');assert.equal(replay.retirement.reward.earned,true);
  await appoint(h,null);assert.equal((await retirement(h,emperor)).kind,'imperial');assert.equal(count(h,'court_interim_retirements'),0);assert.equal(count(h,'court_provisional_emperor'),0);
 });
 await scope('pending successor nomination is invalidated and cannot certify after provisional abdication',async h=>{
  const{admin,emperor}=await setup(h),next=await fixture(h,'指名されていた皇族',{staff:true}),n=await nominateSuccessor(h,emperor,next);await commit(h,emperor,await body(h,emperor));
  const review=(await h.api('/admin/court/succession',{token:admin.token})).data;assert.equal(review.pending.length,0);assert.equal(review.history[0].status,'invalidated');await h.api('/admin/court/succession/'+n.nomination.id+'/approve',post(admin,{requestId:crypto.randomUUID(),expectedRevision:n.nomination.revision},409));assert.equal(crown(h),undefined);assert.equal(count(h,'court_succession_requests'),0);
 });
 await scope('removing the Regent revokes the player powers while the provisional AI remains independent',async h=>{
  const{admin,emperor,acting}=await setup(h);await commit(h,emperor,await body(h,emperor));await regent(h,admin,acting,'dismiss');const v=await state(h,emperor);assert.equal(v.provisional.title,'仮の天皇');assert.equal(v.provisional.regent,null);const info=(await h.api('/court',{token:acting.token})).data;assert.equal(info.self.canActForEmperor,false);assert.equal(info.self.canApproveShogunate,false);assert.equal(info.provisionalEmperor.regent,null);assert.equal(info.provisionalEmperor.ai.active,true);assert.equal(crown(h),undefined);
 });
 await scope('new interim and named retirement histories share a stable order even within one timestamp',async h=>{
  const{admin,emperor}=await setup(h),b=await body(h,emperor);await commit(h,emperor,b);await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:emperor.user.id,requestId:crypto.randomUUID()}));await acceptReaccession(h,emperor,await appoint(h,emperor));
  const next=await fixture(h,'後の正式後継者',{staff:true}),n=await nominateSuccessor(h,emperor,next);await certifySuccessor(h,admin,n.nomination);const current=await retirement(h,emperor);assert.notEqual(current.successionId,(await h.api(PATH+'?receipt=1',post(emperor,b))).data.receipt.successionId);assert.equal(current.kind,'retired-emperor');assert.equal(h.sql.prepare('SELECT source FROM court_retirement_holders WHERE user_id=?').get(emperor.user.id).source,'succession');
 });
 console.log(`PASS ${checks} interim abdication scenarios, ${calls} API requests, max ${maxBindings} SQL bindings`);
}finally{globalThis.fetch=network;}
