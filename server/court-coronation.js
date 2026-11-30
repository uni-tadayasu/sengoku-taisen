// One atomic succession implementation is shared by ordinary certification and
// the retired sovereign's later consent. The caller supplies the fenced receipt.
import {courtImperialAdmissionStatement,courtImperialAppointmentCandidateSql} from './court-lineage.js';
import {courtEstateSnapshotStatements} from './court-estate-ledger.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
function allSql(conditions){
 if(conditions.length===1)return '('+conditions[0]+')';
 const middle=Math.floor(conditions.length/2);
 return '('+allSql(conditions.slice(0,middle))+' AND '+allSql(conditions.slice(middle))+')';
}
export const courtSuccessionSourceValidSql=n=>allSql([
 `EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id WHERE ${allSql([
  'l.id=1',`l.user_id=${n}.emperor_id`,`l.appointment_token=${n}.source_appointment_token`,
  `l.term_id=${n}.source_staff_term`,`COALESCE(sm.term_id,'legacy:'||sm.appointed_at)=${n}.source_staff_term`
 ])})`,
 `${n}.emperor_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')`,
 `NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=${n}.emperor_id AND b.active=1)`,
 `COALESCE((SELECT revision FROM player_bans b WHERE b.user_id=${n}.emperor_id),0)=${n}.source_moderation_epoch`,
 `NOT EXISTS(SELECT 1 FROM court_succession_requests r WHERE r.source_appointment_token=${n}.source_appointment_token)`
]);
export const courtSuccessionTargetValidSql=n=>allSql([
 courtImperialAppointmentCandidateSql(`${n}.successor_id`,`${n}.target_staff_term`),
 `${n}.successor_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')`,
 `NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=${n}.successor_id AND b.active=1)`,
 `COALESCE((SELECT revision FROM player_bans b WHERE b.user_id=${n}.successor_id),0)=${n}.target_moderation_epoch`
]);
// Keep source and target proofs separate when nested inside a reaccession
// notification, whose surrounding predicates also count toward D1's depth.
export const courtSuccessionValidSql=n=>allSql([`${n}.invalidated_reason IS NULL`,courtSuccessionSourceValidSql(n),courtSuccessionTargetValidSql(n)]);

export function successionCoronationStatements(db,{row,actorId,requestId,nonce,now,clock,gate,args,completedDigest,admission=null}){
 const completed={retiredPlayerId:row.emperor_id,retiredPlayerName:row.emperor_name,successorPlayerId:row.successor_id,successorPlayerName:row.successor_name,retiredAt:now};
 return[
  S(db,`INSERT INTO court_succession_requests(actor_id,request_id,target_id,request_hash,commit_token,source_appointment_token,result_json,created_at)
   SELECT ?,?,?,?,?,?,json_set(?,'$.retirement',json((SELECT json_extract(result_json,'$.retirement') FROM court_succession_nomination_requests WHERE actor_id=? AND request_id=?))),? WHERE ${gate}`,row.emperor_id,'approved_'+row.id,row.successor_id,completedDigest,nonce,row.source_appointment_token,JSON.stringify(completed),actorId,requestId,now,...args),
  // Returning to the throne consumes the old retired/cloistered seat. Historical
  // receipts remain immutable and cannot restore it after a later dismissal.
  S(db,`DELETE FROM court_retired_emperors WHERE user_id IN (?,?) AND ${gate}`,row.emperor_id,row.successor_id,...args),
  S(db,`DELETE FROM court_interim_retirements WHERE user_id IN (?,?) AND ${gate}`,row.emperor_id,row.successor_id,...args),
  S(db,`INSERT INTO court_retired_emperors(user_id,succession_id,successor_id,retired_at) SELECT ?,?,?,? WHERE ${gate}
   AND json_extract((SELECT result_json FROM court_succession_nomination_requests WHERE actor_id=? AND request_id=?),'$.retirement.kind')='retired-emperor'
   ON CONFLICT(user_id) DO UPDATE SET succession_id=excluded.succession_id,successor_id=excluded.successor_id,retired_at=excluded.retired_at`,row.emperor_id,nonce,row.successor_id,now,...args,actorId,requestId),
  admission||courtImperialAdmissionStatement(db,row.successor_id,row.target_staff_term,actorId,now,clock.elapsedMs,gate,args),
  S(db,`UPDATE staff_campaign_backups SET left_elapsed_ms=COALESCE(left_elapsed_ms,?),updated_at=? WHERE user_id=? AND active=1 AND ${gate}`,clock.elapsedMs,now,row.emperor_id,...args),
  S(db,`DELETE FROM court_retained_memberships WHERE user_id=? AND ${gate}`,row.emperor_id,...args),
  S(db,`DELETE FROM staff_members WHERE user_id=? AND ${gate}`,row.emperor_id,...args),
  S(db,`INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) SELECT 1,?,?,?,?,? WHERE ${gate}
   ON CONFLICT(id) DO UPDATE SET user_id=excluded.user_id,term_id=excluded.term_id,appointment_token=excluded.appointment_token,appointed_by=excluded.appointed_by,updated_at=excluded.updated_at`,row.successor_id,row.target_staff_term,nonce,actorId,now,...args),
  ...courtEstateSnapshotStatements(db,clock,gate,args)
 ];
}
