import {operationGuard,canAdminAll} from './operator-access.js';
import {courtEstateSnapshotStatements} from './court-estate-ledger.js';
import {deletionSchema} from './player-deletion-schema.js';
import {preparePlayerDeletionRedaction} from './player-deletion-redaction.js';
import {playerDeletionTroopStatements} from './player-deletion-troops.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const R=result=>result?.results||[];
const GATE='EXISTS(SELECT 1 FROM player_deletion_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const ANONYMOUS_NAME='削除済みの領主';
export const DELETED_PLAYER_PREFIX='system:deleted-player:';

// Delete personal ownership. Other users' shared provenance/refunds stay under
// an inert anonymous reference. Child rows follow their marked parent through
// actual FK definitions, in dependency order, inside the same transaction.
const OWN={
 // Tournament standings are shared history. Only the deleted operator's
 // private start receipt is removed; participant identities are anonymized.
 tenka_battle_requests:['actor_id'],
 cloistered_evil_requests:['actor_id','target_id'],cloistered_curses:['actor_id','target_id'],cloistered_taxes:['actor_id','target_id'],
 cloistered_recovery_requests:['actor_id','target_id'],
 shogunate_gosanke_members:['user_id'],shogunate_gosanke_requests:['actor_id'],
 // Recovery receipts contain the exact private save; remove the whole backup.
 nabeshima_saga_recovery_receipts:['user_id'],
 // Paid public works outlive their sponsor; only the personal request and
 // its actor-name history are removed, never the shared projects or upkeep.
 national_infrastructure_requests:['actor_id'],
 muromachi_military_officers:['user_id'],muromachi_military_requests:['actor_id','target_id'],
 muromachi_production_state:['source_id'],muromachi_production_segments:['source_id'],muromachi_production_pending:['user_id'],
 achievement_events:['user_id'],alliance_applications:['user_id'],alliance_contributions:['user_id'],alliance_requests:['actor_id'],alliance_rsvps:['user_id'],alliance_units:['owner_id'],alliance_withdrawals:['actor_id'],
 base_letter_messages:['sender_id'],base_letter_reads:['user_id'],base_letter_requests:['actor_id'],battle_marches:['actor_id'],branch_deployment_requests:['actor_id'],branch_requests:['actor_id'],branch_states:['actor_id'],
 castle_residency_cpu_cursors:['user_id'],castle_residency_requests:['actor_id'],castle_residents:['user_id'],castle_retired_campaigns:['actor_id'],conquest_captures:['user_id'],conquest_members:['user_id'],conquest_requests:['user_id'],
 court_audience_messages:['author_id'],court_chat:['author_id'],court_cloistered_emperors:['user_id'],court_contributions:['actor_id'],court_estate_accounts:['user_id'],court_event_room_requests:['actor_id'],court_interim_ordination_requests:['actor_id'],court_interim_retirements:['user_id'],court_leader:['user_id'],court_lineage_requests:['actor_id'],court_lineages:['user_id'],court_membership_requests:['actor_id'],court_negotiation_requests:['actor_id'],court_negotiations:['lord_id','warrior_id'],court_office_appointments:['user_id'],court_office_requests:['actor_id'],court_ordination_requests:['actor_id'],court_rank_terms:['user_id'],court_reaccession_requests:['actor_id'],court_regency_requests:['actor_id'],court_regent:['user_id'],court_requests:['actor_id'],court_retained_memberships:['user_id'],court_retired_emperors:['user_id'],court_succession_nomination_requests:['actor_id'],court_vassal_endings:['lord_id','vassal_id'],court_vassals:['lord_id','vassal_id'],
 covert_incidents:['actor_id'],covert_requests:['actor_id'],covert_states:['actor_id'],cycle_receipts:['user_id'],deputy_campaign_backups:['user_id'],deputy_role_requests:['actor_id'],edo_shitenno_members:['user_id'],expelled_campaigns:['user_id'],expulsion_requests:['actor_id','target_id'],external_troop_accounts:['user_id'],field_relations:['user_a','user_b','proposed_by'],field_release_requests:['actor_id'],field_requests:['actor_id'],friendships:['user_a','user_b','requested_by'],
 gacha_daily_usage:['user_id'],gacha_draws:['user_id'],guild_asset_requests:['actor_id'],guild_members:['user_id'],guild_officers:['user_id'],guild_role_requests:['actor_id','target_id'],insei_accounts:['user_id'],insei_interpretation_requests:['actor_id'],insei_onmyoji_requests:['actor_id'],insei_player_rule_events:['target_user_id'],insei_player_rule_state:['target_user_id'],insei_requests:['actor_id'],insei_tax_requests:['actor_id'],insei_world_rule_requests:['actor_id'],login_bonus_claims:['user_id'],
 mail_campaigns:['target_user_id'],mail_reads:['user_id'],mail_receipts:['user_id'],messages:['user_id'],moderation_requests:['actor_id','target_id'],muromachi_effect_targets:['user_id'],muromachi_subjects:['target_id','lord_id'],music_broadcast_requests:['user_id'],notification_announcements:['sender_id'],notification_chat_deliveries:['user_id'],notification_chat_reads:['user_id'],notification_court_access:['user_id'],notification_outbox:['user_id'],notification_preferences:['user_id'],notification_social_events:['user_id','actor_id'],notification_subscriptions:['user_id'],pairing_codes:['user_id'],player_activity_cohorts:['user_id'],player_activity_days:['user_id'],player_bans:['user_id'],player_expulsions:['user_id'],player_presence:['user_id'],player_saves:['user_id'],
 premium_appearances:['user_id'],premium_daily_visitors:['user_id'],premium_orders:['user_id'],premium_pass_receipts:['user_id'],premium_payment_observations:['user_id'],premium_reviews:['actor_id'],premium_supporter_choices:['user_id'],premium_supporter_periods:['user_id'],progress_accounts:['user_id'],progress_campaigns:['user_id'],progress_receipts:['actor_id'],pvp_protection:['user_id'],reward_accounts:['user_id'],reward_campaigns:['user_id'],reward_requests:['actor_id'],roaming_battles:['actor_id'],roaming_deployment_proposals:['requester_id'],roaming_deployment_requests:['actor_id'],secondary_campaign_backups:['user_id'],secondary_role_requests:['actor_id'],
 shogunate_approval_requests:['actor_id'],shogunate_governance_accounts:['user_id'],shogunate_governance_requests:['owner_id'],shogunate_palace_control:['controller_id'],shogunate_requests:['user_id'],shogunate_rights:['user_id'],staff_base_requests:['actor_id'],staff_campaign_backups:['user_id'],staff_members:['user_id'],staff_role_requests:['actor_id','target_id'],timed_event_participants:['user_id'],timed_event_requests:['actor_id'],timed_event_rewards:['user_id'],trade_deliveries:['recipient_id'],trade_requests:['actor_id'],troop_transfer_states:['actor_id'],user_avatars:['user_id'],user_sessions:['user_id'],vacant_garrison_requests:['actor_id'],vacant_garrisons:['actor_id'],voice_membership_epochs:['user_id'],voice_sessions:['user_id'],walking_accounts:['user_id'],walking_sessions:['user_id']
};
const SPECIAL=new Set(['guilds','rate_limits','voice_signals']);
function deletionOrder(){
 const byName=new Map(deletionSchema.map(table=>[table.name,table])),done=new Set(),visiting=new Set(),ordered=[];
 const visit=table=>{if(done.has(table.name))return;if(visiting.has(table.name))throw Error('Cyclic player deletion schema');visiting.add(table.name);for(const fk of table.fks)if(byName.has(fk.table))visit(byName.get(fk.table));visiting.delete(table.name);done.add(table.name);ordered.push(table);};
 for(const table of deletionSchema)visit(table);
 const marked=new Set();for(const table of ordered)if(OWN[table.name]||SPECIAL.has(table.name)||table.fks.some(fk=>marked.has(fk.table)))marked.add(table.name);
 return{ordered,marked};
}
const PLAN=deletionOrder();
function privateRowStatements(db,targetId,nonce,gateArgs){
 const statements=[];
 for(const table of PLAN.ordered){
  if(!PLAN.marked.has(table.name))continue;
  const conditions=[],args=[];
  for(const field of OWN[table.name]||[]){conditions.push(`record."${field}"=?`);args.push(targetId);}
  if(table.name==='shogunate_governance_requests'){conditions.push('record.owner_id IS NULL AND record.actor_id=?');args.push(targetId);}
  if(table.name==='guilds'){conditions.push('record.owner_id=? AND NOT EXISTS(SELECT 1 FROM guild_members survivor WHERE survivor.guild_id=record.id AND survivor.user_id<>?)');args.push(targetId,targetId);}
  if(table.name==='rate_limits'){conditions.push('instr(record.scope,?)>0');args.push(targetId);}
  if(table.name==='voice_signals'){conditions.push('(record.from_session_id IN (SELECT id FROM voice_sessions WHERE user_id=?) OR record.to_session_id IN (SELECT id FROM voice_sessions WHERE user_id=?))');args.push(targetId,targetId);}
  for(const fk of table.fks){
   if(!PLAN.marked.has(fk.table))continue;
   conditions.push(`EXISTS(SELECT 1 FROM "${fk.table}" parent JOIN player_deletion_rows marked ON marked.row_id=parent.rowid WHERE marked.request_token=? AND marked.table_name='${fk.table}' AND ${fk.from.map((field,i)=>`record."${field}"=parent."${fk.to[i]}"`).join(' AND ')})`);args.push(nonce);
  }
  statements.push(S(db,`INSERT OR IGNORE INTO player_deletion_rows(request_token,table_name,row_id) SELECT ?,'${table.name}',record.rowid FROM "${table.name}" record WHERE (${conditions.map(sql=>'('+sql+')').join(' OR ')}) AND ${GATE}`,nonce,...args,...gateArgs));
 }
 statements.push(S(db,`UPDATE player_deletion_requests SET result_json=json_set(result_json,'$.deletedRows',1+(SELECT COUNT(*) FROM player_deletion_rows WHERE request_token=?)) WHERE commit_token=? AND ${GATE}`,nonce,nonce,...gateArgs));
 // Keep the BAN active until all owned roles are gone. Removing it earlier
 // briefly revives Kyoto ranks and can revoke another player's current office.
 for(const table of [...PLAN.ordered].reverse())if(PLAN.marked.has(table.name)&&table.name!=='player_bans')statements.push(S(db,`DELETE FROM "${table.name}" WHERE rowid IN (SELECT row_id FROM player_deletion_rows WHERE request_token=? AND table_name='${table.name}') AND ${GATE}`,nonce,...gateArgs));
 return statements;
}
function sharedReferenceStatements(db,targetId,surrogateId,gateArgs){
 const statements=[
  // Pair order is part of the stored thread contract, including when both
  // participants are deleted in separate requests. Preserve the survivor's text.
  S(db,`UPDATE base_letter_threads SET user_a=MIN(CASE WHEN user_a=? THEN ? ELSE user_a END,CASE WHEN user_b=? THEN ? ELSE user_b END),user_b=MAX(CASE WHEN user_a=? THEN ? ELSE user_a END,CASE WHEN user_b=? THEN ? ELSE user_b END) WHERE kind='player' AND (user_a=? OR user_b=?) AND ${GATE}`,targetId,surrogateId,targetId,surrogateId,targetId,surrogateId,targetId,surrogateId,targetId,targetId,...gateArgs)
 ];
 for(const table of deletionSchema)for(const fk of table.fks){
  // The event has nullable ON DELETE SET NULL references. A deleted
  // holder releases the sword and must never transfer it to the surrogate.
  if(fk.table!=='users'||table.name==='totsuka_events')continue;
  for(const field of fk.from){
   if((OWN[table.name]||[]).includes(field)||table.name==='base_letter_threads'&&['user_a','user_b'].includes(field))continue;
   // Original role holders have already been cleared; provenance stays inert.
   statements.push(S(db,`UPDATE "${table.name}" SET "${field}"=? WHERE "${field}"=? AND ${GATE}`,surrogateId,targetId,...gateArgs));
  }
 }
 return statements;
}

