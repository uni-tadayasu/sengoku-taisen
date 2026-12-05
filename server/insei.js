import {isNabeshima} from './nabeshima.js';
// Account-owned cloistered government. Only the current retirement ledger
// grants authority; every debit and every development change commits together.
import {withCourtEstateGuard} from './court-estate-guard.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {INSEI_POLICIES,INSEI_DUTIES,INSEI_DECREES,INSEI_PROJECTS,normalizeInseiAccount,authorityState,quoteInseiAction,projectRequiredProgress} from './insei-catalog.js';
import {inseiActionAchievement} from './sento-achievements.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=result=>result?.results||[];
const copy=value=>JSON.parse(JSON.stringify(value));
const DAY=86400000,OFFSET=9*3600000,RESET=5*3600000;
const RESOURCE_KEYS=['gold','rice','wood','stone','magatama'];
const CATALOGS={policy:INSEI_POLICIES,duty:INSEI_DUTIES,decree:INSEI_DECREES,project:INSEI_PROJECTS};
const ACCESS='院政を行えるのは、現在の上皇・法皇本人だけです。';
const CHANGED='院政・退位・保存の状態が変わりました。最新の一覧を確認してください。';
const REFRESH='院政の内容と費用が新しくなりました。最新版を開き、最新の見積を確認してください。';
const HOLDER_WHERE=`r.source<>'secondary' AND r.retired_at<=? AND (r.ordained_at IS NULL OR r.ordained_at<=?)
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)`;
const CURRENT_SQL=`SELECT r.* FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1`;
const GATE='EXISTS(SELECT 1 FROM insei_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;

