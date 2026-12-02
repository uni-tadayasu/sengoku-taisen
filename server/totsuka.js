import {operationGuard} from './operator-access.js';

const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
const latest='SELECT * FROM totsuka_events ORDER BY event_id DESC LIMIT 1';

export async function readTotsukaStatus(db,userId,elapsedMs,admin=false){
  const row=await db.prepare(latest).first();
  if(!row||row.acquired_elapsed_ms!==null&&(!row.holder_id||Number(row.expires_elapsed_ms)<=elapsedMs)){
    return {status:'idle',mine:false};
  }
  const mine=!!row.holder_id&&row.holder_id===userId;
  return {status:row.holder_id?'held':'hidden',mine,
    ...(admin?{castleId:row.castle_id}:{}),
    ...(mine?{acquiredElapsedMs:Number(row.acquired_elapsed_ms),expiresElapsedMs:Number(row.expires_elapsed_ms)}:{})};
}

export function awardTotsukaStatements(db,{userId,marchId,castleId,elapsedMs,cycleMs,gateSql,gateArgs}){
  // These statements run consecutively in the occupation transaction. Only
  // the march that changed the hidden event receives the private message.
  return [
    query(db,`UPDATE totsuka_events SET holder_id=?, acquired_elapsed_ms=?, expires_elapsed_ms=?
      WHERE event_id=(SELECT MAX(event_id) FROM totsuka_events) AND castle_id=? AND acquired_elapsed_ms IS NULL
      AND started_elapsed_ms<=? AND (${gateSql})`,
      userId,elapsedMs,elapsedMs+cycleMs,castleId,elapsedMs,...gateArgs),
    query(db,`UPDATE battle_marches SET result_json=json_set(result_json,'$.occupationReward','totsuka','$.message',
      json_extract(result_json,'$.message')||' 占領報酬の十束剣を入手しました。ゲーム内時間一周期のあいだ、一般兵士の威力が2倍になります。')
      WHERE id=? AND actor_id=? AND status='resolved' AND changes()=1`,marchId,userId)
  ];
}

export async function handleTotsuka(ctx,eligibleCastles){
  const {db,user,now,path,method,request,helpers:h}=ctx,admin=path==='/admin/totsuka';
  await h.requireAccountAccess(db,user);
  const clock=await h.getWorldClock(db,now);
  const snapshot=async()=>({ok:true,clock,event:await readTotsukaStatus(db,user.id,clock.elapsedMs,admin),
    ...(admin?{castles:eligibleCastles}:{})});
  if(method==='GET')return snapshot();
  if(!admin||method!=='POST')h.fail(405,'METHOD_NOT_ALLOWED','この操作には対応していません。');
  const body=await h.readBody(request);
  if(!body||Object.keys(body).some(key=>!['castleId','requestId'].includes(key))){
    h.fail(400,'INVALID_INPUT','隠す拠点と操作番号を指定してください。');
  }
  const castleId=h.idField(body.castleId,'拠点'),requestId=h.idField(body.requestId,'操作番号');
  if(!eligibleCastles.some(c=>c.id===castleId))h.fail(400,'INVALID_TOTSUKA_CASTLE','占領できる拠点を選んでください。');
  const prior=()=>query(db,'SELECT castle_id FROM totsuka_events WHERE organizer_id=? AND request_id=?',user.id,requestId).first();
  const replay=async row=>{
    if(row.castle_id!==castleId)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の拠点に使われています。');
    return snapshot();
  };
  const previous=await prior();
  if(previous)return replay(previous);
  await h.budget(db,'totsuka-start:'+user.id,20,60000,now);
  const access=operationGuard(user);
  const created=await query(db,`INSERT INTO totsuka_events(organizer_id,request_id,castle_id,started_elapsed_ms)
    SELECT ?,?,?,? WHERE (${access.sql}) AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?)
    AND NOT EXISTS(SELECT 1 FROM (${latest})
      WHERE acquired_elapsed_ms IS NULL OR (holder_id IS NOT NULL AND expires_elapsed_ms>?))
    ON CONFLICT(organizer_id,request_id) DO NOTHING RETURNING event_id`,
    user.id,requestId,castleId,clock.elapsedMs,...access.args,clock.id,clock.revision,clock.elapsedMs).first();
  if(!created){
    const retried=await prior();
    if(retried)return replay(retried);
    if((await readTotsukaStatus(db,user.id,clock.elapsedMs)).status!=='idle'){
      h.fail(409,'TOTSUKA_EVENT_ACTIVE','十束剣の催事が開催中です。保有期限が過ぎると再開催できます。');
    }
    h.fail(409,'TOTSUKA_STATE_CHANGED','運営権限または共通時計が更新されました。最新の状態を確認してください。');
  }
  return snapshot();
}

// Column expressions are supplied only by the worker's fixed player and unit queries.
export const totsukaExpirySql = owner => `(SELECT MAX(expires_elapsed_ms) FROM totsuka_events WHERE holder_id=${owner})`;
export const totsukaStrengthSql = owner => `(CASE WHEN EXISTS(SELECT 1 FROM totsuka_events WHERE holder_id=${owner} AND ? BETWEEN acquired_elapsed_ms AND expires_elapsed_ms-1) THEN 2 ELSE 1 END)`;
