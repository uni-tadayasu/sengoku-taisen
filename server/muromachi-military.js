// An independent office: appointing a military officer never changes their
// court rank, household, castle or save. The current Muromachi sovereign may
// appoint and dismiss any other active player, with an atomic role revision.
import {MILITARY_RANKS,DEFAULT_MILITARY_RANK,militaryRank,militaryRankFields} from './military-ranks.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=result=>result?.results||[];
const ACTIVE="u.id NOT GLOB 'system:deleted-player*' AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)";
const GATE='EXISTS(SELECT 1 FROM muromachi_military_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const CHANGED='武官の任命状態が変わりました。最新の一覧を確認してください。';
const holder=db=>S(db,'SELECT user_id,term_id FROM secondary_operator_state WHERE id=1').first();
const currentRole=(db,id)=>S(db,'SELECT * FROM muromachi_military_officers WHERE user_id=?',id).first();
function authority(ctx,term){
 const role=ctx.helpers.roleCommitGuard(ctx.user);
 return{sql:role.sql+' AND EXISTS(SELECT 1 FROM secondary_operator_state WHERE id=1 AND user_id=? AND term_id=?)',args:[...role.args,ctx.user.id,term]};
}
function query(ctx){
 const params=ctx.url.searchParams,h=ctx.helpers;
 if([...params].some(([key])=>!['q','cursor'].includes(key))||['q','cursor'].some(key=>params.getAll(key).length>1))h.fail(400,'INVALID_INPUT','武官一覧の検索条件を確認してください。');
 const q=(params.get('q')||'').trim(),cursor=params.get('cursor')||null;
 if(q.length>80)h.fail(400,'INVALID_INPUT','検索語は80文字以内にしてください。');
 if(cursor)h.idField(cursor,'一覧の続き');
 return{q,cursor};
}
export async function militaryStatus(ctx,{guardResponse=true}={}){
 const {db,user,helpers:h}=ctx,{q,cursor}=query(ctx),role=await holder(db);
 const available=!!(user.is_secondary_operator&&role?.user_id===user.id&&!user.ban_active&&!user.expulsion_pending);
 const result={available,reason:available?null:'武官を任命・解任できるのは、現在の室町殿の上皇だけです。',termId:available?role.term_id:null,roleName:'武官',strengthMultiplier:1.5,ranks:MILITARY_RANKS,defaultRank:DEFAULT_MILITARY_RANK,targets:[],hasMore:false,nextCursor:null};
 if(!available)return result;
 const pattern='%'+q.replace(/[\\%_]/g,'\\$&')+'%';
 const found=R(await S(db,`SELECT u.id,u.name,COALESCE(m.active,0) AS active,COALESCE(m.revision,0) AS revision,m.appointed_at,m.rank_id
  FROM users u LEFT JOIN muromachi_military_officers m ON m.user_id=u.id
  WHERE u.id<>? AND ${ACTIVE} AND (u.name LIKE ? ESCAPE '\\' OR u.id LIKE ? ESCAPE '\\') ${cursor?'AND u.id>?':''}
  ORDER BY u.id LIMIT 51`,user.id,pattern,pattern,...(cursor?[cursor]:[])).all());
 const targets=found.slice(0,50).map(row=>({id:row.id,name:row.name,isMilitaryOfficer:!!row.active,militaryTitle:row.active?'武官':null,...militaryRankFields(row.active,row.rank_id),appointedAt:row.active?row.appointed_at:null,revision:Number(row.revision)}));
 if(guardResponse)h.registerResponseGuard?.({...authority(ctx,role.term_id),code:'MUROMACHI_TERM_CHANGED',message:'上皇の任命期間が変わりました。最新の情報を確認してください。'});
 return{...result,targets,hasMore:found.length>50,nextCursor:found.length>50?targets.at(-1).id:null};
}
async function change(ctx){
 const {db,user,now,helpers:h}=ctx,body=await h.readBody(ctx.request);
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['action','targetPlayerId','termId','expectedRevision','requestId','confirmed','rankId'].includes(key))||!['appoint','dismiss'].includes(body.action)||body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)h.fail(400,'INVALID_INPUT','武官の任命・解任と確認済みの更新番号を指定してください。');
 const hasRank=Object.hasOwn(body,'rankId');
 if(hasRank&&(body.action!=='appoint'||!militaryRank(body.rankId)))h.fail(400,'INVALID_INPUT','任命する武官の階級を選んでください。');
 const targetId=h.idField(body.targetPlayerId,'対象の領主'),term=h.idField(body.termId,'上皇の任命期間'),requestId=h.idField(body.requestId,'操作番号');
 // Old pending requests must retain their original digest. Explicit rank
 // requests bind the rank too, so a retry cannot become a different promotion.
 const digest=await h.hash(JSON.stringify(hasRank?['muromachi-military-v2',user.id,term,targetId,body.action,body.expectedRevision,body.rankId]:['muromachi-military-v1',user.id,term,targetId,body.action,body.expectedRevision]));
 const previous=async()=>{const record=await S(db,'SELECT * FROM muromachi_military_requests WHERE actor_id=? AND request_id=?',user.id,requestId).first();if(record&&record.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の任命・解任に使われています。');return record;};
 const respond=async(record,idempotent)=>({ok:true,military:await militaryStatus(ctx,{guardResponse:false}),receipt:JSON.parse(record.result_json),idempotent});
 const prior=await previous();if(prior)return respond(prior,true);
 const role=await holder(db);
 if(!user.is_secondary_operator||role?.user_id!==user.id)h.fail(403,'MUROMACHI_REQUIRED','武官の任命・解任は室町殿の上皇専用です。');
 if(role.term_id!==term)h.fail(409,'MUROMACHI_TERM_CHANGED','上皇の任命期間が変わりました。最新の情報を確認してください。');
 if(targetId===user.id)h.fail(400,'INVALID_TARGET','自分以外の領主を選んでください。');
 const target=await S(db,`SELECT u.id,u.name FROM users u WHERE u.id=? AND ${ACTIVE}`,targetId).first();
 if(!target)h.fail(404,'PLAYER_NOT_FOUND','対象の領主が見つかりません。');
 const existing=await currentRole(db,targetId);
 if(Number(existing?.revision||0)!==body.expectedRevision)h.fail(409,'MILITARY_CHANGED',CHANGED);
 await h.budget(db,'muromachi-military:'+user.id,90,60000,now);
 const appoint=body.action==='appoint',revision=body.expectedRevision+1,nonce=crypto.randomUUID(),guard=authority(ctx,term),args=[user.id,requestId,nonce];
 const previousRank=militaryRankFields(existing?.active,existing?.rank_id),rankId=appoint?(hasRank?body.rankId:previousRank.militaryRank||DEFAULT_MILITARY_RANK):null,rank=militaryRankFields(appoint,rankId);
 const appointedAt=appoint?(existing?.active?existing.appointed_at:now):(existing?.appointed_at??null);
 const rankChange=!appoint?'dismissed':!existing?.active?'appointed':rank.militaryRankLevel>previousRank.militaryRankLevel?'promoted':rank.militaryRankLevel<previousRank.militaryRankLevel?'demoted':'unchanged';
 const receipt={id:requestId,requestId,action:body.action,termId:term,target:{id:target.id,name:target.name},revision,roleName:'武官',...rank,previousMilitaryRank:previousRank.militaryRank,rankChange,strengthMultiplier:appoint?1.5:1,at:now};
 await db.batch([
  S(db,`INSERT INTO muromachi_military_requests(actor_id,request_id,target_id,term_id,action,request_hash,result_json,commit_token,created_at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE ${guard.sql}
   AND EXISTS(SELECT 1 FROM users u WHERE u.id=? AND ${ACTIVE})
   AND COALESCE((SELECT revision FROM muromachi_military_officers WHERE user_id=?),0)=?
   ON CONFLICT DO NOTHING`,user.id,requestId,targetId,term,body.action,digest,JSON.stringify(receipt),nonce,now,...guard.args,targetId,targetId,body.expectedRevision),
  S(db,`INSERT INTO muromachi_military_officers(user_id,active,revision,appointed_by,appointed_term,appointed_at,updated_at,rank_id)
   SELECT ?,?,?,?,?,?,?,? WHERE ${GATE}
   ON CONFLICT(user_id) DO UPDATE SET active=excluded.active,revision=excluded.revision,appointed_by=excluded.appointed_by,appointed_term=excluded.appointed_term,appointed_at=excluded.appointed_at,updated_at=excluded.updated_at,rank_id=excluded.rank_id`,targetId,appoint?1:0,revision,user.id,term,appointedAt,now,rankId,...args)
 ]);
 const accepted=await previous();
 if(!accepted){await h.requireAccountAccess(db,await h.getUser(db,user.id));h.fail(409,'MILITARY_CHANGED',CHANGED);}
 return respond(accepted,accepted.commit_token!==nonce);
}
export async function handleMuromachiMilitary(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 if(ctx.method==='GET')return{ok:true,military:await militaryStatus(ctx)};
 if([...ctx.url.searchParams].length)ctx.helpers.fail(400,'INVALID_INPUT','武官の任命・解任のURLを確認してください。');
 if(ctx.method==='POST')return change(ctx);
 ctx.helpers.fail(404,'NOT_FOUND','武官の操作が見つかりません。');
}
