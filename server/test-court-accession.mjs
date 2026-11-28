import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,appoint,makeImperial,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';

let checks=0,calls=0,maxBindings=0;
async function scope(name,run){const h=harness(),batch=h.db.batch.bind(h.db);h.db.batch=statements=>{for(const s of statements){maxBindings=Math.max(maxBindings,s.params.length);assert(s.params.length<=100,'D1 bind limit');}return batch(statements);};try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const status=async(h,p)=>(await h.api('/court/accession',{token:p.token})).data.accession;
const request=async(h,p)=>({requestId:crypto.randomUUID(),expectedTermId:(await status(h,p)).termId,confirmed:true});
const accede=(h,p,body,expected=200,query='')=>h.api('/court/accession'+query,post(p,body,expected));
const isCommit=statements=>statements.some(s=>s.sql.startsWith('INSERT INTO court_requests'));
const crown=h=>h.sql.prepare('SELECT * FROM court_leader').get();
const receipts=(h,p)=>h.sql.prepare("SELECT * FROM court_requests WHERE actor_id=? AND kind='leader'").all(p.user.id);
async function royal(h,name){const p=await fixture(h,name,{staff:true});makeImperial(h,p);return p;}
async function retained(h,name){
 const p=await fixture(h,name,{score:35000,startCastle:'inuyama'});
 h.sql.prepare("INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at) VALUES('sadaijin',?,?,?,?)").run(p.user.id,crypto.randomUUID(),h.operator.user.id,h.now);
 const d=(await h.api('/court/membership',{token:p.token})).data.membership;assert.equal(d.joinMode,'retained-base');
 await h.api('/court/membership',post(p,{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:d.expectedRevision,expectedHomeCastleId:d.homeCastleId,expectedJoinMode:d.joinMode,expectedOfficeToken:d.officeAppointmentToken,houseId:'kujo',confirmed:true}));makeImperial(h,p);return p;
}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Accession tests must not contact a real service');};
try{
 await scope('self-coronation requires authentication, formal Kyoto membership, royalty and explicit confirmation',async h=>{
  const admin=await fixture(h,'即位の太政大臣',{admin:true}),ordinary=await fixture(h,'皇族になる前の公家',{staff:true}),outside=await fixture(h,'正式加入前の皇族',{score:35000});makeImperial(h,outside);
  await h.api('/court/accession',{expected:401});await accede(h,null,{requestId:'unauthenticated',expectedTermId:'fake',confirmed:true},401);
  assert.equal((await status(h,ordinary)).canAccede,false);assert.equal((await status(h,ordinary)).reasonCode,'COURT_IMPERIAL_FAMILY_REQUIRED');
  await accede(h,ordinary,await request(h,ordinary),403);assert.equal((await status(h,outside)).reasonCode,'COURT_MEMBERSHIP_REQUIRED');
  await accede(h,outside,{requestId:crypto.randomUUID(),expectedTermId:'fake',confirmed:true},403);
  await accede(h,admin,{requestId:crypto.randomUUID(),expectedTermId:'fake',confirmed:true},403);
  makeImperial(h,ordinary);const body=await request(h,ordinary);
  for(const invalid of [{...body,confirmed:false},{...body,confirmed:undefined},{...body,targetPlayerId:outside.user.id},{...body,expectedTermId:'bad term'},{...body,requestId:'bad request'},null,[]])await accede(h,ordinary,invalid,400);
  for(const q of ['?receipt=0','?receipt=1&receipt=1','?extra=1'])await accede(h,ordinary,body,400,q);
  await h.api('/court/accession?receipt=1',{token:ordinary.token,expected:400});await h.api('/court/accession',{method:'DELETE',token:ordinary.token,expected:405});
  assert.equal(crown(h),undefined);assert.equal(count(h,'court_requests'),0);
 });
 await scope('a Kyoto royal fills a vacancy without approval and receives the authoritative crown and idempotent receipt',async h=>{
  await fixture(h,'空位を見守る太政大臣',{admin:true});const p=await royal(h,'自ら即位する皇族'),body=await request(h,p),before=row(h,p);
  const ordinaryPoll=(await h.api('/court',{token:p.token})).data;assert.deepEqual(ordinaryPoll.accession,await status(h,p));assert.equal(ordinaryPoll.accession.approvalRequired,false);
  const first=(await accede(h,p,body)).data;assert.equal(first.idempotent,false);assert.equal(first.needsSync,true);assert.equal(first.accession.isEmperor,true);assert.equal(first.accession.emperor.id,p.user.id);assert.equal(first.accession.canAccede,false);
  assert.equal(first.receipt.playerId,p.user.id);assert.equal(first.receipt.termId,body.expectedTermId);assert.equal(first.receipt.action,'accede');assert.equal(first.receipt.appointmentToken,crown(h).appointment_token);assert.equal(crown(h).appointed_by,p.user.id);
  assert.equal(count(h,'court_succession_nominations'),0);assert.equal(count(h,'court_succession_requests'),0);assert.deepEqual(row(h,p),before,'Coronation never accepts or rewrites a client campaign');
  const after=(await h.api('/court',{token:p.token})).data;assert.equal(after.self.isCourtEmperor,true);assert.equal(after.self.canNominateSuccession,true);assert.equal(after.self.canApproveShogunate,true);
  for(const query of ['', '?receipt=1']){const again=(await accede(h,p,body,200,query)).data;assert.equal(again.idempotent,true);assert.deepEqual(again.receipt,first.receipt);}
  const duplicate=await accede(h,p,{...body,requestId:crypto.randomUUID()},409);assert.equal(duplicate.data.error.code,'COURT_ALREADY_EMPEROR');assert.equal(receipts(h,p).length,1);
  await accede(h,p,{...body,expectedTermId:'different-term'},409);await accede(h,p,{...body,requestId:'not-accepted'},404,'?receipt=1');assert.equal(receipts(h,p).length,1);
 });
 await scope('a reigning Emperor and a pending certified succession cannot be overwritten by another royal',async h=>{
  await fixture(h,'在位を見守る太政大臣',{admin:true});const p=await royal(h,'現在の天皇'),q=await royal(h,'別の皇族'),r=await royal(h,'指名される皇族');
  await accede(h,p,await request(h,p));const nomination=await nominateSuccessor(h,p,r),before=crown(h),body=await request(h,q);
  assert.equal((await status(h,q)).reasonCode,'COURT_EMPEROR_OCCUPIED');const rejected=await accede(h,q,body,409);assert.equal(rejected.data.error.code,'COURT_EMPEROR_OCCUPIED');assert.deepEqual(crown(h),before);assert.equal(receipts(h,q).length,0);
  assert.equal(h.sql.prepare('SELECT status FROM court_succession_nominations WHERE id=?').get(nomination.nomination.id).status,'pending');
  const approved=await certifySuccessor(h,h.operator,nomination.nomination);assert.equal(approved.nomination.status,'approved');assert.equal(crown(h).user_id,r.user.id);
 });
 await scope('two different royals racing for a vacancy produce exactly one crown and one accepted receipt',async h=>{
  await fixture(h,'競合を見守る太政大臣',{admin:true});const p=await royal(h,'同時即位の甲'),q=await royal(h,'同時即位の乙'),a=await request(h,p),b=await request(h,q);let entered=0,release;const barrier=new Promise(resolve=>release=resolve);
  h.beforeBatch=async statements=>{if(!isCommit(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
  const outcomes=await Promise.all([accede(h,p,a,null),accede(h,q,b,null)]);assert.equal(entered,2);assert.deepEqual(outcomes.map(r=>r.response.status).sort(),[200,409]);
  const winner=outcomes.find(r=>r.response.status===200).data.receipt.playerId;assert.equal(crown(h).user_id,winner);assert.equal(receipts(h,p).length+receipts(h,q).length,1);assert.equal(count(h,'court_leader'),1);
 });
 await scope('concurrent replay of the same confirmation is accepted once',async h=>{
  await fixture(h,'再送を見守る太政大臣',{admin:true});const p=await royal(h,'二重送信する皇族'),body=await request(h,p);let entered=0,release;const barrier=new Promise(resolve=>release=resolve);
  h.beforeBatch=async statements=>{if(!isCommit(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
  const outcomes=await Promise.all([accede(h,p,body),accede(h,p,body)]);assert.equal(entered,2);assert.deepEqual(outcomes.map(r=>r.data.idempotent).sort(),[false,true]);assert.deepEqual(outcomes[0].data.receipt,outcomes[1].data.receipt);assert.equal(receipts(h,p).length,1);
 });
 for(const change of ['term','dismiss','lineage','ban','competing-crown'])await scope('commit rechecks '+change+' after a valid vacant preview',async h=>{
  await fixture(h,'資格変更の太政大臣',{admin:true});const p=await royal(h,'資格が変わる皇族'),q=await royal(h,'競合する皇族'),body=await request(h,p);
  h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;
   if(change==='term')h.sql.prepare('UPDATE staff_members SET term_id=? WHERE user_id=?').run('changed-term',p.user.id);
   if(change==='dismiss')h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(p.user.id);
   if(change==='lineage')h.sql.prepare('DELETE FROM court_lineages WHERE user_id=?').run(p.user.id);
   if(change==='ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(p.user.id,'試験中の停止',h.operator.user.id,h.now,h.now);
   if(change==='competing-crown')h.sql.prepare('INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) VALUES(1,?,?,?,?,?)').run(q.user.id,h.sql.prepare('SELECT term_id FROM staff_members WHERE user_id=?').get(q.user.id).term_id,crypto.randomUUID(),q.user.id,h.now);
  };
  const outcome=await accede(h,p,body,['term','competing-crown'].includes(change)?409:403);assert.equal(receipts(h,p).length,0);assert.notEqual(crown(h)?.user_id,p.user.id);if(change==='competing-crown')assert.equal(outcome.data.error.code,'COURT_EMPEROR_OCCUPIED');
 });
 await scope('rollback and lost responses cannot leave a partial or duplicate coronation',async h=>{
  await fixture(h,'原子性の太政大臣',{admin:true});const p=await retained(h,'保持拠点から即位する皇族'),body=await request(h,p),before=row(h,p);
  h.beforeBatch=statements=>{if(!isCommit(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_accession_fixture SET value=1'));};
  await accede(h,p,body,500);assert.equal(crown(h),undefined);assert.equal(receipts(h,p).length,0);assert.equal(h.sql.prepare('SELECT * FROM staff_members WHERE user_id=?').get(p.user.id),undefined);assert.deepEqual(row(h,p),before);
  h.afterBatch=statements=>{if(!isCommit(statements))return;h.afterBatch=null;throw Error('fixture lost coronation response');};
  await accede(h,p,body,500);assert.equal(crown(h).user_id,p.user.id);const recovered=(await accede(h,p,body,200,'?receipt=1')).data;assert.equal(recovered.idempotent,true);assert.equal(recovered.accession.isEmperor,true);assert.equal(receipts(h,p).length,1);
  await h.api('/sync/lease',post(p,{deviceId:p.deviceId}));assert.equal(save(h,p).state.home,'kyoto_gosho');assert.equal(h.sql.prepare('SELECT save_json FROM staff_campaign_backups WHERE user_id=? AND active=1').get(p.user.id).save_json!==null,true);
  const backup=JSON.parse(h.sql.prepare('SELECT save_json FROM staff_campaign_backups WHERE user_id=? AND active=1').get(p.user.id).save_json);assert.equal(backup.state.home,'inuyama');
 });
 await scope('old accepted receipts remain readable after dismissal and never restore the former crown or membership',async h=>{
  const admin=await fixture(h,'復元を見守る太政大臣',{admin:true}),p=await royal(h,'過去に即位した皇族'),body=await request(h,p),first=(await accede(h,p,body)).data;
  await h.api('/admin/staff',post(admin,{targetPlayerId:p.user.id,action:'dismiss',requestId:crypto.randomUUID()}));assert.equal(crown(h),undefined);
  const again=(await accede(h,p,body,200,'?receipt=1')).data;assert.equal(again.idempotent,true);assert.deepEqual(again.receipt,first.receipt);assert.equal(again.accession.isEmperor,false);assert.equal(again.accession.isMember,false);assert.equal(again.accession.canAccede,false);assert.equal(crown(h),undefined);assert.equal(receipts(h,p).length,1);
 });
 for(const stale of ['term','ban'])await scope('an invalid historical '+stale+' crown does not reserve a vacant throne',async h=>{
  await fixture(h,'無効皇位の太政大臣',{admin:true});const old=await royal(h,'失効した天皇'),p=await royal(h,'空位を継ぐ皇族');await appoint(h,old);
  if(stale==='term')h.sql.prepare('UPDATE staff_members SET term_id=? WHERE user_id=?').run('replacement-term',old.user.id);
  else h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(old.user.id,'停止',h.operator.user.id,h.now,h.now);
  assert.equal((await status(h,p)).emperor,null);await accede(h,p,await request(h,p));assert.equal(crown(h).user_id,p.user.id);assert.equal((await h.api('/court',{token:p.token})).data.self.isCourtEmperor,true);
 });
 await scope('a re-enrolled former Emperor can return by royal ancestry and releases the retired seat without reviving old ordination',async h=>{
  const admin=await fixture(h,'復位の太政大臣',{admin:true}),p=await royal(h,'復位する皇族'),q=await royal(h,'次の天皇');await accede(h,p,await request(h,p));
  const nomination=await nominateSuccessor(h,p,q);await certifySuccessor(h,admin,nomination.nomination);
  const retirement=(await h.api('/court/retirement',{token:p.token})).data.retirement,ordination={requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true};
  await h.api('/court/retirement/ordain',post(p,ordination));assert.equal(count(h,'court_retirement_holders'),1);
  await appoint(h,null);assert.equal((await status(h,p)).canAccede,false,'Royal ancestry alone does not replace formal membership');
  h.sql.prepare('DELETE FROM court_lineages WHERE user_id=?').run(p.user.id);
  await h.api('/admin/staff',post(admin,{targetPlayerId:p.user.id,action:'appoint',requestId:crypto.randomUUID()}));assert.equal((await status(h,p)).isImperialFamily,true);
  await accede(h,p,await request(h,p));assert.equal(crown(h).user_id,p.user.id);assert.equal(count(h,'court_retirement_holders'),0);assert.equal(count(h,'court_retired_emperors'),0);
  const old=(await h.api('/court/retirement/ordain',post(p,ordination))).data;assert.equal(old.idempotent,true);assert.equal(old.retirement.kind,'none');assert.equal(count(h,'court_retirement_holders'),0);
 });
}finally{globalThis.fetch=originalFetch;}
console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:0}));
