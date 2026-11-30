import {canAdminAll} from './operator-access.js';
// A retired sovereign's consent is separate from the Chancellor's appointment.
// Invitations carry exact role proofs; only a recipient's atomic acceptance
// may consume a retirement, create palace service and move the crown.
import {courtImperialAppointmentTermSql,courtImperialFamilySql} from './court-lineage.js';
import {courtSuccessionValidSql,successionCoronationStatements} from './court-coronation.js';
import {retiredEmperorVacancySql} from './retirement.js';
import {courtEstateSnapshotStatements} from './court-estate-ledger.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=r=>r?.results||[],iso=value=>new Date(Number(value)).toISOString();
const GATE='EXISTS(SELECT 1 FROM court_reaccession_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const CHANGED='再即位の依頼または在任状況が変わりました。最新の内容で同意を確認し直してください。';
const staffTerm=id=>`(SELECT COALESCE(sm.term_id,'legacy:'||sm.appointed_at) FROM staff_members sm WHERE sm.user_id=${id})`;
const retainedTerm=id=>`(SELECT cm.term_id FROM court_retained_memberships cm WHERE cm.user_id=${id})`;
const deputyTerm=id=>`(SELECT d.term_id FROM deputy_operator_state d WHERE d.user_id=${id})`;
// These proofs are embedded inside notification delivery and succession checks.
// Balance conjunctions so all current-role checks fit D1's expression depth.
function allSql(conditions){
 if(conditions.length===1)return '('+conditions[0]+')';
 const middle=Math.floor(conditions.length/2);
 return '('+allSql(conditions.slice(0,middle))+' AND '+allSql(conditions.slice(middle))+')';
}
const accountValid=(id,moderation,expulsion)=>allSql([
 `EXISTS(SELECT 1 FROM users WHERE id=${id})`,
 `NOT EXISTS(SELECT 1 FROM player_bans WHERE user_id=${id} AND active=1)`,
 `COALESCE((SELECT revision FROM player_bans WHERE user_id=${id}),0)=${moderation}`,
 `NOT EXISTS(SELECT 1 FROM player_expulsions WHERE user_id=${id} AND pending=1)`,
 `COALESCE((SELECT revision FROM player_expulsions WHERE user_id=${id}),0)=${expulsion}`
]);
const crownValid=n=>allSql([
 `(SELECT user_id FROM court_leader WHERE id=1) IS ${n}.emperor_id`,
 `(SELECT term_id FROM court_leader WHERE id=1) IS ${n}.emperor_term`,
 `(SELECT appointment_token FROM court_leader WHERE id=1) IS ${n}.emperor_token`,
 `(SELECT abdication_id FROM court_provisional_emperor WHERE id=1) IS ${n}.provisional_token`,
 `(${n}.emperor_id IS NULL OR ${allSql([
  `${staffTerm(`${n}.emperor_id`)}=${n}.emperor_term`,
  `${n}.emperor_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')`,
  `NOT EXISTS(SELECT 1 FROM player_bans WHERE user_id=${n}.emperor_id AND active=1)`
 ])})`
]);
// No placeholders: notification delivery and the acceptance transaction use
// precisely the same live proof, including a permanent invalidation marker.
export const consentValidSql=n=>allSql([
 `${n}.invalidated_reason IS NULL`,
 `(EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=${n}.requester_id AND updated_at=${n}.requester_admin_stamp AND ${n}.requester_secondary_term IS NULL) OR EXISTS(SELECT 1 FROM secondary_operator_state so WHERE so.user_id=${n}.requester_id AND so.appointed_at=${n}.requester_admin_stamp AND so.term_id=${n}.requester_secondary_term))`,
 accountValid(`${n}.requester_id`,`${n}.requester_moderation_epoch`,`${n}.requester_expulsion_epoch`),
 accountValid(`${n}.target_id`,`${n}.target_moderation_epoch`,`${n}.target_expulsion_epoch`),
 `${n}.target_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')`,
 `EXISTS(SELECT 1 FROM court_retirement_holders rh WHERE ${allSql([
  `rh.user_id=${n}.target_id`,`rh.succession_id=${n}.target_succession_id`,
  `rh.kind=${n}.target_kind`,`rh.source=${n}.target_retirement_source`,
  `rh.retired_at=${n}.target_retired_at`,`rh.ordained_at IS ${n}.target_ordained_at`
 ])})`,
 `${staffTerm(`${n}.target_id`)} IS ${n}.target_staff_term`,
 `${retainedTerm(`${n}.target_id`)} IS ${n}.target_retained_term`,
 `${deputyTerm(`${n}.target_id`)} IS ${n}.target_deputy_term`,
 `${courtImperialAppointmentTermSql(`${n}.target_id`)}=${n}.target_accession_term`,
 courtImperialFamilySql(`${n}.target_id`),
 crownValid(n),
 `((${n}.source='appointment' AND NOT EXISTS(SELECT 1 FROM court_succession_nominations WHERE status='pending'))
  OR (${n}.source='succession' AND EXISTS(SELECT 1 FROM court_succession_nominations sn WHERE ${allSql([
   `sn.id=${n}.nomination_id`,`sn.revision=${n}.nomination_revision`,`sn.status='pending'`,
   `sn.successor_id=${n}.target_id`,`sn.target_staff_term=${n}.target_accession_term`,courtSuccessionValidSql('sn')
  ])})))`
]);

