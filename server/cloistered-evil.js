// Reigning 法皇 powers. The ledger gates every effect and every private letter,
// including real-time tax deadlines processed after an offline recipient returns.
import {GameEngine} from './game-runtime.js';
import {prepareMuramasaTroopLoss} from './muramasa-troops.js';
import {branchStateGuard,applyBranchProgress,branchProgressStatements} from './branches.js';
import {prepareResidencySuccession} from './residency.js';
import {recordCastleRelease} from './region-inheritance.js';
import {externalTroopSnapshotStatements} from './maintenance.js';
import {withCourtEstateGuard} from './court-estate-guard.js';
import {allSql} from './sql-conditions.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=value=>value?.results||[];
const KEYS=['gold','rice','wood','stone'],NAMES={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'};
const DURATION=600000,CAP=GameEngine.ASSET_CAP;
const TITLES={curse:'枯国の呪詛',halve:'軍勢半滅',tax:'仏罰徴税',pay:'仏罰徴税の納付'};
const LINES={curse:'生むほどに失うがよい。そなたの実りは、今日より災いとなる。',halve:'半ばは残してやろう。それを我が慈悲と心得よ。',tax:'年貢を納めよ。さもなくば、城一つを失うこととなろう。どの城かは、仏のみぞ知る。',fallen:'年貢を惜しみ、城を失うか。それもまた、そなたの選んだ因果よ。'};
const PROTECTED=new Set(['edo','kyoto_gosho','kagoshima','sento_gosho','muromachi_dono']);
const CASTLES=globalThis.SENGOKU_DATA.castles,BY_ID=new Map(CASTLES.map(c=>[c.id,c]));
const GATE='EXISTS(SELECT 1 FROM cloistered_evil_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const TAX_GATE='EXISTS(SELECT 1 FROM cloistered_taxes WHERE id=? AND commit_token=? AND status=?)';
const ACCESS='この悪行を命じられるのは、現在の仙洞御所の法皇本人だけです。';
const CHANGED='在位・対象・保存の内容が変わりました。最新の状態を確認してください。';
const HOLDER=`SELECT r.* FROM court_retirement_holders r WHERE r.kind='cloistered-emperor' AND r.source<>'secondary' AND r.retired_at<=? AND r.ordained_at<=? AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1) ORDER BY r.retired_at,r.user_id LIMIT 1`;
const amountText=values=>KEYS.filter(k=>values[k]>0).map(k=>NAMES[k]+' '+values[k].toLocaleString('ja-JP')).join('・')||'なし';
const holderDto=h=>h?{id:h.user_id,name:h.name,title:'法皇',kind:'cloistered-emperor',successionId:h.succession_id}:null;
const valid=save=>save?.game==='sengoku-tento'&&save.version===2&&save.state?.version===2&&typeof save.state.walking?.campaignId==='string'&&save.state.walking.campaignId.length>0&&save.state.castles&&typeof save.state.castles==='object'&&!Array.isArray(save.state.castles)&&KEYS.every(k=>Number.isSafeInteger(save.state.resources?.[k])&&save.state.resources[k]>=0&&save.state.resources[k]<=CAP);
const parsed=row=>{try{return JSON.parse(row?.save_json||'null');}catch{return null;}};
const holderGuard=(h,now)=>({sql:`(${HOLDER.replace('SELECT r.*','SELECT json_array(r.user_id,r.succession_id)')})=?`,args:[now,now,JSON.stringify([h.user_id,h.succession_id])]});
// Keep ordinary guards flat: an unnecessary scalar packing scope can push the
// expanded retirement view over D1's expression-depth limit. Large external
// inventories still use one JSON binding, leaving room for receipt columns.
const packed=guards=>{const guard={sql:allSql(guards.map(g=>g.sql)),args:guards.flatMap(g=>g.args)};return guard.args.length<=90?guard:withCourtEstateGuard({sql:'1=1',args:[]},{guard});};
const taxDto=row=>({id:row.id,actorId:row.actor_id,actorName:row.actor_name,targetId:row.target_id,targetName:row.target_name,amounts:JSON.parse(row.amounts_json),createdAt:Number(row.created_at),dueAt:Number(row.due_at),status:row.status,castleId:row.castle_id||null,castleName:row.castle_name||null});

function input(raw,h){
 const allowed=['action','targetPlayerId','taxId','successionId','requestId','deviceId','expectedRevision','confirmed'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!allowed.includes(k))||!['curse','halve','tax','pay'].includes(raw.action)||raw.confirmed!==true||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)h.fail(400,'INVALID_INPUT','対象と悪行の内容を確認してください。');
 const body={action:raw.action,requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末'),expectedRevision:raw.expectedRevision};
 if(raw.action==='pay'){
  if(raw.targetPlayerId!==undefined||raw.successionId!==undefined)h.fail(400,'INVALID_INPUT','納税する書状を選んでください。');
  body.taxId=h.idField(raw.taxId,'徴税番号');
 }else{
  if(raw.taxId!==undefined)h.fail(400,'INVALID_INPUT','対象の領主を選んでください。');
  body.targetPlayerId=h.idField(raw.targetPlayerId,'対象領主');body.successionId=h.idField(raw.successionId,'法皇の在位');
 }
 return body;
}
async function previous(ctx,body,digest){
 const row=await S(ctx.db,'SELECT * FROM cloistered_evil_requests WHERE actor_id=? AND request_id=?',ctx.user.id,body.requestId).first();
 if(row&&row.request_hash!==digest)ctx.helpers.fail(409,'REQUEST_ID_REUSED','この操作番号は別の命令に使われています。');
 return row;
}
function appendLog(save,text,now){save.savedAt=new Date(now).toISOString();save.state.log=[{turn:save.state.turn,text,kind:'court'},...(save.state.log||[])].slice(0,200);}
function patchLog(db,userId,text,now,gate,args){
 const log=`(SELECT json_group_array(json(entry)) FROM (SELECT json_object('turn',COALESCE(json_extract(p.save_json,'$.state.turn'),0),'text',?,'kind','court') AS entry,-1 AS position UNION ALL SELECT value AS entry,key AS position FROM json_each(CASE WHEN json_type(p.save_json,'$.state.log')='array' THEN json_extract(p.save_json,'$.state.log') ELSE '[]' END) WHERE key<199 ORDER BY position))`;
 return S(db,`UPDATE player_saves AS p SET save_json=json_set(p.save_json,'$.state.log',json(${log}),'$.savedAt',?),revision=revision+1,updated_at=? WHERE user_id=? AND ${gate}`,text,new Date(now).toISOString(),now,userId,...args);
}
async function mail(db,h,actorId,targetId,title,body,requestId,now,gate,args){
 return S(db,`INSERT INTO mail_campaigns(id,sender_id,target_user_id,title,body,gift_json,request_id,payload_hash,created_at) SELECT ?,?,?,?,?,NULL,?,?,? WHERE ${gate} ON CONFLICT(sender_id,request_id) DO NOTHING`,'m_evil_'+crypto.randomUUID(),actorId,targetId,title,body,requestId,await h.hash(JSON.stringify([targetId,title,body])),now,...args);
}
async function display(ctx){
 const {db,user,helpers:h,now}=ctx,holder=await S(db,HOLDER,now,now).first(),available=holder?.user_id===user.id&&!user.expulsion_pending;
 const query=(ctx.url?.searchParams.get('q')||'').trim(),cursor=ctx.url?.searchParams.get('cursor')||'';
 if(query.length>80)h.fail(400,'INVALID_INPUT','領主名は80文字以内で検索してください。');if(cursor)h.idField(cursor,'一覧の続き');
 const [directory,incoming,outgoing,history]=await Promise.all([
  available?S(db,`SELECT u.id,u.name FROM users u JOIN player_saves p ON p.user_id=u.id WHERE u.id<>? AND u.id>? AND instr(u.name,?)>0 AND p.save_json IS NOT NULL AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1) ORDER BY u.id LIMIT 51`,user.id,cursor,query).all():null,
  S(db,"SELECT * FROM cloistered_taxes WHERE target_id=? ORDER BY (status='pending') DESC,created_at DESC LIMIT 50",user.id).all(),
  available?S(db,"SELECT * FROM cloistered_taxes WHERE actor_id=? ORDER BY (status='pending') DESC,created_at DESC LIMIT 100",user.id).all():null,
  available?S(db,'SELECT result_json FROM cloistered_evil_requests WHERE actor_id=? ORDER BY created_at DESC,request_id DESC LIMIT 30',user.id).all():null
 ]);
 const targets=R(directory);
 return{version:1,available,reason:available?null:ACCESS,holder:holderDto(holder),serverNow:now,rules:{curseDurationMs:DURATION,taxDurationMs:DURATION,taxPercent:10},targets:targets.slice(0,50),nextCursor:targets.length>50?targets[49].id:null,history:R(history).map(row=>JSON.parse(row.result_json)),incomingTaxes:R(incoming).map(taxDto),outgoingTaxes:R(outgoing).map(taxDto)};
}
async function response(ctx,row,deviceId,idempotent){
 ctx.helpers.markEvilCommitted?.();
 const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id),now=Date.now();await h.requireAccountAccess(db,user);
 const snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now);
 return{...snapshot,evil:await display({...ctx,user,now}),receipt:JSON.parse(row.result_json),idempotent};
}

