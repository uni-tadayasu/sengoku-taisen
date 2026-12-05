import {isNabeshima} from './nabeshima.js';
// Full recovery is a server command: an uploaded HP value alone is never proof
// of payment. The receipt, rice debit and restored HP commit together.
import './game-runtime.js';

const statement=(db,sql,...args)=>db.prepare(sql).bind(...args);
const kind='hero_full_heal';
const gate='EXISTS(SELECT 1 FROM reward_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';

function input(raw,h){
  const allowed=['requestId','deviceId','expectedRevision'];
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)
    h.fail(400,'INVALID_INPUT','操作端末と最新の保存番号を指定してください。');
  return{requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),expectedRevision:raw.expectedRevision};
}

async function priorReceipt(ctx,requestId,digest){
  const row=await statement(ctx.db,'SELECT kind,request_hash,result_json,commit_token FROM reward_requests WHERE actor_id=? AND request_id=?',ctx.user.id,requestId).first();
  if(row&&(row.kind!==kind||row.request_hash!==digest))ctx.helpers.fail(409,'REQUEST_ID_REUSED','この操作番号は別の命令に使用されています。');
  return row;
}

async function response(ctx,receipt,deviceId,idempotent){
  const {db,helpers:h}=ctx,user=await h.getUser(db,ctx.user.id);
  await h.requireAccountAccess(db,user);
  const snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,Date.now());
  return{...snapshot,healing:{...JSON.parse(receipt.result_json),idempotent}};
}

export async function handleHeroHealing(ctx){
  const {db,user,method,helpers:h}=ctx;
  if(method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED','対応していない操作です。');
  const body=input(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify([kind]));
  const prior=await priorReceipt(ctx,body.requestId,digest);
  if(prior)return response(ctx,prior,body.deviceId,true);
  if(user.expulsion_pending)h.fail(409,'BASE_EXPELLED','本拠を整えてから体力を回復できます。');
  const [row,clock]=await Promise.all([h.getSyncRow(db,user.id),h.getWorldClock(db,ctx.now)]);
  if(row&&Number(row.revision)!==body.expectedRevision){
    const replay=await priorReceipt(ctx,body.requestId,digest);
    if(replay)return response(ctx,replay,body.deviceId,true);
  }
  h.fieldWriter(row,body.deviceId,body.expectedRevision,ctx.now);
  const save=h.normalizeGameSave(row.save_json,user,ctx.now,{reading:true,clock}),model=globalThis.SengokuHero;
  const role=model.roleFor({isNabeshima:isNabeshima(user),isAdmin:!!user.is_admin,isSecondaryOperator:!!user.is_secondary_operator,isSento:!!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor,isStaff:!!user.is_staff});
  const estate=await h.courtEstateContext(db,user,save,clock,ctx.now),quoteState={...save.state,turn:Math.floor(clock.elapsedMs/60000),realtime:{...save.state.realtime,elapsed:(clock.elapsedMs%60000)/1000}},projectionGame={state:quoteState,domesticBaseId:()=>save.state.home};
  globalThis.SengokuInfrastructureRuntime.bind(projectionGame);
  globalThis.SengokuInfrastructureRuntime.set(projectionGame,estate.infrastructureProjection);
  const quote=model.healingQuote(save.state.hero,quoteState,role);
  if(!quote.ok)h.fail(409,quote.code,quote.message);
  const hero=save.state.hero,now=Date.now(),nonce=crypto.randomUUID(),gateArgs=[user.id,body.requestId,nonce];
  save.state.resources.rice-=quote.cost.rice;
  hero.hp=quote.max;hero.healingSequence=(hero.healingSequence||0)+1;hero.revision=Math.min(1000000000,hero.revision+1);
  save.state.log.unshift({turn:save.state.turn,text:hero.name+'の体力を全回復しました。体力 '+quote.current+' → '+quote.max+' · 兵糧 −'+quote.cost.rice,kind:'hero'});
  save.state.log=save.state.log.slice(0,160);
  save.savedAt=new Date(now).toISOString();
  const receipt={requestId:body.requestId,hpBefore:quote.current,hpAfter:quote.max,recoveredHp:quote.hpGain,riceCost:quote.cost.rice};
  const access=h.roleCommitGuard(user);
  const batch=[
    statement(db,`INSERT INTO reward_requests(actor_id,request_id,request_hash,kind,campaign_id,result_json,commit_token,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
      AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${access.sql}
      ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING kind,request_hash,result_json,commit_token`,
      user.id,body.requestId,digest,kind,save.state.walking.campaignId,JSON.stringify(receipt),nonce,now,
      user.id,body.expectedRevision,body.deviceId,now,h.worldClockId,clock.revision,...access.args),
    statement(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${gate}`,
      JSON.stringify(save),now,now+h.syncLease,user.id,...gateArgs)
  ];
  const [inserted]=await db.batch(batch);
  const accepted=inserted.results[0]||await priorReceipt(ctx,body.requestId,digest);
  if(!accepted)h.fail(409,'HERO_HEAL_CHANGED','体力や兵糧、操作権が更新されました。最新の状態を確認してください。');
  return response(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
