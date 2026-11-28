import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,count,row} from './test-court-support.mjs';
import {PROVISIONAL_AI_REVIEW_DELAY_MS as DELAY,settleProvisionalEmperorAI as settleAI,readProvisionalEmperorAI as readAI} from './provisional-emperor-ai.js';
import {settleShogunateApprovals,SHOGUNATE_APPROVAL_WINDOW_MS as WINDOW} from './shogunate.js';

// All identities, political records, saves and notifications are isolated.
let checks=0,calls=0,maxBindings=0,networkCalls=0;
const network=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('AI Emperor tests cannot contact a real service');};
const DECISIONS='court_provisional_shogunate_decisions';
const aiBatch=statements=>statements.some(s=>s.sql.includes('INSERT INTO '+DECISIONS));
const right=(h,id)=>h.sql.prepare('SELECT * FROM shogunate_rights WHERE id=?').get(id);
const state=(h,id)=>h.sql.prepare('SELECT * FROM shogunate_approval_state WHERE right_id=?').get(id);
async function scope(name,run){const h=harness(),statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 binding limit');assert((sql.match(/\bUNION\b/gi)||[]).length<=4,'D1 compound SELECT limit');return statement(sql,params);};try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function people(h){const source=await h.session('譲位した皇族'),regent=await h.session('仮天皇を支える摂政');return{source,regent};}
function activate(h,{source,regent},at=h.now){
 const id=crypto.randomUUID();h.sql.prepare(`INSERT INTO court_interim_abdication_requests(actor_id,request_id,regent_id,regent_appointment_token,request_hash,commit_token,source_appointment_token,result_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)`).run(source.user.id,crypto.randomUUID(),regent.user.id,crypto.randomUUID(),'isolated-certified-fixture',id,crypto.randomUUID(),'{}',at);
 h.sql.prepare('INSERT INTO court_provisional_emperor(id,abdication_id,established_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET abdication_id=excluded.abdication_id,established_at=excluded.established_at').run(id,at);return id;
}
function grant(h,p,at=h.now){const id='sg_'+crypto.randomUUID().replaceAll('-','');h.sql.prepare("INSERT INTO shogunate_rights(id,user_id,source_type,source_id,title,earned_at) VALUES(?,?,'event',?,'検証した天下統一',?)").run(id,p.user.id,crypto.randomUUID(),at);return id;}
async function applicant(h,name='AI審査の申請者'){const p=await fixture(h,name),id=grant(h,p),body={requestId:crypto.randomUUID(),rightId:id},result=(await h.api('/shogunate/open',post(p,body))).data;h.sql.prepare('UPDATE world_clock SET running=0').run();return{...p,rightId:id,body,result};}
function pending(h,p,at=h.now){const id=grant(h,p,at);h.sql.prepare('UPDATE shogunate_rights SET government_name=? WHERE id=?').run('検証幕府',id);h.sql.prepare("INSERT INTO shogunate_approvals(right_id,status,requested_at,deadline_at,updated_at) VALUES(?,'pending',?,?,?)").run(id,at,at+WINDOW,at);return id;}
function crown(h,{source,regent}){const term=crypto.randomUUID();h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id,appointed_elapsed_ms) VALUES(?,?,?,?,0) ON CONFLICT(user_id) DO UPDATE SET term_id=excluded.term_id').run(source.user.id,regent.user.id,h.now,term);h.sql.prepare('INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,term_id=excluded.term_id,appointment_token=excluded.appointment_token,updated_at=excluded.updated_at').run(source.user.id,term,crypto.randomUUID(),regent.user.id,h.now);}
function regentAppointment(h,actors){h.sql.prepare('INSERT INTO court_regency_state(id,revision) VALUES(1,0) ON CONFLICT(id) DO NOTHING').run();h.sql.prepare('INSERT INTO court_regent(id,user_id,appointment_token,appointed_by,appointed_at) VALUES(1,?,?,?,?)').run(actors.regent.user.id,crypto.randomUUID(),actors.source.user.id,h.now);}
const view=async(h,p)=>(await h.api('/shogunate',{token:p.token})).data.shogunate;
const polity=h=>Object.fromEntries(['users','staff_members','court_leader','court_regent','player_saves','shogunate_palace_control'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
try{
 await scope('one-minute AI review opens the actual shogunate without a fake player, assets or Kyoto conquest',async h=>{
  const actors=await people(h);activate(h,actors);const p=await applicant(h),before=polity(h),initial=await readAI(h.db,h.now);assert.equal(DELAY,60000);assert.equal(initial.active,true);assert.equal(initial.pendingCount,1);assert.equal(initial.nextReviewAt,h.now+DELAY);h.now+=DELAY-1;assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal(right(h,p.rightId).opened_at,null);
  h.now++;const accepted=await settleAI(h.db,h.now);assert.equal(accepted.approved,1);assert.equal(right(h,p.rightId).opened_at,h.now);assert.equal(state(h,p.rightId).status,'approved');assert.equal(state(h,p.rightId).approval_source,'provisional-emperor');assert.equal(state(h,p.rightId).approved_by,null);assert.deepEqual(polity(h),before);assert.equal(count(h,DECISIONS),1);
  const result=await view(h,p);assert.equal(result.current.rank,'征夷大将軍');assert.equal(result.current.approvalStatus,'approved');assert.equal(result.palaceControl,null);assert.equal(result.aiEmperor.active,true);assert.equal(result.aiEmperor.pendingCount,0);assert.equal(result.aiEmperor.decisions[0].applicant.id,p.user.id);assert.equal(result.aiEmperor.decisions[0].reasonCode,'QUALIFIED_SHOGUNATE_RIGHT');assert.equal(result.canApprove,false);
  const replay=(await h.api('/shogunate/open',post(p,p.body))).data;assert(replay.idempotent);assert.deepEqual(replay.receipt,p.result.receipt);assert.equal(replay.shogunate.current.approvalStatus,'approved');assert.equal((await h.api('/shogunate/governance',{token:p.token})).data.governance.available,true);
 });
 await scope('an older pending application waits one minute after the provisional throne begins',async h=>{
  const actors=await people(h),p=await applicant(h);h.now+=120000;activate(h,actors);assert.equal((await readAI(h.db,h.now)).nextReviewAt,h.now+DELAY);assert.equal((await settleAI(h.db,h.now)).approved,0);h.now+=DELAY;assert.equal((await settleAI(h.db,h.now)).approved,1);assert.equal(right(h,p.rightId).opened_at,h.now);
 });
 await scope('no provisional throne or a current real Emperor leaves the AI inactive',async h=>{
  const actors=await people(h),p=await applicant(h);h.now+=DELAY;assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal((await readAI(h.db,h.now)).active,false);activate(h,actors);crown(h,actors);assert.equal(count(h,'court_provisional_emperor'),0);assert.equal((await settleAI(h.db,h.now)).approved,0);
  // Even a legacy marker cannot overrule a valid current crown.
  activate(h,actors,h.now-DELAY);assert.equal((await readAI(h.db,h.now)).active,false);assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal(right(h,p.rightId).opened_at,null);assert.equal(count(h,DECISIONS),0);
 });
 await scope('request-triggered catchup performs AI review through the established scheduler path',async h=>{
  const actors=await people(h);activate(h,actors);const p=await applicant(h);h.now+=DELAY;const response=await view(h,p);assert.equal(response.current.approvalStatus,'approved');assert.equal(count(h,DECISIONS),1);h.now+=DELAY;await settleShogunateApprovals(h.db,h.now);assert.equal(count(h,DECISIONS),1);assert.equal(count(h,'shogunate_palace_control'),0);
 });
 await scope('the exact deadline remains expiry and cannot be retroactively attributed to AI approval',async h=>{
  const actors=await people(h);activate(h,actors);const p=await applicant(h);h.now=p.result.receipt.deadlineAt;assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal(count(h,DECISIONS),0);await settleShogunateApprovals(h.db,h.now);assert.equal(state(h,p.rightId).status,'expired');assert.equal(right(h,p.rightId).opened_at,h.now);assert.equal(count(h,'shogunate_palace_control'),1);
 });
 await scope('banned and expelled applicants remain pending until their eligibility returns',async h=>{
  const actors=await people(h);activate(h,actors);const banned=await applicant(h,'停止中の申請者'),expelled=await applicant(h,'再入城待ちの申請者');h.now+=DELAY;
  h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(banned.user.id,'fixture',actors.regent.user.id,h.now,h.now);
  h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(expelled.user.id,row(h,expelled).save_json,actors.regent.user.id,h.now);assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal(right(h,banned.rightId).opened_at,null);assert.equal(right(h,expelled.rightId).opened_at,null);
  h.sql.prepare('UPDATE player_bans SET active=0,revision=revision+1 WHERE user_id=?').run(banned.user.id);h.sql.prepare('UPDATE player_expulsions SET pending=0,source_save_json=NULL,resumed_at=?,revision=revision+1 WHERE user_id=?').run(h.now,expelled.user.id);assert.equal((await settleAI(h.db,h.now)).approved,2);assert.equal(count(h,DECISIONS),2);
 });
 for(const conflict of ['coronation','term','ban','expulsion'])await scope('the AI transaction rechecks concurrent '+conflict,async h=>{
  const actors=await people(h);activate(h,actors);const p=await applicant(h);h.now+=DELAY;h.beforeBatch=statements=>{if(!aiBatch(statements))return;h.beforeBatch=null;
   if(conflict==='coronation')crown(h,actors);
   else if(conflict==='term')activate(h,actors);
   else if(conflict==='ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(p.user.id,'fixture',actors.regent.user.id,h.now,h.now);
   else h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(p.user.id,row(h,p).save_json,actors.regent.user.id,h.now);
  };assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal(count(h,DECISIONS),0);assert.equal(right(h,p.rightId).opened_at,null);
 });
 await scope('AI retries, concurrent sweeps and lost responses never open a government twice',async h=>{
  const actors=await people(h);activate(h,actors);const p=await applicant(h);h.now+=DELAY;const responses=await Promise.all([settleAI(h.db,h.now),settleAI(h.db,h.now)]);assert.equal(responses.reduce((sum,r)=>sum+r.approved,0),1);assert.equal(count(h,DECISIONS),1);const first=h.sql.prepare('SELECT * FROM '+DECISIONS).get();await settleAI(h.db,h.now+1);assert.deepEqual(h.sql.prepare('SELECT * FROM '+DECISIONS).get(),first);
  const q=await applicant(h,'応答が失われる申請者');h.now+=DELAY;h.afterBatch=statements=>{if(!aiBatch(statements))return;h.afterBatch=null;throw Error('isolated lost AI response');};await assert.rejects(settleAI(h.db,h.now),/lost AI response/);assert.equal(count(h,DECISIONS),2);assert.notEqual(right(h,q.rightId).opened_at,null);assert.equal((await settleAI(h.db,h.now)).approved,0);assert.equal(count(h,DECISIONS),2);
 });
 await scope('failed AI transactions roll back the opening and decision together',async h=>{
  const actors=await people(h);activate(h,actors);const p=await applicant(h);h.now+=DELAY;h.beforeBatch=statements=>{if(!aiBatch(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_ai_fixture SET n=1'));};await assert.rejects(settleAI(h.db,h.now));assert.equal(count(h,DECISIONS),0);assert.equal(right(h,p.rightId).opened_at,null);assert.equal(state(h,p.rightId).status,'pending');assert.equal((await settleAI(h.db,h.now)).approved,1);
 });
 await scope('a human Regent and AI racing the same request leave exactly one attributed approval',async h=>{
  const actors=await people(h);regentAppointment(h,actors);activate(h,actors);const p=await applicant(h);h.now+=DELAY;const due=h.now;
  h.beforeBatch=async statements=>{if(!aiBatch(statements))return;h.beforeBatch=null;h.now=due-1;await h.api('/shogunate/approve',post(actors.regent,{rightId:p.rightId,requestId:crypto.randomUUID()}));h.now=due;};assert.equal((await settleAI(h.db,due)).approved,0);assert.equal(count(h,DECISIONS),0);assert.equal(count(h,'shogunate_approval_requests'),1);assert.equal(state(h,p.rightId).approval_source,'player');
  const q=await applicant(h,'AIが先に承認する申請者');h.now+=DELAY-1;h.beforeBatch=async statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO shogunate_approval_requests')))return;h.beforeBatch=null;h.now++;assert.equal((await settleAI(h.db,h.now)).approved,1);};await h.api('/shogunate/approve',post(actors.regent,{rightId:q.rightId,requestId:crypto.randomUUID()},409));assert.equal(count(h,DECISIONS),1);assert.equal(count(h,'shogunate_approval_requests'),1);assert.equal(state(h,q.rightId).approval_source,'provisional-emperor');const current=await view(h,actors.regent);assert.equal(current.approvals.length,0);
 });
 await scope('bounded batches and public history expose at most twenty qualified decisions',async h=>{
  const actors=await people(h);activate(h,actors);const p=await h.session('公開審査の領主');h.sql.prepare('UPDATE users SET name=? WHERE id=?').run('<img src=x onerror=alert(1)>',p.user.id);const ids=Array.from({length:27},()=>pending(h,p));h.now+=DELAY;const first=await settleAI(h.db,h.now);assert.equal(first.checked,24);assert.equal(first.approved,24);assert.equal((await readAI(h.db,h.now)).pendingCount,3);assert.equal((await settleAI(h.db,h.now)).approved,3);const ai=await readAI(h.db,h.now);assert.equal(ai.decisions.length,20);assert.equal(ai.pendingCount,0);assert.equal(count(h,DECISIONS),27);assert(ids.every(id=>state(h,id).status==='approved'));
  for(const item of ai.decisions){assert.deepEqual(Object.keys(item).sort(),['applicant','decidedAt','governmentName','reason','reasonCode','rightId','status']);assert.deepEqual(Object.keys(item.applicant).sort(),['id','name']);assert.equal(item.applicant.name,'<img src=x onerror=alert(1)>');assert.equal(item.status,'approved');}
 });
 await scope('a detached decision cannot create public approval without its matching committed opening',async h=>{
  const actors=await people(h),term=activate(h,actors),p=await applicant(h);h.now+=DELAY;h.sql.prepare(`INSERT INTO ${DECISIONS}(right_id,abdication_id,applicant_id,government_name,reason_code,reason,requested_at,deadline_at,decided_at,commit_token) VALUES(?,?,?,?, 'QUALIFIED_SHOGUNATE_RIGHT','isolated incomplete receipt',?,?,?,?)`).run(p.rightId,term,p.user.id,right(h,p.rightId).government_name,p.result.receipt.requestedAt,p.result.receipt.deadlineAt,h.now,crypto.randomUUID());assert.equal(state(h,p.rightId).status,'pending');assert.equal(right(h,p.rightId).opened_at,null);assert.equal((await readAI(h.db,h.now)).decisions.length,0);
 });
}finally{globalThis.fetch=network;}
assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:networkCalls}));