async function command(ctx,body,digest){
 const {db,user,helpers:h}=ctx,holder=await S(db,HOLDER,ctx.now,ctx.now).first();
 if(holder?.user_id!==user.id||user.expulsion_pending)h.fail(403,'CLOISTERED_REQUIRED',ACCESS);
 if(holder.succession_id!==body.successionId)h.fail(409,'CLOISTERED_CHANGED',CHANGED);
 if(body.targetPlayerId===user.id)h.fail(400,'INVALID_TARGET','自分以外の領主を選んでください。');
 let ownRow;try{ownRow=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now);}catch(e){const prior=await previous(ctx,body,digest);if(prior)return response(ctx,prior,body.deviceId,true);throw e;}
 const [target,targetRow,clock]=await Promise.all([h.getUser(db,body.targetPlayerId),h.getSyncRow(db,body.targetPlayerId),h.getWorldClock(db,ctx.now)]),raw=parsed(targetRow),now=Date.now();
 if(!target||target.ban_active||target.expulsion_pending||!valid(raw))h.fail(404,'PLAYER_NOT_FOUND','対象の領主の保存済み拠点を確認できません。');
 const own=h.normalizeGameSave(ownRow.save_json,user,now,{reading:true,clock}),nonce=crypto.randomUUID(),args=[user.id,body.requestId,nonce];
 const receipt={id:body.requestId,action:body.action,name:TITLES[body.action],at:now,target:{id:target.id,name:target.name}};
 const guards=[holderGuard(holder,now),h.accountCommitGuard(user),h.roleCommitGuard(target),{sql:'EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)',args:[user.id,body.expectedRevision,body.deviceId,now]},{sql:'EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND save_json=?)',args:[target.id,targetRow.revision,targetRow.save_json]},{sql:'EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)',args:[h.worldClockId,clock.revision]}];
 const effects=[];let detail;
 if(body.action==='curse'){
  receipt.startElapsedMs=clock.elapsedMs;receipt.endElapsedMs=clock.elapsedMs+DURATION;
  effects.push(S(db,`INSERT INTO cloistered_curses(id,actor_id,target_id,succession_id,started_at,expires_at,start_elapsed_ms,end_elapsed_ms) SELECT ?,?,?,?,?,?,?,? WHERE ${GATE}`,nonce,user.id,target.id,holder.succession_id,now,now+DURATION,receipt.startElapsedMs,receipt.endElapsedMs,...args));
  detail='共通時計で10分間、金銭・兵糧・木材・石材の生産分が同量のマイナスになります。維持費は通常どおり発生し、備蓄は0未満にはなりません。';
  effects.push(patchLog(db,target.id,holder.name+'法皇の枯国の呪詛を受けました。'+detail,now,GATE,args));
 }else if(body.action==='halve'){
  const save=h.normalizeGameSave(targetRow.save_json,target,now,{reading:true,clock}),loss=await prepareMuramasaTroopLoss({db,user:target,save,clock,now,helpers:h,divisor:2,curseName:TITLES.halve});
  if(loss.removed<1)h.fail(409,'CLOISTERED_NO_TROOPS','対象の総兵士数が2人未満です。');
  Object.assign(receipt,{troopsBefore:loss.before,troopsAfter:loss.after,removedTroops:loss.removed});guards.push(loss.guard);
  detail='総兵士数 '+loss.before.toLocaleString('ja-JP')+' → '+loss.after.toLocaleString('ja-JP')+'（'+loss.removed.toLocaleString('ja-JP')+'人減少）。';
  appendLog(save,holder.name+'法皇の軍勢半滅。'+detail,now);
  effects.push(S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(save),now,target.id,...args),...loss.statements(GATE,args));
 }else{
  const amounts=Object.fromEntries(KEYS.map(k=>[k,Math.floor(raw.state.resources[k]/10)]));
  if(!KEYS.some(k=>amounts[k]>0))h.fail(409,'CLOISTERED_TAX_EMPTY','現在の備蓄では納税額が0です。');
  if(await S(db,"SELECT 1 AS found FROM cloistered_taxes WHERE target_id=? AND status='pending'",target.id).first())h.fail(409,'CLOISTERED_TAX_PENDING','この領主には納期限前の徴税があります。');
  guards.push({sql:"NOT EXISTS(SELECT 1 FROM cloistered_taxes WHERE target_id=? AND status='pending')",args:[target.id]});
  const tax={id:'ct_'+crypto.randomUUID(),actorId:user.id,actorName:holder.name,targetId:target.id,targetName:target.name,amounts,createdAt:now,dueAt:now+DURATION,status:'pending',castleId:null,castleName:null};receipt.tax=tax;
  effects.push(S(db,`INSERT INTO cloistered_taxes(id,actor_id,actor_name,target_id,target_name,succession_id,campaign_id,amounts_json,created_at,due_at,status) SELECT ?,?,?,?,?,?,?,?,?,?,'pending' WHERE ${GATE}`,tax.id,user.id,holder.name,target.id,target.name,holder.succession_id,raw.state.walking.campaignId,JSON.stringify(amounts),now,tax.dueAt,...args));
  detail='布教に伴う納税額：'+amountText(amounts)+'。納期限：'+new Date(tax.dueAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false})+'（日本時間・現実10分後）。書状の「布教・徴税」から納付してください。未納なら、占領不可拠点を除いた所有領土がランダムに1つ落城します。';
  effects.push(patchLog(db,target.id,holder.name+'法皇より仏罰徴税の書状が届きました。'+amountText(amounts),now,GATE,args));
 }
 appendLog(own,receipt.target.name+'へ'+receipt.name+'を発動しました。',now);
 const guard=packed(guards),letter=await mail(db,h,user.id,target.id,'法皇の書状 — '+receipt.name,LINES[body.action]+'\n\n'+detail,'system:evil:'+body.requestId,now,GATE,args);
 const result=await db.batch([
  S(db,`INSERT INTO cloistered_evil_requests(actor_id,request_id,action,target_id,request_hash,result_json,commit_token,created_at) SELECT ?,?,?,?,?,?,?,? WHERE ${guard.sql} ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,body.action,target.id,digest,JSON.stringify(receipt),nonce,now,...guard.args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(own),now,now+h.syncLease,user.id,...args),...effects,letter
 ]);
 const accepted=R(result[0])[0]||await previous(ctx,body,digest);
 if(!accepted)h.fail(409,'CLOISTERED_CHANGED',CHANGED);
 return response(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}

async function pay(ctx,body,digest){
 const {db,user,helpers:h}=ctx,tax=await S(db,'SELECT * FROM cloistered_taxes WHERE id=? AND target_id=?',body.taxId,user.id).first();
 if(!tax)h.fail(404,'CLOISTERED_TAX_NOT_FOUND','納税する書状が見つかりません。');
 if(tax.status!=='pending'||tax.due_at<=ctx.now){const prior=await previous(ctx,body,digest);if(prior)return response(ctx,prior,body.deviceId,true);h.fail(409,'CLOISTERED_TAX_CLOSED','この徴税の受付は終了しています。書状を更新してください。');}
 let saved;try{saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,ctx.now);}catch(error){const prior=await previous(ctx,body,digest);if(prior)return response(ctx,prior,body.deviceId,true);throw error;}
 const[clock,actor,actorRow,holder]=await Promise.all([h.getWorldClock(db,ctx.now),h.getUser(db,tax.actor_id),h.getSyncRow(db,tax.actor_id),S(db,HOLDER,ctx.now,ctx.now).first()]),raw=parsed(actorRow),now=Date.now();
 if(holder?.user_id!==tax.actor_id||holder.succession_id!==tax.succession_id||!actor||!valid(raw))h.fail(409,'CLOISTERED_TAX_CLOSED','徴税した法皇の在位が変わりました。書状を更新してください。');
 const own=h.normalizeGameSave(saved.save_json,user,now,{reading:true,clock}),amounts=JSON.parse(tax.amounts_json),paidAmounts=Object.fromEntries(KEYS.map(k=>[k,Math.min(amounts[k],CAP-raw.state.resources[k])])),exemptAmounts=Object.fromEntries(KEYS.map(k=>[k,amounts[k]-paidAmounts[k]]));
 if(KEYS.some(k=>own.state.resources[k]<paidAmounts[k]))h.fail(409,'INSUFFICIENT_ASSETS','納税に必要な資源が足りません。');
 for(const k of KEYS){own.state.resources[k]-=paidAmounts[k];raw.state.resources[k]+=paidAmounts[k];}
 const detail='納付：'+amountText(paidAmounts)+(KEYS.some(k=>exemptAmounts[k]>0)?'。法皇の受取上限による免除：'+amountText(exemptAmounts):'')+'。この徴税による落城はありません。';
 appendLog(own,tax.actor_name+'法皇の仏罰徴税を納付しました。'+detail,now);appendLog(raw,user.name+'から仏罰徴税の納付を受けました。'+amountText(paidAmounts),now);
 const nonce=crypto.randomUUID(),args=[user.id,body.requestId,nonce],receipt={id:body.requestId,action:'pay',name:TITLES.pay,at:now,target:{id:tax.actor_id,name:tax.actor_name},taxId:tax.id,amounts,paidAmounts,exemptAmounts};
 const guard=packed([holderGuard(holder,now),h.accountCommitGuard(user),h.accountCommitGuard(actor),{sql:"EXISTS(SELECT 1 FROM cloistered_taxes WHERE id=? AND target_id=? AND status='pending' AND due_at>?)",args:[tax.id,user.id,now]},{sql:'EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)',args:[user.id,body.expectedRevision,body.deviceId,now]},{sql:'EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND save_json=?)',args:[actor.id,actorRow.revision,actorRow.save_json]},{sql:'EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)',args:[h.worldClockId,clock.revision]}]);
 const result=await db.batch([
  S(db,`INSERT INTO cloistered_evil_requests(actor_id,request_id,action,target_id,request_hash,result_json,commit_token,created_at) SELECT ?,?,'pay',?,?,?,?,? WHERE ${guard.sql} ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING *`,user.id,body.requestId,actor.id,digest,JSON.stringify(receipt),nonce,now,...guard.args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(own),now,now+h.syncLease,user.id,...args),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(raw),now,actor.id,...args),
  S(db,`UPDATE cloistered_taxes SET status='paid',settled_at=?,result_json=?,commit_token=? WHERE id=? AND ${GATE}`,now,JSON.stringify(receipt),nonce,tax.id,...args),
  await mail(db,h,actor.id,user.id,'法皇の書状 — 仏罰徴税の納付受領','供物は受け取った。このたびの咎は赦してつかわす。\n\n'+detail,'system:evil:paid:'+tax.id,now,GATE,args)
 ]);
 const accepted=R(result[0])[0]||await previous(ctx,body,digest);if(!accepted)h.fail(409,'CLOISTERED_TAX_CHANGED','納税状況または保存が変わりました。最新の書状を確認してください。');
 return response(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}

export async function settleCloisteredTaxes(ctx,{userId=null,limit=4}={}){
 const {db,helpers:h,now}=ctx;
 const due=R(await S(db,"SELECT * FROM cloistered_taxes WHERE status='pending' AND due_at<=?"+(userId?' AND (target_id=? OR actor_id=?)':'')+' ORDER BY due_at,id LIMIT ?',now,...(userId?[userId,userId]:[]),limit).all());
 for(const tax of due){
  const [target,row,holder,clock]=await Promise.all([h.getUser(db,tax.target_id),h.getSyncRow(db,tax.target_id),S(db,HOLDER,now,now).first(),h.getWorldClock(db,now)]);
  const raw=parsed(row),nonce=crypto.randomUUID();
  let reason=holder?.user_id!==tax.actor_id||holder.succession_id!==tax.succession_id?'法皇の在位が変わったため、この徴税は取り消されました。':!target||target.ban_active||target.expulsion_pending||!valid(raw)?'対象の拠点を確認できないため、この徴税は取り消されました。':raw.state.walking.campaignId!==tax.campaign_id?'新たな物語へ移ったため、以前の徴税は取り消されました。':null;
  let save,branches,castleId=null,capture=null,succession={guard:{sql:'1=1',args:[]},statements:()=>[]};
  if(!reason){
   save=h.normalizeGameSave(row.save_json,target,now,{reading:true,clock});branches=await branchStateGuard(db,target.id,save.state.walking.campaignId);applyBranchProgress(save,branches.state,clock,{isAdmin:!!target.is_admin,isStaff:!!target.is_staff,isDeputy:!!target.is_deputy,isSento:!!target.is_sento,isCloisteredEmperor:!!target.is_cloistered_emperor,isSecondaryOperator:!!target.is_secondary_operator});
   const candidates=CASTLES.filter(c=>!PROTECTED.has(c.id)&&!(target.is_court_protected&&c.id===save.state.home)&&save.state.castles[c.id]?.owner===save.state.clan);
   if(!candidates.length)reason='落城対象となる領土がないため、この徴税は取り消されました。';
   else{
    castleId=candidates[crypto.getRandomValues(new Uint32Array(1))[0]%candidates.length].id;
    const home=save.state.home,oldCastle=structuredClone(save.state.castles[castleId]),fallbackHomeId=h.fieldLoseCastle(save.state,castleId,null,{nobleCapture:true});
    recordCastleRelease(save.state,castleId);save.state.castles[castleId].troops=0;
    capture={castleId,castle:oldCastle,fallbackHomeId,nobleCapture:true};
    if(home===castleId)succession=await prepareResidencySuccession(db,{userId:target.id,castleId,battleId:'evil-tax:'+tax.id,kind:'field',vacateIfEmpty:true,now});
    appendLog(save,tax.actor_name+'法皇への納税が未納となり、'+BY_ID.get(castleId).name+'が仏罰徴税で落城しました。',now);
   }
  }
  const status=reason?'cancelled':'fallen',args=[tax.id,nonce,status],guards=[{sql:"EXISTS(SELECT 1 FROM cloistered_taxes WHERE id=? AND status='pending' AND due_at<=?)",args:[tax.id,now]}];
  if(row)guards.push({sql:'EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND save_json=?)',args:[tax.target_id,row.revision,row.save_json]});
  if(!reason)guards.push(holderGuard(holder,now),h.roleCommitGuard(target),branches.guard,succession.guard,{sql:'EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)',args:[h.worldClockId,clock.revision]});
  const guard=packed(guards),title='法皇の書状 — '+(reason?'仏罰徴税の終了':'仏罰徴税による落城'),text=reason||LINES.fallen+'\n\n納期限までに納付がなかったため、'+BY_ID.get(castleId).name+'が落城しました。対象領土は1つだけです。',result={taxId:tax.id,status,castleId,castleName:castleId?BY_ID.get(castleId).name:null,at:now,reason};
  const statements=[S(db,`UPDATE cloistered_taxes SET status=?,settled_at=?,castle_id=?,castle_name=?,result_json=?,commit_token=? WHERE id=? AND ${guard.sql} RETURNING id`,status,now,castleId,result.castleName,JSON.stringify(result),nonce,tax.id,...guard.args)];
  if(!reason){
   const next=h.normalizeGameSave(save,target,now,{clock});
   statements.push(S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,cycle_home=? WHERE user_id=? AND ${TAX_GATE}`,JSON.stringify(next),now,next.state.cycle?.home||next.state.home,target.id,...args),...branchProgressStatements(db,target.id,next,now,TAX_GATE,args),...succession.statements(TAX_GATE,args));
   const personal=await h.staffPersonalProgressStatement(db,target,next,now,TAX_GATE,args,null,capture,{exactHomeTroops:true,committedCastleId:castleId});if(personal)statements.push(personal);
   const deputy=await h.deputyCaptureStatement(db,target,next,capture,now,TAX_GATE,args);if(deputy)statements.push(deputy);
   statements.push(...externalTroopSnapshotStatements(db,[target.id],clock,TAX_GATE,args));
  }
  statements.push(await mail(db,h,tax.actor_id,tax.target_id,title,text,'system:evil:due:'+tax.id,now,TAX_GATE,args));
  await db.batch(statements);
 }
}