export async function flushPlayerDeletionObjects(ctx,requestToken){
 const pending=R(await S(ctx.db,'SELECT object_key FROM player_deletion_objects WHERE request_token=? ORDER BY object_key LIMIT 50',requestToken).all());
 if(ctx.env?.BUCKET?.delete)for(const item of pending){try{await ctx.env.BUCKET.delete(item.object_key);await S(ctx.db,'DELETE FROM player_deletion_objects WHERE request_token=? AND object_key=?',requestToken,item.object_key).run();}catch{/* The durable queue is retried with the same receipt. */}}
 const remaining=await S(ctx.db,'SELECT COUNT(*) AS count FROM player_deletion_objects WHERE request_token=?',requestToken).first();
 return Number(remaining?.count||0);
}

// Retry a bounded amount whenever an authorized operator opens the BAN list.
// Cleanup therefore survives a closed tab and does not depend on reconstructing
// the old deletion request after the account has disappeared from the screen.
export async function retryQueuedPlayerDeletionObjects(ctx){
 if(!ctx.env?.BUCKET?.delete)return;
 const pending=R(await S(ctx.db,'SELECT request_token,object_key FROM player_deletion_objects ORDER BY created_at,object_key LIMIT 10').all());
 for(const item of pending){try{await ctx.env.BUCKET.delete(item.object_key);await S(ctx.db,'DELETE FROM player_deletion_objects WHERE request_token=? AND object_key=?',item.request_token,item.object_key).run();}catch{/* Keep the durable job for the next authorized refresh. */}}
}

