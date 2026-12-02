import {canAdminAll} from './operator-access.js';
// Admission derives from the current authoritative save. Public conversation
// represents all court officials as 朝廷; private personnel stay staff-only.
import {COURT_OFFICES,handleCourtOffices} from './court-offices.js';
import {settleShogunateApprovals,readPalaceControl} from './shogunate.js';
import {settleCourtSuccessionNominations} from './succession.js';
import {recordNotificationCourtRead} from './notifications.js';
import {courtEstateSnapshotStatements} from './court-estate-ledger.js';
import {courtImperialAppointmentCandidateSql,courtImperialAppointmentTermSql,courtImperialMemberTerm,isCourtImperialFamily,courtImperialAdmissionStatement} from './court-lineage.js';
import {consentValidSql,courtReaccessionTarget,expectedRetirementKind,reaccessionReceiptOnly,priorCourtReaccession,courtReaccessionResult,createCourtReaccession} from './reaccession.js';
import {courtRetirementStatus} from './retirement.js';
import {courtProvisionalEmperor} from './interim-succession.js';
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=value=>value?.results||[],iso=value=>new Date(Number(value)).toISOString();
const REQUIREMENT=Object.freeze({rankId:'court-7',rankName:'従五位',minScore:35000});
const THRESHOLDS=Object.freeze(COURT_OFFICES.map(({title,minMerit})=>({title,minMerit})));
const TERM="COALESCE(sm.term_id,'legacy:'||sm.appointed_at)";
const GATE='EXISTS(SELECT 1 FROM court_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const activeAuthor=alias=>`NOT EXISTS(SELECT 1 FROM player_bans pb WHERE pb.user_id=${alias} AND pb.active=1)`;
const currentOfficial=alias=>`(${alias}=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'') OR EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=${alias}) OR EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=${alias}) OR EXISTS(SELECT 1 FROM court_regent r WHERE r.id=1 AND r.user_id=${alias}))`;
const titleFor=(merit,operator,leader)=>operator?'太政大臣':leader?'天皇':[...THRESHOLDS].reverse().find(item=>merit>=item.minMerit).title;
const officeJurisdiction=(title,kyoto,external=false)=>COURT_OFFICES.some(office=>office.title===title)?kyoto?'kyoto':external?'external':null:null;
const limits=(raw,fallback,max,h)=>{if(raw===null)return fallback;if(!/^[1-9][0-9]*$/.test(raw)||Number(raw)>max)h.fail(400,'INVALID_INPUT',`表示件数は1〜${max}件で指定してください。`);return Number(raw);};
const integer=(raw,h)=>{if(raw===null)return 0;if(!/^\d{1,16}$/.test(raw)||!Number.isSafeInteger(Number(raw)))h.fail(400,'INVALID_CURSOR','朝廷の表示位置を確認してください。');return Number(raw);};
const keys=(body,allowed,h)=>{if(Object.keys(body).some(key=>!allowed.includes(key)))h.fail(400,'INVALID_INPUT','朝廷への送信内容を確認してください。');};
const threadId=(id,h)=>{if(!/^ca_[a-f0-9]{32}$/.test(id))h.fail(404,'COURT_AUDIENCE_NOT_FOUND','この謁見は見つからないか、閲覧できません。');return id;};
const sameRequest=(prior,digest,h)=>{if(prior&&prior.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の朝廷の操作に使用されています。');return prior;};
const cursorEncode=row=>btoa(JSON.stringify([Number(row.updated_at),row.id])).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
function cursorDecode(raw,h){if(raw===null)return null;try{if(!/^[A-Za-z0-9_-]{1,256}$/.test(raw))throw Error();const value=JSON.parse(atob(raw.replaceAll('-','+').replaceAll('_','/')));if(!Array.isArray(value)||value.length!==2||!Number.isSafeInteger(value[0])||value[0]<0||!/^ca_[a-f0-9]{32}$/.test(value[1]))throw Error();return value;}catch{h.fail(400,'INVALID_CURSOR','謁見一覧の続きが正しくありません。');}}

async function allowed(ctx,access){if(!await stmt(ctx.db,'SELECT 1 AS allowed WHERE '+access.guard.sql,...access.guard.args).first()){await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);ctx.helpers.fail(409,'COURT_ACCESS_CHANGED','朝廷の利用資格が変わりました。最新の状態を確認してください。');}}
async function read(ctx,access,queries){const result=await ctx.db.batch([stmt(ctx.db,'SELECT 1 AS allowed WHERE '+access.guard.sql,...access.guard.args),...queries]);if(!rows(result[0]).length){await allowed(ctx,access);ctx.helpers.fail(409,'COURT_ACCESS_CHANGED','朝廷の利用資格が変わりました。');}return result.slice(1);}
async function finish(ctx,access,payload){
 const visitors=[...new Set([...(payload.messages||[]),...(payload.message?[payload.message]:[])].filter(item=>item.author?.kind==='visitor').map(item=>item.author.id))];
 // A visitor promoted while identities are being decorated must not escape
 // under their old public identity after becoming a court official.
 const guard=visitors.length?{sql:access.guard.sql+` AND NOT EXISTS(SELECT 1 FROM users u WHERE u.id IN (${visitors.map(()=>'?').join(',')}) AND ${currentOfficial('u.id')})`,args:[...access.guard.args,...visitors]}:access.guard;
 if(payload.reaccessionRequest){const consent=payload.reaccessionRequest;guard.sql+=` AND EXISTS(SELECT 1 FROM court_reaccession_consents rc WHERE rc.id=? AND rc.status=? AND rc.revision=?${consent.status==='pending'?` AND ${consentValidSql('rc')}`:''})`;guard.args.push(consent.id,consent.status,consent.revision);}
 ctx.helpers.registerGuard(guard);return{...payload,contentRevision:access.contentRevision};
}
async function revision(db){return Number((await stmt(db,'SELECT content_revision FROM moderation_state WHERE id=1').first()).content_revision);}
function requireEntry(ctx,access){if(!access.eligible)ctx.helpers.fail(403,'COURT_RANK_REQUIRED','朝廷への入場には従五位以上の位階が必要です。');}
function requireOfficial(ctx,access){if(!access.privileged)ctx.helpers.fail(403,'COURT_STAFF_REQUIRED','朝廷の担当者だけが利用できます。');}
async function prior(ctx,requestId,digest){return sameRequest(await stmt(ctx.db,'SELECT * FROM court_requests WHERE actor_id=? AND request_id=?',ctx.user.id,requestId).first(),digest,ctx.helpers);}

async function roster(ctx,access){
 requireOfficial(ctx,access);
 const result=await read(ctx,access,[stmt(ctx.db,`SELECT u.id,u.name,${TERM} AS term_id,
  (SELECT term_id FROM court_retained_memberships cm WHERE cm.user_id=u.id) AS retained_term,
  CASE WHEN u.id=(SELECT value FROM settings WHERE key='adminUserId') THEN 1 ELSE 0 END AS operator,
  EXISTS(SELECT 1 FROM court_leader l WHERE l.user_id=u.id AND l.term_id=${TERM}) AS leader,
  EXISTS(SELECT 1 FROM court_regent r WHERE r.id=1 AND r.user_id=u.id) AS regent,
  EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id) AS retired,
  EXISTS(SELECT 1 FROM court_retirement_holders c WHERE c.user_id=u.id AND c.kind='cloistered-emperor') AS cloistered,
  ${courtImperialAppointmentCandidateSql('u.id')} AS imperial_candidate,${courtImperialAppointmentTermSql('u.id')} AS candidate_term,
  (SELECT imperial_house_name FROM court_lineages WHERE user_id=u.id) AS imperial_house_name,
  COALESCE((SELECT merit FROM court_rank_progress p WHERE p.user_id=u.id),0) AS merit,
  COALESCE((SELECT completed FROM court_rank_progress p WHERE p.user_id=u.id),0) AS completed
  FROM users u LEFT JOIN staff_members sm ON sm.user_id=u.id WHERE ${activeAuthor('u.id')} AND (${currentOfficial('u.id')} OR EXISTS(SELECT 1 FROM court_retirement_holders rh WHERE rh.user_id=u.id)) ORDER BY operator DESC,leader DESC,regent DESC,merit DESC,u.id`)]);
 const people=rows(result[0]).map(row=>{
  const title=row.regent&&!row.operator&&!row.leader?'摂政':row.retired&&!row.operator&&!row.leader?row.cloistered?'法皇':'上皇':titleFor(Number(row.merit),!!row.operator,!!row.leader);
  return{id:row.id,name:row.name,title,officeJurisdiction:officeJurisdiction(title,!!row.term_id||!!row.retained_term),merit:Number(row.merit),completedUpgrades:Number(row.completed),isLeader:!!row.leader&&!row.operator,termId:row.candidate_term||row.term_id||row.retained_term||null,canBecomeEmperor:!!row.imperial_candidate&&!row.operator,imperialHouseName:row.imperial_house_name||null,requiresAccessionConsent:!!row.retired,retirementKind:row.retired?row.cloistered?'cloistered-emperor':'retired-emperor':null};
 });
 return{ok:true,roster:people,leaderId:people.find(row=>row.isLeader)?.id||null,thresholds:THRESHOLDS};
}
async function info(ctx,access){
 await settleShogunateApprovals(ctx.db,ctx.now);
 const palaceControl=await readPalaceControl(ctx.db,ctx.user.id),retirement=await courtRetirementStatus(ctx);
 const result=await read(ctx,access,[stmt(ctx.db,`SELECT COALESCE((SELECT merit FROM court_rank_progress WHERE user_id=?),0) AS merit,EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id WHERE l.user_id=? AND l.term_id=${TERM}) AS leader,(SELECT office_id FROM court_external_offices WHERE user_id=?) AS external_office,(SELECT appointment_token FROM court_external_offices WHERE user_id=?) AS external_token,(SELECT grant_authority FROM court_external_offices WHERE user_id=?) AS grant_authority,EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id=?) AS retired`,ctx.user.id,ctx.user.id,ctx.user.id,ctx.user.id,ctx.user.id,ctx.user.id)]),self=rows(result[0])[0],state=access.shared;
 const provisional=await courtProvisionalEmperor(ctx);access.guard={sql:access.guard.sql+' AND '+provisional.guard.sql,args:[...access.guard.args,...provisional.guard.args]};
 const title=ctx.user.is_admin?'太政大臣':self.leader?'天皇':access.regent.isCourtRegent?'摂政':retirement.isRetiredEmperor?retirement.title:ctx.user.is_staff||ctx.user.court_retained_term?titleFor(Number(self.merit),false,false):retirement.isReturnedImperial?'皇族':COURT_OFFICES.find(office=>office.id===self.external_office)?.title||access.evaluation?.rankName||'無位';
 // Bind the title/capability to the same appointment observed for accessStamp.
 access.guard={sql:access.guard.sql+` AND COALESCE((SELECT l.appointment_token FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id WHERE l.user_id=? AND l.term_id=${TERM} AND NOT EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=l.user_id)),'')=?`,args:[...access.guard.args,ctx.user.id,access.emperor.token||'']};
 access.guard={sql:access.guard.sql+` AND COALESCE((SELECT appointment_token FROM court_external_offices WHERE user_id=?),'')=?`,args:[...access.guard.args,ctx.user.id,self.external_token||'']};
 // A shared Sento flag cannot authorize ordination-only appointment powers.
 access.guard={sql:access.guard.sql+` AND COALESCE((SELECT succession_id FROM court_retirement_holders WHERE user_id=?),'')=? AND COALESCE((SELECT ordained_at FROM court_retirement_holders WHERE user_id=?),-1)=?`,args:[...access.guard.args,ctx.user.id,retirement.isRetiredEmperor?retirement.successionId:'',ctx.user.id,retirement.ordainedAt??-1]};
 const appointed=COURT_OFFICES.find(office=>office.id===self.external_office),appointedOffice=appointed?{id:appointed.id,title:appointed.title,kind:'official',jurisdiction:'external',...(self.grant_authority==='cloistered-emperor'?{appointedBy:'cloistered-emperor'}:{})}:null;
 return finish(ctx,access,{ok:true,eligible:access.eligible,requirement:REQUIREMENT,evaluation:access.evaluation,accessStamp:access.accessStamp,self:{id:ctx.user.id,name:ctx.user.name,title,officeJurisdiction:officeJurisdiction(title,!!ctx.user.is_staff||!!ctx.user.court_retained_term,!!self.external_office),merit:Number(self.merit),canRespond:access.privileged,canAppoint:!!canAdminAll(ctx.user),canAppointOffices:!!canAdminAll(ctx.user)||retirement.isCloisteredEmperor,appointedOffice,isCourtEmperor:access.emperor.isCourtEmperor,isCourtRegent:access.regent.isCourtRegent,canActForEmperor:access.emperor.isCourtEmperor||access.regent.isCourtRegent,canApproveShogunate:access.emperor.isCourtEmperor||access.regent.isCourtRegent,canNominateSuccession:access.emperor.isCourtEmperor,canApproveSuccession:!!canAdminAll(ctx.user),isRetiredEmperor:retirement.isRetiredEmperor,isCloisteredEmperor:retirement.isCloisteredEmperor,isReturnedImperial:retirement.isReturnedImperial,canOrdain:retirement.canOrdain,shogunateIndependent:retirement.shogunateIndependent},retirement,provisionalEmperor:provisional.provisional,palace:{id:'kyoto_gosho',name:'京都御所',control:palaceControl,level:state.castleLevel,maxLevel:128,buildings:state.buildings,jobCount:state.jobs.length,updatedElapsedMs:state.updatedElapsedMs},features:{conversation:access.eligible,audience:access.eligible,roster:access.privileged,eventRoom:access.privileged},thresholds:THRESHOLDS,serverNow:iso(ctx.now)});
}
const messageSelect=table=>`SELECT m.*,u.name,CASE WHEN m.author_kind='court' OR ${currentOfficial('m.author_id')} THEN 1 ELSE 0 END AS official FROM ${table} m JOIN users u ON u.id=m.author_id`;
function message(row,ctx){const official=!!row.official;return{id:row.id,seq:Number(row.seq),text:row.body,createdAt:iso(row.created_at),author:official?{kind:'court',id:null,name:'朝廷',avatarVersion:null,evaluation:null}:{kind:'visitor',id:row.author_id,name:row.name,evaluation:ctx.helpers.evaluationRef(row.author_id)},own:row.author_id===ctx.user.id};}
async function chat(ctx,access){
 const {db,url,helpers:h}=ctx,after=integer(url.searchParams.get('after'),h),known=integer(url.searchParams.get('contentRevision'),h),limit=limits(url.searchParams.get('limit'),50,50,h),current=access.contentRevision,reset=known!==current;
 const delta=after&&!reset,result=await read(ctx,access,[stmt(db,messageSelect('court_chat')+` WHERE ${activeAuthor('m.author_id')} ${delta?'AND m.seq>?':''} ORDER BY m.seq ${delta?'ASC':'DESC'} LIMIT ?`,...(delta?[after]:[]),limit+1)]),found=rows(result[0]),selected=found.slice(0,limit);if(!delta)selected.reverse();
 if(selected.length)await recordNotificationCourtRead(db,ctx.user.id,'chat',null,Math.max(...selected.map(row=>Number(row.seq))),ctx.now,access.guard,access.privileged);
 return finish(ctx,access,{ok:true,messages:selected.map(row=>message(row,ctx)),hasMore:found.length>limit,reset,contentRevision:current});
}
async function chatWrite(ctx,access){
 const {db,user,now,helpers:h}=ctx,body=await h.readBody(ctx.request);keys(body,['requestId','text'],h);
 const requestId=h.idField(body.requestId,'操作番号'),text=h.textField(body.text,'会話',300),digest=await h.hash(JSON.stringify(['chat',text])),existing=await prior(ctx,requestId,digest);
 let saved=existing,committed=false;if(!saved){await h.budget(db,'court-chat:'+user.id,20,60000,now);const id=h.uid('cc_'),nonce=crypto.randomUUID(),args=[user.id,requestId,nonce];
 const register=await h.resolveMessageRegister(db,user,{kind:'public'},now),spoken=await register.write(text,{classicalMax:300});
 const result=await db.batch([
  stmt(db,`INSERT INTO court_requests(actor_id,request_id,kind,request_hash,commit_token,message_id,created_at) SELECT ?,?,'chat',?,?,?,? WHERE ${access.guard.sql} AND ${register.guard.sql} ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,requestId,digest,nonce,id,now,...access.guard.args,...register.guard.args),
  stmt(db,`INSERT INTO court_chat(id,author_id,author_kind,body,created_at) SELECT ?,?,?,?,? WHERE ${GATE}`,id,user.id,access.privileged?'court':'visitor',spoken,now,...args),
 ]);saved=rows(result[0])[0];committed=!!saved;saved=saved||await prior(ctx,requestId,digest);if(!saved){await allowed(ctx,access);h.fail(409,'COURT_CHANGED','会話の状態が変わりました。もう一度確認してください。');}}
 const found=await read(ctx,access,[stmt(db,messageSelect('court_chat')+` WHERE m.id=? AND ${activeAuthor('m.author_id')}`,saved.message_id)]),row=rows(found[0])[0];if(!row)h.fail(409,'CONTENT_CHANGED','この会話は削除されています。最新の会話を確認してください。');
 return finish(ctx,access,{ok:true,message:message(row,ctx),idempotent:!committed});
}
const threadSelect=`SELECT t.*,u.name AS requester_name,(SELECT COUNT(*) FROM court_audience_messages m WHERE m.thread_id=t.id) AS message_count FROM court_audience_threads t JOIN users u ON u.id=t.requester_id`;
const threadScope=(ctx,access)=>access.privileged?{sql:'1=1',args:[]}:{sql:'t.requester_id=?',args:[ctx.user.id]};
function thread(row){return{id:row.id,title:row.title,status:row.status,createdAt:iso(row.created_at),updatedAt:iso(row.updated_at),messageCount:Number(row.message_count||0),requester:{id:row.requester_id,name:row.requester_name},canReply:true};}
async function getThread(ctx,access,id){const scope=threadScope(ctx,access),result=await read(ctx,access,[stmt(ctx.db,threadSelect+` WHERE t.id=? AND ${scope.sql} AND ${activeAuthor('t.requester_id')}`,id,...scope.args)]),row=rows(result[0])[0];if(!row)ctx.helpers.fail(404,'COURT_AUDIENCE_NOT_FOUND','この謁見は見つからないか、閲覧できません。');return row;}
async function audienceList(ctx,access){
 const {db,url,helpers:h}=ctx,limit=limits(url.searchParams.get('limit'),30,50,h),point=cursorDecode(url.searchParams.get('cursor'),h),scope=threadScope(ctx,access),result=await read(ctx,access,[stmt(db,threadSelect+` WHERE ${scope.sql} AND ${activeAuthor('t.requester_id')} ${point?'AND (t.updated_at<? OR (t.updated_at=? AND t.id<?))':''} ORDER BY t.updated_at DESC,t.id DESC LIMIT ?`,...scope.args,...(point?[point[0],point[0],point[1]]:[]),limit+1)]),found=rows(result[0]),page=found.slice(0,limit);
 return finish(ctx,access,{ok:true,threads:page.map(thread),nextCursor:found.length>limit?cursorEncode(page.at(-1)):null});
}
async function audienceRead(ctx,access,id){
 const {db,url,helpers:h}=ctx,row=await getThread(ctx,access,id),before=integer(url.searchParams.get('before'),h),limit=limits(url.searchParams.get('limit'),50,50,h),scope=threadScope(ctx,access),current=access.contentRevision;
 const result=await read(ctx,access,[stmt(db,messageSelect('court_audience_messages')+` JOIN court_audience_threads t ON t.id=m.thread_id WHERE m.thread_id=? AND ${scope.sql} AND ${activeAuthor('t.requester_id')} AND ${activeAuthor('m.author_id')} ${before?'AND m.seq<?':''} ORDER BY m.seq DESC LIMIT ?`,id,...scope.args,...(before?[before]:[]),limit+1)]),found=rows(result[0]),page=found.slice(0,limit).reverse();
 if(page.length)await recordNotificationCourtRead(db,ctx.user.id,'audience',id,Math.max(...page.map(row=>Number(row.seq))),ctx.now,access.guard,access.privileged);
 return finish(ctx,access,{ok:true,thread:thread(row),messages:page.map(item=>message(item,ctx)),hasOlder:found.length>limit,nextBefore:found.length>limit?page[0]?.seq:null,contentRevision:current});
}
async function audienceWrite(ctx,access,id=null){
 const {db,user,now,helpers:h}=ctx,body=await h.readBody(ctx.request);keys(body,id?['requestId','text']:['requestId','title','text'],h);
 const requestId=h.idField(body.requestId,'操作番号'),text=h.textField(body.text,'謁見の本文',1000),title=id?null:h.textField(body.title,'謁見の件名',80),kind=id?'reply':'audience',digest=await h.hash(JSON.stringify([kind,id,title,text])),existing=await prior(ctx,requestId,digest);
 const threadRow=id?await getThread(ctx,access,id):null;
 let saved=existing,committed=false;if(!saved){await h.budget(db,'court-audience:'+user.id,20,60000,now);const entity=id||h.uid('ca_'),mid=h.uid('cm_'),nonce=crypto.randomUUID(),args=[user.id,requestId,nonce],scope=threadScope(ctx,access),extra=id?` AND EXISTS(SELECT 1 FROM court_audience_threads t WHERE t.id=? AND ${scope.sql} AND ${activeAuthor('t.requester_id')})`:'';
 const audience=threadRow&&threadRow.requester_id!==user.id?{kind:'person',id:threadRow.requester_id}:{kind:'officials'};
 const register=await h.resolveMessageRegister(db,user,audience,now),spoken=await register.write(text,{classicalMax:1000}),subject=title&&await register.write(title,{field:'title',classicalMax:80});
 const statements=[stmt(db,`INSERT INTO court_requests(actor_id,request_id,kind,request_hash,commit_token,entity_id,message_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE ${access.guard.sql}${extra} AND ${register.guard.sql} ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,requestId,kind,digest,nonce,entity,mid,now,...access.guard.args,...(id?[id,...scope.args]:[]),...register.guard.args)];
 if(!id)statements.push(stmt(db,`INSERT INTO court_audience_threads(id,requester_id,title,status,created_at,updated_at) SELECT ?,?,?,'open',?,? WHERE ${GATE}`,entity,user.id,subject,now,now,...args));
 statements.push(stmt(db,`INSERT INTO court_audience_messages(id,thread_id,author_id,author_kind,body,created_at) SELECT ?,?,?,?,?,? WHERE ${GATE}`,mid,entity,user.id,access.privileged?'court':'visitor',spoken,now,...args));
 statements.push(stmt(db,`UPDATE court_audience_threads SET status=?,updated_at=? WHERE id=? AND ${GATE}`,id&&access.privileged?'answered':'open',now,entity,...args));
 const result=await db.batch(statements);saved=rows(result[0])[0];committed=!!saved;saved=saved||await prior(ctx,requestId,digest);if(!saved){await allowed(ctx,access);h.fail(409,'COURT_CHANGED','謁見の状態が変わりました。最新の内容を確認してください。');}}
 const current=await getThread(ctx,access,saved.entity_id),result=await read(ctx,access,[stmt(db,messageSelect('court_audience_messages')+` WHERE m.id=? AND ${activeAuthor('m.author_id')}`,saved.message_id)]),row=rows(result[0])[0];if(!row)h.fail(409,'CONTENT_CHANGED','この本文は削除されています。最新の内容を確認してください。');
 return finish(ctx,access,{ok:true,thread:thread(current),message:message(row,ctx),idempotent:!committed});
}
async function appoint(ctx,access){
 const {db,user,now,helpers:h}=ctx;if(!canAdminAll(user))h.fail(403,'ADMIN_REQUIRED','朝廷の任命は運営だけが行えます。');
 const receiptOnly=reaccessionReceiptOnly(ctx),body=await h.readBody(ctx.request);keys(body,['requestId','targetPlayerId','expectedRetirementKind'],h);
 const expectedKind=expectedRetirementKind(body,h),requestId=h.idField(body.requestId,'操作番号'),targetId=body.targetPlayerId===null?null:h.idField(body.targetPlayerId,'対象の皇族'),
  digest=await h.hash(JSON.stringify(['leader',targetId,...(expectedKind?[expectedKind]:[])])),existing=await prior(ctx,requestId,digest),consent=await priorCourtReaccession(ctx,requestId,digest);
 if(consent)return finish(ctx,access,{...await roster(ctx,access),...await courtReaccessionResult(ctx,consent,true)});
 if(receiptOnly&&!existing)h.fail(404,'COURT_REACCESSION_RECEIPT_PENDING','この任命・再即位依頼はまだ受け付けていません。');
 await settleCourtSuccessionNominations(db,now);
 const successionGuard=targetId?"NOT EXISTS(SELECT 1 FROM court_succession_nominations WHERE status='pending')":'1=1';
 if(!existing&&targetId&&await stmt(db,"SELECT 1 AS pending FROM court_succession_nominations WHERE status='pending'").first())h.fail(409,'COURT_SUCCESSION_PENDING','後継者の指名が認証待ちです。認証・却下、または天皇による取り消しを先に行ってください。');
 let committed=false;if(!existing){let target=null,guard={sql:'1=1',args:[]};
  if(targetId){
   target=await h.getUser(db,targetId);const retirement=await courtReaccessionTarget(db,targetId);
   if(expectedKind&&retirement?.kind!==expectedKind)h.fail(409,'COURT_REACCESSION_CHANGED','対象の上皇・法皇の身分が変わりました。最新の内容で依頼を確認してください。');
   if(target?.is_secondary_operator)h.fail(409,'MUROMACHI_FIXED_TITLE','室町殿の上皇は任命中のため天皇へ変更できません。先に運営がサブサブ運営を解雇してください。');
   if(!target||!retirement&&!courtImperialMemberTerm(target)||target.is_admin||target.ban_active)h.fail(400,'COURT_LEADER_REQUIRED','正式加入している皇族、または現在の上皇・法皇を選んでください。');
   if(!isCourtImperialFamily(target))h.fail(400,'COURT_IMPERIAL_FAMILY_REQUIRED','天皇になるには皇族であることが必要です。宮家を創立した皇族を選んでください。');
   const account=h.accountCommitGuard(target),term=retirement?.accession_term||courtImperialMemberTerm(target);
   guard={sql:`EXISTS(SELECT 1 FROM users ic_target WHERE ic_target.id=? AND ${courtImperialAppointmentCandidateSql('ic_target.id','?')}) AND NOT EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=?) AND ${account.sql}`,args:[target.id,term,target.id,...account.args]};
   if(retirement)return finish(ctx,access,{...await roster(ctx,access),...await createCourtReaccession(ctx,{target,retirement,requestId,digest,guard:{sql:`${access.guard.sql} AND ${guard.sql} AND ${successionGuard}`,args:[...access.guard.args,...guard.args]}})});
   // The legacy body may never bypass consent if retirement changes while an
   // ordinary appointment is awaiting its transaction.
   guard.sql+=' AND NOT EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id=?)';guard.args.push(target.id);
  }else if(expectedKind)h.fail(400,'INVALID_INPUT','再即位を依頼する相手を選んでください。');
  await h.budget(db,'court-leader:'+user.id,30,60000,now);const clock=await h.getWorldClock(db,now),nonce=crypto.randomUUID(),args=[user.id,requestId,nonce],statements=[stmt(db,`INSERT INTO court_requests(actor_id,request_id,kind,request_hash,commit_token,entity_id,created_at) SELECT ?,?,'leader',?,?,?,? WHERE ${access.guard.sql} AND ${guard.sql} AND ${successionGuard} ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,requestId,digest,nonce,targetId,now,...access.guard.args,...guard.args)];
  if(target)statements.push(courtImperialAdmissionStatement(db,target.id,courtImperialMemberTerm(target),user.id,now,clock.elapsedMs,GATE,args),stmt(db,`DELETE FROM court_retired_emperors WHERE user_id=? AND ${GATE}`,target.id,...args),stmt(db,`INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) SELECT 1,?,?,?,?,? WHERE ${GATE} ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,term_id=excluded.term_id,appointment_token=excluded.appointment_token,appointed_by=excluded.appointed_by,updated_at=excluded.updated_at`,target.id,courtImperialMemberTerm(target),nonce,user.id,now,...args));
  else statements.push(stmt(db,`DELETE FROM court_leader WHERE id=1 AND ${GATE}`,...args));
  statements.push(...courtEstateSnapshotStatements(db,clock,GATE,args));
  const result=await db.batch(statements);committed=!!rows(result[0]).length;if(!committed&&!await prior(ctx,requestId,digest)){await allowed(ctx,access);if(targetId&&await stmt(db,"SELECT 1 AS pending FROM court_succession_nominations WHERE status='pending'").first())h.fail(409,'COURT_SUCCESSION_PENDING','後継者の指名が認証待ちです。指名の記録を確認してください。');h.fail(409,'COURT_LEADER_CHANGED','スタッフの任期または利用状態が変わりました。一覧を更新してください。');}
 }
 await settleCourtSuccessionNominations(db,now);
 return finish(ctx,access,{...await roster(ctx,access),idempotent:!committed});
}
export async function handleCourt(ctx){
 const access=await ctx.helpers.courtAccess(ctx.db,ctx.user,ctx.now),{path,method,helpers:h}=ctx;
 // Capture the moderation epoch before reading any text. Every query, write,
 // and final response uses this same epoch, so a deletion during an await
 // cannot return an earlier body labelled with the newer revision.
 access.contentRevision=await revision(ctx.db);
 access.guard={sql:access.guard.sql+' AND EXISTS(SELECT 1 FROM moderation_state WHERE id=1 AND content_revision=?)',args:[...access.guard.args,access.contentRevision]};
 if(path==='/court'&&method==='GET')return info(ctx,access);
 if(path==='/staff/court'&&method==='GET')return finish(ctx,access,await roster(ctx,access));
 if(path==='/admin/court/leader'&&method==='POST')return appoint(ctx,access);
 if(path==='/admin/court/offices'||path==='/court/offices')return finish(ctx,access,await handleCourtOffices(ctx,access));
 requireEntry(ctx,access);
 if(path==='/court/chat'&&method==='GET')return chat(ctx,access);
 if(path==='/court/chat'&&method==='POST')return chatWrite(ctx,access);
 if(path==='/court/audiences'&&method==='GET')return audienceList(ctx,access);
 if(path==='/court/audiences'&&method==='POST')return audienceWrite(ctx,access);
 const match=/^\/court\/audiences\/([^/]+)(\/replies)?$/.exec(path);
 if(match){const id=threadId(match[1],h);if(!match[2]&&method==='GET')return audienceRead(ctx,access,id);if(match[2]&&method==='POST')return audienceWrite(ctx,access,id);}
 h.fail(404,'NOT_FOUND','この朝廷の機能は見つかりませんでした。');
}