// The retained Japanese day labels historical receipts. It no longer expires
// quotes, limits actions, or waits for a daily reward reset.
export function inseiCalendar(now,lastDay=null){
 const actual=new Date(now+OFFSET-RESET).toISOString().slice(0,10),day=validDay(lastDay)&&lastDay>actual?lastDay:actual;
 return{day,nextResetAt:Date.parse(day+'T00:00:00Z')-OFFSET+RESET+DAY,resetHour:5,timeZone:'Asia/Tokyo'};
}
function resourceBalances(save){return Object.fromEntries(RESOURCE_KEYS.map(key=>[key,Math.min(GameEngine.ASSET_CAP,Math.max(0,Number((key==='magatama'?save?.state:save?.state?.resources)?.[key])||0))]));}
function canPay(resources,cost){return Object.entries(cost).every(([key,amount])=>resources[key]>=amount);}
function cappedReward(resources,reward,cost={}){return Object.fromEntries(Object.entries(reward).map(([key,amount])=>[key,Math.min(amount,Math.max(0,GameEngine.ASSET_CAP-resources[key]+(cost[key]||0)))]));}
async function readAccount(db,userId){const row=await S(db,'SELECT * FROM insei_accounts WHERE user_id=?',userId).first();return{row,state:normalizeInseiAccount(row?JSON.parse(row.data_json):null),revision:Number(row?.revision||0)};}
const readHolder=(db,now)=>S(db,CURRENT_SQL,now,now).first();
const holderDto=row=>row?{id:row.user_id,name:row.name,title:row.kind==='cloistered-emperor'?'法皇':'上皇',kind:row.kind,successionId:row.succession_id}:null;
function holderGuard(holder,now){return{sql:`EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=? AND r.succession_id=? AND r.kind=? AND ${HOLDER_WHERE})`,args:[holder.user_id,holder.succession_id,holder.kind,now,now]};}
function responseGuard(ctx,holder){
 const guard=ctx.helpers.roleCommitGuard(ctx.user);
 guard.sql+=` AND COALESCE((SELECT json_array(r.user_id,r.succession_id,r.kind) FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1),'')=?`;
 guard.args.push(ctx.now,ctx.now,holder?JSON.stringify([holder.user_id,holder.succession_id,holder.kind]):'');
 ctx.helpers.registerResponseGuard?.({...guard,code:'INSEI_CHANGED',message:CHANGED});
}
function calculate(state,action,h){
 try{return quoteInseiAction(state,action);}catch(error){h.fail(error.code==='INVALID_INPUT'?400:409,error.code||'INVALID_INPUT',error.message||'院政の内容を確認してください。');}
}
async function quoteToken(ctx,holder,revision,action,quote){
 return ctx.helpers.hash(JSON.stringify(['insei-quote-v2',ctx.user.id,holder?.succession_id||'',revision,action.kind,action.targetId,action.quantity,action.enabled??null,quote.cost,quote.reward,quote.authorityGained,quote.authorityOffered,quote.projectChanges,quote.completedProjects,quote.effects]));
}
async function quoteDto(ctx,holder,revision,action,quote,resources){
 return{kind:action.kind,targetId:action.targetId,quantity:action.quantity,...(action.kind==='policy'?{enabled:action.enabled}:{}),token:await quoteToken(ctx,holder,revision,action,quote),cost:copy(quote.cost),offeredReward:copy(quote.reward),reward:cappedReward(resources,quote.reward,quote.cost),authorityGained:quote.authorityGained,authorityOffered:quote.authorityOffered,projectChanges:copy(quote.projectChanges),completedProjects:copy(quote.completedProjects),unit:copy(quote.unit),effects:copy(quote.effects)};
}
export async function readInseiSnapshot(ctx,{save=null,quantity=1}={}){
 const {db,user,helpers:h,now}=ctx,holder=await readHolder(db,now),available=holder?.user_id===user.id&&!user.expulsion_pending;
 const account=holder?await readAccount(db,holder.user_id):{state:normalizeInseiAccount(null),revision:0},state=account.state,calendar=inseiCalendar(now,state.lastDay),resources=resourceBalances(available?(save||JSON.parse((await h.getSyncRow(db,user.id))?.save_json||'null')):null);
 const [history,publicRows]=await Promise.all([
  available?S(db,'SELECT result_json FROM insei_requests WHERE actor_id=? ORDER BY created_at DESC,request_id DESC LIMIT 30',user.id).all():null,
  S(db,`SELECT q.result_json FROM insei_requests q WHERE q.kind='decree' AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=q.actor_id AND b.active=1) ORDER BY q.created_at DESC,q.actor_id DESC,q.request_id DESC LIMIT 20`).all()
 ]);
 const catalog=async kind=>Promise.all(CATALOGS[kind].map(async entry=>{
  const selected=state.activePolicies.includes(entry.id),action={kind,targetId:entry.id,quantity:['policy','decree'].includes(kind)?1:quantity,...(kind==='policy'?{enabled:!selected}:{})},calculated=calculate(state,action,h),quote=await quoteDto(ctx,holder,account.revision,action,calculated,resources);
  const reason=!available?ACCESS:!canPay(resources,calculated.cost)?'必要な資源が足りません。':null;
  const common={id:entry.id,name:entry.name,category:entry.category,tags:[...entry.tags],description:entry.description,effect:entry.effect,quote,reason};
  if(kind==='policy')return{...common,selected,canSelect:!reason};
  if(kind==='duty')return{...common,canComplete:!reason};
  if(kind==='decree')return{...common,text:entry.text,canIssue:!reason};
  return{...common,level:state.projects[entry.id].level,progress:state.projects[entry.id].progress,requiredProgress:projectRequiredProgress(state.projects[entry.id].level),maxLevel:null,canInvest:!reason};
 }));
 const [policies,duties,decrees,projects]=await Promise.all(['policy','duty','decree','project'].map(catalog));
 responseGuard(ctx,holder);
 return{version:2,available,reason:available?null:holder?'現在の上皇・法皇の院政と、公開された院宣を閲覧できます。':'現在、院政を行う上皇・法皇はいません。',holder:holderDto(holder),serverNow:now,calendar,revision:available?account.revision:0,quantity,resources,authority:authorityState(state.authority),activePolicies:[...state.activePolicies],stats:available?copy(state.stats):{},policies,duties,decrees,projects,history:rows(history).map(row=>JSON.parse(row.result_json)),proclamations:rows(publicRows).map(row=>JSON.parse(row.result_json).proclamation)};
}
function readInput(raw,h){
 const legacy=raw?.contractVersion===undefined||raw?.contractVersion===1,allowed=legacy?['contractVersion','kind','targetId','day','governanceRevision','requestId','deviceId','expectedRevision','confirmed','successionId']:['contractVersion','kind','targetId','quantity','enabled','quoteToken','governanceRevision','requestId','deviceId','expectedRevision','confirmed','successionId'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||!Object.hasOwn(CATALOGS,raw.kind)||legacy&&raw.kind==='project'||raw.confirmed!==true||!Number.isSafeInteger(raw.governanceRevision)||raw.governanceRevision<0||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0||legacy&&!validDay(raw.day))h.fail(400,'INVALID_INPUT','院政の種類・数量・保存番号・確認内容を更新してください。');
 const body={contractVersion:legacy?1:2,kind:raw.kind,targetId:h.idField(raw.targetId,'政務の対象'),governanceRevision:raw.governanceRevision,requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),expectedRevision:raw.expectedRevision,successionId:h.idField(raw.successionId,'退位の記録')};
 if(!CATALOGS[body.kind].some(item=>item.id===body.targetId))h.fail(400,'INVALID_INPUT','一覧にある政務・院宣・事業を選んでください。');
 if(legacy){body.day=raw.day;return body;}
 if(raw.contractVersion!==2||!Number.isSafeInteger(raw.quantity)||raw.quantity<1||raw.quantity>100||['policy','decree'].includes(raw.kind)&&raw.quantity!==1||raw.kind==='policy'&&typeof raw.enabled!=='boolean'||raw.kind!=='policy'&&Object.hasOwn(raw,'enabled')||typeof raw.quoteToken!=='string'||!/^[a-f0-9]{64}$/.test(raw.quoteToken))h.fail(400,'INVALID_INPUT','数量と見積・施策の状態を確認してください。');
 return{...body,quantity:raw.quantity,quoteToken:raw.quoteToken,...(body.kind==='policy'?{enabled:raw.enabled}:{})};
}
async function findReceipt(db,userId,requestId,digest,h){const row=await S(db,'SELECT * FROM insei_requests WHERE actor_id=? AND request_id=?',userId,requestId).first();if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の院政に使用されています。');return row;}
async function result(ctx,record,deviceId,idempotent){
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 const now=Date.now(),snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now),receipt=JSON.parse(record.result_json);
 return{...snapshot,insei:await readInseiSnapshot({...ctx,user,now},{save:snapshot.save,quantity:receipt.quantity||1}),receipt,idempotent};
}
async function mutate(ctx){
 const {db,user,helpers:h}=ctx,body=readInput(await h.readBody(ctx.request),h);
 const semantic=body.contractVersion===1?['insei-v1',user.id,body.successionId,body.kind,body.targetId,body.day,true]:['insei-v2',user.id,body.successionId,body.kind,body.targetId,body.quantity,body.enabled??null,body.quoteToken,true],digest=await h.hash(JSON.stringify(semantic));
 const prior=await findReceipt(db,user.id,body.requestId,digest,h);if(prior)return result(ctx,prior,body.deviceId,true);
 // A cached v1 screen described free/daily rewards. It must never silently
 // authorize a newly priced action, while its committed receipt stays usable.
 if(body.contractVersion!==2)h.fail(409,'INSEI_REFRESH_REQUIRED',REFRESH);
 const holder=await readHolder(db,ctx.now);if(!holder||holder.user_id!==user.id||user.expulsion_pending)h.fail(403,'INSEI_HOLDER_REQUIRED',ACCESS);
 if(holder.succession_id!==body.successionId)h.fail(409,'INSEI_CHANGED',CHANGED);
 await h.budget(db,'insei:'+user.id,90,60000,ctx.now);
 const saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now),clock=await h.getWorldClock(db,ctx.now),account=await readAccount(db,user.id),now=Date.now();
 if(body.governanceRevision!==account.revision)h.fail(409,'INSEI_CHANGED',CHANGED);
 const calculated=calculate(account.state,body,h);
 if(body.quoteToken!==await quoteToken(ctx,holder,account.revision,body,calculated))h.fail(409,'INSEI_QUOTE_CHANGED','費用と効果の見積が変わりました。最新の見積を確認してください。');
 const save=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock}),resources=resourceBalances(save),cost=calculated.cost;
 if(!canPay(resources,cost))h.fail(409,'INSEI_SHORTAGE','この政務に必要な資源が足りません。');
 const shared=user.is_staff&&!user.is_admin?await h.staffBaseDto(db,user,clock,now):null,courtEstate=await h.courtEstateContext(db,user,save,clock,now);
 const game=GameEngine.fromSave(save,GAME_OFFICERS,{courtEstateProjection:courtEstate.projection,infrastructureProjection:courtEstate.infrastructureProjection,totsukaExpiresElapsedMs:user.totsuka_expires_ms,isMilitaryOfficer:!!user.is_military_officer,isSecondaryOperator:!!user.is_secondary_operator,isSento:!!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor,isNabeshima:isNabeshima(user),isAdmin:!!user.is_admin,isDeputy:!!user.is_deputy,isStaff:!!user.is_staff,isCourtProtected:!!user.is_court_protected,staffBase:shared}),next=calculated.nextState,calendar=inseiCalendar(now,next.lastDay);
 game._pay(cost);if(cost.magatama)game.state.magatama-=cost.magatama;
 const offeredReward=calculated.reward,credited=game._gain(offeredReward),reward=Object.fromEntries(Object.keys(offeredReward).map(key=>[key,credited[key]]));next.lastDay=calendar.day;
 const decree=body.kind==='decree'?INSEI_DECREES.find(entry=>entry.id===body.targetId):null;
 const proclamation=decree?{id:body.requestId,templateId:decree.id,title:decree.name,text:decree.text,actorId:user.id,actorName:holder.name,actorTitle:holderDto(holder).title,at:now,day:calendar.day}:null;
 const receipt={contractVersion:2,id:body.requestId,kind:body.kind,targetId:body.targetId,name:calculated.name,quantity:body.quantity,...(body.kind==='policy'?{enabled:body.enabled}:{}),at:now,day:calendar.day,cost:copy(cost),reward,offeredReward:copy(offeredReward),authorityGained:calculated.authorityGained,authorityOffered:calculated.authorityOffered,projectChanges:copy(calculated.projectChanges),completedProjects:copy(calculated.completedProjects),effects:copy(calculated.effects),successionId:holder.succession_id,...(proclamation?{proclamation}:{})};
 game.log(`院政「${calculated.name}」${body.quantity>1?' '+body.quantity+'回':''}を完了しました。${calculated.authorityGained?' 院威 +'+calculated.authorityGained+'。':''}`,'court');
 const normalized=h.normalizeGameSave(JSON.parse(game.exportSave()),user,now,{clock}),nonce=crypto.randomUUID(),role=withCourtEstateGuard(h.roleCommitGuard(user),courtEstate),current=holderGuard(holder,now),args=[user.id,body.requestId,nonce],claimKey='v2:'+body.kind+':'+body.requestId;
 const accountGuard=account.row?{sql:'EXISTS(SELECT 1 FROM insei_accounts WHERE user_id=? AND revision=?)',args:[user.id,account.revision]}:{sql:'NOT EXISTS(SELECT 1 FROM insei_accounts WHERE user_id=?)',args:[user.id]};
 await db.batch([
  S(db,`INSERT INTO insei_requests(actor_id,request_id,succession_id,claim_key,kind,request_hash,result_json,commit_token,created_at,protocol_version)
   SELECT ?,?,?,?,?,?,?,?,?,2 WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${accountGuard.sql} AND ${current.sql} AND ${role.sql}
   ON CONFLICT DO NOTHING RETURNING request_id`,user.id,body.requestId,holder.succession_id,claimKey,body.kind,digest,JSON.stringify(receipt),nonce,now,user.id,body.expectedRevision,body.deviceId,now,h.worldClockId,clock.revision,...accountGuard.args,...current.args,...role.args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(normalized),now,now+h.syncLease,user.id,...args),
  S(db,`INSERT INTO insei_accounts(user_id,data_json,revision,commit_token,updated_at) SELECT ?,?,1,?,? WHERE ${GATE}
   ON CONFLICT(user_id) DO UPDATE SET data_json=excluded.data_json,revision=insei_accounts.revision+1,commit_token=excluded.commit_token,updated_at=excluded.updated_at`,user.id,JSON.stringify(next),nonce,now,...args),
  h.achievementStatement(db,user.id,inseiActionAchievement(receipt),now,GATE,args)
 ]);
 const accepted=await findReceipt(db,user.id,body.requestId,digest,h);
 if(!accepted){await h.requireAccountAccess(db,user);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'INSEI_CHANGED',CHANGED);}
 return result(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
export async function handleInsei(ctx){
 await ctx.helpers.requireAccountAccess(ctx.db,ctx.user);
 if(ctx.path==='/insei'&&ctx.method==='GET'){
  const values=ctx.url.searchParams.getAll('quantity'),raw=values[0]??'1';
  if([...ctx.url.searchParams].some(([key])=>key!=='quantity')||values.length>1||!/^\d{1,3}$/.test(raw)||Number(raw)<1||Number(raw)>100)ctx.helpers.fail(400,'INVALID_INPUT','院政の数量は1〜100で指定してください。');
  return{ok:true,insei:await readInseiSnapshot(ctx,{quantity:Number(raw)})};
 }
 if([...ctx.url.searchParams].length)ctx.helpers.fail(400,'INVALID_INPUT','院政庁のURLを確認してください。');
 if(ctx.path==='/insei/action'&&ctx.method==='POST')return mutate(ctx);
 ctx.helpers.fail(404,'NOT_FOUND','院政庁の操作が見つかりません。');
}
