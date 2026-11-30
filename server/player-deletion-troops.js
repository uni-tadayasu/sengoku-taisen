import {allianceUnitReturnAssignments,rallyMarchCancellation} from './alliance.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=result=>result?.results||[];

// Append these statements before deleting/remapping the target's marches,
// operations or membership. The caller's deletion receipt gates the same batch.
// Other players' escrow stays in alliance_units until their normal return and
// one-time claim; their saves and resource balances are never edited here.
export async function playerDeletionTroopStatements(ctx,{targetId,gateSql,gateArgs}){
 const {db,now}=ctx;
 if(typeof targetId!=='string'||!targetId||typeof gateSql!=='string'||!gateSql||!Array.isArray(gateArgs))throw Error('Missing player deletion troop fence');
 const rallies=R(await S(db,"SELECT id FROM battle_marches WHERE actor_id=? AND kind='rally' AND status='marching' ORDER BY id",targetId).all());
 const statements=rallies.flatMap(march=>rallyMarchCancellation(db,march,gateSql,gateArgs));
 // Use the clock as it stands in the atomic batch, including pause/speed
 // changes. This is the established return route, including halfway turnbacks.
 const start="(SELECT base_elapsed_ms+CASE WHEN running=1 THEN MAX(0,"+Math.floor(now)+"-anchor_real_ms)*speed ELSE 0 END FROM world_clock WHERE id='world-v1')";
 statements.push(
  S(db,"UPDATE alliance_units SET troops=CASE WHEN campaign_retired=1 THEN 0 ELSE troops END,state=CASE WHEN campaign_retired=1 THEN 'claimed' ELSE 'returning' END,"+allianceUnitReturnAssignments(null,start)+",revision=revision+1 WHERE owner_id<>? AND state='stationed' AND march_id IS NULL AND (target_id=? OR operation_id IN (SELECT id FROM alliance_operations WHERE creator_id=? OR target_player_id=?)) AND "+gateSql,targetId,targetId,targetId,targetId,...gateArgs),
  S(db,"UPDATE alliance_operations SET status='cancelled',revision=revision+1 WHERE status='planned' AND march_id IS NULL AND (creator_id=? OR target_player_id=?) AND "+gateSql,targetId,targetId,...gateArgs),
  // These troops and supplies belong to the guild, not to the deleted account.
  // Keep the anonymized march as escrow; the normal conquest return processor
  // credits the live pool with its cap/revision checks and retains overflow.
  // Changing status/token also fences an arrival already prepared concurrently.
  S(db,"UPDATE conquest_marches SET status='cancelled',result_json=?,commit_token=?,settled_at=?,return_troops=troops,return_supplies=supply_cost WHERE user_id=? AND status='marching' AND "+gateSql,JSON.stringify({cancelled:true,marching:false,message:'出陣した領主が削除されたため、兵と出陣費用を同盟の待機資産へ返還します。'}),crypto.randomUUID(),now,targetId,...gateArgs)
 );
 // Incoming peer field/rally marches remain authoritative. Their established
 // missing-target cancellation refunds each owner's troops/costs exactly once.
 return statements;
}