export async function settleCourtReaccessions(db,now){
 await S(db,`UPDATE court_reaccession_consents AS c SET status='invalidated',revision=revision+1,resolved_at=MAX(?,created_at),reason=COALESCE(invalidated_reason,'target_changed')
  WHERE status='pending' AND NOT COALESCE((${consentValidSql('c')}),0)`,now).run();
}
export async function courtReaccessionTarget(db,userId){
 return S(db,`SELECT rh.*,${staffTerm('rh.user_id')} AS staff_term,${retainedTerm('rh.user_id')} AS retained_term,
  ${deputyTerm('rh.user_id')} AS deputy_term,${courtImperialAppointmentTermSql('rh.user_id')} AS accession_term
  FROM court_retirement_holders rh WHERE rh.user_id=? AND rh.source<>'secondary'`,userId).first();
}
export function expectedRetirementKind(body,h){
 if(!Object.hasOwn(body,'expectedRetirementKind'))return undefined;
 if(!['retired-emperor','cloistered-emperor'].includes(body.expectedRetirementKind))h.fail(400,'INVALID_INPUT','再即位を依頼する上皇・法皇の身分を確認してください。');
 return body.expectedRetirementKind;
}
export function reaccessionReceiptOnly(ctx){
 const q=ctx.url.searchParams;
 if([...q.keys()].some(key=>key!=='receipt')||q.has('receipt')&&(ctx.method!=='POST'||q.getAll('receipt').length!==1||q.get('receipt')!=='1'))ctx.helpers.fail(400,'INVALID_INPUT','再即位の照会方法を確認してください。');
 return q.has('receipt');
}
export async function priorCourtReaccession(ctx,requestId,digest){
 const row=await S(ctx.db,'SELECT * FROM court_reaccession_requests WHERE actor_id=? AND request_id=?',ctx.user.id,requestId).first();
 if(row&&row.request_hash!==digest)ctx.helpers.fail(409,'REQUEST_ID_REUSED','この操作番号は別の再即位の操作に使われています。');
 return row;
}
const dto=row=>({id:row.id,revision:Number(row.revision),status:row.status,source:row.source,
 requester:{id:row.requester_id,name:row.requester_name},target:{id:row.target_id,name:row.target_name,title:row.target_kind==='cloistered-emperor'?'法皇':'上皇',kind:row.target_kind},
 emperor:row.emperor_id?{id:row.emperor_id,name:row.emperor_name}:null,nominationId:row.nomination_id||null,
 createdAt:Number(row.created_at),resolvedAt:row.resolved_at===null?null:Number(row.resolved_at),reason:row.reason||null});
