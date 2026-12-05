import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,appoint,makeImperial,nominateSuccessor,certifySuccessor,count,updateSave} from './test-court-support.mjs';
let checks=0,calls=0,maxBindings=0;
async function scope(name,run){const h=harness(),batch=h.db.batch.bind(h.db);h.db.batch=statements=>{for(const s of statements){maxBindings=Math.max(maxBindings,s.params.length);assert(s.params.length<=100,'D1 bind limit');}return batch(statements);};try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const title=async(h,p)=>(await get(h,p,'/court/retirement')).retirement;
const crown=h=>h.sql.prepare('SELECT * FROM court_leader').get();
const stored=(h,id)=>h.sql.prepare('SELECT * FROM court_reaccession_consents WHERE id=?').get(id);
const protectedState=h=>Object.fromEntries(['court_leader','staff_members','court_retired_emperors','court_cloistered_emperors','court_interim_retirements','court_provisional_emperor','player_saves','staff_campaign_backups','staff_base'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
const answerBody=consent=>({requestId:crypto.randomUUID(),expectedRevision:consent.revision,confirmed:true});
const answer=(h,p,consent,action='accept',body=answerBody(consent),expected=200,query='')=>h.api((action==='cancel'?'/admin':'')+'/court/reaccession/'+consent.id+'/'+action+query,post(p,body,expected));
const createBody=(p,kind)=>({requestId:crypto.randomUUID(),targetPlayerId:p.user.id,...(kind?{expectedRetirementKind:kind}:{})});
const create=(h,admin,p,body=createBody(p),expected=200,query='')=>h.api('/admin/court/leader'+query,post(admin,body,expected));
const isAnswer=statements=>statements.some(s=>s.sql.includes('INSERT INTO court_reaccession_requests')&&!s.sql.includes('FROM candidate c'));
const isCreate=statements=>statements.some(s=>s.sql.includes('INSERT INTO court_reaccession_requests')&&s.sql.includes('FROM candidate c'));
async function ordain(h,p){const r=await title(h,p);return(await h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:r.revision,successionId:r.successionId,confirmed:true}))).data;}
async function family(h,{cloistered=false,interim=false,deputy=false}={}){
 const admin=await fixture(h,'同意依頼の太政大臣',{admin:true}),retired=await fixture(h,'再即位を選ぶ皇族',{staff:true}),emperor=await fixture(h,'現在の天皇',{staff:!interim});
 makeImperial(h,retired);makeImperial(h,emperor);await appoint(h,retired);
 if(interim){const r=await get(h,admin,'/admin/court/regent');await h.api('/admin/court/regent',post(admin,{action:'appoint',targetPlayerId:emperor.user.id,requestId:crypto.randomUUID(),expectedRevision:r.revision}));const state=(await get(h,retired,'/court/interim-abdication')).interimAbdication;await h.api('/court/interim-abdication',post(retired,{requestId:crypto.randomUUID(),sourceAppointmentToken:state.sourceAppointmentToken,regentAppointmentToken:state.regent.appointmentToken,expectedRetirementKind:state.retirementPreview.kind,confirmed:true}));}
 else{const n=await nominateSuccessor(h,retired,emperor);await certifySuccessor(h,admin,n.nomination);}
 if(cloistered)await ordain(h,retired);
 if(deputy){const d=await get(h,admin,'/admin/deputy');await h.api('/admin/deputy',post(admin,{action:'appoint',targetPlayerId:retired.user.id,requestId:crypto.randomUUID(),expectedRevision:d.revision}));}
 await h.api('/sync/lease',post(retired,{deviceId:retired.deviceId}));
 return{admin,retired,emperor};
}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Reaccession tests must not contact live services');};
try{
 for(const cloistered of [false,true])await scope((cloistered?'法皇':'上皇')+' is invited without advance service, role, palace or asset changes',async h=>{
  const f=await family(h,{cloistered}),kind=cloistered?'cloistered-emperor':'retired-emperor',before=protectedState(h),body=createBody(f.retired,kind),created=(await create(h,f.admin,f.retired,body)).data,c=created.reaccessionRequest;
  assert.equal(created.requiresConsent,true);assert.equal(created.needsSync,false);assert.deepEqual(created.receipt,{requestId:body.requestId,action:'create',consentId:c.id,status:'pending',revision:0});assert.equal(c.target.kind,kind);assert.equal(c.emperor.id,f.emperor.user.id);assert.deepEqual(protectedState(h),before);
  assert.equal(count(h,'court_reaccession_consents'),1);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM staff_members WHERE user_id=?').get(f.retired.user.id).n,0);
  const info=await get(h,f.retired,'/court');assert.equal(info.reaccession.incoming[0].id,c.id);assert.deepEqual(info.reaccession.outgoing,[]);assert.equal(info.self.title,cloistered?'法皇':'上皇');
  const adminInfo=await get(h,f.admin,'/court');assert.equal(adminInfo.reaccession.outgoing[0].id,c.id);
  const roster=await get(h,f.admin,'/staff/court'),candidate=roster.roster.find(p=>p.id===f.retired.user.id);assert(candidate.canBecomeEmperor&&candidate.requiresAccessionConsent);assert.equal(candidate.retirementKind,kind);
  const replay=(await create(h,f.admin,f.retired,body)).data;assert(replay.idempotent);assert.deepEqual(replay.receipt,created.receipt);await create(h,f.admin,f.retired,createBody(f.retired),409);assert.equal(count(h,'court_reaccession_consents'),1);
  h.now+=90*86400000;const later=await get(h,f.retired,'/court/reaccession');assert.equal(later.reaccession.incoming[0].status,'pending');assert.deepEqual(protectedState(h),before);
 });
 await scope('only the exact recipient may accept or decline and only the issuer may cancel',async h=>{
  const f=await family(h,{cloistered:true}),outsider=await fixture(h,'無関係の領主'),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest;
  for(const p of [f.admin,f.emperor,outsider])for(const action of ['accept','decline'])await answer(h,p,c,action,answerBody(c),403);
  for(const p of [f.retired,f.emperor,outsider])await answer(h,p,c,'cancel',answerBody(c),403);
  await h.api('/court/reaccession',{expected:401});await h.api('/admin/court/reaccession',{token:outsider.token,expected:403});assert.deepEqual((await get(h,outsider,'/court/reaccession')).reaccession,{incoming:[],outgoing:[]});
  const before=protectedState(h);await answer(h,f.retired,c,'accept',{...answerBody(c),confirmed:false},400);await answer(h,f.retired,c,'accept',{...answerBody(c),approved:true},400);await answer(h,f.retired,c,'accept',{...answerBody(c),expectedRevision:1},409);assert.deepEqual(protectedState(h),before);assert.equal(count(h,'court_reaccession_requests'),1);
 });
 await scope('bounded history never hides a pending invitation behind later or equal timestamps',async h=>{
  const f=await family(h),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest,seed=stored(h,c.id),keys=Object.keys(seed),insert=h.sql.prepare(`INSERT INTO court_reaccession_consents(${keys.join(',')}) VALUES(${keys.map(()=>'?').join(',')})`);
  for(let i=0;i<25;i++){const old={...seed,id:'crc_'+String(i+1).padStart(32,'f'),status:'declined',revision:1,created_at:seed.created_at+i,resolved_at:seed.created_at+i,resolved_by:f.retired.user.id,reason:'declined'};insert.run(...keys.map(key=>old[key]));}
  for(const [person,field]of [[f.retired,'incoming'],[f.admin,'outgoing']]){const list=(await get(h,person,'/court/reaccession')).reaccession[field];assert.equal(list.length,20);assert.equal(list[0].id,c.id);assert.equal(list[0].status,'pending');}
 });
 for(const cloistered of [false,true])await scope((cloistered?'法皇':'上皇')+' accepts once and can recover the receipt after losing the retired title',async h=>{
  const f=await family(h,{cloistered}),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest,b=answerBody(c),before=row(h,f.retired),accepted=(await answer(h,f.retired,c,'accept',b)).data;
  assert(accepted.needsSync);assert.equal(accepted.receipt.status,'accepted');assert.equal(accepted.reaccessionRequest.status,'accepted');assert.equal(crown(h).user_id,f.retired.user.id);assert.equal((await title(h,f.retired)).kind,'none');assert.deepEqual(row(h,f.retired),before);
  const token=crown(h).appointment_token,replay=(await answer(h,f.retired,c,'accept',b,200,'?receipt=1')).data;assert(replay.idempotent);assert.deepEqual(replay.receipt,accepted.receipt);assert.equal(crown(h).appointment_token,token);
  await answer(h,f.retired,c,'accept',answerBody(c),409);await answer(h,f.retired,c,'decline',{...b},409);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM court_reaccession_requests WHERE action='accept'").get().n,1);
  const synced=(await h.api('/sync/lease',post(f.retired,{deviceId:f.retired.deviceId}))).data;assert.equal(synced.save.state.home,'kyoto_gosho');assert(!synced.user.isSento);assert.deepEqual(synced.save.state.resources,JSON.parse(before.save_json).state.resources);
 });
 for(const action of ['decline','cancel'])await scope(action+' is final and never changes the crown or the retired palace',async h=>{
  const f=await family(h,{cloistered:true}),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest,b=answerBody(c),before=protectedState(h),actor=action==='cancel'?f.admin:f.retired,result=(await answer(h,actor,c,action,b)).data;
  assert.equal(result.needsSync,false);assert.equal(result.receipt.status,action==='cancel'?'cancelled':'declined');assert.deepEqual(protectedState(h),before);assert((await answer(h,actor,c,action,b)).data.idempotent);await answer(h,f.retired,c,'accept',answerBody(c),409);
  const fresh=(await create(h,f.admin,f.retired)).data.reaccessionRequest;assert.notEqual(fresh.id,c.id);assert.equal(fresh.status,'pending');assert.deepEqual(protectedState(h),before);
 });
 await scope('receipt-only reads never create or accept an invitation and detect changed intent',async h=>{
  const f=await family(h),body=createBody(f.retired,'retired-emperor');assert.equal((await create(h,f.admin,f.retired,body,404,'?receipt=1')).data.error.code,'COURT_REACCESSION_RECEIPT_PENDING');assert.equal(count(h,'court_reaccession_consents'),0);
  const c=(await create(h,f.admin,f.retired,body)).data.reaccessionRequest;assert((await create(h,f.admin,f.retired,body,200,'?receipt=1')).data.idempotent);await create(h,f.admin,f.retired,{...body,expectedRetirementKind:'cloistered-emperor'},409,'?receipt=1');
  const b=answerBody(c);assert.equal((await answer(h,f.retired,c,'accept',b,404,'?receipt=1')).data.error.code,'COURT_REACCESSION_RECEIPT_PENDING');assert.equal(stored(h,c.id).status,'pending');await h.api('/court/reaccession?receipt=1',{token:f.retired.token,expected:400});await answer(h,f.retired,c,'accept',b,400,'?receipt=1&receipt=1');
 });
 for(const interim of [false,true])await scope((interim?'interim':'certified')+' retirement ordination invalidates the old invitation and requires a new confirmation',async h=>{
  const f=await family(h,{interim}),body=createBody(f.retired,'retired-emperor'),c=(await create(h,f.admin,f.retired,body)).data.reaccessionRequest;await ordain(h,f.retired);
  await answer(h,f.retired,c,'accept',answerBody(c),409);assert.equal(stored(h,c.id).status,'invalidated');assert.equal((await title(h,f.retired)).title,'法皇');await create(h,f.admin,f.retired,createBody(f.retired,'retired-emperor'),409);
  const fresh=(await create(h,f.admin,f.retired,createBody(f.retired,'cloistered-emperor'))).data.reaccessionRequest;assert.notEqual(fresh.id,c.id);await answer(h,f.retired,fresh);assert.equal(crown(h).user_id,f.retired.user.id);assert.equal(count(h,'court_interim_retirements'),0);assert.equal(count(h,'court_cloistered_emperors'),0);
 });
 const invalidations=[
  ['Chancellor ABA',(h,f)=>{h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(f.emperor.user.id);h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(f.admin.user.id);}],
  ['crown ABA',(h)=>{const c=crown(h);h.sql.prepare('UPDATE court_leader SET appointment_token=?').run(crypto.randomUUID());h.sql.prepare('UPDATE court_leader SET appointment_token=?').run(c.appointment_token);}],
  ['current Emperor term ABA',(h,f)=>{const term=h.sql.prepare('SELECT term_id FROM staff_members WHERE user_id=?').get(f.emperor.user.id).term_id;h.sql.prepare('UPDATE staff_members SET term_id=? WHERE user_id=?').run(crypto.randomUUID(),f.emperor.user.id);h.sql.prepare('UPDATE staff_members SET term_id=? WHERE user_id=?').run(term,f.emperor.user.id);}],
  ['recipient BAN/unban',(h,f)=>{h.sql.prepare("INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,'fixture',?,?,?)").run(f.retired.user.id,f.admin.user.id,h.now,h.now);h.sql.prepare('UPDATE player_bans SET active=0,revision=2 WHERE user_id=?').run(f.retired.user.id);}],
  ['recipient membership ABA',(h,f)=>{h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id,appointed_elapsed_ms) VALUES(?,?,?,?,0)').run(f.retired.user.id,f.admin.user.id,h.now,crypto.randomUUID());h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(f.retired.user.id);}],
  ['recipient retirement ABA',(h,f)=>{const r=h.sql.prepare('SELECT * FROM court_retired_emperors WHERE user_id=?').get(f.retired.user.id);h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(f.retired.user.id);h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(r.user_id,r.succession_id,r.successor_id,r.retired_at);}]
 ];
 for(const [name,mutate]of invalidations)await scope(name+' permanently invalidates an invitation even if the previous role is restored',async h=>{
  const f=await family(h),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest;mutate(h,f);const before=protectedState(h);await answer(h,f.retired,c,'accept',answerBody(c),409);assert.equal(stored(h,c.id).status,'invalidated');assert.deepEqual(protectedState(h),before);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM court_reaccession_requests WHERE action='accept'").get().n,0);
 });
 await scope('acceptance rechecks authority at the transaction and never leaves a partial crown or receipt',async h=>{
  const f=await family(h,{cloistered:true}),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest;h.beforeBatch=statements=>{if(!isAnswer(statements))return;h.beforeBatch=null;h.sql.prepare('UPDATE court_leader SET appointment_token=?').run(crypto.randomUUID());};
  await answer(h,f.retired,c,'accept',answerBody(c),409);assert.equal((await title(h,f.retired)).title,'法皇');assert.equal(crown(h).user_id,f.emperor.user.id);assert.equal(stored(h,c.id).status,'invalidated');assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM court_reaccession_requests WHERE action='accept'").get().n,0);
 });
 await scope('failed and lost acceptance responses are atomic and recoverable under the same request id',async h=>{
  const f=await family(h),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest,b=answerBody(c),before=protectedState(h);h.beforeBatch=statements=>{if(!isAnswer(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_reaccession_fixture SET value=1'));};
  await answer(h,f.retired,c,'accept',b,500);assert.deepEqual(protectedState(h),before);assert.equal(stored(h,c.id).status,'pending');assert.equal(count(h,'court_reaccession_requests'),1);
  h.afterBatch=statements=>{if(!isAnswer(statements))return;h.afterBatch=null;throw Error('fixture lost acceptance response');};await answer(h,f.retired,c,'accept',b,500);assert.equal(crown(h).user_id,f.retired.user.id);const token=crown(h).appointment_token,replay=(await answer(h,f.retired,c,'accept',b,200,'?receipt=1')).data;assert(replay.idempotent);assert.equal(crown(h).appointment_token,token);assert.equal(count(h,'court_reaccession_requests'),2);
 });
 await scope('lost creation response replays one pending invitation without changing any player',async h=>{
  const f=await family(h),body=createBody(f.retired),before=protectedState(h);h.afterBatch=statements=>{if(!isCreate(statements))return;h.afterBatch=null;throw Error('fixture lost invitation response');};await create(h,f.admin,f.retired,body,500);assert.deepEqual(protectedState(h),before);const replay=(await create(h,f.admin,f.retired,body,200,'?receipt=1')).data;assert(replay.idempotent);assert.equal(replay.reaccessionRequest.status,'pending');assert.equal(count(h,'court_reaccession_consents'),1);
 });
 await scope('simultaneous acceptance retries commit one crown and one immutable receipt',async h=>{
  const f=await family(h),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest,b=answerBody(c);let entered=0,release;const barrier=new Promise(resolve=>{release=resolve;});h.beforeBatch=async statements=>{if(!isAnswer(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
  const both=await Promise.all([answer(h,f.retired,c,'accept',b),answer(h,f.retired,c,'accept',b)]);assert.equal(both.filter(r=>r.data.idempotent).length,1);assert.equal(count(h,'court_reaccession_requests'),2);assert.equal(stored(h,c.id).status,'accepted');
 });
 for(const action of ['decline','cancel'])await scope('simultaneous acceptance and '+action+' resolve one outcome only',async h=>{
  const f=await family(h),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest;let entered=0,release;const barrier=new Promise(resolve=>{release=resolve;});h.beforeBatch=async statements=>{if(!isAnswer(statements))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
  const both=await Promise.all([answer(h,f.retired,c,'accept',answerBody(c),null),answer(h,action==='cancel'?f.admin:f.retired,c,action,answerBody(c),null)]);assert.deepEqual(both.map(r=>r.response.status).sort(),[200,409]);const resolved=stored(h,c.id);assert(['accepted',action==='cancel'?'cancelled':'declined'].includes(resolved.status));assert.equal(count(h,'court_reaccession_requests'),2);assert.equal(crown(h).user_id,resolved.status==='accepted'?f.retired.user.id:f.emperor.user.id);
 });
 await scope('certification of a retired successor waits for consent and refusal leaves the original nomination pending',async h=>{
  const f=await family(h,{cloistered:true}),n=await nominateSuccessor(h,f.emperor,f.retired),before=protectedState(h),b={requestId:crypto.randomUUID(),expectedRevision:n.nomination.revision,expectedRetirementKind:'cloistered-emperor'},path='/admin/court/succession/'+n.nomination.id+'/approve';
  assert.equal(n.nomination.successor.requiresAccessionConsent,true);assert.equal((await h.api(path+'?receipt=1',post(f.admin,b,404))).data.error.code,'COURT_REACCESSION_RECEIPT_PENDING');
  const pending=(await h.api(path,post(f.admin,b))).data,c=pending.reaccessionRequest;assert(pending.requiresConsent);assert.equal(pending.nomination.status,'pending');assert.equal(c.source,'succession');assert.deepEqual(protectedState(h),before);assert((await h.api(path+'?receipt=1',post(f.admin,b))).data.idempotent);
  await answer(h,f.retired,c,'decline');assert.equal(h.sql.prepare('SELECT status FROM court_succession_nominations WHERE id=?').get(n.nomination.id).status,'pending');assert.deepEqual(protectedState(h),before);
  const next=(await h.api(path,post(f.admin,{...b,requestId:crypto.randomUUID()}))).data.reaccessionRequest;await answer(h,f.retired,next);assert.equal(crown(h).user_id,f.retired.user.id);assert.equal((await title(h,f.emperor)).title,'上皇');assert.equal((await title(h,f.retired)).kind,'none');assert.equal(h.sql.prepare('SELECT status FROM court_succession_nominations WHERE id=?').get(n.nomination.id).status,'approved');assert.equal(count(h,'court_succession_requests'),2);
 });
 await scope('a cancelled nomination cannot be accepted through an old consent receipt',async h=>{
  const f=await family(h),n=await nominateSuccessor(h,f.emperor,f.retired),pending=await certifySuccessor(h,f.admin,n.nomination),c=pending.reaccessionRequest;await h.api('/court/succession/'+n.nomination.id+'/cancel',post(f.emperor,{requestId:crypto.randomUUID(),expectedRevision:0}));await answer(h,f.retired,c,'accept',answerBody(c),409);assert.equal(stored(h,c.id).status,'invalidated');assert.equal(crown(h).user_id,f.emperor.user.id);assert.equal((await title(h,f.retired)).title,'上皇');
 });
 await scope('legacy direct appointment cannot crown a target that retires between validation and commit',async h=>{
  const admin=await fixture(h,'旧形式の太政大臣',{admin:true}),candidate=await fixture(h,'直前に退位する候補',{staff:true}),other=await fixture(h,'別の皇族',{staff:true});makeImperial(h,candidate);makeImperial(h,other);await appoint(h,other);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes("SELECT ?,?,'leader'")))return;h.beforeBatch=null;const token=crypto.randomUUID();h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(candidate.user.id,crypto.randomUUID(),other.user.id,'fixture',token,crypto.randomUUID(),'{}',h.now);h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(candidate.user.id,token,other.user.id,h.now);};
  await create(h,admin,candidate,createBody(candidate),409);assert.equal(crown(h).user_id,other.user.id);assert.equal((await title(h,candidate)).title,'上皇');assert.equal(count(h,'court_reaccession_consents'),0);
 });
 await scope('ordinary appointments and the sovereign’s voluntary vacant-throne accession retain their existing behavior',async h=>{
  const f=await family(h),ordinary=await fixture(h,'通常任命の皇族',{staff:true});makeImperial(h,ordinary);const body=createBody(ordinary),normal=(await create(h,f.admin,ordinary,body)).data;assert.equal(normal.requiresConsent,undefined);assert.equal(crown(h).user_id,ordinary.user.id);assert((await create(h,f.admin,ordinary,body,200,'?receipt=1')).data.idempotent);
  await h.api('/admin/staff',post(f.admin,{action:'appoint',targetPlayerId:f.retired.user.id,requestId:crypto.randomUUID()}));await appoint(h,null);const c=(await create(h,f.admin,f.retired)).data.reaccessionRequest,accession=(await get(h,f.retired,'/court/accession')).accession;
  await h.api('/court/accession',post(f.retired,{requestId:crypto.randomUUID(),expectedTermId:accession.termId,confirmed:true}));assert.equal(crown(h).user_id,f.retired.user.id);await answer(h,f.retired,c,'accept',answerBody(c),409);assert.equal(stored(h,c.id).status,'invalidated');
 });
 await scope('a deputy cloistered sovereign keeps both private residences and resources throughout the invitation',async h=>{
  const f=await family(h,{cloistered:true,deputy:true});updateSave(h,f.retired,s=>{s.castles.kagoshima.level=12;s.buildings.market=7;s.sentoDevelopment.buildings.market=5;});const synced=(await h.api('/sync/lease',post(f.retired,{deviceId:f.retired.deviceId}))).data;assert(synced.user.isDeputy&&synced.user.isSento);const before=protectedState(h),c=(await create(h,f.admin,f.retired)).data.reaccessionRequest;assert.deepEqual(protectedState(h),before);assert.equal(save(h,f.retired).state.home,'sento_gosho');assert.equal(save(h,f.retired).state.castles.kagoshima.owner,save(h,f.retired).state.clan);
  await answer(h,f.retired,c);const accepted=(await h.api('/sync/lease',post(f.retired,{deviceId:f.retired.deviceId}))).data;assert(accepted.user.isStaff&&!accepted.user.isSento);assert.equal(h.sql.prepare('SELECT user_id FROM deputy_operator_state').get().user_id,f.retired.user.id);assert.equal(accepted.save.state.home,'kyoto_gosho');assert.equal(JSON.parse(h.sql.prepare('SELECT save_json FROM staff_campaign_backups WHERE user_id=?').get(f.retired.user.id).save_json).state.castles.kagoshima.level,12);assert.equal(accepted.save.state.buildings.market,7);assert.equal(accepted.save.state.sentoDevelopment.buildings.market,200);assert.deepEqual(accepted.save.state.resources,synced.save.state.resources);
  const next=await nominateSuccessor(h,f.retired,f.emperor);await certifySuccessor(h,f.admin,next.nomination);const returned=(await h.api('/sync/lease',post(f.retired,{deviceId:f.retired.deviceId}))).data;assert(returned.user.isDeputy&&returned.user.isSento);assert.equal(returned.save.state.castles.kagoshima.level,12);assert.equal(returned.save.state.sentoDevelopment.buildings.market,200);
 });
 console.log(`PASS ${checks} retired reaccession scenarios, ${calls} local API requests, max ${maxBindings} bindings`);
}finally{globalThis.fetch=network;}
