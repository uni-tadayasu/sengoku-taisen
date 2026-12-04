// A requested personal profile belongs to this existing account, never its mutable name.
export const NABESHIMA_PLAYER_ID='u_44b23bb62a204502a4cc5a3e58f37e30';
export const isNabeshima=user=>user?.id===NABESHIMA_PLAYER_ID;

const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const SAGA_RECOVERY=Object.freeze({
  id:'nabeshima-saga-cpu-20261204',campaignId:'c1b8051d-b379-4aac-9ccd-23817e6db215',
  eventId:'cpu:cpu-home:c1b8051d-b379-4aac-9ccd-23817e6db215:28:19332:tachibana:saga',
  happenedAt:1796373633202,seatElapsedMs:1160564920,cycle:28
});

// Recover only the specific CPU defeat reported after the personal profile
// release. Reading unrelated accounts and already healthy saves adds no query.
// Caller supplies the current authenticated role guard; no save flag grants it.
export async function ensureNabeshimaSagaRecovery(db,user,row,now,clock,{roleCommitGuard,getSyncRow}){
  if(!isNabeshima(user)||!row?.save_json||row.user_id!==user.id)return row;
  const raw=JSON.parse(row.save_json),state=raw.state,r=SAGA_RECOVERY;
  if(state?.walking?.campaignId!==r.campaignId||state.cycle?.index!==r.cycle||
    state.clan!=='鍋島家'||state.home!=='saga'||state.cycle.home!=='saga'||
    state.gameOver!==true||state.nabeshimaProfileVersion!==1||!state.castles?.saga||
    state.castles.saga.owner==='鍋島家'||Object.values(state.castles).some(c=>c.owner==='鍋島家'))return row;
  const guard=roleCommitGuard(user),nonce=crypto.randomUUID();
  const elapsed=Math.max(r.seatElapsedMs,Math.floor(clock.elapsedMs),Number(state.worldClock?.elapsedMs)||0);
  const next=structuredClone(raw);next.savedAt=new Date(now).toISOString();
  next.state.home='saga';next.state.cycle.home='saga';next.state.castles.saga.owner='鍋島家';
  // The recorded garrison belongs to the victorious CPU, not this account.
  next.state.castles.saga.troops=0;next.state.gameOver=false;next.state.won=false;
  next.state.realtime.running=!!clock.running;delete next.state.retainerSupport;
  const gate='EXISTS(SELECT 1 FROM nabeshima_saga_recovery_receipts WHERE id=? AND commit_token=?)',args=[r.id,nonce];
  await db.batch([
    S(db,`INSERT INTO nabeshima_saga_recovery_receipts(
      id,user_id,campaign_id,source_event_id,source_save_revision,source_save_json,
      source_seat_epoch,source_seat_revision,source_resident_revision,
      recovered_elapsed_ms,recovered_running,recovered_at,commit_token)
      SELECT ?,u.id,?,loss.event_id,ps.revision,ps.save_json,cs.lord_epoch,cs.revision,cr.revision,?,?,?,?
      FROM users u JOIN player_saves ps ON ps.user_id=u.id
      JOIN castle_residents cr ON cr.user_id=u.id JOIN castle_seats cs ON cs.castle_id=cr.castle_id
      JOIN castle_successions loss ON loss.castle_id=cs.castle_id
      WHERE u.id=? AND u.clan='鍋島家' AND ps.revision=? AND ps.save_json=?
        AND ps.cycle_index=? AND ps.cycle_home='saga'
        AND cr.castle_id='saga' AND cr.join_order=36 AND cr.joined_at=? AND cr.revision=2
        AND cs.lord_user_id IS NULL AND cs.lord_epoch=2 AND cs.revision=2 AND cs.lord_since_elapsed_ms=?
        AND loss.event_id=? AND loss.previous_lord_id=u.id AND loss.lord_user_id IS NULL
        AND loss.lord_epoch=2 AND loss.kind='cpu' AND loss.created_at=?
        AND json_extract(loss.result_json,'$.reason')='cpu' AND json_extract(loss.result_json,'$.vacant')=1
        AND NOT EXISTS(SELECT 1 FROM castle_successions later WHERE later.castle_id='saga'
          AND (later.lord_epoch>2 OR later.created_at>loss.created_at))
        AND NOT EXISTS(SELECT 1 FROM castle_residents other WHERE other.castle_id='saga' AND other.user_id<>u.id)
        AND NOT EXISTS(SELECT 1 FROM castle_seats other WHERE other.lord_user_id=u.id)
        AND NOT EXISTS(SELECT 1 FROM castle_retired_campaigns retired WHERE retired.actor_id=u.id AND retired.campaign_id=?)
        AND NOT EXISTS(SELECT 1 FROM player_expulsions expelled WHERE expelled.user_id=u.id AND expelled.pending=1)
        AND NOT EXISTS(SELECT 1 FROM expelled_campaigns expelled WHERE expelled.user_id=u.id AND expelled.campaign_id=?)
        AND EXISTS(SELECT 1 FROM world_clock WHERE id='world-v1' AND revision=?)
        AND ${guard.sql}
      ON CONFLICT(id) DO NOTHING RETURNING id`,r.id,r.campaignId,elapsed,clock.running?1:0,now,nonce,
      user.id,row.revision,row.save_json,r.cycle,r.happenedAt,r.seatElapsedMs,r.eventId,r.happenedAt,r.campaignId,r.campaignId,clock.revision,...guard.args),
    S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,cycle_home='saga',cycle_commit=?
      WHERE user_id=? AND revision=? AND ${gate}`,JSON.stringify(next),now,r.id,user.id,row.revision,...args),
    S(db,`UPDATE castle_seats SET lord_user_id=?,lord_epoch=lord_epoch+1,lord_since_elapsed_ms=?,revision=revision+1
      WHERE castle_id='saga' AND lord_user_id IS NULL AND lord_epoch=2 AND revision=2 AND ${gate}`,user.id,elapsed,...args),
    S(db,`UPDATE castle_residents SET revision=revision+1 WHERE user_id=? AND castle_id='saga' AND revision=2 AND ${gate}`,user.id,...args),
    S(db,`UPDATE castle_residency_meta SET revision=revision+1 WHERE id=1 AND ${gate}`,...args),
    S(db,`INSERT INTO castle_residency_cpu_cursors(user_id,campaign_id,resolved_elapsed_ms)
      SELECT ?,?,? WHERE ${gate} ON CONFLICT(user_id,campaign_id) DO UPDATE
      SET resolved_elapsed_ms=MAX(resolved_elapsed_ms,excluded.resolved_elapsed_ms)`,user.id,r.campaignId,elapsed,...args)
  ]);
  // A concurrent save, appointment or moderation change wins by failing the
  // receipt CAS. Return its latest save without applying a partial repair.
  return getSyncRow(db,user.id);
}
