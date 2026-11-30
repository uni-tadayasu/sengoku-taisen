// A formally enrolled royal may fill a vacant throne on their own authority.
// The singleton crown and the immutable receipt commit in the same D1 batch.
import {courtImperialCandidateSql,courtImperialFamilySql,courtImperialMemberTermSql,courtImperialMemberTerm,isCourtImperialFamily,courtImperialAdmissionStatement} from './court-lineage.js';
import {courtEstateSnapshotStatements} from './court-estate-ledger.js';
import {settleCourtSuccessionNominations} from './succession.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const GATE='EXISTS(SELECT 1 FROM court_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
// Match courtEmperorAuthority: only a live, non-administrator staff term can
// hold the crown. A stale or banned holder cannot reserve the vacant throne.
const ACTIVE=`FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id JOIN users u ON u.id=l.user_id
 WHERE l.id=1 AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at)
 AND length(l.appointment_token)>0 AND l.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=l.user_id AND b.active=1)`;
const VACANT=`NOT EXISTS(SELECT 1 ${ACTIVE})`;
const CHANGED='皇族の所属または天皇の在位状況が変わりました。最新の内容で即位を確認し直してください。';
const iso=value=>new Date(Number(value)).toISOString();

async function state(ctx,user=ctx.user){
 const leader=await S(ctx.db,`SELECT l.user_id,u.name,l.appointment_token ${ACTIVE}`).first(),termId=courtImperialMemberTerm(user),
  isMember=!!termId,isImperialFamily=isCourtImperialFamily(user),isEmperor=leader?.user_id===user.id;
 const reasonCode=isEmperor?'COURT_ALREADY_EMPEROR':user.is_secondary_operator?'MUROMACHI_FIXED_TITLE':user.is_admin?'COURT_IMPERIAL_FAMILY_REQUIRED':!isMember?'COURT_MEMBERSHIP_REQUIRED':!isImperialFamily?'COURT_IMPERIAL_FAMILY_REQUIRED':leader?'COURT_EMPEROR_OCCUPIED':null;
 const reason=isEmperor?'あなたは現在、天皇に在位しています。':user.is_secondary_operator?'室町殿の上皇は、任命期間中は身分が固定されています。':user.is_admin?'太政大臣は天皇に即位できません。':!isMember?'京都御所への正式加入が必要です。':!isImperialFamily?'皇族になると、天皇が空位のときに自ら即位できます。':leader?'現在は天皇が在位しています。空位になると自ら即位できます。':'';
 const accession={canAccede:!reasonCode,termId,isImperialFamily,isMember,isEmperor,emperor:leader?{id:leader.user_id,name:leader.name}:null,reasonCode,reason,approvalRequired:false,base:{id:'kyoto_gosho',name:'京都御所'}};
 const guard=ctx.helpers.roleCommitGuard(user);
 guard.sql+=` AND COALESCE((SELECT l.appointment_token ${ACTIVE}),'')=?
  AND EXISTS(SELECT 1 FROM users accession_actor WHERE accession_actor.id=?
   AND ${courtImperialFamilySql('accession_actor.id')}=?
   AND COALESCE(${courtImperialMemberTermSql('accession_actor.id')},'')=?)`;
 guard.args.push(leader?.appointment_token||'',user.id,isImperialFamily?1:0,termId||'');
 return{accession,guard};
}
// Included in the ordinary /court poll, so the feature adds no polling loop.
export async function courtAccessionStatus(ctx){return(await state(ctx)).accession;}

async function reply(ctx,record=null,expectedTermId=null,idempotent=false){
 const h=ctx.helpers,current=await h.getUser(ctx.db,ctx.user.id);
 if(!current)h.fail(401,'AUTH_REQUIRED','領主として再接続してください。');
 await h.requireAccountAccess(ctx.db,current);
 // Coronation changes both staff membership and protection. Fence the reply
 // with the freshly read identity, never the pre-coronation role guard.
 const {accession,guard}=await state(ctx,current);
 h.registerResponseGuard?.({...guard,code:'COURT_ACCESSION_CHANGED',message:CHANGED});
 return{ok:true,accession,serverNow:iso(ctx.now),...(record?{receipt:{requestId:record.request_id,action:'accede',playerId:record.entity_id,termId:expectedTermId,appointmentToken:record.commit_token,accededAt:Number(record.created_at)},idempotent,needsSync:true}:{})};
}
function query(ctx){
 const q=ctx.url.searchParams;
 if([...q.keys()].some(key=>key!=='receipt')||q.has('receipt')&&(ctx.method!=='POST'||q.getAll('receipt').length!==1||q.get('receipt')!=='1'))ctx.helpers.fail(400,'INVALID_INPUT','即位の照会方法を確認してください。');
 return q.has('receipt');
}
function input(body,h){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['requestId','expectedTermId','confirmed'].includes(key))||body.confirmed!==true||typeof body.expectedTermId!=='string'||!/^[A-Za-z0-9:_-]{1,150}$/.test(body.expectedTermId))h.fail(400,'INVALID_INPUT','即位の確認内容を更新してください。');
 return{requestId:h.idField(body.requestId,'操作番号'),expectedTermId:body.expectedTermId};
}
async function accede(ctx,receiptOnly){
 const{db,user,now,helpers:h}=ctx,body=input(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['court-self-accession-v1',body.expectedTermId,true]));
 const prior=async()=>{
  const found=await S(db,'SELECT * FROM court_requests WHERE actor_id=? AND request_id=?',user.id,body.requestId).first();
  if(found&&(found.kind!=='leader'||found.request_hash!==digest))h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の朝廷の操作に使われています。');
  return found;
 };
 const previous=await prior();if(previous)return reply(ctx,previous,body.expectedTermId,true);
 if(receiptOnly)h.fail(404,'COURT_ACCESSION_RECEIPT_PENDING','この即位の受付はまだ確認できません。');
 const conflict=async()=>{
  const current=await h.getUser(db,user.id);await h.requireAccountAccess(db,current);
  const {accession}=await state(ctx,current);
  if(!accession.isMember)h.fail(403,'COURT_MEMBERSHIP_REQUIRED',accession.reason);
  if(current.is_admin||!accession.isImperialFamily)h.fail(403,'COURT_IMPERIAL_FAMILY_REQUIRED',accession.reason);
  if(accession.termId!==body.expectedTermId)h.fail(409,'COURT_ACCESSION_CHANGED',CHANGED);
  if(!accession.canAccede)h.fail(409,accession.reasonCode,accession.reason);
  return current;
 };
 const current=await conflict();await settleCourtSuccessionNominations(db,now);
 await h.budget(db,'court-accession:'+user.id,12,60000,now);
 // staff_members.appointed_by is the receiving institution, as it is for
 // voluntary membership. The self-authored crown/receipt records who acted;
 // no administrator action or approval is introduced here.
 const institution=current.is_staff?null:await S(db,"SELECT value FROM settings WHERE key='adminUserId'").first();
 if(!current.is_staff&&!institution?.value)h.fail(409,'COURT_ACCESSION_CHANGED',CHANGED);
 const clock=await h.getWorldClock(db,now),role=h.roleCommitGuard(current),nonce=crypto.randomUUID(),args=[user.id,body.requestId,nonce];
 const statements=[S(db,`INSERT INTO court_requests(actor_id,request_id,kind,request_hash,commit_token,entity_id,created_at)
  SELECT ?,?,'leader',?,?,?,? WHERE ${role.sql} AND ${VACANT}
  AND EXISTS(SELECT 1 FROM users candidate WHERE candidate.id=? AND ${courtImperialCandidateSql('candidate.id','?')}
   AND candidate.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),''))
  AND (?=0 OR EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=?))
  ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,digest,nonce,user.id,now,...role.args,user.id,body.expectedTermId,current.is_staff?0:1,institution?.value||''),
  courtImperialAdmissionStatement(db,user.id,body.expectedTermId,institution?.value||user.id,now,clock.elapsedMs,GATE,args),
  S(db,`DELETE FROM court_retired_emperors WHERE user_id=? AND ${GATE}`,user.id,...args),
  S(db,`INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at)
   SELECT 1,?,?,?,?,? WHERE ${GATE}
   ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,term_id=excluded.term_id,appointment_token=excluded.appointment_token,appointed_by=excluded.appointed_by,updated_at=excluded.updated_at`,user.id,body.expectedTermId,nonce,user.id,now,...args),
  ...courtEstateSnapshotStatements(db,clock,GATE,args)
 ];
 const results=await db.batch(statements),accepted=results[0].results?.[0],record=accepted||await prior();
 if(!record){await conflict();h.fail(409,'COURT_ACCESSION_CHANGED',CHANGED);}
 await settleCourtSuccessionNominations(db,now);
 return reply(ctx,record,body.expectedTermId,!accepted);
}
export async function handleCourtAccession(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 const receiptOnly=query(ctx);
 if(ctx.method==='GET')return reply(ctx);
 if(ctx.method==='POST')return accede(ctx,receiptOnly);
 ctx.helpers.fail(405,'METHOD_NOT_ALLOWED','この即位の操作には対応していません。');
}
