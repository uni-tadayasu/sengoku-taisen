// The current cloistered emperor or Muromachi holder's levy moves existing assets in one receipt-gated
// transaction. No daily allowance, reset, cooldown or per-player exemption.
import {GameEngine} from './game-runtime.js';
import {inseiTaxAchievement} from './sento-achievements.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),rows=result=>result?.results||[];
const KEYS=['gold','rice','wood','stone','magatama'];
const NAMES={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材',magatama:'勾玉'};
const CAP=GameEngine.ASSET_CAP;
const ACCESS='全国徴税を行えるのは、現在の法皇または室町殿の上皇本人だけです。';
const CHANGED='徴税の権限・対象・資産の状態が変わりました。最新の見積を確認してください。';
const CAP_MESSAGE='徴税額が受取人の資産上限（各1億）を超えます。税率を下げるか、徴税する資産を選び直してください。';
const HOLDER_WHERE=`r.source<>'secondary' AND r.retired_at<=? AND (r.ordained_at IS NULL OR r.ordained_at<=?)
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)`;
const CURRENT_SQL=`SELECT r.* FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1`;
const CURRENT_ID_SQL=`SELECT json_array(r.user_id,r.succession_id,r.kind) FROM court_retirement_holders r WHERE ${HOLDER_WHERE} ORDER BY (r.kind='cloistered-emperor') DESC,r.retired_at,r.user_id LIMIT 1`;
const SECONDARY_SQL=`SELECT so.user_id,u.name,so.term_id AS succession_id,so.revision AS authority_revision,'retired-emperor' AS kind,'secondary' AS source
 FROM secondary_operator_state so JOIN users u ON u.id=so.user_id
 WHERE so.id=1 AND so.user_id=? AND so.term_id IS NOT NULL AND so.appointed_at<=?
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=so.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=so.user_id AND e.pending=1)`;
const GATE='EXISTS(SELECT 1 FROM insei_tax_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const zero=()=>Object.fromEntries(KEYS.map(key=>[key,0]));
const path=key=>key==='magatama'?'$.state.magatama':'$.state.resources.'+key;
const valueSql=key=>`json_extract(p.save_json,'${path(key)}')`;
const VALID_ASSETS=KEYS.map(key=>`json_type(p.save_json,'${path(key)}')='integer' AND ${valueSql(key)} BETWEEN 0 AND ${CAP}`).join(' AND ');
// Never require online presence or a free writer lease: an offline lord and
// a current writer owe the same levy. Their next stale upload must conflict.
const TARGET_SQL=`SELECT p.user_id,p.revision,${KEYS.map(key=>`${valueSql(key)} AS ${key}`).join(',')}
 FROM player_saves p JOIN users u ON u.id=p.user_id
 WHERE p.user_id<>? AND p.save_json IS NOT NULL
 AND CASE WHEN json_valid(p.save_json) THEN json_extract(p.save_json,'$.game')='sengoku-tento'
  AND json_extract(p.save_json,'$.version')=2 AND json_extract(p.save_json,'$.state.version')=2 AND json_type(p.save_json,'$.state')='object'
  AND json_type(p.save_json,'$.state.resources')='object' AND ${VALID_ASSETS} ELSE 0 END
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=p.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=p.user_id AND e.pending=1)`;
const SNAPSHOT_SQL=`SELECT json_group_array(json_array(user_id,revision,${KEYS.join(',')})) FROM (${TARGET_SQL} ORDER BY p.user_id)`;
const holderDto=row=>row?{id:row.user_id,name:row.name,title:row.kind==='cloistered-emperor'?'法皇':'上皇',kind:row.kind,successionId:row.succession_id}:null;
const balances=save=>Object.fromEntries(KEYS.map(key=>[key,key==='magatama'?save.state.magatama:save.state.resources[key]]));
const selected=resource=>resource==='all'?KEYS:[resource];
const signature=row=>JSON.stringify([row.user_id,row.succession_id,row.kind]);

async function currentHolder(ctx){
 // Resolve the caller's current appointment separately. A simultaneous 法皇
 // keeps the original authority and cannot shadow (or be replaced by) 上皇.
 // The flag is server-derived; the appointment query and commit guard remain
 // authoritative. A role change after authentication fails the role guard.
 const secondary=ctx.user.is_secondary_operator?await S(ctx.db,SECONDARY_SQL,ctx.user.id,ctx.now).first():null;
 return secondary||await S(ctx.db,CURRENT_SQL,ctx.now,ctx.now).first();
}
const canCollect=(holder,user)=>holder?.user_id===user.id&&!user.expulsion_pending&&(holder.source==='secondary'||holder.kind==='cloistered-emperor');
function holderGuard(holder,now){
 if(holder?.source==='secondary')return{sql:'EXISTS(SELECT 1 FROM secondary_operator_state WHERE id=1 AND user_id=? AND term_id=? AND revision=? AND appointed_at<=?)',args:[holder.user_id,holder.succession_id,holder.authority_revision,now]};
 return{sql:`COALESCE((${CURRENT_ID_SQL}),'')=?`,args:[now,now,holder?signature(holder):'']};
}

function readSelection(raw,h){
 if(!Number.isSafeInteger(raw.ratePercent)||raw.ratePercent<1||raw.ratePercent>100||!['all',...KEYS].includes(raw.resource))h.fail(400,'INVALID_INPUT','税率は1〜100%の整数、資産は一覧から指定してください。');
 return{ratePercent:raw.ratePercent,resource:raw.resource};
}
function readInput(raw,h){
 const allowed=['contractVersion','ratePercent','resource','quoteToken','successionId','requestId','deviceId','expectedRevision','confirmed'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||raw.contractVersion!==1||raw.confirmed!==true||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0||typeof raw.quoteToken!=='string'||!/^[a-f0-9]{64}$/.test(raw.quoteToken))h.fail(400,'INVALID_INPUT','徴税の税率・見積・保存番号・確認内容を更新してください。');
 return{contractVersion:1,...readSelection(raw,h),quoteToken:raw.quoteToken,successionId:h.idField(raw.successionId,'退位の記録'),requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),expectedRevision:raw.expectedRevision};
}
async function readTargets(db,userId){return rows(await S(db,TARGET_SQL+' ORDER BY p.user_id',userId).all());}
function calculate(targets,selection,h){
 const totals=zero(),keys=selected(selection.resource);let chargedCount=0;
 for(const target of targets){let charged=false;for(const key of keys){const amount=Math.floor(target[key]*selection.ratePercent/100);totals[key]+=amount;charged||=amount>0;if(!Number.isSafeInteger(totals[key]))h.fail(503,'INSEI_TAX_CHANGED','徴税対象の資産を確認できませんでした。');}if(charged)chargedCount++;}
 return{targetCount:targets.length,chargedCount,totals};
}
async function quoteToken(ctx,holder,selection){
 // The explicit authorization is a percentage of each current saved balance.
 // Preview totals are estimates: ordinary autosaves must not invalidate the
 // form. Every execution still binds its fresh target snapshot atomically.
 return ctx.helpers.hash(JSON.stringify(['insei-tax-v1',ctx.user.id,holder.succession_id,selection.resource,selection.ratePercent]));
}
function responseGuard(ctx,holder){
 const guard=ctx.helpers.roleCommitGuard(ctx.user),authority=holderGuard(holder,ctx.now);
 guard.sql+=' AND '+authority.sql;
 guard.args.push(...authority.args);
 ctx.helpers.registerResponseGuard?.({...guard,code:'INSEI_TAX_CHANGED',message:CHANGED});
}
async function display(ctx,selection,{save=null}={}){
 const {db,user,helpers:h,now}=ctx,holder=await currentHolder(ctx),available=canCollect(holder,user);
 const base={version:1,available,canCollect:false,reason:ACCESS,holder:holderDto(holder),serverNow:now,...selection,targetCount:0,chargedCount:0,totals:zero(),resources:zero(),capacity:available?Object.fromEntries(KEYS.map(key=>[key,CAP])):zero(),quoteToken:null,history:[]};
 responseGuard(ctx,holder);if(!available)return base;
 const [targets,history,saved]=await Promise.all([readTargets(db,user.id),S(db,'SELECT result_json FROM insei_tax_requests WHERE actor_id=? ORDER BY created_at DESC,request_id DESC LIMIT 30',user.id).all(),save?null:h.getSyncRow(db,user.id)]);
 const currentSave=save||JSON.parse(saved?.save_json||'null');
 if(!currentSave?.state){base.reason='資産を同期してから、徴税の見積を確認してください。';return base;}
 const resources=balances(currentSave),capacity=Object.fromEntries(KEYS.map(key=>[key,Math.max(0,CAP-resources[key])])),totals=calculate(targets,selection,h);
 const over=KEYS.some(key=>totals.totals[key]>capacity[key]),reason=!totals.chargedCount?'現在の税率で徴収できる資産がありません。':over?CAP_MESSAGE:null;
 return{...base,...totals,resources,capacity,canCollect:!reason,reason,quoteToken:await quoteToken(ctx,holder,selection),history:rows(history).map(row=>JSON.parse(row.result_json))};
}
async function findReceipt(db,userId,requestId,digest,h){
 const row=await S(db,'SELECT * FROM insei_tax_requests WHERE actor_id=? AND request_id=?',userId,requestId).first();
 if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の徴税に使用されています。');return row;
}
async function result(ctx,record,deviceId,idempotent){
 // An accepted receipt must remain retryable even if final response guards
 // reject a later role change or snapshot. Never report a committed tax as a
 // definitive failure that would let the client discard its request ID.
 ctx.helpers.markInseiTaxCommitted?.();
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);await h.requireAccountAccess(db,user);
 const now=Date.now(),snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now),receipt=JSON.parse(record.result_json);
 return{...snapshot,tax:await display({...ctx,user,now},{ratePercent:receipt.ratePercent,resource:receipt.resource},{save:snapshot.save}),receipt,idempotent};
}
function debitStatement(db,body,now,args,holder){
 const keys=selected(body.resource),amount=key=>`CAST(${valueSql(key)}*${body.ratePercent}/100 AS INTEGER)`;
 const text=keys.map(key=>`'${NAMES[key]} '||${amount(key)}`).join("||'・'||");
 const title=holder.source==='secondary'?'上皇':'法皇';
 const log=`(SELECT json_group_array(json(entry)) FROM (SELECT json_object('turn',COALESCE(json_extract(p.save_json,'$.state.turn'),0),'text','${title}の全国徴税（${body.ratePercent}%）: '||${text}||'を納付しました。','kind','court') AS entry,-1 AS position UNION ALL SELECT value AS entry,key AS position FROM json_each(CASE WHEN json_type(p.save_json,'$.state.log')='array' THEN json_extract(p.save_json,'$.state.log') ELSE '[]' END) WHERE key<199 ORDER BY position))`;
 const patch=keys.map(key=>`'${path(key)}',${valueSql(key)}-${amount(key)}`).join(',');
 // Only asset balances, a private log and the save timestamp are patched.
 // World time, income remainders and companion progression ledgers stay put.
 return S(db,`UPDATE player_saves AS p SET save_json=json_set(p.save_json,${patch},'$.state.log',json(${log}),'$.savedAt',?),revision=revision+1,updated_at=?
 WHERE p.user_id IN (SELECT user_id FROM (${TARGET_SQL}) WHERE ${keys.map(key=>`CAST(${key}*${body.ratePercent}/100 AS INTEGER)`).join('+')}>0) AND ${GATE}`,new Date(now).toISOString(),now,args[0],...args);
}
async function collect(ctx){
 const {db,user,helpers:h}=ctx,body=readInput(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['insei-tax-v1',user.id,body.successionId,body.resource,body.ratePercent,body.quoteToken,true]));
 const prior=await findReceipt(db,user.id,body.requestId,digest,h);if(prior)return result(ctx,prior,body.deviceId,true);
 const holder=await currentHolder(ctx);
 if(!canCollect(holder,user))h.fail(403,'INSEI_TAX_HOLDER_REQUIRED',ACCESS);
 if(holder.succession_id!==body.successionId)h.fail(409,'INSEI_TAX_CHANGED',CHANGED);
 const saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now),clock=await h.getWorldClock(db,ctx.now),now=Date.now();
 const save=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock}),resources=balances(save),targets=await readTargets(db,user.id),total=calculate(targets,body,h);
 if(body.quoteToken!==await quoteToken(ctx,holder,body))h.fail(409,'INSEI_TAX_QUOTE_CHANGED','徴税の税率・資産・徴税者の在位が変わりました。条件を確認してください。');
 if(!total.chargedCount)h.fail(409,'INSEI_TAX_EMPTY','現在の税率で徴収できる資産がありません。');
 if(KEYS.some(key=>resources[key]+total.totals[key]>CAP))h.fail(409,'INSEI_TAX_CAP',CAP_MESSAGE);
 for(const key of KEYS){if(key==='magatama')save.state.magatama+=total.totals[key];else save.state.resources[key]+=total.totals[key];}
 save.state.log.unshift({turn:save.state.turn,text:`全国徴税（${body.ratePercent}%）を実施し、${total.chargedCount}人から${selected(body.resource).map(key=>NAMES[key]+' '+total.totals[key]).join('・')}を徴収しました。`,kind:'court'});save.state.log=save.state.log.slice(0,200);save.savedAt=new Date(now).toISOString();
 const normalized=h.normalizeGameSave(save,user,now,{clock}),nonce=crypto.randomUUID(),role=h.roleCommitGuard(user),authority=holderGuard(holder,now),args=[user.id,body.requestId,nonce];
 const receipt={contractVersion:1,id:body.requestId,kind:'tax',name:'全国徴税',ratePercent:body.ratePercent,resource:body.resource,...total,at:now,successionId:holder.succession_id};
 const targetSnapshot=JSON.stringify(targets.map(target=>[target.user_id,target.revision,...KEYS.map(key=>target[key])]));
 await db.batch([
  S(db,`INSERT INTO insei_tax_requests(actor_id,request_id,succession_id,request_hash,result_json,commit_token,created_at)
   SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
   AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${role.sql}
   AND ${authority.sql} AND (${SNAPSHOT_SQL})=?
   ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING request_id`,user.id,body.requestId,holder.succession_id,digest,JSON.stringify(receipt),nonce,now,user.id,body.expectedRevision,body.deviceId,now,h.worldClockId,clock.revision,...role.args,...authority.args,user.id,targetSnapshot),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(normalized),now,now+h.syncLease,user.id,...args),
  debitStatement(db,body,now,args,holder),
  h.achievementStatement(db,user.id,inseiTaxAchievement(receipt,{muromachi:holder.source==='secondary'}),now,GATE,args)
 ]);
 const accepted=await findReceipt(db,user.id,body.requestId,digest,h);
 if(!accepted){await h.requireAccountAccess(db,user);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'INSEI_TAX_CHANGED',CHANGED);}
 return result(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
export async function handleInseiTax(ctx){
 const {helpers:h}=ctx;await h.requireAccountAccess(ctx.db,ctx.user);
 if(ctx.method==='GET'){
  const params=ctx.url.searchParams,rate=params.get('ratePercent')??'10',resource=params.get('resource')??'all';
  if([...params].some(([key])=>!['ratePercent','resource'].includes(key))||params.getAll('ratePercent').length>1||params.getAll('resource').length>1||!/^\d{1,3}$/.test(rate))h.fail(400,'INVALID_INPUT','徴税の税率と資産を確認してください。');
  return{ok:true,tax:await display(ctx,readSelection({ratePercent:Number(rate),resource},h))};
 }
 if([...ctx.url.searchParams].length)h.fail(400,'INVALID_INPUT','徴税のURLを確認してください。');
 if(ctx.method==='POST')return collect(ctx);
 h.fail(404,'NOT_FOUND','全国徴税の操作が見つかりません。');
}
