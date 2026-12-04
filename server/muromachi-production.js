import {isNabeshima} from './nabeshima.js';
// Automatic 上皇 production sharing. The SQL outbox observes every committed
// source save, including offline settlement and server actions. Replaying the
// previous server snapshot measures production; imported counters, taxes,
// gifts, purchases and balance differences never authorize a grant.
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {maintenanceContext} from './maintenance.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=result=>result?.results||[];
const KEYS=['gold','rice','wood','stone','magatama'],CAP=GameEngine.ASSET_CAP;
const NAMES={gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材',magatama:'勾玉'};
const zero=()=>Object.fromEntries(KEYS.map(key=>[key,0]));
const path=key=>key==='magatama'?'$.state.magatama':'$.state.resources.'+key;
const asset=key=>`json_extract(p.save_json,'${path(key)}')`;
const amounts=state=>Object.fromEntries(KEYS.map(key=>[key,key==='magatama'?state.magatama:state.resources[key]]));
const ACTIVE=`NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=p.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=p.user_id AND e.pending=1)`;
const VALID=`CASE WHEN json_valid(p.save_json) THEN json_extract(p.save_json,'$.game')='sengoku-tento'
 AND json_extract(p.save_json,'$.state.version')=2 AND ${KEYS.map(key=>`json_type(p.save_json,'${path(key)}')='integer' AND ${asset(key)} BETWEEN 0 AND ${CAP}`).join(' AND ')} ELSE 0 END`;
const TARGETS=`FROM player_saves p JOIN users u ON u.id=p.user_id LEFT JOIN muromachi_production_pending q ON q.user_id=p.user_id
 WHERE p.user_id<>? AND u.created_at<=? AND ${ACTIVE} AND ${VALID}`;
const SOURCE_GATE='EXISTS(SELECT 1 FROM muromachi_production_state WHERE source_id=? AND term_id=? AND commit_token=?)';
const CLAIM_GATE='EXISTS(SELECT 1 FROM muromachi_production_pending WHERE user_id=? AND claim_token=?)';
const hasAmount=values=>KEYS.some(key=>values[key]>0);
const canAdd=values=>KEYS.filter(key=>values[key]>0).map(key=>`${CAP}-${asset(key)}>COALESCE(q.${key},0)`).join(' OR ')||'0';

// Browser evidence is a reducing hint only. The source save and authoritative
// replay still set the absolute ceiling; a forged/missing hint cannot create
// production or turn a gift into a new distributable interval.
export function cleanProductionEvidence(raw,save){
 const state=save?.state;
 if(!raw||raw.version!==1||typeof raw.id!=='string'||raw.id.length>100||!raw.id.length||raw.clockId!==state?.worldClock?.id||raw.campaignId!==state?.walking?.campaignId||raw.throughElapsedMs!==state?.worldClock?.elapsedMs||!Number.isSafeInteger(raw.fromElapsedMs)||raw.fromElapsedMs<0||raw.fromElapsedMs>raw.throughElapsedMs)return null;
 if(!KEYS.every(key=>Number.isSafeInteger(raw.amounts?.[key])&&raw.amounts[key]>=0&&Number.isFinite(raw.remainders?.[key])&&raw.remainders[key]>=0&&raw.remainders[key]<1))return null;
 return{version:1,id:raw.id,clockId:raw.clockId,campaignId:raw.campaignId,fromElapsedMs:raw.fromElapsedMs,throughElapsedMs:raw.throughElapsedMs,amounts:Object.fromEntries(KEYS.map(key=>[key,raw.amounts[key]])),remainders:Object.fromEntries(KEYS.map(key=>[key,raw.remainders[key]]))};
}
function evidenceAllowance(evidence,segment){
 const end=evidence?.after;if(!end)return null;
 const initial=evidence?.before,anchor=Number(evidence.fromElapsedMs),base=zero();
 if(end.throughElapsedMs!==Number(segment.through_elapsed_ms))return null;
 if(initial&&initial.id===end.id&&initial.fromElapsedMs===end.fromElapsedMs&&initial.throughElapsedMs===anchor){
  for(const key of KEYS)base[key]=initial.amounts[key]+initial.remainders[key];
 }else if(end.fromElapsedMs<anchor)return null;
 const result=zero();for(const key of KEYS){const value=end.amounts[key]+end.remainders[key]-base[key];if(!Number.isFinite(value)||value<-.000001)return null;result[key]=Math.max(0,value-(evidence.consumed?.[key]||0));}return result;
}

async function replay(ctx,segment,ledger){
 const {db,now,helpers:h}=ctx,original=JSON.parse(segment.before_json),source=await h.getUser(db,segment.source_id);
 if(!source)return null;
 const observed=await h.getWorldClock(db,now),through=Math.min(Number(segment.through_elapsed_ms),observed.elapsedMs);
 const clock={...observed,elapsedMs:through};
 const user={...source,is_secondary_operator:1,is_sento:0,is_staff:0,is_deputy:0,is_admin:0,secondary_term:segment.term_id};
 const estate=await h.courtEstateContext(db,user,original,clock,now),maintenance=await maintenanceContext(db,user.id,original,clock);
 const options={isNabeshima:isNabeshima(user),isMilitaryOfficer:!!user.is_military_officer,isSecondaryOperator:true,isAdmin:false,isDeputy:false,isStaff:false,isSento:false,isCourtProtected:true,productionEvidence:false,
  courtEstateProjection:estate.projection,infrastructureProjection:estate.infrastructureProjection,maintenanceAuthority:maintenance.authority,branchAuthority:{resolvedElapsedMs:through}};
 let save=original;
 // Deployment baselines and delayed snapshots can overlap an already settled
 // interval. Advance through that prefix without collecting it a second time.
 const skip=Math.min(through,Number(ledger.processed_elapsed_ms));
 if(skip>save.state.worldClock.elapsedMs){
  const old=GameEngine.fromSave(save,GAME_OFFICERS,options),advanced=old.applyWorldClock({...clock,elapsedMs:skip},{maxSeconds:3600});
  if(!advanced.ok)return null;save=JSON.parse(old.exportSave());
  if(save.state.worldClock.elapsedMs<skip)return{save,amounts:zero(),remainders:JSON.parse(ledger.remainders_json),elapsed:save.state.worldClock.elapsedMs,estate,maintenance,complete:false};
 }
 const game=GameEngine.fromSave(save,GAME_OFFICERS,{...options,productionOverflow:{collect:true,initialRemainders:JSON.parse(ledger.remainders_json)}});
 const before=game.state.worldClock.elapsedMs,advanced=game.applyWorldClock(clock,{maxSeconds:3600});
 if(!advanced.ok||game.state.worldClock.elapsedMs<=before&&before<through)return null;
 const result=game.takeProductionOverflow(),elapsed=game.state.worldClock.elapsedMs,evidence=JSON.parse(segment.evidence_json||'null'),carry=JSON.parse(ledger.remainders_json),allowance=evidenceAllowance(evidence,segment);
 if(evidence?.client){
  const consumed={...(evidence.consumed||zero())};
  for(const key of KEYS){
   const oldCarry=carry[key]||0,raw=Math.max(0,result.amounts[key]+result.remainders[key]-oldCarry);
   // A legacy source with no usable evidence must at least remain at its cap;
   // observing a lower committed balance cannot prove discarded production.
   const admitted=allowance?Math.min(raw,allowance[key]):evidence.end?.[key]===CAP?raw:0;
   const total=oldCarry+admitted,whole=Math.min(CAP,Math.floor(total+1e-8));
   result.amounts[key]=whole;result.remainders[key]=Math.max(0,Math.min(.999999999,total-Math.floor(total+1e-8)));
   consumed[key]=(consumed[key]||0)+admitted;
  }
  evidence.consumed=consumed;
 }
 return{save:JSON.parse(game.exportSave()),...result,evidence,elapsed,estate,maintenance,complete:elapsed>=Number(segment.through_elapsed_ms)};
}

// Bounded work, with a durable remainder if the source has a long offline
// catch-up. CAS and the source interval cursor prevent concurrent double grants.
export async function settleMuromachiProduction(ctx,{limit=4}={}){
 const {db,now}=ctx;
 for(let count=0;count<limit;count++){
  const segment=await S(db,'SELECT * FROM muromachi_production_segments ORDER BY id LIMIT 1').first();if(!segment)return;
  const from=JSON.parse(segment.before_json).state.worldClock.elapsedMs;
  await S(db,'INSERT INTO muromachi_production_state(source_id,term_id,processed_elapsed_ms,updated_at) VALUES(?,?,?,?) ON CONFLICT(source_id,term_id) DO NOTHING',segment.source_id,segment.term_id,from,now).run();
  const ledger=await S(db,'SELECT * FROM muromachi_production_state WHERE source_id=? AND term_id=?',segment.source_id,segment.term_id).first();
  if(Number(segment.through_elapsed_ms)<=Number(ledger.processed_elapsed_ms)){
   await S(db,'DELETE FROM muromachi_production_segments WHERE id=? AND revision=?',segment.id,segment.revision).run();continue;
  }
  const computed=await replay(ctx,segment,ledger);if(!computed)return;
  const {amounts:grant,remainders,elapsed,estate,maintenance}=computed,nonce=crypto.randomUUID(),gateArgs=[segment.source_id,segment.term_id,nonce];
  const eligible=TARGETS+` AND (${canAdd(grant)})`,receipt={at:now,recipientCount:0,perRecipient:grant};
  const last=hasAmount(grant)?`json_set(?,'$.recipientCount',(SELECT COUNT(*) ${eligible}))`:'last_distribution_json';
  const statements=[S(db,`UPDATE muromachi_production_state SET processed_elapsed_ms=MAX(processed_elapsed_ms,?),remainders_json=?,revision=revision+1,commit_token=?,updated_at=?,last_distribution_json=${last}
    WHERE source_id=? AND term_id=? AND revision=? AND EXISTS(SELECT 1 FROM muromachi_production_segments WHERE id=? AND revision=?)
    AND ${estate.guard.sql} AND ${maintenance.guard.sql} RETURNING revision`,elapsed,JSON.stringify(remainders),nonce,now,
    ...(hasAmount(grant)?[JSON.stringify(receipt),segment.source_id,segment.created_at]:[]),segment.source_id,segment.term_id,ledger.revision,segment.id,segment.revision,...estate.guard.args,...maintenance.guard.args)];
  if(hasAmount(grant)){
   // Pending + current stock never exceeds the recipient's existing cap. The
   // same nominal amount is offered to each lord, without population division.
   statements.push(S(db,`INSERT INTO muromachi_production_pending(user_id,${KEYS.join(',')},revision,updated_at)
     SELECT p.user_id,${KEYS.map(key=>`MIN(${CAP}-${asset(key)},COALESCE(q.${key},0)+?)`).join(',')},1,? ${eligible} AND ${SOURCE_GATE}
     ON CONFLICT(user_id) DO UPDATE SET ${KEYS.map(key=>`${key}=excluded.${key}`).join(',')},revision=muromachi_production_pending.revision+1,updated_at=excluded.updated_at`,...KEYS.map(key=>grant[key]),now,segment.source_id,segment.created_at,...gateArgs));
  }
  statements.push(computed.complete?
   S(db,`DELETE FROM muromachi_production_segments WHERE id=? AND revision=? AND ${SOURCE_GATE}`,segment.id,segment.revision,...gateArgs):
   S(db,`UPDATE muromachi_production_segments SET before_json=?,evidence_json=?,revision=revision+1 WHERE id=? AND revision=? AND ${SOURCE_GATE}`,JSON.stringify(computed.save),computed.evidence?JSON.stringify(computed.evidence):segment.evidence_json,segment.id,segment.revision,...gateArgs));
  const result=await db.batch(statements);if(!R(result[0]).length)continue;
 }
}

// Credit on the recipient's own safe synchronization. A foreign reader never
// changes the active writer's save. Fanout itself only updates the pending row.
export async function claimMuromachiProduction(ctx,row,deviceId,{allowWriter=false}={}){
 const {db,user,now,helpers:h}=ctx,unclaimed=()=>({row,productionCredit:null});if(!row?.save_json)return unclaimed();
 if(Number(row.lease_expires_at)>now&&(!allowWriter||row.writer_device_id!==deviceId))return unclaimed();
 for(let attempt=0;attempt<2;attempt++){
  const pending=await S(db,'SELECT * FROM muromachi_production_pending WHERE user_id=?',user.id).first();if(!pending||!hasAmount(pending))return unclaimed();
  const save=JSON.parse(row.save_json),before=amounts(save.state),credit=Object.fromEntries(KEYS.map(key=>[key,Math.min(pending[key],Math.max(0,CAP-before[key]))]));
  const changed=hasAmount(credit),nonce=crypto.randomUUID(),access=h.accountCommitGuard(user),gateArgs=[user.id,nonce];
  if(changed){
   for(const key of KEYS)if(key==='magatama')save.state.magatama+=credit[key];else save.state.resources[key]+=credit[key];
   save.state.log=[{turn:save.state.turn,text:'上皇の生産還元: '+KEYS.filter(key=>credit[key]>0).map(key=>NAMES[key]+' '+credit[key].toLocaleString('ja-JP')).join('・')+'を受け取りました。',kind:'court'},...(save.state.log||[])].slice(0,200);
   save.savedAt=new Date(now).toISOString();
  }
  const result=await db.batch([
   S(db,`UPDATE muromachi_production_pending SET ${KEYS.map(key=>`${key}=0`).join(',')},revision=revision+1,claim_token=?,updated_at=?
     WHERE user_id=? AND revision=? AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND (lease_expires_at<=? OR (?=1 AND writer_device_id=?))) AND ${access.sql} RETURNING revision`,nonce,now,user.id,pending.revision,user.id,row.revision,now,allowWriter?1:0,deviceId||null,...access.args),
   S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=? WHERE user_id=? AND ?=1 AND ${CLAIM_GATE} RETURNING *`,JSON.stringify(save),now,user.id,changed?1:0,...gateArgs)
  ]);
  if(R(result[0]).length){row=R(result[1])[0]||row;return{row,productionCredit:changed?{id:nonce,amounts:credit,committedRevision:Number(row.revision),campaignId:save.state.walking.campaignId,logEntry:save.state.log[0]}:null};}
  row=await h.getSyncRow(db,user.id);if(!row?.save_json||Number(row.lease_expires_at)>now&&(!allowWriter||row.writer_device_id!==deviceId))return unclaimed();
 }
 return unclaimed();
}

export async function muromachiProductionStatus(ctx,role,save){
 const {db,now,helpers:h}=ctx;
 if(!save?.state)return null;
 const clock=await h.getWorldClock(db,now),estate=await h.courtEstateContext(db,ctx.user,save,clock,now),maintenance=await maintenanceContext(db,ctx.user.id,save,clock);
 const game=GameEngine.fromSave(save,GAME_OFFICERS,{isNabeshima:isNabeshima(ctx.user),isMilitaryOfficer:!!ctx.user.is_military_officer,isSecondaryOperator:true,isCourtProtected:true,courtEstateProjection:estate.projection,infrastructureProjection:estate.infrastructureProjection,maintenanceAuthority:maintenance.authority});
 const income=game.income(),resources=amounts(game.state),monthlyProduction={...Object.fromEntries(KEYS.filter(key=>key!=='magatama').map(key=>[key,Math.trunc((income.operatingNet||income)[key])])),magatama:globalThis.SENGOKU_DATA.gacha.monthlyReward};
 const [targetCount,ledger]=await Promise.all([
  S(db,`SELECT COUNT(*) AS n ${TARGETS}`,ctx.user.id,now).first(),
  S(db,'SELECT last_distribution_json FROM muromachi_production_state WHERE source_id=? AND term_id=?',ctx.user.id,role.term_id).first()
 ]);
 return{version:1,cap:CAP,automatic:true,resources,monthlyProduction,activeResources:KEYS.filter(key=>resources[key]===CAP&&monthlyProduction[key]>0),targetCount:Number(targetCount?.n||0),lastDistribution:ledger?.last_distribution_json?JSON.parse(ledger.last_distribution_json):null};
}