export async function handleCloisteredEvil(ctx){
 const {helpers:h}=ctx;await h.requireAccountAccess(ctx.db,ctx.user);
 await settleCloisteredTaxes(ctx,{userId:ctx.user.id,limit:20});
 if(ctx.method==='GET')return{ok:true,evil:await display(ctx)};
 if(ctx.method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED','対応していない操作です。');
 const body=input(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify(['cloistered-evil-v1',ctx.user.id,body.action,body.targetPlayerId||null,body.successionId||null,body.taxId||null]));
 const prior=await previous(ctx,body,digest);if(prior)return response(ctx,prior,body.deviceId,true);
 return body.action==='pay'?pay(ctx,body,digest):command(ctx,body,digest);
}

export async function attachCloisteredEffects(db,user,save,clock,context,h,now=Date.now()){
 if(!save?.state?.walking?.campaignId)return context;
 const anchor=Math.max(0,Math.floor(save.state.worldClock?.elapsedMs||0)),elapsed=Math.floor(clock.elapsedMs),selection='FROM cloistered_curses WHERE target_id=? AND start_elapsed_ms<=? AND end_elapsed_ms>? ORDER BY start_elapsed_ms,started_at,id LIMIT 10002',args=[user.id,elapsed,anchor],records=R(await S(db,'SELECT * '+selection,...args).all()),fingerprint=JSON.stringify(records.map(e=>[e.id,e.end_elapsed_ms]));
 const guard={sql:"COALESCE((SELECT json_group_array(json_array(id,end_elapsed_ms)) FROM (SELECT * "+selection+")),'[]')=?",args:[...args,fingerprint]},combined={sql:allSql([context.guard.sql,guard.sql]),args:[...context.guard.args,...guard.args]};
 if(!records.length)return{...context,guard:combined};
 const truncated=records.length>10001,through=truncated?Number(records[10001].start_elapsed_ms):elapsed,intervals=records.slice(0,10001).map(e=>({id:e.id,startedAt:new Date(e.started_at).toISOString(),expiresAt:new Date(e.expires_at).toISOString(),startElapsedMs:Number(e.start_elapsed_ms),endElapsedMs:Number(e.end_elapsed_ms),multiplier:-1}));
 const old=context.projection,projection=old?structuredClone(old):{version:1,campaignId:save.state.walking.campaignId,revision:0,proof:'',asOfElapsedMs:elapsed,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]}};
 projection.asOfElapsedMs=Math.min(projection.asOfElapsedMs,through);
 const clip=windows=>windows.filter(w=>w.fromElapsedMs<=projection.asOfElapsedMs).map(w=>({...w,toElapsedMs:w.toElapsedMs===null||w.toElapsedMs>projection.asOfElapsedMs?null:w.toElapsedMs}));
 projection.accessWindows=clip(projection.accessWindows);if(projection.enhancementWindows)projection.enhancementWindows=clip(projection.enhancementWindows);projection.base.createdElapsedMs=Math.min(projection.base.createdElapsedMs,projection.asOfElapsedMs);
 if(projection.worldRules)projection.worldRules.points=projection.worldRules.points.filter(p=>p.effectiveElapsedMs<=projection.asOfElapsedMs);
 if(truncated)projection.hasMore=true;
 projection.cloisteredEffects={version:1,asOfElapsedMs:through,serverNow:new Date(now).toISOString(),intervals};
 projection.proof=await h.hash(JSON.stringify(['cloistered-economy-v1',user.id,old?.proof||'',intervals]));
 return{...context,projection,guard:combined};
}
