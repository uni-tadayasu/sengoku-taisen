// Public offices are presentation data. Authority remains in the existing
// account, staff-term and appointment guards. Military office labels are
// supplemental presentation and never grant management permissions.
import {COURT_OFFICES} from './court-offices.js';
import {militaryRankFields} from './military-ranks.js';
import {publicCourtLineage} from './court-lineage.js';
import {shogunateServiceAllowedSql} from './shogunate-independence.js';
const statement=(db,sql,...args)=>db.prepare(sql).bind(...args);
const validId=value=>typeof value==='string'&&/^u_[A-Za-z0-9_]{1,96}$/.test(value);
const SKIP=new Set(['save','state','entitlements','staffBase','appearance','courtOffice','courtLineage']);
const FIELDS=[
 ['playerId','playerName','playerCourtOffice'],
 ['ownerId','ownerName','ownerCourtOffice'],
 ['authorId','authorName','authorCourtOffice'],
 ['targetPlayerId','targetName','targetCourtOffice'],
 ['attackerPlayerId','attackerName','attackerCourtOffice'],
 ['defenderPlayerId','defenderName','defenderCourtOffice'],
 ['actorPlayerId','actorName','actorCourtOffice'],
 ['lordPlayerId','lordName','lordCourtOffice'],
 ['previousLordPlayerId','previousLordName','previousLordCourtOffice']
];
export const PUBLIC_COURT_TITLES=Object.freeze(COURT_OFFICES.map(({title,minMerit})=>({title,minMerit})));

