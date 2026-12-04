// Public, non-purchasable distinctions for the current holders of the game's
// five major cities, the appointed Kagoshima deputy, regular-base players and
// the current cloistered Emperor.
// They never grant authority or alter combat/save data.
import {NABESHIMA_PLAYER_ID} from './nabeshima.js';
import {RESIDENCY_CASTLES} from './residency.js';
const statement=(db,sql,...args)=>db.prepare(sql).bind(...args);
const validId=value=>typeof value==='string'&&/^u_[A-Za-z0-9_]{1,96}$/.test(value);
export const CITY_HONORS=Object.freeze([
 {id:'edo',cityName:'江戸城',title:'江戸城の勲章'},
 {id:'kyoto_gosho',cityName:'京都御所',title:'京都御所の勲章'},
 {id:'nijo',cityName:'二条御所',title:'二条御所の勲章'},
 {id:'osaka',cityName:'大坂城',title:'大坂城の勲章'},
 {id:'nagoya',cityName:'名古屋城',title:'名古屋城の勲章'},
 {id:'kagoshima',cityName:'鹿児島城',title:'鹿児島城 不死身の紋章'}
].map(Object.freeze));
export const CASTLE_LORD_HONOR=Object.freeze({id:'castle_lord',cityName:'一般拠点',title:'城主の紋章'});
export const CLOISTERED_EMPEROR_HONOR=Object.freeze({id:'cloistered_emperor',cityName:'法皇',title:'法皇 菊花御紋'});
export const RETIRED_EMPEROR_HONOR=Object.freeze({id:'retired_emperor',cityName:'上皇',title:'上皇 室町御紋'});
export const NABESHIMA_HONOR=Object.freeze({id:'nabeshima',cityName:'鍋島家',title:'鍋島家 杏葉紋'});
const PUBLIC_HONORS=Object.freeze([NABESHIMA_HONOR,RETIRED_EMPEROR_HONOR,CLOISTERED_EMPEROR_HONOR,...CITY_HONORS,CASTLE_LORD_HONOR]);
const regularCastleIds=JSON.stringify(RESIDENCY_CASTLES.map(castle=>castle.id));
const SKIP=new Set(['save','state','entitlements','staffBase','appearance','courtOffice','cityHonors']);
const FIELDS=[
 ['playerId','playerName','playerCityHonors'],
 ['ownerId','ownerName','ownerCityHonors'],
 ['authorId','authorName','authorCityHonors'],
 ['targetPlayerId','targetName','targetCityHonors'],
 ['attackerPlayerId','attackerName','attackerCityHonors'],
 ['defenderPlayerId','defenderName','defenderCityHonors'],
 ['actorPlayerId','actorName','actorCityHonors'],
 ['lordPlayerId','lordName','lordCityHonors'],
 ['previousLordPlayerId','previousLordName','previousLordCityHonors']
];

