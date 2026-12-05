// Exact, receipt-gated resource transfers ordered by the reigning retired
// sovereign. A castle identifies its current owner; resources remain personal.
import {GameEngine} from './game-runtime.js';
import {inseiOnmyojiAchievement} from './sento-achievements.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=result=>result?.results||[];
const KEYS=['gold','rice','wood','stone'],NAMES={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'},CAP=GameEngine.ASSET_CAP;
const ACCESS='陰陽師に資源奪取を命じられるのは、現在の仙洞御所の法皇・上皇本人だけです。';
const CHANGED='在位・拠点の領主・資源の状態が変わりました。最新の状態を確認してください。';
const HOLDER_WHERE=`r.source<>'secondary' AND r.retired_at<=? AND (r.ordained_at IS NULL OR r.ordained_at<=?)
 AND r.kind IN ('retired-emperor','cloistered-emperor')
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)`;
const CURRENT_SQL=`SELECT r.* FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1`;
const CURRENT_ID_SQL=`SELECT json_array(r.user_id,r.succession_id,r.kind) FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1`;
const GATE='EXISTS(SELECT 1 FROM insei_onmyoji_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const zero=()=>Object.fromEntries(KEYS.map(key=>[key,0]));
const holderDto=row=>row?{id:row.user_id,name:row.name,title:row.kind==='cloistered-emperor'?'法皇':'上皇',kind:row.kind,successionId:row.succession_id}:null;
const signature=row=>JSON.stringify([row.user_id,row.succession_id,row.kind]);
const balances=save=>Object.fromEntries(KEYS.map(key=>[key,save?.state?.resources?.[key]]));
const validBalances=values=>KEYS.every(key=>Number.isSafeInteger(values[key])&&values[key]>=0&&values[key]<=CAP);
const summary=amounts=>KEYS.filter(key=>amounts[key]>0).map(key=>NAMES[key]+' '+amounts[key].toLocaleString('ja-JP')).join('・');

function readInput(raw,h){
 const allowed=['contractVersion','targetPlayerId','targetCastleId','amounts','successionId','requestId','deviceId','expectedRevision','confirmed'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||raw.contractVersion!==1||raw.confirmed!==true||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)h.fail(400,'INVALID_INPUT','陰陽師への命令・保存番号・確認内容を更新してください。');
 const amounts=raw.amounts;
 if(!amounts||typeof amounts!=='object'||Array.isArray(amounts)||Object.keys(amounts).length!==KEYS.length||Object.keys(amounts).some(key=>!KEYS.includes(key))||!validBalances(amounts)||!KEYS.some(key=>amounts[key]>0))h.fail(400,'INVALID_INPUT','金銭・兵糧・木材・石材は0〜1億の整数で指定し、少なくとも1種類を1以上にしてください。');
 return{contractVersion:1,targetPlayerId:h.idField(raw.targetPlayerId,'対象の領主'),targetCastleId:h.idField(raw.targetCastleId,'対象の拠点'),amounts:Object.fromEntries(KEYS.map(key=>[key,amounts[key]])),successionId:h.idField(raw.successionId,'退位の記録'),requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),expectedRevision:raw.expectedRevision};
}
function responseGuard(ctx,holder){
 const guard=ctx.helpers.roleCommitGuard(ctx.user);
 guard.sql+=` AND COALESCE((${CURRENT_ID_SQL}),'')=?`;
 guard.args.push(ctx.now,ctx.now,holder?signature(holder):'');
 ctx.helpers.registerResponseGuard?.({...guard,code:'INSEI_ONMYOJI_CHANGED',message:CHANGED});
}
async function display(ctx,{save=null,q='',cursor='',guardResponse=true}={}){
 const {db,user,helpers:h,now}=ctx,holder=await S(db,CURRENT_SQL,now,now).first(),available=holder?.user_id===user.id&&!user.expulsion_pending;
 const base={version:1,available,reason:available?null:ACCESS,holder:holderDto(holder),serverNow:now,resources:zero(),capacity:zero(),targets:[],nextCursor:null,history:[]};
 if(guardResponse)responseGuard(ctx,holder);if(!available)return base;
 const clock=await h.getWorldClock(db,now),[directory,history,saved]=await Promise.all([
  h.onmyojiTargets(db,user.id,clock,{q,cursor}),
  S(db,'SELECT result_json FROM insei_onmyoji_requests WHERE actor_id=? ORDER BY created_at DESC,request_id DESC LIMIT 30',user.id).all(),
  save?null:h.getSyncRow(db,user.id)
 ]);
 const current=save||JSON.parse(saved?.save_json||'null'),resources=balances(current);
 if(!validBalances(resources))return{...base,available:false,reason:'資源を同期してから、陰陽師への命令を開いてください。'};
 return{...base,resources,capacity:Object.fromEntries(KEYS.map(key=>[key,CAP-resources[key]])),...directory,history:rows(history).map(row=>JSON.parse(row.result_json))};
}
async function findReceipt(db,userId,requestId,digest,h){
 const row=await S(db,'SELECT * FROM insei_onmyoji_requests WHERE actor_id=? AND request_id=?',userId,requestId).first();
 if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の陰陽師への命令に使用されています。');return row;
}
async function result(ctx,record,deviceId,idempotent){
 ctx.helpers.markOnmyojiCommitted?.();
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 const now=Date.now(),snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now),receipt=JSON.parse(record.result_json);
 return{...snapshot,onmyoji:await display({...ctx,user,now},{save:snapshot.save,guardResponse:false}),receipt,idempotent};
}
function targetDebit(db,targetId,amounts,text,now,args){
 const changes=KEYS.map(()=>`?,json_extract(p.save_json,?)-CAST(? AS INTEGER)`).join(',');
 const parameters=KEYS.flatMap(key=>['$.state.resources.'+key,'$.state.resources.'+key,amounts[key]]);
 const log=`(SELECT json_group_array(json(entry)) FROM (SELECT json_object('turn',COALESCE(json_extract(p.save_json,'$.state.turn'),0),'text',?,'kind','court') AS entry,-1 AS position UNION ALL SELECT value AS entry,key AS position FROM json_each(CASE WHEN json_type(p.save_json,'$.state.log')='array' THEN json_extract(p.save_json,'$.state.log') ELSE '[]' END) WHERE key<199 ORDER BY position))`;
 // Patch only the balances and receipt log: offline progression and independent
 // estate/branch ledgers are not normalized or advanced by another player.
 return S(db,`UPDATE player_saves AS p SET save_json=json_set(p.save_json,${changes},'$.state.log',json(${log}),'$.savedAt',?),revision=revision+1,updated_at=? WHERE p.user_id=? AND ${GATE}`,...parameters,text,new Date(now).toISOString(),now,targetId,...args);
}
async function seize(ctx){
 const {db,user,helpers:h}=ctx,body=readInput(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['insei-onmyoji-v1',user.id,body.successionId,body.targetPlayerId,body.targetCastleId,body.amounts,true]));
 const prior=await findReceipt(db,user.id,body.requestId,digest,h);if(prior)return result(ctx,prior,body.deviceId,true);
 const holder=await S(db,CURRENT_SQL,ctx.now,ctx.now).first();
 if(!holder||holder.user_id!==user.id||user.expulsion_pending)h.fail(403,'INSEI_ONMYOJI_HOLDER_REQUIRED',ACCESS);
 if(holder.succession_id!==body.successionId)h.fail(409,'INSEI_ONMYOJI_CHANGED',CHANGED);
 if(body.targetPlayerId===user.id)h.fail(400,'INVALID_INPUT','他の領主が所有する拠点を選んでください。');
 const saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now),clock=await h.getWorldClock(db,ctx.now),now=Date.now();
 const selected=await h.onmyojiTarget(db,user.id,clock,body.targetPlayerId,body.targetCastleId);
 if(!selected)h.fail(409,'INSEI_ONMYOJI_TARGET_CHANGED','対象の拠点を現在所有する領主が見つかりません。候補を選び直してください。');
 const targetSaved=await h.getSyncRow(db,body.targetPlayerId),targetSave=JSON.parse(targetSaved?.save_json||'null'),targetResources=balances(targetSave);
 if(!targetSave||targetSave.game!=='sengoku-tento'||targetSave.version!==2||targetSave.state?.version!==2||!validBalances(targetResources)||targetSaved.revision!==selected.saveRevision)h.fail(409,'INSEI_ONMYOJI_TARGET_CHANGED','対象拠点の資源が更新されました。もう一度確認してください。');
 const save=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock}),resources=balances(save);
 if(KEYS.some(key=>targetResources[key]<body.amounts[key]))h.fail(409,'INSEI_ONMYOJI_SHORTAGE','対象の領主が指定量の資源を所持していません。奪取量を減らしてください。資源は移動していません。');
 if(KEYS.some(key=>resources[key]+body.amounts[key]>CAP))h.fail(409,'INSEI_ONMYOJI_CAP','受取後の資源が所持上限（各1億）を超えます。奪取量を減らしてください。資源は移動していません。');
 const target=selected.target,amountText=summary(body.amounts),actorTitle=holderDto(holder).title;
 for(const key of KEYS)save.state.resources[key]+=body.amounts[key];
 save.state.log.unshift({turn:save.state.turn,text:`陰陽師に命じ、${target.playerName}の${target.castleName}から${amountText}を奪取しました。`,kind:'court'});save.state.log=save.state.log.slice(0,200);save.savedAt=new Date(now).toISOString();
 const normalized=h.normalizeGameSave(save,user,now,{clock}),nonce=crypto.randomUUID(),role=h.roleCommitGuard(user),args=[user.id,body.requestId,nonce];
 const receipt={contractVersion:1,id:body.requestId,kind:'onmyoji',name:holder.kind==='cloistered-emperor'?'陰陽奪財':'陰陽師の資源奪取',at:now,successionId:holder.succession_id,target,amounts:body.amounts};
 const targetLog=`${holder.name}${actorTitle}の陰陽師により、${target.castleName}から${amountText}を奪われました。`,mailId='m_onmyoji_'+crypto.randomUUID(),mailTitle=holder.kind==='cloistered-emperor'?'法皇の書状 — 陰陽奪財':target.castleName+'の陰陽師奪取報告',mailRequest='system:onmyoji:'+body.requestId,mailBody=(holder.kind==='cloistered-emperor'?'蔵に鍵をかけようとも、陰陽の道までは閉ざせぬ。そなたの財、御所への献上と心得よ。\n\n':'')+targetLog,mailHash=await h.hash(JSON.stringify([body.targetPlayerId,mailTitle,mailBody]));
 await db.batch([
  S(db,`INSERT INTO insei_onmyoji_requests(actor_id,request_id,succession_id,target_user_id,target_castle_id,request_hash,result_json,commit_token,created_at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
   AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND save_json=?)
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${role.sql}
   AND (${CURRENT_ID_SQL})=? AND ${selected.guard.sql}
   ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING request_id`,user.id,body.requestId,holder.succession_id,body.targetPlayerId,body.targetCastleId,digest,JSON.stringify(receipt),nonce,now,user.id,body.expectedRevision,body.deviceId,now,body.targetPlayerId,targetSaved.revision,targetSaved.save_json,h.worldClockId,clock.revision,...role.args,now,now,signature(holder),...selected.guard.args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(normalized),now,now+h.syncLease,user.id,...args),
  targetDebit(db,body.targetPlayerId,body.amounts,targetLog,now,args),
  S(db,`INSERT INTO mail_campaigns(id,sender_id,target_user_id,title,body,gift_json,request_id,payload_hash,created_at) SELECT ?,?,?,?,?,NULL,?,?,? WHERE ${GATE}`,mailId,user.id,body.targetPlayerId,mailTitle,mailBody,mailRequest,mailHash,now,...args),
  h.achievementStatement(db,user.id,inseiOnmyojiAchievement(receipt),now,GATE,args)
 ]);
 const accepted=await findReceipt(db,user.id,body.requestId,digest,h);
 if(!accepted){await h.requireAccountAccess(db,user);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'INSEI_ONMYOJI_CHANGED',CHANGED);}
 return result(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
export async function handleInseiOnmyoji(ctx){
 const {helpers:h}=ctx;await h.requireAccountAccess(ctx.db,ctx.user);
 if(ctx.method==='GET'){
  const params=ctx.url.searchParams,q=params.get('q')||'',cursor=params.get('cursor')||'';
  if([...params].some(([key])=>!['q','cursor'].includes(key))||params.getAll('q').length>1||params.getAll('cursor').length>1||q.length>80||cursor.length>200)h.fail(400,'INVALID_INPUT','対象拠点の検索条件を確認してください。');
  return{ok:true,onmyoji:await display(ctx,{q:q.trim(),cursor})};
 }
 if([...ctx.url.searchParams].length)h.fail(400,'INVALID_INPUT','陰陽師への命令のURLを確認してください。');
 if(ctx.method==='POST')return seize(ctx);
 h.fail(404,'NOT_FOUND','陰陽師への命令が見つかりません。');
}
