// Retirement and ordination are backed by the completed imperial succession
// ledger. A name, client save or court-house label can never grant a title.
import {readShogunateIndependence} from './shogunate-independence.js';
import {readCloisteredReward,CLOISTERED_REWARD} from './cloistered-reward.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const GATE='EXISTS(SELECT 1 FROM court_ordination_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const OCCUPIED='法皇は定員1名です。現在の法皇が在位している間は出家できません。';
const ACCESS='退位または出家の状態が変わりました。最新の状態を確認してください。';
const iso=value=>new Date(Number(value)).toISOString();
export const retiredEmperorVacancySql=(source='NULL',successor='NULL')=>`NOT EXISTS(SELECT 1 FROM court_retirement_holders retirement_seat WHERE retirement_seat.kind='retired-emperor' AND retirement_seat.user_id<>COALESCE(${source},'') AND retirement_seat.user_id<>COALESCE(${successor},''))`;

export async function courtRetirementCapacity(db){
 const people=(await S(db,'SELECT user_id,name,kind FROM court_retirement_holders ORDER BY retired_at,user_id').all()).results||[];
 const available=people.length<2,person=row=>row?{id:row.user_id,name:row.name,kind:row.kind,title:row.kind==='cloistered-emperor'?'法皇':'上皇'}:null;
 const seat=kind=>{const holders=people.filter(row=>row.kind===kind);return{limit:1,count:holders.length,available:holders.length===0,holder:holders[0]?{id:holders[0].user_id,name:holders[0].name}:null};};
 return{shared:{limit:2,count:people.length,available,holder:person(people[0])},retired:seat('retired-emperor'),cloistered:seat('cloistered-emperor')};
}
async function history(db,userId){
 return S(db,`SELECT s.*,r.succession_id AS current_retirement,r.ordained_at,CASE WHEN r.ordained_at IS NULL THEN 0 ELSE 1 END AS retirement_revision,
  EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id WHERE l.id=1 AND l.user_id=s.actor_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at)) AS current_emperor
  FROM court_retirement_history s
  LEFT JOIN court_retirement_holders r ON r.user_id=s.actor_id AND r.succession_id=s.commit_token
  WHERE s.actor_id=? ORDER BY s.event_order DESC,s.created_at DESC,s.legacy_order DESC LIMIT 1`,userId).first();
}
export async function courtRetirementStatus(ctx){
 const{db,user}=ctx;
 if(user.is_secondary_operator){const role=await S(db,'SELECT * FROM secondary_operator_state WHERE user_id=?',user.id).first(),capacity=await courtRetirementCapacity(db);if(role)return{kind:'retired-emperor',title:'上皇',isRetiredEmperor:true,isCloisteredEmperor:false,isReturnedImperial:false,canOrdain:false,canRelocate:false,base:{id:'muromachi_dono',name:'室町殿',fixed:true},shogunateIndependent:true,revision:0,successionId:role.term_id,retiredAt:Number(role.appointed_at),ordainedAt:null,capacity,reason:'室町殿の上皇です。任命・解雇は運営が行います。',reward:await readCloisteredReward(db,user.id)};}
 const row=await history(db,user.id),capacity=await courtRetirementCapacity(db),inactive=!row||!!row.current_emperor||!!user.is_admin,
  isRetiredEmperor=!inactive&&!!row.current_retirement,isCloisteredEmperor=isRetiredEmperor&&row.ordained_at!==null,
  isReturnedImperial=!inactive&&!isRetiredEmperor,kind=inactive?'none':isCloisteredEmperor?'cloistered-emperor':isRetiredEmperor?'retired-emperor':'imperial',
  canOrdain=isRetiredEmperor&&!isCloisteredEmperor&&capacity.cloistered.available,
  canRelocate=isReturnedImperial&&!user.is_staff&&!user.court_retained_term&&!user.is_admin&&!user.is_deputy&&!user.expulsion_pending;
 const reason=inactive?'天皇が皇位を譲った後に利用できます。':isCloisteredEmperor?'法皇として仙洞御所を本拠に、幕府の支配を受けずに活動できます。':isReturnedImperial?'皇族に戻って退位しています。一般拠点へ移転できます。':!canOrdain?OCCUPIED:'出家すると法皇の定員枠へ移ります。本拠は仙洞御所を継続し、資産と幕府からの独立を引き継ぎます。';
 return{kind,title:{none:null,imperial:'皇族','retired-emperor':'上皇','cloistered-emperor':'法皇'}[kind],isRetiredEmperor,isCloisteredEmperor,isReturnedImperial,
  canOrdain,canRelocate,base:isRetiredEmperor?{id:'sento_gosho',name:'仙洞御所',fixed:true}:null,shogunateIndependent:isRetiredEmperor&&await readShogunateIndependence(db,user.id),
  revision:inactive?0:Number(row.retirement_revision),successionId:inactive?null:row.commit_token,retiredAt:inactive?null:Number(row.created_at),ordainedAt:isCloisteredEmperor?Number(row.ordained_at):null,capacity,reason,reward:await readCloisteredReward(db,user.id)};
}
async function reply(ctx,receipt=null,idempotent=false){
 const current=await ctx.helpers.getUser(ctx.db,ctx.user.id);await ctx.helpers.requireAccountAccess(ctx.db,current);
 const retirement=await courtRetirementStatus({...ctx,user:current}),guard=ctx.helpers.accountCommitGuard(current);
 // Preserve the final response fence if a concurrent coronation or ordination
 // changes this identity after it was read.
 guard.sql+=` AND COALESCE((SELECT succession_id FROM court_retirement_holders WHERE user_id=?),'')=?
  AND COALESCE((SELECT ordained_at FROM court_retirement_holders WHERE user_id=?),-1)=?`;
 guard.args.push(current.id,retirement.isRetiredEmperor?retirement.successionId:'',current.id,retirement.ordainedAt??-1);
 // A reigning Emperor may retain an old historical row on an older version.
 // Such a row carries no retirement controls and is not used as a response fence.
 if(retirement.kind!=='none')ctx.helpers.registerResponseGuard?.({...guard,code:'COURT_RETIREMENT_CHANGED',message:ACCESS});
 return{ok:true,retirement,capacity:retirement.capacity,serverNow:iso(ctx.now),...(receipt?{receipt:JSON.parse(receipt.result_json),idempotent}:{})};
}
function input(body,h){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['requestId','expectedRevision','successionId','confirmed'].includes(key))||body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||typeof body.successionId!=='string'||!body.successionId||body.successionId.length>150||/[\u0000-\u001f\u007f]/u.test(body.successionId))h.fail(400,'INVALID_INPUT','出家の確認内容を更新してください。');
 return{requestId:h.idField(body.requestId,'操作番号'),expectedRevision:body.expectedRevision,successionId:body.successionId};
}
async function ordain(ctx){
 const{db,user,now,helpers:h}=ctx,body=input(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['court-ordination-v1',body.successionId,body.expectedRevision,true]));
 const prior=async()=>{const record=await S(db,"SELECT * FROM court_ordination_requests WHERE actor_id=? AND request_id=? UNION ALL SELECT * FROM court_interim_ordination_requests WHERE actor_id=? AND request_id=?",user.id,body.requestId,user.id,body.requestId).first();if(record&&record.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の出家に使われています。');return record;};
 const previous=await prior();if(previous)return reply(ctx,previous,true);
 const conflict=async()=>{
  const current=await h.getUser(db,user.id);await h.requireAccountAccess(db,current);const state=await courtRetirementStatus({...ctx,user:current});
  if(current.is_secondary_operator)h.fail(409,'MUROMACHI_FIXED_TITLE','室町殿の上皇は任命期間中、出家して法皇には変更できません。');
  if(!state.isRetiredEmperor)h.fail(403,'COURT_RETIRED_EMPEROR_REQUIRED','出家して法皇になれるのは、現在の上皇本人だけです。');
  if(state.successionId!==body.successionId||state.revision!==body.expectedRevision)h.fail(409,'COURT_RETIREMENT_CHANGED',ACCESS);
  if(state.isCloisteredEmperor)h.fail(409,'COURT_ALREADY_CLOISTERED','すでに法皇として出家しています。');
  if(!state.canOrdain)h.fail(409,'COURT_CLOISTERED_EMPEROR_OCCUPIED',OCCUPIED);
  return state;
 };
 await conflict();const source=await S(db,'SELECT source FROM court_retirement_holders WHERE user_id=? AND succession_id=?',user.id,body.successionId).first(),interim=source?.source==='interim',table=interim?'court_interim_ordination_requests':'court_ordination_requests';await h.budget(db,'court-ordination:'+user.id,12,60000,now);
 const guard=h.roleCommitGuard(user),nonce=crypto.randomUUID(),args=[user.id,body.requestId,nonce],receipt={requestId:body.requestId,action:'ordain',successionId:body.successionId,revision:1,ordainedAt:now,title:'法皇',reward:{...CLOISTERED_REWARD}};
 const result=await db.batch([
  S(db,`INSERT INTO ${table}(actor_id,request_id,succession_id,request_hash,commit_token,result_json,created_at)
   SELECT ?,?,?,?,?,?,? WHERE ${guard.sql}
   AND EXISTS(SELECT 1 FROM court_retirement_holders h WHERE h.user_id=? AND h.succession_id=? AND h.kind='retired-emperor' AND h.retired_at<=?)
   AND NOT EXISTS(SELECT 1 FROM court_cloistered_emperors WHERE user_id=?)
   AND NOT EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='cloistered-emperor' AND user_id<>?)
   AND ?=0 ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,body.successionId,digest,nonce,JSON.stringify(receipt),now,...guard.args,user.id,body.successionId,now,user.id,user.id,body.expectedRevision),
  ...(!interim?[S(db,`INSERT INTO court_cloistered_emperors(user_id,succession_id,ordained_at,revision) SELECT ?,?,?,1 WHERE ${GATE}`,user.id,body.successionId,now,...args)]:[])
 ]),accepted=result[0].results?.[0]||await prior();
 if(!accepted){await conflict();h.fail(409,'COURT_RETIREMENT_CHANGED',ACCESS);}
 return reply(ctx,accepted,!result[0].results?.length);
}
export async function handleCourtRetirement(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 if([...ctx.url.searchParams].length)ctx.helpers.fail(400,'INVALID_INPUT','退位・出家のURLを確認してください。');
 if(ctx.path==='/court/retirement'&&ctx.method==='GET')return reply(ctx);
 if(ctx.path==='/court/retirement/ordain'&&ctx.method==='POST')return ordain(ctx);
 ctx.helpers.fail(404,'NOT_FOUND','この退位・出家の操作は見つかりませんでした。');
}