export async function resolvePublicCityHonors(db,payload,now,{getWorldClock,eventCastleCandidates}){
 const refs=[],ids=new Set(),voiceRefs=[];
 const add=(value,id,key)=>{if(validId(id)){refs.push({value,id,key});ids.add(id);}};
 function visit(value){
  if(!value||typeof value!=='object')return;
  const id=value.playerId||value.userId||value.id;
  if(typeof value.name==='string'||value.playerId&&Object.hasOwn(value,'evaluation'))add(value,id,'cityHonors');
  if(typeof value.name==='string'&&/^vc_[a-f0-9]{32}$/.test(value.sessionId||''))voiceRefs.push(value);
  for(const [idKey,nameKey,key]of FIELDS)if(typeof value[nameKey]==='string')add(value,value[idKey],key);
  for(const [key,child]of Object.entries(value))if(!SKIP.has(key))visit(child);
 }
 visit(payload);
 // Construction authors are authenticated shared-base data, unlike names
 // inside personal saves. Do not inspect or decorate the latter.
 for(const job of Array.isArray(payload?.staffBase?.jobs)?payload.staffBase.jobs:[]){
  if(typeof job?.startedBy?.name==='string')add(job.startedBy,job.startedBy.id,'cityHonors');
 }
 // Preserve voice participants' existing session-only privacy boundary.
 if(voiceRefs.length){
  const sessions=[...new Set(voiceRefs.map(value=>value.sessionId))],mapping=new Map();
  for(let offset=0;offset<sessions.length;offset+=80){
   const page=sessions.slice(offset,offset+80),found=await statement(db,`SELECT id,user_id FROM voice_sessions WHERE id IN (${page.map(()=>'?').join(',')}) AND lease_until>?`,...page,now).all();
   for(const row of found.results||[])mapping.set(row.id,row.user_id);
  }
  for(const value of voiceRefs){value.cityHonors=[];if(mapping.has(value.sessionId))add(value,mapping.get(value.sessionId),'cityHonors');}
 }
 if(!ids.size)return payload;
 const clock=await getWorldClock(db,now),selected=[...ids],queries=[];
 for(let offset=0;offset<selected.length;offset+=80){
  const page=selected.slice(offset,offset+80),args=[...page,now,now,now,regularCastleIds,now,now,now];
  const branches=[
   `SELECT u.id AS player_id,'edo' AS city_id FROM users u
    WHERE u.id IN(SELECT id FROM visible) AND u.id=(SELECT value FROM settings WHERE key='adminUserId')
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)`,
   `SELECT u.id AS player_id,'kyoto_gosho' AS city_id FROM users u
    JOIN staff_members sm ON sm.user_id=u.id JOIN court_leader l ON l.id=1 AND l.user_id=u.id
    AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at)
    WHERE u.id IN(SELECT id FROM visible) AND sm.appointed_at<=? AND l.updated_at<=?
    AND u.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)`,
   `SELECT u.id AS player_id,'kagoshima' AS city_id FROM users u
    JOIN deputy_operator_state ds ON ds.id=1 AND ds.user_id=u.id
    WHERE u.id IN(SELECT id FROM visible) AND ds.appointed_at<=?
    AND u.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    AND NOT EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=u.id)
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)`,
   // This is a distinction for every regular-base member, including retainers.
   // The public household ledger, not a private campaign home or role flag,
   // defines membership. Protected roles remain excluded even if a stale
   // household row survives until the next residency reconciliation.
   `SELECT u.id AS player_id,'castle_lord' AS city_id FROM users u
    JOIN castle_residents cr ON cr.user_id=u.id JOIN castle_seats cs ON cs.castle_id=cr.castle_id
    WHERE u.id IN(SELECT id FROM visible) AND cs.castle_id IN(SELECT value FROM json_each(?)) AND cr.joined_at<=?
    AND u.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    AND NOT EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=u.id)
    AND NOT EXISTS(SELECT 1 FROM deputy_operator_state ds WHERE ds.user_id=u.id)
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
    AND NOT EXISTS(SELECT 1 FROM player_expulsions pe WHERE pe.user_id=u.id AND pe.pending=1)`,
   // The shared retirement view binds the ordination to the certified
   // abdication and excludes a holder who has returned to the throne.
   `SELECT u.id AS player_id,CASE WHEN ih.kind='retired-emperor' THEN 'retired_emperor' ELSE 'cloistered_emperor' END AS city_id FROM users u
    JOIN court_retirement_holders ih ON ih.user_id=u.id
    WHERE u.id IN(SELECT id FROM visible) AND ih.kind IN ('cloistered-emperor','retired-emperor')
    AND ih.retired_at<=? AND (ih.ordained_at IS NULL OR ih.ordained_at<=?)
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
    AND NOT EXISTS(SELECT 1 FROM player_expulsions pe WHERE pe.user_id=u.id AND pe.pending=1)`
  ];
  const visible=`/* public-city-honors */ WITH visible(id) AS (VALUES ${page.map(()=>'(?)').join(',')}) `;
  // D1 allows at most five SELECT terms in one compound statement. Keep the
  // three appointment honors, household membership and the cloistered crest
  // separate from the three holdings, using one atomic ownership snapshot.
  queries.push(statement(db,visible+branches.join(' UNION ALL '),...args));
  const holdings=[],holdingArgs=[...page];
  // Reuse the shared field's canonical ownership predicate. A captured outpost
  // expires at the world-cycle boundary; a surviving personal home does not.
  // Existing shared-city co-holders remain eligible without inventing a new
  // exclusive throne, and client-supplied labels/roles are never consulted.
  // Kagoshima's crest follows the appointment registry, never a castle held
  // in a private campaign or a caller-supplied deputy/home flag.
  for(const city of CITY_HONORS.filter(city=>['nijo','osaka','nagoya'].includes(city.id))){
   const candidate=eventCastleCandidates(city.id,clock);
   holdings.push(`SELECT u.id AS player_id,'${city.id}' AS city_id ${candidate.source} AND u.id IN(SELECT id FROM visible)`);
   holdingArgs.push(candidate.cycle,...candidate.params);
  }
  holdings.push(`SELECT u.id AS player_id,'nabeshima' AS city_id FROM users u WHERE u.id IN(SELECT id FROM visible) AND u.id='${NABESHIMA_PLAYER_ID}'
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
    AND NOT EXISTS(SELECT 1 FROM player_expulsions pe WHERE pe.user_id=u.id AND pe.pending=1)`);
  queries.push(statement(db,visible+holdings.join(' UNION ALL '),...holdingArgs));
 }
 const result=await db.batch(queries),owned=new Map();
 for(const batch of result)for(const row of batch.results||[]){
  if(!owned.has(row.player_id))owned.set(row.player_id,new Set());
  owned.get(row.player_id).add(row.city_id);
 }
 // Always return [] for a former holder so all viewers can remove a stale
 // medal after capture, appointment change, account suspension or cycle reset.
 for(const ref of refs){
  const held=owned.get(ref.id);
  // The verified personal crest replaces this player's ordinary/city badges.
  // Holdings and other players' honors remain unchanged.
  const visible=held?.has('nabeshima')?[NABESHIMA_HONOR]:PUBLIC_HONORS.filter(city=>held?.has(city.id));
  ref.value[ref.key]=visible.map(city=>({...city}));
 }
 return payload;
}
