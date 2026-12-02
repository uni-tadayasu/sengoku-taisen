// Edo's curse changes the two saved campaigns and the target's troop ledgers
// together. The receipt gates every write in the same D1 transaction.
import './game-runtime.js';
import {prepareMuramasaTroopLoss} from './muramasa-troops.js';

const statement=(db,sql,...args)=>db.prepare(sql).bind(...args);
const gate='EXISTS(SELECT 1 FROM reward_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const kind='edo_muramasa';

function requireEdo(ctx){
  if(!ctx.user?.is_admin||ctx.user.expulsion_pending)ctx.helpers.fail(403,'EDO_LORD_REQUIRED','村正の呪いは江戸城の領主専用です。');
}

async function listTargets({db,user,url,helpers:h}){
  const cursor=url.searchParams.get('cursor')||'',query=(url.searchParams.get('q')||'').trim();
  if(cursor)h.idField(cursor,'次の領主');
  if(query.length>80)h.fail(400,'INVALID_INPUT','検索語は80文字以内にしてください。');
  const page=await statement(db,`SELECT u.id,u.name FROM users u JOIN player_saves p ON p.user_id=u.id
    WHERE u.id<>? AND u.id>? AND p.save_json IS NOT NULL AND instr(u.name,?)>0
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
    AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)
    ORDER BY u.id LIMIT 51`,user.id,cursor,query).all();
  const targets=page.results.slice(0,50);
  return{ok:true,targets,nextCursor:page.results.length>50?targets.at(-1).id:null};
}

function castInput(raw,h){
  const allowed=['requestId','deviceId','expectedRevision','targetPlayerId'];
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!allowed.includes(key))||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)
    h.fail(400,'INVALID_INPUT','領主と操作端末の最新の保存番号を指定してください。');
  return{requestId:h.idField(raw.requestId,'操作番号'),deviceId:h.idField(raw.deviceId,'端末識別子'),targetPlayerId:h.idField(raw.targetPlayerId,'対象の領主'),expectedRevision:raw.expectedRevision};
}

async function priorReceipt(ctx,requestId,digest){
  const row=await statement(ctx.db,'SELECT kind,request_hash,result_json,commit_token FROM reward_requests WHERE actor_id=? AND request_id=?',ctx.user.id,requestId).first();
  if(row&&(row.kind!==kind||row.request_hash!==digest))ctx.helpers.fail(409,'REQUEST_ID_REUSED','この操作番号は別の命令に使用されています。');
  return row;
}

async function result(ctx,row,deviceId,idempotent){
  const {db,helpers:h}=ctx,now=Date.now(),user=await h.getUser(db,ctx.user.id);
  await h.requireAccountAccess(db,user);
  requireEdo({...ctx,user});
  const snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now);
  return{...snapshot,muramasa:{...JSON.parse(row.result_json),idempotent}};
}

export async function handleMuramasa(ctx){
  const {db,user,method,helpers:h}=ctx;
  requireEdo(ctx);
  if(method==='GET')return listTargets(ctx);
  if(method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED','対応していない操作です。');

  const body=castInput(await h.readBody(ctx.request),h);
  if(body.targetPlayerId===user.id)h.fail(400,'INVALID_TARGET','自分以外の領主を選択してください。');
  const digest=await h.hash(JSON.stringify([kind,body.targetPlayerId]));
  const prior=await priorReceipt(ctx,body.requestId,digest);
  if(prior)return result(ctx,prior,body.deviceId,true);

  const [actorRow,target,targetRow,clock]=await Promise.all([h.getSyncRow(db,user.id),h.getUser(db,body.targetPlayerId),h.getSyncRow(db,body.targetPlayerId),h.getWorldClock(db,ctx.now)]);
  if(actorRow&&Number(actorRow.revision)!==body.expectedRevision){
    // A simultaneous copy may have committed between our receipt and save reads.
    const replay=await priorReceipt(ctx,body.requestId,digest);
    if(replay)return result(ctx,replay,body.deviceId,true);
  }
  h.fieldWriter(actorRow,body.deviceId,body.expectedRevision,ctx.now);
  if(!target||target.ban_active||target.expulsion_pending||!targetRow?.save_json)h.fail(404,'PLAYER_NOT_FOUND','対象の領主の保存済み拠点が見つかりません。');
  const own=h.normalizeGameSave(actorRow.save_json,user,ctx.now,{reading:true,clock});
  if(own.state.home!=='edo'||own.state.castles.edo.owner!==own.state.clan)h.fail(403,'EDO_LORD_REQUIRED','江戸城の領主だけが村正の呪いを使えます。');
  const cost=globalThis.SengokuHero.spendMuramasaHealth(own.state.hero,'tokugawa');
  if(!cost.ok)h.fail(409,cost.code,cost.message);
  const targetSave=h.normalizeGameSave(targetRow.save_json,target,ctx.now,{reading:true,clock});
  const loss=await prepareMuramasaTroopLoss({db,user:target,row:targetRow,save:targetSave,clock,now:ctx.now,helpers:h});
  if(loss.removed<1)h.fail(409,'MURAMASA_NO_TROOPS','対象の総兵士数が4人未満です。');
  const now=Date.now(),nonce=crypto.randomUUID(),gateArgs=[user.id,body.requestId,nonce];
  own.savedAt=targetSave.savedAt=new Date(now).toISOString();
  const receipt={requestId:body.requestId,targetPlayerId:target.id,hpBefore:cost.previousHp,hpAfter:cost.hp,troopsBefore:loss.before,troopsAfter:loss.after,removedTroops:loss.removed};
  const actorAccess=h.accountCommitGuard(user),targetAccess=h.roleCommitGuard(target);
  const batch=[
    statement(db,`INSERT INTO reward_requests(actor_id,request_id,request_hash,kind,campaign_id,result_json,commit_token,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=?)
      AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>?)
      AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=?)
      AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)
      AND ${actorAccess.sql} AND ${targetAccess.sql} AND ${loss.guard.sql}
      ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING result_json,commit_token`,
      user.id,body.requestId,digest,kind,own.state.walking.campaignId,JSON.stringify(receipt),nonce,now,user.id,
      user.id,body.expectedRevision,body.deviceId,now,target.id,targetRow.revision,h.worldClockId,clock.revision,...actorAccess.args,...targetAccess.args,...loss.guard.args),
    statement(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${gate}`,
      JSON.stringify(own),now,now+h.syncLease,user.id,...gateArgs),
    statement(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=? WHERE user_id=? AND ${gate}`,
      JSON.stringify(targetSave),now,target.id,...gateArgs),
    ...loss.statements(gate,gateArgs)
  ];
  const [inserted]=await db.batch(batch);
  const accepted=inserted.results[0]||await priorReceipt(ctx,body.requestId,digest);
  if(!accepted)h.fail(409,'MURAMASA_CHANGED','保存または兵士の配置が更新されました。最新の状態を確認してください。');
  return result(ctx,accepted,body.deviceId,accepted.commit_token!==nonce);
}