function responseGuard(ctx,user,records){
 const guard=canAdminAll(user)?ctx.helpers.roleCommitGuard(user):ctx.helpers.accountCommitGuard(user);
 // Resolved records are immutable. Only the single live invitation needs a
 // response fence, keeping a full history comfortably below D1's bind limit.
 for(const row of records.filter(row=>row.status==='pending')){guard.sql+=` AND EXISTS(SELECT 1 FROM court_reaccession_consents rc WHERE rc.id=? AND rc.status='pending' AND rc.revision=? AND ${consentValidSql('rc')})`;guard.args.push(row.id,row.revision);}
 return{...guard,code:'COURT_REACCESSION_CHANGED',message:CHANGED};
}
export async function courtReaccessionStatus(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);await settleCourtReaccessions(ctx.db,ctx.now);
 const result=await ctx.db.batch([
  S(ctx.db,"SELECT * FROM court_reaccession_consents WHERE target_id=? ORDER BY (status='pending') DESC,created_at DESC,id DESC LIMIT 20",ctx.user.id),
  S(ctx.db,"SELECT * FROM court_reaccession_consents WHERE requester_id=? AND ?=1 ORDER BY (status='pending') DESC,created_at DESC,id DESC LIMIT 20",ctx.user.id,canAdminAll(ctx.user)?1:0)
 ]),incoming=rows(result[0]),outgoing=rows(result[1]);
 return{value:{incoming:incoming.map(dto),outgoing:outgoing.map(dto)},guard:responseGuard(ctx,ctx.user,[...incoming,...outgoing])};
}
export async function courtReaccessionResult(ctx,record,idempotent=false){
 const current=await ctx.helpers.getUser(ctx.db,ctx.user.id);await ctx.helpers.requireAccountAccess(ctx.db,current);
 await settleCourtReaccessions(ctx.db,ctx.now);
 const row=await S(ctx.db,'SELECT * FROM court_reaccession_consents WHERE id=?',record.consent_id).first();
 if(!row||!(row.target_id===current.id||canAdminAll(current)&&row.requester_id===current.id))ctx.helpers.fail(403,'COURT_REACCESSION_FORBIDDEN','この再即位の依頼を確認できません。');
 const guard=responseGuard(ctx,current,[row]);(ctx.helpers.registerResponseGuard||ctx.helpers.registerGuard)?.(guard);
 return{ok:true,receipt:JSON.parse(record.result_json),reaccessionRequest:dto(row),idempotent,needsSync:record.action==='accept',serverNow:iso(ctx.now),...(record.action==='create'?{requiresConsent:true}:{})};
}
export async function createCourtReaccession(ctx,{target,retirement,source='appointment',nomination=null,requestId,digest,guard}){
 const{db,user,now,helpers:h}=ctx;if(!canAdminAll(user))h.fail(403,'ADMIN_REQUIRED','再即位を依頼できるのは太政大臣だけです。');
 await settleCourtReaccessions(db,now);
 const previous=await priorCourtReaccession(ctx,requestId,digest);if(previous)return courtReaccessionResult(ctx,previous,true);
 if(await S(db,"SELECT 1 AS pending FROM court_reaccession_consents WHERE status='pending'").first())h.fail(409,'COURT_REACCESSION_PENDING','本人の同意を待っている再即位の依頼があります。現在の依頼を確認してください。');
 const state=await S(db,`SELECT (SELECT COALESCE((SELECT updated_at FROM settings WHERE key='adminUserId' AND value=manager.id),(SELECT appointed_at FROM secondary_operator_state WHERE user_id=manager.id)) FROM users manager WHERE manager.id=?) AS admin_stamp,
  (SELECT term_id FROM secondary_operator_state WHERE user_id=?) AS secondary_term,
  (SELECT user_id FROM court_leader WHERE id=1) AS emperor_id,(SELECT name FROM users WHERE id=(SELECT user_id FROM court_leader WHERE id=1)) AS emperor_name,
  (SELECT term_id FROM court_leader WHERE id=1) AS emperor_term,(SELECT appointment_token FROM court_leader WHERE id=1) AS emperor_token,
  (SELECT abdication_id FROM court_provisional_emperor WHERE id=1) AS provisional_token`,user.id,user.id).first();
 const id=h.uid('crc_'),snapshot={source,requester_id:user.id,requester_name:user.name,requester_admin_stamp:state.admin_stamp,requester_secondary_term:state.secondary_term||null,
  requester_moderation_epoch:Number(user.moderation_epoch||0),requester_expulsion_epoch:Number(user.expulsion_epoch||0),
  target_id:target.id,target_name:target.name,target_kind:retirement.kind,target_succession_id:retirement.succession_id,target_retirement_source:retirement.source,
  target_retired_at:retirement.retired_at,target_ordained_at:retirement.ordained_at,target_staff_term:retirement.staff_term,target_retained_term:retirement.retained_term,
  target_deputy_term:retirement.deputy_term,target_accession_term:retirement.accession_term,target_moderation_epoch:Number(target.moderation_epoch||0),target_expulsion_epoch:Number(target.expulsion_epoch||0),
  emperor_id:state.emperor_id,emperor_name:state.emperor_name,emperor_term:state.emperor_term,emperor_token:state.emperor_token,provisional_token:state.provisional_token,
  nomination_id:nomination?.id||null,nomination_revision:nomination?Number(nomination.revision):null,invalidated_reason:null},columns=Object.keys(snapshot),values=Object.values(snapshot),
  receipt={requestId,action:'create',consentId:id,status:'pending',revision:0},nonce=crypto.randomUUID(),args=[user.id,requestId,nonce];
 await h.budget(db,'court-reaccession:'+user.id,20,60000,now);
 const result=await db.batch([
  S(db,`WITH candidate AS(SELECT ${columns.map(key=>'? AS '+key).join(',')})
   INSERT INTO court_reaccession_requests(actor_id,request_id,consent_id,action,request_hash,commit_token,result_json,created_at)
   SELECT ?,?,?,'create',?,?,?,? FROM candidate c WHERE ${guard.sql} AND ${consentValidSql('c')}
    AND NOT EXISTS(SELECT 1 FROM court_reaccession_consents WHERE status='pending')
    ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,...values,user.id,requestId,id,digest,nonce,JSON.stringify(receipt),now,...guard.args),
  S(db,`INSERT INTO court_reaccession_consents(id,${columns.join(',')},created_at) SELECT ?,${columns.map(()=>'?').join(',')},? WHERE ${GATE}`,id,...values,now,...args),
  S(db,`INSERT INTO notification_social_events(id,user_id,actor_id,kind,destination,source_id,subject_id,source_revision,guild_id,audience,role_stamp,membership_epoch,created_at,expires_at)
   SELECT 'court-reaccession:'||c.id||':'||c.target_id,c.target_id,c.requester_id,'court-reaccession-request','courtReaccession',c.id,c.target_id,c.revision,NULL,'person','',NULL,c.created_at,9007199254740991
   FROM court_reaccession_consents c WHERE c.id=? AND c.status='pending' AND ${consentValidSql('c')} AND ${GATE} ON CONFLICT(id) DO NOTHING`,id,...args)
 ]),record=rows(result[0])[0]||await priorCourtReaccession(ctx,requestId,digest);
 if(!record){await settleCourtReaccessions(db,now);h.fail(409,'COURT_REACCESSION_CHANGED',CHANGED);}
 return courtReaccessionResult(ctx,record,!rows(result[0]).length);
}
function bodyInput(body,h){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['requestId','expectedRevision','confirmed'].includes(key))||body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)h.fail(400,'INVALID_INPUT','再即位への回答内容を確認してください。');
 return{requestId:h.idField(body.requestId,'操作番号'),expectedRevision:body.expectedRevision};
}
function admission(db,row,now,elapsedMs,gate,args){
 // The accepted proof already established either the exact formal term or
 // the exact retired sovereign. No service is created before this receipt.
 return S(db,`INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id,appointed_elapsed_ms)
  SELECT ?,?,?,?,? WHERE ${gate} AND NOT EXISTS(SELECT 1 FROM staff_members WHERE user_id=?) ON CONFLICT(user_id) DO NOTHING`,row.target_id,row.requester_id,now,row.target_accession_term,elapsedMs,...args,row.target_id);
}
async function decide(ctx,id,action,receiptOnly){
 const{db,user,now,helpers:h}=ctx,body=bodyInput(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['court-reaccession-v1',action,id,body.expectedRevision,true])),previous=await priorCourtReaccession(ctx,body.requestId,digest);
 if(previous)return courtReaccessionResult(ctx,previous,true);
 if(receiptOnly)h.fail(404,'COURT_REACCESSION_RECEIPT_PENDING','この再即位への回答はまだ受け付けていません。');
 await settleCourtReaccessions(db,now);
 const row=await S(db,'SELECT * FROM court_reaccession_consents WHERE id=?',id).first();
 if(!row)h.fail(404,'COURT_REACCESSION_NOT_FOUND','この再即位の依頼は見つかりませんでした。');
 if(action==='cancel'?(!canAdminAll(user)||row.requester_id!==user.id):row.target_id!==user.id)h.fail(403,'COURT_REACCESSION_FORBIDDEN',action==='cancel'?'依頼した太政大臣だけが取り消せます。':'承諾・辞退できるのは、依頼された上皇・法皇本人だけです。');
 if(row.status!=='pending'||Number(row.revision)!==body.expectedRevision)h.fail(409,'COURT_REACCESSION_CHANGED',CHANGED);
 const guard=action==='cancel'?h.roleCommitGuard(user):h.accountCommitGuard(user),clock=action==='accept'?await h.getWorldClock(db,now):null,
  status={accept:'accepted',decline:'declined',cancel:'cancelled'}[action],receipt={requestId:body.requestId,action,consentId:id,status,revision:body.expectedRevision+1},nonce=crypto.randomUUID(),args=[user.id,body.requestId,nonce];
 await h.budget(db,'court-reaccession-answer:'+user.id,20,60000,now);
 const statements=[
  S(db,`INSERT INTO court_reaccession_requests(actor_id,request_id,consent_id,action,request_hash,commit_token,result_json,created_at)
   SELECT ?,?,?,?,?,?,?,? FROM court_reaccession_consents c WHERE c.id=? AND c.status='pending' AND c.revision=?
    AND ${guard.sql} AND ${consentValidSql('c')}${clock?' AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)':''}
    ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,id,action,digest,nonce,JSON.stringify(receipt),now,id,body.expectedRevision,...guard.args,...(clock?[clock.id,clock.revision]:[])),
  // Resolve before crown/role triggers, which must invalidate other pending
  // invitations but must never invalidate this already accepted receipt.
  S(db,`UPDATE court_reaccession_consents SET status=?,revision=revision+1,resolved_at=MAX(?,created_at),resolved_by=?,reason=? WHERE id=? AND ${GATE}`,status,now,user.id,action==='accept'?null:status,id,...args)
 ];
 if(action==='accept'){
  const internalRequest='reaccession_'+id;
  if(row.source==='appointment'){
   statements.push(
    S(db,`INSERT INTO court_requests(actor_id,request_id,kind,request_hash,commit_token,entity_id,created_at) SELECT ?,?,'leader',?,?,?,? WHERE ${GATE}`,row.requester_id,internalRequest,digest,nonce,row.target_id,now,...args),
    admission(db,row,now,clock.elapsedMs,GATE,args),
    S(db,`DELETE FROM court_retired_emperors WHERE user_id=? AND ${GATE}`,row.target_id,...args),
    S(db,`INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) SELECT 1,?,?,?,?,? WHERE ${GATE}
     ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,term_id=excluded.term_id,appointment_token=excluded.appointment_token,appointed_by=excluded.appointed_by,updated_at=excluded.updated_at`,row.target_id,row.target_accession_term,nonce,row.requester_id,now,...args),
    ...courtEstateSnapshotStatements(db,clock,GATE,args)
   );
  }else{
   const nomination=await S(db,'SELECT * FROM court_succession_nominations WHERE id=?',row.nomination_id).first(),
    approval={action:'approve',nominationId:nomination.id,targetPlayerId:row.target_id,revision:row.nomination_revision+1,status:'approved',nominatedAt:Number(nomination.nominated_at),resolvedAt:now},completedDigest=await h.hash(JSON.stringify(['certified',nomination.id]));
   statements.push(
    S(db,`INSERT INTO court_succession_nomination_requests(actor_id,request_id,nomination_id,action,request_hash,commit_token,result_json,created_at)
     SELECT ?,?,?,'approve',?,?,json_set(?,'$.retirement',json(CASE WHEN ${retiredEmperorVacancySql('n.emperor_id','n.successor_id')} THEN '{"kind":"retired-emperor","title":"上皇"}' ELSE '{"kind":"imperial","title":"皇族"}' END)),?
     FROM court_succession_nominations n WHERE n.id=? AND ${GATE}`,row.requester_id,internalRequest,nomination.id,digest,nonce,JSON.stringify(approval),now,nomination.id,...args),
    S(db,`UPDATE court_succession_nominations SET status='approved',revision=revision+1,resolved_at=?,resolved_by=?,reason=NULL WHERE id=? AND ${GATE}`,now,row.requester_id,nomination.id,...args),
    ...successionCoronationStatements(db,{row:nomination,actorId:row.requester_id,requestId:internalRequest,nonce,now,clock,gate:GATE,args,completedDigest,admission:admission(db,row,now,clock.elapsedMs,GATE,args)})
   );
  }
 }
 const result=await db.batch(statements),record=rows(result[0])[0]||await priorCourtReaccession(ctx,body.requestId,digest);
 if(!record){await settleCourtReaccessions(db,now);h.fail(409,'COURT_REACCESSION_CHANGED',CHANGED);}
 return courtReaccessionResult(ctx,record,!rows(result[0]).length);
}
export async function handleCourtReaccession(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);const receiptOnly=reaccessionReceiptOnly(ctx);
 if(ctx.method==='GET'&&(ctx.path==='/court/reaccession'||ctx.path==='/admin/court/reaccession')){
  if(ctx.path.startsWith('/admin/')&&!canAdminAll(ctx.user))ctx.helpers.fail(403,'ADMIN_REQUIRED','再即位の依頼一覧は太政大臣だけが確認できます。');
  const state=await courtReaccessionStatus(ctx);ctx.helpers.registerResponseGuard?.(state.guard);return{ok:true,reaccession:state.value,serverNow:iso(ctx.now)};
 }
 const own=/^\/court\/reaccession\/(crc_[a-f0-9]{32})\/(accept|decline)$/.exec(ctx.path),cancel=/^\/admin\/court\/reaccession\/(crc_[a-f0-9]{32})\/cancel$/.exec(ctx.path);
 if(ctx.method==='POST'&&(own||cancel))return decide(ctx,(own||cancel)[1],own?own[2]:'cancel',receiptOnly);
 ctx.helpers.fail(404,'NOT_FOUND','この再即位の操作は見つかりませんでした。');
}
