// A reigning Emperor may entrust an otherwise vacant throne to another
// current Regent. The provisional sovereign is an NPC record, never a user,
// resource owner or eligible player successor. Its AI has separate receipts.
import {courtEstateSnapshotStatements} from './court-estate-ledger.js';
import {courtRegentAuthority} from './regency.js';
import {courtRetirementCapacity,courtRetirementStatus,retiredEmperorVacancySql} from './retirement.js';
import {settleCourtSuccessionNominations} from './succession.js';
import {readProvisionalEmperorAI} from './provisional-emperor-ai.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const GATE='EXISTS(SELECT 1 FROM court_interim_abdication_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const CROWN=`SELECT l.appointment_token FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id WHERE l.id=1 AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at)`;
const REGENT=`SELECT g.user_id,u.name,g.appointment_token FROM court_regent g JOIN users u ON u.id=g.user_id WHERE g.id=1
 AND g.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=g.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=g.user_id AND e.pending=1)
 AND NOT EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=g.user_id)
 AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id WHERE l.id=1 AND l.user_id=g.user_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at))`;
const CHANGED='天皇または摂政の在任状況が変わりました。最新の京都御所で確認してください。';
const iso=value=>new Date(Number(value)).toISOString();

export async function courtProvisionalEmperor(ctx){
 const rows=await ctx.db.batch([
  S(ctx.db,`SELECT p.abdication_id,p.established_at FROM court_provisional_emperor p JOIN court_interim_abdication_requests a ON a.commit_token=p.abdication_id WHERE p.id=1 AND NOT EXISTS(${CROWN})`),
  S(ctx.db,REGENT),S(ctx.db,CROWN)
 ]),p=rows[0].results?.[0],regent=rows[1].results?.[0],crown=rows[2].results?.[0]?.appointment_token||'';
 return{provisional:p?{active:true,title:'仮の天皇',since:Number(p.established_at),regent:regent?{id:regent.user_id,name:regent.name}:null,ai:await readProvisionalEmperorAI(ctx.db,ctx.now)}:null,regent,
  guard:{sql:`COALESCE((${CROWN}),'')=? AND COALESCE((SELECT abdication_id FROM court_provisional_emperor WHERE id=1 AND NOT EXISTS(${CROWN})),'')=?
   AND COALESCE((SELECT appointment_token FROM (${REGENT})),'')=?`,args:[crown,p?.abdication_id||'',regent?.appointment_token||'']}};
}
async function status(ctx,user=ctx.user){
 const emperor=await ctx.helpers.courtEmperorAuthority(ctx.db,user),publicState=await courtProvisionalEmperor(ctx),capacity=await courtRetirementCapacity(ctx.db),regent=publicState.regent;
 const isEmperor=emperor.isCourtEmperor&&!user.expulsion_pending,hasRegent=!!regent&&regent.user_id!==user.id,
  canAbdicate=isEmperor&&hasRegent,reasonCode=!isEmperor?'COURT_EMPEROR_REQUIRED':!hasRegent?'COURT_REGENT_REQUIRED':'READY',
  reason=!isEmperor?'現在在任中の天皇本人だけが譲位できます。':!hasRegent?'別のプレイヤーが摂政に在任している必要があります。':'後継者を指名せずに譲位できます。仮のAI天皇が幕府開設申請を審査し、摂政も朝廷の実務を担当します。',
  interimAbdication={version:1,canAbdicate,reasonCode,reason,sourceAppointmentToken:isEmperor?emperor.token:null,
   regent:regent?{id:regent.user_id,name:regent.name,appointmentToken:isEmperor?regent.appointment_token:null}:null,
   retirementPreview:capacity.retired.available?{kind:'retired-emperor',title:'上皇'}:{kind:'imperial',title:'皇族'},provisional:publicState.provisional};
 const account=ctx.helpers.roleCommitGuard(user),guard={sql:account.sql+' AND '+publicState.guard.sql,args:[...account.args,...publicState.guard.args]};
 return{interimAbdication,emperor,regent,guard};
}
async function reply(ctx,record=null,idempotent=false){
 const current=await ctx.helpers.getUser(ctx.db,ctx.user.id);await ctx.helpers.requireAccountAccess(ctx.db,current);
 const state=await status(ctx,current),retirement=record?await courtRetirementStatus({...ctx,user:current}):null;
 ctx.helpers.registerResponseGuard?.({...state.guard,code:'COURT_INTERIM_CHANGED',message:CHANGED});
 return{ok:true,interimAbdication:state.interimAbdication,serverNow:iso(ctx.now),...(record?{receipt:JSON.parse(record.result_json),retirement,idempotent,needsSync:true}:{})};
}
function input(body,h){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['requestId','sourceAppointmentToken','regentAppointmentToken','expectedRetirementKind','confirmed'].includes(key))||body.confirmed!==true||!['retired-emperor','imperial'].includes(body.expectedRetirementKind)
  ||!['sourceAppointmentToken','regentAppointmentToken'].every(key=>typeof body[key]==='string'&&/^[A-Za-z0-9:_-]{1,150}$/.test(body[key])))h.fail(400,'INVALID_INPUT','譲位と摂政の確認内容を更新してください。');
 return{requestId:h.idField(body.requestId,'操作番号'),sourceToken:body.sourceAppointmentToken,regentToken:body.regentAppointmentToken,retirementKind:body.expectedRetirementKind};
}
async function abdicate(ctx,receiptOnly){
 const{db,user,now,helpers:h}=ctx,body=input(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['court-interim-abdication-v1',body.sourceToken,body.regentToken,body.retirementKind,true]));
 const prior=async()=>{const row=await S(db,'SELECT * FROM court_interim_abdication_requests WHERE actor_id=? AND request_id=?',user.id,body.requestId).first();if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の譲位に使われています。');return row;};
 const previous=await prior();if(previous)return reply(ctx,previous,true);
 if(receiptOnly)h.fail(404,'COURT_INTERIM_RECEIPT_PENDING','この譲位の受付はまだ確認できません。');
 const current=await h.getUser(db,user.id);await h.requireAccountAccess(db,current);
 const state=await status(ctx,current),view=state.interimAbdication;
 if(!state.emperor.isCourtEmperor||current.expulsion_pending)h.fail(403,'COURT_EMPEROR_REQUIRED','譲位できるのは、現在在任中の天皇本人だけです。');
 if(!view.canAbdicate)h.fail(403,'COURT_REGENT_REQUIRED',view.reason);
 if(view.sourceAppointmentToken!==body.sourceToken||view.regent?.appointmentToken!==body.regentToken||view.retirementPreview.kind!==body.retirementKind)h.fail(409,'COURT_INTERIM_CHANGED',CHANGED);
 const regentUser=await h.getUser(db,state.regent.user_id),regent=await courtRegentAuthority(db,regentUser,h.roleCommitGuard);
 if(!regent.isCourtRegent||regent.token!==body.regentToken||regentUser.expulsion_pending)h.fail(409,'COURT_INTERIM_CHANGED',CHANGED);
 await h.budget(db,'court-interim-abdication:'+user.id,12,60000,now);
 const clock=await h.getWorldClock(db,now),nonce=crypto.randomUUID(),args=[user.id,body.requestId,nonce],receipt={requestId:body.requestId,action:'interim-abdicate',actorId:user.id,regentId:regentUser.id,regentName:regentUser.name,retiredAt:now,successionId:nonce,provisionalTitle:'仮の天皇'};
 const statements=[
  S(db,`INSERT INTO court_interim_abdication_requests(actor_id,request_id,regent_id,regent_appointment_token,request_hash,commit_token,source_appointment_token,result_json,created_at)
   SELECT ?,?,?,?,?,?,?,json_set(?,'$.retirement',json(CASE WHEN ${retiredEmperorVacancySql('?')} THEN '{"kind":"retired-emperor","title":"上皇"}' ELSE '{"kind":"imperial","title":"皇族"}' END)),?
   WHERE ${state.emperor.guard.sql} AND ${regent.guard.sql}
   AND NOT EXISTS(SELECT 1 FROM player_expulsions WHERE user_id IN (?,?) AND pending=1)
   AND ?<>? AND (?='retired-emperor')=${retiredEmperorVacancySql('?')}
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)
   AND NOT EXISTS(SELECT 1 FROM court_succession_requests WHERE source_appointment_token=?)
   AND NOT EXISTS(SELECT 1 FROM court_interim_abdication_requests WHERE source_appointment_token=?)
   ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,regentUser.id,body.regentToken,digest,nonce,body.sourceToken,JSON.stringify(receipt),user.id,now,...state.emperor.guard.args,...regent.guard.args,user.id,regentUser.id,user.id,regentUser.id,body.retirementKind,user.id,clock.id,clock.revision,body.sourceToken,body.sourceToken),
  S(db,`DELETE FROM court_retired_emperors WHERE user_id=? AND ${GATE}`,user.id,...args),
  S(db,`DELETE FROM court_interim_retirements WHERE user_id=? AND ${GATE}`,user.id,...args),
  S(db,`INSERT INTO court_interim_retirements(user_id,succession_id,retired_at)
   SELECT ?,?,? WHERE ${GATE} AND json_extract((SELECT result_json FROM court_interim_abdication_requests WHERE actor_id=? AND request_id=?),'$.retirement.kind')='retired-emperor'`,user.id,nonce,now,...args,user.id,body.requestId),
  S(db,`UPDATE staff_campaign_backups SET left_elapsed_ms=COALESCE(left_elapsed_ms,?),updated_at=? WHERE user_id=? AND active=1 AND ${GATE}`,clock.elapsedMs,now,user.id,...args),
  S(db,`DELETE FROM court_retained_memberships WHERE user_id=? AND ${GATE}`,user.id,...args),
  S(db,`DELETE FROM staff_members WHERE user_id=? AND ${GATE}`,user.id,...args),
  S(db,`INSERT INTO court_provisional_emperor(id,abdication_id,established_at) SELECT 1,?,? WHERE ${GATE}
   ON CONFLICT(id) DO UPDATE SET abdication_id=excluded.abdication_id,established_at=excluded.established_at`,nonce,now,...args),
  ...courtEstateSnapshotStatements(db,clock,GATE,args)
 ];
 const result=await db.batch(statements),record=result[0].results?.[0]||await prior();
 if(!record){await h.requireAccountAccess(db,await h.getUser(db,user.id));h.fail(409,'COURT_INTERIM_CHANGED',CHANGED);}
 await settleCourtSuccessionNominations(db,now);
 return reply(ctx,record,!result[0].results?.length);
}
export async function handleInterimAbdication(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 const q=ctx.url.searchParams,receiptOnly=q.has('receipt');
 if([...q.keys()].some(key=>key!=='receipt')||receiptOnly&&(ctx.method!=='POST'||q.getAll('receipt').length!==1||q.get('receipt')!=='1'))ctx.helpers.fail(400,'INVALID_INPUT','譲位の照会方法を確認してください。');
 if(ctx.method==='GET')return reply(ctx);
 if(ctx.method==='POST')return abdicate(ctx,receiptOnly);
 ctx.helpers.fail(405,'METHOD_NOT_ALLOWED','この譲位の操作には対応していません。');
}