export async function resolvePublicCourtOffices(db,payload,now=Date.now()){
 const refs=[],ids=new Set(),voiceRefs=[];
 const add=(value,id,key)=>{if(validId(id)){refs.push({value,id,key});ids.add(id);}};
 function visit(value){
  if(!value||typeof value!=='object')return;
  const id=value.playerId||value.userId||value.id;
  if(typeof value.name==='string'||value.playerId&&Object.hasOwn(value,'evaluation'))add(value,id,'courtOffice');
  if(typeof value.name==='string'&&/^vc_[a-f0-9]{32}$/.test(value.sessionId||''))voiceRefs.push(value);
  for(const [idKey,nameKey,key]of FIELDS)if(typeof value[nameKey]==='string')add(value,value[idKey],key);
  for(const [key,child]of Object.entries(value))if(!SKIP.has(key))visit(child);
 }
 visit(payload);
 // Only the authenticated shared-base DTO carries verified construction authors.
 // Keep the personal campaign and other saved identities outside the projection.
 for(const job of Array.isArray(payload?.staffBase?.jobs)?payload.staffBase.jobs:[]){
  const author=job?.startedBy;
  if(typeof author?.name==='string')add(author,author.id,'courtOffice');
 }
 // Voice rooms intentionally publish session IDs instead of account IDs.
 // Resolve only the visible session's office without adding its private ID.
 if(voiceRefs.length){const sessions=[...new Set(voiceRefs.map(value=>value.sessionId))],mapping=new Map();for(let offset=0;offset<sessions.length;offset+=80){const page=sessions.slice(offset,offset+80),found=await statement(db,`SELECT id,user_id FROM voice_sessions WHERE id IN (${page.map(()=>'?').join(',')}) AND lease_until>?`,...page,now).all();for(const row of found.results||[])mapping.set(row.id,row.user_id);}for(const value of voiceRefs){value.courtOffice=null;value.courtLineage=null;if(mapping.has(value.sessionId))add(value,mapping.get(value.sessionId),'courtOffice');}}
 if(!ids.size)return payload;
 const selected=[...ids],queries=[];
 for(let offset=0;offset<selected.length;offset+=80){
  const page=selected.slice(offset,offset+80);
  queries.push(statement(db,`/* public-court-office */ SELECT u.id,
   COALESCE((SELECT mm.active FROM muromachi_military_officers mm WHERE mm.user_id=u.id),0) AS military_active,
   COALESCE((SELECT mm.revision FROM muromachi_military_officers mm WHERE mm.user_id=u.id),0) AS military_revision,
   (SELECT mm.rank_id FROM muromachi_military_officers mm WHERE mm.user_id=u.id AND mm.active=1) AS military_rank,
   cl.house_id AS court_house_id,cl.original_clan AS court_original_clan,cl.imperial_house_name,
   EXISTS(SELECT 1 FROM court_retirement_history cr WHERE cr.actor_id=u.id) AS imperial_heritage,
   EXISTS(SELECT 1 FROM secondary_operator_state so WHERE so.user_id=u.id) AS is_secondary_operator,
   CASE WHEN u.id=(SELECT value FROM settings WHERE key='adminUserId') THEN 1 ELSE 0 END AS chancellor,
   CASE WHEN sm.user_id IS NOT NULL AND sm.appointed_at<=? THEN 1 ELSE 0 END AS official,
   EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=u.id) AS retained_member,
   EXISTS(SELECT 1 FROM court_leader l WHERE l.id=1 AND l.user_id=u.id
    AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at) AND l.updated_at<=?) AS emperor,
   COALESCE((SELECT merit FROM court_rank_progress p WHERE p.user_id=u.id),0) AS merit,
   (SELECT a.office_id FROM court_external_offices a WHERE a.user_id=u.id AND a.appointed_at<=?) AS external_office,
   (SELECT a.grant_authority FROM court_external_offices a WHERE a.user_id=u.id) AS external_grant_authority,
   EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id AND r.retired_at<=?) AS retired_emperor,
   EXISTS(SELECT 1 FROM court_retirement_holders c WHERE c.user_id=u.id AND c.ordained_at<=?) AS cloistered_emperor,
   EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=u.id AND g.appointed_at<=?
    AND NOT EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id)) AS regent,
   (EXISTS(SELECT 1 FROM muromachi_subjects ms JOIN secondary_operator_state so ON so.user_id=ms.lord_id AND so.term_id=ms.term_id WHERE ms.target_id=u.id AND NOT EXISTS(SELECT 1 FROM player_bans pb WHERE pb.user_id=ms.lord_id AND pb.active=1)) OR EXISTS(SELECT 1 FROM court_vassals v WHERE v.vassal_id=u.id AND v.created_at<=?
    AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=v.vassal_id AND e.pending=1)
    AND ${shogunateServiceAllowedSql('v.lord_id','v.vassal_id')}
    AND EXISTS(SELECT 1 FROM court_retirement_holders r
     WHERE r.user_id=v.lord_id AND r.kind IN ('retired-emperor','cloistered-emperor') AND r.retired_at<=?
      AND (r.ordained_at IS NULL OR r.ordained_at<=?)
      AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=r.user_id AND b.active=1)
      AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=r.user_id AND e.pending=1)
    ))) AS inji
   FROM users u LEFT JOIN staff_members sm ON sm.user_id=u.id LEFT JOIN court_lineages cl ON cl.user_id=u.id
   WHERE u.id IN (${page.map(()=>'?').join(',')})
    AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)`,now,now,now,now,now,now,now,now,now,...page));
 }
 // One ordered batch supplies a consistent snapshot for every visible label.
 const result=await db.batch(queries),offices=new Map(),lineages=new Map(),military=new Map();
 for(const batch of result)for(const row of batch.results||[]){
  // Every public participant uses the same current family as their profile.
  // Read it beside the office so lists, chat and field labels agree without
  // rewriting the original gameplay clan or adding one query per player.
  military.set(row.id,{isMilitaryOfficer:!!row.military_active,militaryTitle:row.military_active?'武官':null,...militaryRankFields(row.military_active,row.military_rank),militaryStrengthMultiplier:row.military_active?1.5:1,militaryRevision:Number(row.military_revision||0)});
  lineages.set(row.id,publicCourtLineage({...row,is_admin:row.chancellor,is_staff:row.official,court_retained_term:row.retained_member}));
  if(row.chancellor)offices.set(row.id,{title:'太政大臣',kind:'chancellor'});
  else if(row.official&&row.emperor)offices.set(row.id,{title:'天皇',kind:'emperor'});
  else if(row.regent)offices.set(row.id,{title:'摂政',kind:'regent'});
  else if(row.retired_emperor&&row.cloistered_emperor)offices.set(row.id,{title:'法皇',kind:'cloistered-emperor'});
  else if(row.retired_emperor)offices.set(row.id,{title:'上皇',kind:'retired-emperor'});
  else if(row.official||row.retained_member){const title=[...PUBLIC_COURT_TITLES].reverse().find(item=>Number(row.merit)>=item.minMerit).title;offices.set(row.id,{title,kind:'official',jurisdiction:'kyoto'});}
  if(row.external_office){
   const office=COURT_OFFICES.find(definition=>definition.id===row.external_office);
   if(office){
    const cloistered=row.external_grant_authority==='cloistered-emperor',appointed={title:office.title,kind:'official',jurisdiction:'external',...(cloistered?{appointedBy:'cloistered-emperor'}:{})},primary=offices.get(row.id);
    if(!primary)offices.set(row.id,appointed);
    else if(cloistered)offices.set(row.id,{...primary,appointedOffice:appointed});
   }
  }
  // Negotiated service derives this label from the current sovereign. It never
  // replaces an appointment, writes a role, or grants any palace permissions.
  if(row.inji){const office={title:'院司',kind:'inji'},primary=offices.get(row.id);offices.set(row.id,primary?{...primary,vassalOffice:office}:office);}
 }
 for(const ref of refs){
  const office=offices.get(ref.id),lineage=lineages.get(ref.id),lineageKey=ref.key==='courtOffice'?'courtLineage':ref.key.replace(/CourtOffice$/,'CourtLineage');
  ref.value[ref.key]=office?{...office,...(office.appointedOffice?{appointedOffice:{...office.appointedOffice}}:{}),...(office.vassalOffice?{vassalOffice:{...office.vassalOffice}}:{})}:null;
  ref.value[lineageKey]=lineage?{...lineage}:null;
  // The reigning cloistered Emperor's rank is a presentation-only mystery.
  // Clone compact public evaluations so shared cache entries and the numeric
  // rank used by production, admission and saved campaigns remain untouched.
  const evaluationKey=ref.key==='courtOffice'?'evaluation':ref.key.replace(/CourtOffice$/,'Evaluation');
  const evaluation=ref.value[evaluationKey];
  if(office?.kind==='cloistered-emperor'&&evaluation&&typeof evaluation==='object')ref.value[evaluationKey]={...evaluation,rankName:'？？？'};
  const militaryRole=military.get(ref.id)||{isMilitaryOfficer:false,militaryTitle:null,...militaryRankFields(false,null),militaryStrengthMultiplier:1,militaryRevision:0};
  if(ref.key==='courtOffice')Object.assign(ref.value,militaryRole);
  else{const prefix=ref.key.replace(/CourtOffice$/,'');for(const [key,value]of Object.entries(militaryRole))ref.value[prefix+key[0].toUpperCase()+key.slice(1)]=value;}
 }
 return payload;
}