export async function deleteBannedPlayer(ctx){
 const {db,user,now,helpers:h}=ctx,principal=await h.getUser(db,user.id);
 if(!canAdminAll(principal))h.fail(403,'ADMIN_REQUIRED','プレイヤーの完全削除には全管理権限が必要です。');
 const operator=operationGuard(principal),raw=await h.readBody(ctx.request);
 if(!raw||Object.keys(raw).some(key=>!['targetPlayerId','confirmPlayerId','confirmedPlayerId','requestId','expectedRevision','reason'].includes(key))||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<1)h.fail(400,'INVALID_INPUT','完全削除するBAN済み領主と確認済みの更新番号を指定してください。');
 if(Object.hasOwn(raw,'confirmPlayerId')&&Object.hasOwn(raw,'confirmedPlayerId')&&raw.confirmPlayerId!==raw.confirmedPlayerId)h.fail(400,'DELETE_CONFIRMATION_REQUIRED','確認した領主IDが一致していません。');
 const targetId=h.idField(raw.targetPlayerId,'対象の領主'),confirmedId=h.idField(Object.hasOwn(raw,'confirmedPlayerId')?raw.confirmedPlayerId:raw.confirmPlayerId,'確認した領主ID'),requestId=h.idField(raw.requestId,'操作番号'),reason=h.textField(raw.reason,'管理メモ',300,{optional:true,min:0});
 if(!/^u_[a-f0-9]{32}$/.test(targetId)||confirmedId!==targetId)h.fail(400,'DELETE_CONFIRMATION_REQUIRED','完全削除する領主の公開IDを正確に入力してください。');
 if(targetId===user.id)h.fail(400,'INVALID_TARGET','操作している運営本人は完全削除できません。');
 // Empty/absent memos retain the original hash so old committed operations can
 // be replayed through either spelling of the confirmation field.
 const digest=await h.hash(JSON.stringify(['delete-player-v1',targetId,confirmedId,raw.expectedRevision,...(reason?[reason]:[])]));
 const prior=async()=>{const row=await S(db,'SELECT * FROM player_deletion_requests WHERE actor_id=? AND request_id=? AND '+operator.sql,user.id,requestId,...operator.args).first();if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の完全削除に使われています。');return row;};
 const response=async(row,idempotent)=>({ok:true,deleted:true,idempotent,receipt:{...JSON.parse(row.result_json),deleted:true},contentRevision:Number((await S(db,'SELECT content_revision FROM moderation_state WHERE id=1').first())?.content_revision||0),cleanupPendingObjects:await flushPlayerDeletionObjects(ctx,row.commit_token)});
 const previous=await prior();if(previous)return response(previous,true);
 const target=await h.getUser(db,targetId);if(!target){const replay=await prior();if(replay)return response(replay,true);h.fail(404,'PLAYER_NOT_FOUND','対象の領主が見つかりません。');}
 if(target.is_admin)h.fail(400,'INVALID_TARGET','運営本人は完全削除できません。');
 const ban=await S(db,'SELECT active,revision FROM player_bans WHERE user_id=?',targetId).first();
 if(!ban?.active||Number(ban.revision)!==raw.expectedRevision){const replay=await prior();if(replay)return response(replay,true);h.fail(409,'MODERATION_CHANGED','BANの状態が変わりました。最新の対象を確認してください。');}
 await h.budget(db,'player-deletion:'+user.id,10,60000,now);
 const nonce=crypto.randomUUID(),gateArgs=[user.id,requestId,nonce],surrogateId=DELETED_PLAYER_PREFIX+crypto.randomUUID(),clock=await h.getWorldClock(db,now);
 const receipt={action:'delete',requestId,actorPlayerId:user.id,targetPlayerId:targetId,deleted:true,deletedAt:new Date(now).toISOString(),retainedAnonymousHistory:true,reason};
 const statements=[S(db,`INSERT INTO player_deletion_requests(actor_id,request_id,target_id,request_hash,commit_token,result_json,created_at)
  SELECT ?,?,?,?,?,?,? FROM users target JOIN player_bans ban ON ban.user_id=target.id WHERE target.id=? AND ban.active=1 AND ban.revision=?
  AND target.id<>? AND target.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
  AND (?=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'') OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=?)) AND ${operator.sql}
  ON CONFLICT DO NOTHING RETURNING result_json`,user.id,requestId,targetId,digest,nonce,JSON.stringify(receipt),now,targetId,raw.expectedRevision,user.id,user.id,user.id,...operator.args),
  S(db,`INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) SELECT ?,?,?,'',?,0,0 WHERE ${GATE}`,surrogateId,ANONYMOUS_NAME,surrogateId,'disabled:'+crypto.randomUUID(),...gateArgs),
  S(db,`INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) SELECT ?,1,1,'',?,?,? WHERE ${GATE}`,surrogateId,user.id,now,now,...gateArgs),
  S(db,`INSERT INTO player_deletion_objects(request_token,object_key,created_at) SELECT ?,object_key,? FROM user_avatars WHERE user_id=? AND ${GATE}`,nonce,now,targetId,...gateArgs),
  S(db,`INSERT INTO player_deletion_objects(request_token,object_key,created_at) SELECT ?,icon.object_key,? FROM guild_icons icon JOIN guilds g ON g.id=icon.guild_id WHERE g.owner_id=? AND NOT EXISTS(SELECT 1 FROM guild_members member WHERE member.guild_id=g.id AND member.user_id<>?) AND ${GATE} ON CONFLICT DO NOTHING`,nonce,now,targetId,targetId,...gateArgs),
  S(db,`UPDATE base_letter_threads SET last_seq=COALESCE((SELECT MAX(seq) FROM base_letter_messages remaining WHERE remaining.thread_id=base_letter_threads.id AND remaining.sender_id<>?),0),updated_at=? WHERE id IN (SELECT thread_id FROM base_letter_messages WHERE sender_id=?) AND ${GATE}`,targetId,now,targetId,...gateArgs),
  S(db,`UPDATE court_audience_threads SET title='削除済みの謁見' WHERE requester_id=? AND ${GATE}`,targetId,...gateArgs),
  // Preserve counterpart escrow: deletion does not remove their refund receipt.
  S(db,`INSERT INTO trade_deliveries(trade_id,recipient_id,kind,assets_json,created_at,claimed_at) SELECT id,sender_id,'refund',offer_json,?,NULL FROM trades WHERE status='pending' AND (sender_id=? OR recipient_id=?) AND ${GATE} ON CONFLICT(trade_id) DO NOTHING`,now,targetId,targetId,...gateArgs),
  S(db,`UPDATE trades SET status='cancelled',revision=revision+1,updated_at=? WHERE status='pending' AND (sender_id=? OR recipient_id=?) AND ${GATE}`,now,targetId,targetId,...gateArgs),
  ...await playerDeletionTroopStatements(ctx,{targetId,gateSql:GATE,gateArgs}),
  S(db,`UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=lord_epoch+1,lord_since_elapsed_ms=?,revision=revision+1 WHERE lord_user_id=? AND ${GATE}`,Math.floor(clock.elapsedMs),targetId,...gateArgs),
  S(db,`UPDATE castle_residency_meta SET revision=revision+1 WHERE id=1 AND ${GATE}`,...gateArgs),
  S(db,`UPDATE secondary_operator_state SET user_id=NULL,term_id=NULL,revision=revision+1,appointed_by=NULL,appointed_at=NULL,updated_at=? WHERE user_id=? AND ${GATE}`,now,targetId,...gateArgs),
  S(db,`UPDATE deputy_operator_state SET user_id=NULL,term_id=NULL,revision=revision+1,appointed_by=NULL,appointed_at=NULL,updated_at=? WHERE user_id=? AND ${GATE}`,now,targetId,...gateArgs),
  S(db,`UPDATE guilds SET owner_id=(SELECT survivor.user_id FROM guild_members survivor WHERE survivor.guild_id=guilds.id AND survivor.user_id<>? ORDER BY survivor.joined_at,survivor.user_id LIMIT 1) WHERE owner_id=? AND EXISTS(SELECT 1 FROM guild_members survivor WHERE survivor.guild_id=guilds.id AND survivor.user_id<>?) AND ${GATE}`,targetId,targetId,targetId,...gateArgs),
  ...privateRowStatements(db,targetId,nonce,gateArgs),
  ...await preparePlayerDeletionRedaction(ctx,{targetId,targetName:target.name,surrogateId,gateSql:GATE,gateArgs}),
  ...sharedReferenceStatements(db,targetId,surrogateId,gateArgs),
  S(db,`DELETE FROM player_bans WHERE rowid IN (SELECT row_id FROM player_deletion_rows WHERE request_token=? AND table_name='player_bans') AND ${GATE}`,nonce,...gateArgs),
  S(db,`DELETE FROM users WHERE id=? AND ${GATE}`,targetId,...gateArgs),
  S(db,`UPDATE moderation_state SET content_revision=content_revision+1 WHERE id=1 AND ${GATE}`,...gateArgs),
  ...courtEstateSnapshotStatements(db,clock,GATE,gateArgs),
  S(db,`DELETE FROM player_deletion_rows WHERE request_token=? AND ${GATE}`,nonce,...gateArgs)
 ];
 const result=await db.batch(statements),saved=R(result[0])[0];
 if(!saved){if(!canAdminAll(await h.getUser(db,user.id)))h.fail(403,'ADMIN_REQUIRED','運営資格が変更されました。');const replay=await prior();if(replay)return response(replay,true);h.fail(409,'MODERATION_CHANGED','対象のBAN状態または運営資格が更新されました。最新状態を確認してください。');}
 const committed=await prior();if(!committed)h.fail(403,'ADMIN_REQUIRED','運営資格が変更されました。');
 return response(committed,false);
}
