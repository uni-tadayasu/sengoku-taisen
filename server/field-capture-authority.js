// The extra territory-capture right follows server-owned noble identity, not
// appointed military offices, a client badge, or an advertised home castle.
import {NOBLE_HOUSES,publicCourtLineage,courtImperialFamilySql} from './court-lineage.js';

const houseIds=NOBLE_HOUSES.map(house=>"'"+house.id+"'").join(',');
export function nobleTerritoryCaptureEligible(user){
 if(!user||user.ban_active||user.expulsion_pending)return false;
 const lineage=publicCourtLineage(user);
 return !!user.is_sento||!!user.is_secondary_operator||lineage?.class==='kuge'||lineage?.class==='imperial';
}
// Match publicCourtLineage and the verified retirement holder view. Compare
// false as well as true so identity changes cannot race an accepted battle.
export function nobleTerritoryCaptureSql(id){
 return `(EXISTS(SELECT 1 FROM court_lineages capture_lineage WHERE capture_lineage.user_id=${id} AND capture_lineage.house_id IN (${houseIds}))
  OR ${courtImperialFamilySql(id)}
  OR EXISTS(SELECT 1 FROM court_retained_memberships capture_member WHERE capture_member.user_id=${id})
  OR (${id}<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'') AND EXISTS(SELECT 1 FROM staff_members capture_staff WHERE capture_staff.user_id=${id}))
  OR EXISTS(SELECT 1 FROM court_retirement_holders capture_retired WHERE capture_retired.user_id=${id}))
  AND NOT EXISTS(SELECT 1 FROM player_bans capture_ban WHERE capture_ban.user_id=${id} AND capture_ban.active=1)
  AND NOT EXISTS(SELECT 1 FROM player_expulsions capture_expulsion WHERE capture_expulsion.user_id=${id} AND capture_expulsion.pending=1)`;
}
export function nobleTerritoryCaptureAuthority(user){
 const eligible=nobleTerritoryCaptureEligible(user);
 return{eligible,guard:{sql:`EXISTS(SELECT 1 FROM users capture_actor WHERE capture_actor.id=? AND (${nobleTerritoryCaptureSql('capture_actor.id')})=?)`,args:[user.id,eligible?1:0]}};
}
