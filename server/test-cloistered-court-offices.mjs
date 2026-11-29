import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,count,appoint,nominateSuccessor,certifySuccessor,updateSave,row} from './test-court-support.mjs';

let checks=0,calls=0,maxBindings=0;
async function scope(name,run){
 const h=harness(),statement=h.db.statement;
 h.db.statement=function(sql,params){maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement.call(this,sql,params);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const directory=async(h,actor,query='')=>(await h.api('/court/offices'+query,{token:actor.token})).data;
const seat=(data,id)=>data.offices.find(office=>office.id===id);
const appointment=(h,p)=>h.sql.prepare('SELECT * FROM court_office_appointments WHERE user_id=?').get(p.user.id);
const officeState=h=>({appointments:h.sql.prepare('SELECT * FROM court_office_appointments ORDER BY office_id').all(),requests:h.sql.prepare('SELECT * FROM court_office_requests ORDER BY actor_id,request_id').all()});
async function action(h,actor,officeId,target,{kind='appoint',revision,requestId=crypto.randomUUID(),expected=200,path='/court/offices',extra={}}={}){
 const expectedRevision=revision??(await directory(h,actor)).revision;
 return h.api(path,post(actor,{requestId,action:kind,officeId,targetPlayerId:target.user.id,expectedRevision,...extra},expected));
}
async function ordain(h,p){
 const view=(await h.api('/court/retirement',{token:p.token})).data.retirement;
 return h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:view.revision,successionId:view.successionId,confirmed:true}));
}
async function setup(h,{ordained=true}={}){
 const admin=await fixture(h,'任命制度の太政大臣',{admin:true}),cloistered=await fixture(h,'任命制度の法皇',{staff:true}),emperor=await fixture(h,'任命制度の天皇',{staff:true});
 await appoint(h,cloistered);const nomination=(await nominateSuccessor(h,cloistered,emperor)).nomination;await certifySuccessor(h,admin,nomination);
 if(ordained)await ordain(h,cloistered);
 return{admin,cloistered,emperor};
}
async function join(h,p){
 const preview=(await h.api('/court/membership',{token:p.token})).data.membership,body={requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:preview.expectedRevision,expectedHomeCastleId:preview.homeCastleId,expectedJoinMode:preview.joinMode,expectedOfficeToken:preview.officeAppointmentToken,confirmed:true,houseId:'kujo'};
 return{preview,body,result:(await h.api('/court/membership',post(p,body))).data};
}
async function regent(h,admin,p,action='appoint'){
 const view=(await h.api('/admin/court/regent',{token:admin.token})).data;
 return h.api('/admin/court/regent',post(admin,{requestId:crypto.randomUUID(),action,targetPlayerId:p.user.id,expectedRevision:view.revision}));
}
function ban(h,admin,p){h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,updated_at) VALUES(?,1,1,?,?)').run(p.user.id,admin.user.id,h.now);}
function merit(h,p,points){
 const term=h.sql.prepare("SELECT COALESCE(term_id,'legacy:'||appointed_at) AS term FROM staff_members WHERE user_id=?").get(p.user.id).term;
 while(points>0){const n=Math.min(points,128);h.sql.prepare("INSERT INTO court_contributions VALUES(?,?,?,'castle','kyoto_gosho',?,?,0,?)").run(crypto.randomUUID(),p.user.id,term,n,n,h.now);points-=n;}
}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Cloistered appointment tests must not contact a real service');};
try{
 await scope('only the current ordained emperor receives office powers, without royal or operator delegation',async h=>{
  const {admin,cloistered,emperor}=await setup(h,{ordained:false}),ordinary=await fixture(h,'権限のない一般候補');
  await h.api('/court/offices',{expected:401});
  for(const actor of [ordinary,cloistered,emperor]){
   await h.api('/court/offices',{token:actor.token,expected:403});
   await action(h,actor,'sangi',ordinary,{revision:0,expected:403});
   assert.equal((await h.api('/court',{token:actor.token})).data.self.canAppointOffices,false);
  }
  assert.equal(count(h,'court_office_state'),0);
  await ordain(h,cloistered);
  const info=(await h.api('/court',{token:cloistered.token})).data;
  assert.equal(info.self.title,'法皇');assert.equal(info.self.canAppointOffices,true);assert.equal(info.self.canAppoint,false);assert.equal(info.self.canApproveSuccession,false);assert.equal(info.self.canActForEmperor,false);
  const view=await directory(h,cloistered);assert.equal(view.appointmentScope,'all-players');assert.equal(view.offices.length,6);assert(view.offices.every(o=>!o.blockedByKyoto));
  assert.equal((await directory(h,admin)).appointmentScope,'external');
  await h.api('/admin/court/offices',{token:cloistered.token,expected:403});
  await h.api('/admin/court/regent',{token:cloistered.token,expected:403});
  await h.api('/admin/court/leader',post(cloistered,{requestId:crypto.randomUUID(),targetPlayerId:ordinary.user.id},403));
  for(const officeId of ['emperor','天皇','chancellor','daijodaijin','太政大臣'])assert.equal((await action(h,cloistered,officeId,ordinary,{expected:400})).data.error.code,'COURT_OFFICE_FIXED');
 });
 await scope('all other established players are candidates across administrator, crown, formal, retained, regent, deputy and clan roles',async h=>{
  const {admin,cloistered,emperor}=await setup(h),staff=await fixture(h,'別の正規参議',{staff:true}),retained=await fixture(h,'保持本拠の正規参議',{score:35000}),regency=await fixture(h,'一般本拠の摂政'),deputy=await fixture(h,'鹿児島城のサブ運営'),other=await fixture(h,'異なる大名家の領主'),empty=await h.session('保存未確定の候補'),leased=await h.session('保存前のリースだけの候補'),banned=await fixture(h,'停止中の候補');
  await h.api('/sync/lease',post(leased,{deviceId:'unsaved-'+leased.user.id}));assert.equal(row(h,leased).save_json,null);assert.equal(row(h,leased).revision,0);
  await action(h,cloistered,'sadaijin',retained);await join(h,retained);await action(h,cloistered,'sadaijin',retained,{kind:'dismiss'});
  await regent(h,admin,regency);
  const deputyView=(await h.api('/admin/deputy',{token:admin.token})).data;await h.api('/admin/deputy',post(admin,{action:'appoint',targetPlayerId:deputy.user.id,requestId:crypto.randomUUID(),expectedRevision:deputyView.revision}));
  h.sql.prepare('UPDATE users SET clan=? WHERE id=?').run('島津家',other.user.id);ban(h,admin,banned);
  const view=await directory(h,cloistered,'?limit=50');
  for(const p of [admin,emperor,staff,retained,regency,deputy,other])assert(view.candidates.some(candidate=>candidate.id===p.user.id),p.user.name);
  for(const p of [cloistered,banned,empty,leased])assert(!view.candidates.some(candidate=>candidate.id===p.user.id),p.user.name);
  const fixed=Object.fromEntries(['settings','staff_members','court_leader','court_regent','court_retained_memberships','deputy_operator_state'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table).all()]));
  for(const p of [admin,emperor,staff,retained,regency,deputy,other]){
   const result=(await action(h,cloistered,'sangi',p)).data;assert.equal(seat(result,'sangi').holder.id,p.user.id);assert.equal(seat(result,'sangi').appointmentScope,'all-players');
   assert.equal(appointment(h,p).grant_authority,'cloistered-emperor');assert.equal(appointment(h,p).appointed_by,cloistered.user.id);
   await action(h,cloistered,'sangi',p,{kind:'dismiss'});
  }
  for(const [table,value] of Object.entries(fixed))assert.deepEqual(h.sql.prepare('SELECT * FROM '+table).all(),value,table+' is not delegated by an office');
  const beforeRejected=officeState(h);
  for(const target of [empty,banned,leased])assert.equal((await action(h,cloistered,'sangi',target,{expected:400})).data.error.code,'COURT_OFFICE_TARGET_REQUIRED');
  assert.deepEqual(officeState(h),beforeRejected,'unsaved and banned targets create neither appointments nor receipts');
  assert.equal((await action(h,cloistered,'sangi',cloistered,{expected:400})).data.error.code,'COURT_OFFICE_SELF_TARGET');
  h.sql.prepare("INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at,grant_authority) VALUES('sangi',?,?,?,?,'cloistered-emperor')").run(leased.user.id,crypto.randomUUID(),cloistered.user.id,h.now);
  assert.equal(h.sql.prepare('SELECT * FROM court_external_offices WHERE user_id=?').get(leased.user.id),undefined,'the effective view also requires a saved payload');
 });
 await scope('primary titles and capabilities remain intact and an ordinary appointment grants no management powers',async h=>{
  const {admin,cloistered,emperor}=await setup(h),staff=await fixture(h,'二つの参議の表示',{staff:true}),ordinary=await fixture(h,'法皇の一般任命先');
  for(const [p,id,title] of [[admin,'sadaijin','太政大臣'],[emperor,'chunagon','天皇'],[staff,'sangi','参議']]){
   const before=(await h.api('/court',{token:p.token})).data.self;
   await action(h,cloistered,id,p);
   const after=(await h.api('/court',{token:p.token})).data.self;assert.equal(after.title,title);assert.equal(after.appointedOffice.id,id);assert.equal(after.appointedOffice.appointedBy,'cloistered-emperor');
   for(const key of ['canRespond','canAppoint','canAppointOffices','canActForEmperor','canApproveSuccession','isCourtEmperor','isCourtRegent'])assert.equal(after[key],before[key],key);
  }
  await action(h,cloistered,'dainagon',ordinary);
  const own=(await h.api('/court',{token:ordinary.token})).data;assert.equal(own.self.title,'大納言');assert.equal(own.self.canAppointOffices,false);assert.equal(own.self.canRespond,false);
  await h.api('/staff/court',{token:ordinary.token,expected:403});await h.api('/court/offices',{token:ordinary.token,expected:403});
  const adminDirectory=(await h.api('/admin/court/offices',{token:admin.token})).data;assert.equal(seat(adminDirectory,'sangi').blockedByKyoto,true);assert.equal(seat(adminDirectory,'sangi').holder.id,staff.user.id);
  await action(h,admin,'sangi',staff,{kind:'dismiss',path:'/admin/court/offices'});assert.equal(appointment(h,staff),undefined);
 });
 await scope('a broad appointment survives formal admission with unchanged tenure and a fresh formal Sangi rank',async h=>{
  const {cloistered}=await setup(h),target=await fixture(h,'法皇任命から正式加入',{score:35000});
  await action(h,cloistered,'sadaijin',target);const before=appointment(h,target),admission=await join(h,target);
  assert.equal(admission.preview.appointmentScope,'all-players');assert.equal(admission.preview.appointmentRetainedOnJoin,true);assert.equal(admission.preview.inheritedOffice.title,'左大臣');
  assert.deepEqual(appointment(h,target),before);assert.equal(admission.result.admission.formalOffice.title,'参議');
  const info=(await h.api('/court',{token:target.token})).data;assert.equal(info.self.title,'参議');assert.equal(info.self.merit,0);assert.equal(info.self.officeJurisdiction,'kyoto');assert.equal(info.self.appointedOffice.title,'左大臣');
  const estate=(await h.api('/court/estate',{token:target.token})).data.courtEstate;assert.equal(estate.role.title,'参議');assert.equal(estate.role.jurisdiction,'kyoto');
  assert.equal(h.sql.prepare('SELECT authority_key FROM court_estate_current WHERE user_id=?').get(target.user.id).authority_key,'member:'+admission.result.admission.termId);
  assert.equal((await h.api('/court/membership',post(target,admission.body))).data.admission.idempotent,true);assert.deepEqual(appointment(h,target),before);
 });
 await scope('broad grants survive merit, staff, regency and home transitions while legacy grants keep automatic revocation',async h=>{
  const {admin,cloistered}=await setup(h),staff=await fixture(h,'昇進する御所担当',{staff:true}),target=await fixture(h,'持続する法皇の中納言'),legacy=await fixture(h,'従来の太政大臣任命');
  await action(h,cloistered,'chunagon',target);await action(h,admin,'dainagon',legacy,{path:'/admin/court/offices'});const token=appointment(h,target).appointment_token;
  merit(h,staff,50);assert.equal(appointment(h,target).appointment_token,token);
  merit(h,staff,150);assert.equal(appointment(h,legacy),undefined);
  await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:target.user.id,requestId:crypto.randomUUID()}));assert.equal(appointment(h,target).appointment_token,token);
  await h.api('/admin/staff',post(admin,{action:'dismiss',targetPlayerId:target.user.id,requestId:crypto.randomUUID()}));assert.equal(appointment(h,target).appointment_token,token);
  await regent(h,admin,target);assert.equal(appointment(h,target).appointment_token,token);assert.equal((await h.api('/court/estate',{token:target.token})).data.courtEstate.role.title,'摂政');
  await regent(h,admin,target,'dismiss');assert.equal(appointment(h,target).appointment_token,token);
  updateSave(h,target,s=>{s.home='edo';});assert.equal(appointment(h,target).appointment_token,token);
  updateSave(h,target,s=>{s.home='kyoto_gosho';});assert.equal(appointment(h,target).appointment_token,token);
  await directory(h,admin);assert.equal(appointment(h,target).appointment_token,token,'admin directory cleanup preserves broad grants');
  ban(h,admin,target);assert.equal(appointment(h,target),undefined);h.sql.prepare('UPDATE player_bans SET active=0,revision=revision+1 WHERE user_id=?').run(target.user.id);assert.equal(appointment(h,target),undefined);
 });
 await scope('the six appointed seats, unique recipient, idempotent retries and admin scope remain enforced',async h=>{
  const {admin,cloistered,emperor}=await setup(h),first=await fixture(h,'任命再送の第一候補'),second=await fixture(h,'任命再送の第二候補'),revision=(await directory(h,cloistered)).revision,requestId=crypto.randomUUID();
  const initial=(await action(h,cloistered,'udaijin',first,{revision,requestId})).data;assert.equal(initial.idempotent,false);const before=appointment(h,first);
  assert.equal((await action(h,cloistered,'udaijin',first,{revision,requestId})).data.idempotent,true);assert.deepEqual(appointment(h,first),before);
  assert.equal((await action(h,cloistered,'udaijin',second,{expected:409})).data.error.code,'COURT_OFFICE_OCCUPIED');
  assert.equal((await action(h,cloistered,'naidaijin',first,{expected:409})).data.error.code,'COURT_OFFICE_ALREADY_HELD');
  await action(h,cloistered,'udaijin',first,{kind:'dismiss'});assert.equal((await action(h,cloistered,'udaijin',first,{revision,requestId})).data.idempotent,true);assert.equal(appointment(h,first),undefined);
  await action(h,admin,'sadaijin',emperor,{expected:400});
  await action(h,admin,'sadaijin',second,{extra:{grant_authority:'cloistered-emperor'},expected:400});
  await action(h,cloistered,'sadaijin',second,{extra:{appointmentScope:'all-players'},expected:400});
  await action(h,admin,'sadaijin',second);assert.equal(appointment(h,second).grant_authority,'chancellor');
 });
 await scope('unordination and a changed ordination epoch prevent commit even while the Sento role remains true',async h=>{
  const {cloistered}=await setup(h),target=await fixture(h,'出家失効時の候補'),before=officeState(h);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO court_office_requests')))return;h.beforeBatch=null;h.sql.prepare('UPDATE court_cloistered_emperors SET ordained_at=ordained_at+1 WHERE user_id=?').run(cloistered.user.id);};
  await action(h,cloistered,'sangi',target,{expected:409});assert.deepEqual(officeState(h),before);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO court_office_requests')))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM court_cloistered_emperors WHERE user_id=?').run(cloistered.user.id);};
  await action(h,cloistered,'sangi',target,{expected:409});assert.deepEqual(officeState(h),before);
  assert.equal(h.sql.prepare('SELECT kind FROM court_retirement_holders WHERE user_id=?').get(cloistered.user.id).kind,'retired-emperor');
  assert.equal((await h.api('/court',{token:cloistered.token})).data.self.canAppointOffices,false);await h.api('/court/offices',{token:cloistered.token,expected:403});
 });
 await scope('a banned target or lost actor authority rolls back receipts and final directory reads reject stale capability',async h=>{
  const {admin,cloistered}=await setup(h),target=await fixture(h,'直前停止の候補'),before=officeState(h);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO court_office_requests')))return;h.beforeBatch=null;ban(h,admin,target);};
  await action(h,cloistered,'sangi',target,{expected:409});assert.deepEqual(officeState(h),before);
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.includes('court-offices-directory')))return;h.afterBatch=null;h.sql.prepare('UPDATE court_cloistered_emperors SET ordained_at=ordained_at+1 WHERE user_id=?').run(cloistered.user.id);};
  await h.api('/court/offices',{token:cloistered.token,expected:409});
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.includes('public-court-office')))return;h.afterBatch=null;h.sql.prepare('DELETE FROM court_cloistered_emperors WHERE user_id=?').run(cloistered.user.id);};
  await h.api('/court',{token:cloistered.token,expected:409});
 });
 await scope('competing broad grants serialize and a transaction fault never leaves a receipt without its appointment',async h=>{
  const {cloistered}=await setup(h),first=await fixture(h,'法皇競合の第一候補'),second=await fixture(h,'法皇競合の第二候補'),revision=(await directory(h,cloistered)).revision;
  let entered=0,release;const barrier=new Promise(resolve=>release=resolve);
  h.beforeBatch=async statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO court_office_requests')))return;if(++entered===2){h.beforeBatch=null;release();}await barrier;};
  const result=await Promise.all([first,second].map(target=>action(h,cloistered,'sangi',target,{revision,expected:null})));assert.deepEqual(result.map(r=>r.response.status).sort(),[200,409]);assert.equal(count(h,'court_office_appointments'),1);assert.equal(count(h,'court_office_requests'),1);
  const winner=appointment(h,first)?first:second,loser=winner===first?second:first;await action(h,cloistered,'sangi',winner,{kind:'dismiss'});const before=officeState(h);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO court_office_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_ordination_fixture SET value=1'));};
  await action(h,cloistered,'sangi',loser,{expected:500});assert.deepEqual(officeState(h),before);
 });
 await scope('a fake Sento save cannot grant authority and existing appointments survive their grantor losing office',async h=>{
  const {admin,cloistered}=await setup(h),target=await fixture(h,'授与済み任命の候補'),forged=await fixture(h,'偽の仙洞御所の候補');
  updateSave(h,forged,s=>{s.home='sento_gosho';});await h.api('/court/offices',{token:forged.token,expected:403});
  await action(h,cloistered,'sadaijin',target);const before=appointment(h,target),saveBefore=row(h,target);
  h.sql.prepare('DELETE FROM court_cloistered_emperors WHERE user_id=?').run(cloistered.user.id);assert.deepEqual(appointment(h,target),before);assert.deepEqual(row(h,target),saveBefore);
  await h.api('/court/offices',{token:cloistered.token,expected:403});await action(h,admin,'sadaijin',target,{kind:'dismiss'});assert.equal(appointment(h,target),undefined);
 });
}finally{globalThis.fetch=network;}
console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:0}));
