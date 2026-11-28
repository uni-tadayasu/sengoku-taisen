// A public, read-only projection of the current lawful 法皇 and authenticated
// device presence. Polling this endpoint must never keep its subject online.
const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
export const CLOISTERED_MUSIC_WINDOW=90000;
const silent=()=>({active:false,trackId:'cloistered-emperor',title:'法皇院政',holder:null,startedAt:null,expiresAt:null});
const instant=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&Number.isFinite(new Date(value).getTime());
const ACTIVE_SQL=`SELECT r.user_id,r.name,r.retired_at,r.ordained_at,
 (SELECT MAX(p.last_seen) FROM player_presence p WHERE p.user_id=r.user_id
  AND p.online=1 AND p.last_seen>? AND p.last_seen<=?) AS presence_seen
 FROM court_retirement_holders r
 WHERE r.kind='cloistered-emperor' AND r.retired_at<=? AND r.ordained_at>=r.retired_at AND r.ordained_at<=?
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)
 ORDER BY r.retired_at,r.user_id LIMIT 1`;

export async function readCloisteredMusic(db,now){
 if(!instant(now))return silent();
 const row=await S(db,ACTIVE_SQL,now-CLOISTERED_MUSIC_WINDOW,now,now,now).first();
 if(!row||typeof row.user_id!=='string'||!row.user_id||row.user_id.length>180||typeof row.name!=='string'||!row.name||row.name.length>160
  ||!instant(row.retired_at)||!instant(row.ordained_at)||!instant(row.presence_seen)
  ||row.ordained_at<row.retired_at||row.ordained_at>now||row.presence_seen>now||row.presence_seen<=now-CLOISTERED_MUSIC_WINDOW)return silent();
 const expiresAt=row.presence_seen+CLOISTERED_MUSIC_WINDOW;
 if(!instant(expiresAt)||expiresAt<=row.ordained_at)return silent();
 // The ordination is a stable shared musical epoch. Ordinary heartbeats only
 // extend the expiry, so every listener keeps the same uninterrupted phase.
 return{active:true,trackId:'cloistered-emperor',title:'法皇院政',holder:{id:row.user_id,name:row.name},startedAt:new Date(row.ordained_at).toISOString(),expiresAt:new Date(expiresAt).toISOString()};
}
