import {isNabeshima} from './nabeshima.js';
import {withCourtEstateGuard} from './court-estate-guard.js';
import {maintenanceContext,protectMaintenance} from './maintenance.js';
// Durable main-army movement. Only the original departure transaction can
// reserve troops; only a pending-row CAS can resolve or refund the escrow.
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {guardLordSupport,prepareResidencyCpuLosses} from './residency.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=x=>x?.results||[];
export const MARCH_GATE="EXISTS(SELECT 1 FROM battle_marches WHERE id=? AND status='marching' AND commit_token=?)";
export const MAX_ACTIVE_MARCHES=3;
export const MAX_EDO_ACTIVE_MARCHES=147;
export function marchDto(row,clock,now=Date.now()){
 if(!row)return null;const payload=JSON.parse(row.payload_json),result=row.result_json?JSON.parse(row.result_json):null;
 return{id:row.id,requestId:row.request_id,kind:row.kind,status:row.status,timeBasis:'world',sourceCastleId:row.source_castle_id,sourceName:payload.marker?.travel?.sourceName||row.source_castle_id,targetCastleId:row.target_castle_id,targetPlayerId:row.target_player_id||null,targetBranchId:marchTargetBranch(row,payload)||null,targetName:row.target_name,distanceKm:Number(row.distance_km),durationMs:Number(row.duration_ms),departedAtMs:Number(row.departed_ms),arrivesAtMs:Number(row.arrives_ms),remainingMs:row.status==='marching'?Math.max(0,Number(row.arrives_ms)-Number(clock.elapsedMs)):0,troops:Number(row.troops),...(payload.marker?.edoSalvoId?{edoSalvoId:payload.marker.edoSalvoId}:{}),...(payload.rally?{operationId:payload.rally.operationId}:{}),travel:payload.marker?.travel||payload.nativeMarch?.travel||null,...(result?{battle:result.battle||null,message:result.message||'',resolvedAt:result.resolvedAt||null,...(result.occupationReward==='totsuka'?{occupationReward:'totsuka'}:{})}:{message:'目的地へ進軍しています。到着後に戦況を確認して合戦を行います。'})};
}
export async function findMarch(db,actorId,requestId){return S(db,'SELECT * FROM battle_marches WHERE actor_id=? AND request_id=?',actorId,requestId).first();}
export async function activeMarches(db,actorId){return R(await S(db,"SELECT * FROM battle_marches WHERE actor_id=? AND status='marching' ORDER BY created_at,id",actorId).all());}
export async function activeMarch(db,actorId){return (await activeMarches(db,actorId))[0]||null;}
export function marchTargetBranch(row,payload=JSON.parse(row.payload_json)){
 return payload.marker?.targetBranchId||payload.nativeMarch?.targetBranchId||payload.body?.targetBranchId||(row.kind==='branch'?payload.body?.targetId:'')||'';
}
export function marchDestinationKey(march){
 const kind=march.kind,family=['field','rally'].includes(kind)?'field':['castle','branch'].includes(kind)?'campaign':null;
 if(!family)return null;
 return JSON.stringify([family,march.targetPlayerId||'',march.targetCastleId||'',march.targetBranchId||'']);
}
function targetMarchCondition(kind){
 return ['field','rally'].includes(kind)?"kind IN ('field','rally')":['castle','branch'].includes(kind)?"kind IN ('castle','branch')":null;
}
const TARGET_BRANCH_SQL="COALESCE(json_extract(payload_json,'$.marker.targetBranchId'),json_extract(payload_json,'$.nativeMarch.targetBranchId'),json_extract(payload_json,'$.body.targetBranchId'),CASE WHEN kind='branch' THEN json_extract(payload_json,'$.body.targetId') END,'')";
export async function findTargetMarch(db,actorId,{kind,targetCastleId,targetPlayerId=null,targetBranchId=null}){
 const family=targetMarchCondition(kind);if(!family)return null;
 return S(db,`SELECT * FROM battle_marches WHERE actor_id=? AND status='marching' AND ${family} AND target_castle_id=? AND COALESCE(target_player_id,'')=? AND ${TARGET_BRANCH_SQL}=? LIMIT 1`,actorId,targetCastleId,targetPlayerId||'',targetBranchId||'').first();
}

export async function battleMarches(db,actorId,clock,now){
 const active=await activeMarches(db,actorId),history=R(await S(db,"SELECT * FROM battle_marches WHERE actor_id=? AND status<>'marching' ORDER BY created_at DESC,id DESC LIMIT 20",actorId).all());
 return{active:active.map(x=>marchDto(x,clock,now)),history:history.map(x=>marchDto(x,clock,now)),limit:MAX_ACTIVE_MARCHES};
}
export function serverMarchMarker(record){
 const payload=JSON.parse(record.payload_json),marker=payload.marker;
 // Legacy server markers can recover the actual departing officers from the
 // immutable battle profile, even if the player's current army has changed.
 const army=marker.army??payload.nativeMarch?.profile?.army??payload.nativeMarch?.army??payload.attackProfile?.army,targetBranchId=marchTargetBranch(record,payload);
 // Older campaign markers omitted the branch although the immutable native
 // march and request retained it. Restore it before exposing the saved army.
 return{...marker,...(targetBranchId?{targetBranchId}:{}),...(Array.isArray(army)?{army:[...army]}:{})};
}
export async function restoreServerMarch(db,actorId,save){
 if(!save)return save;const rows=await activeMarches(db,actorId),current=GameEngine.activeMarches(save.state),byId=new Map(rows.map(row=>[row.id,serverMarchMarker(row)]));
 // Keep the user's departure order while replacing every marker from the
 // reservation ledger. A later arrival never discards another active army.
 const restored=current.filter(m=>byId.has(m.id)).map(m=>{const marker=byId.get(m.id);byId.delete(m.id);return marker;});
 GameEngine.setActiveMarches(save.state,rows.length?[...restored,...byId.values()]:current.filter(m=>m.authority!=='server'));
 return save;
}
export function marchRecord({user,requestId,kind,save,travel,targetPlayerId=null,targetCampaignId=null,targetName,troops,tactic,foodCost,commandCost=1,clock,now,digest,payload={}}){
 const id='bm_'+crypto.randomUUID().replaceAll('-',''),departed=Math.floor(clock.elapsedMs),arrives=departed+travel.durationMs;
 const army=payload.nativeMarch?.profile?.army??payload.nativeMarch?.army??payload.attackProfile?.army??save.state.army;
 const targetBranchId=payload.nativeMarch?.targetBranchId||payload.body?.targetBranchId||(kind==='branch'?payload.body?.targetId:null);
 const marker={version:1,authority:'server',id,kind,campaignId:save.state.walking.campaignId,cycle:Math.floor(departed/(672*60000)),clan:save.state.clan,sourceCastleId:travel.sourceCastleId,targetCastleId:travel.targetCastleId,...(targetPlayerId?{targetPlayerId}:{}),...(targetBranchId?{targetBranchId}:{}),...(payload.nativeMarch?.edoSalvoId?{edoSalvoId:payload.nativeMarch.edoSalvoId}:{}),army:[...army],troops,tactic,foodCost,commandCost,departedElapsedMs:departed,arrivesElapsedMs:arrives,travel};
 return{id,actor_id:user.id,request_id:requestId,kind,campaign_id:marker.campaignId,source_castle_id:travel.sourceCastleId,target_castle_id:travel.targetCastleId,target_player_id:targetPlayerId,target_campaign_id:targetCampaignId,target_name:targetName,troops,food_cost:foodCost,command_cost:commandCost,departed_ms:departed,arrives_ms:arrives,duration_ms:travel.durationMs,distance_km:travel.distanceKm,status:'marching',request_hash:digest,payload_json:JSON.stringify({...payload,marker}),result_json:null,commit_token:crypto.randomUUID(),revision:0,created_at:now,updated_at:now};
}
export function insertMarch(db,row,guard,args){
 const columns=['id','actor_id','request_id','kind','campaign_id','source_castle_id','target_castle_id','target_player_id','target_campaign_id','target_name','troops','food_cost','command_cost','departed_ms','arrives_ms','duration_ms','distance_km','status','request_hash','payload_json','commit_token','created_at','updated_at'];
 const family=targetMarchCondition(row.kind),duplicateGuard=family?` AND NOT EXISTS(SELECT 1 FROM battle_marches WHERE actor_id=? AND status='marching' AND ${family} AND target_castle_id=? AND COALESCE(target_player_id,'')=? AND ${TARGET_BRANCH_SQL}=?)`:'';
 return S(db,`INSERT INTO battle_marches(${columns.join(',')}) SELECT ${columns.map(()=>'?').join(',')} WHERE ${guard} AND (SELECT COUNT(*) FROM battle_marches WHERE actor_id=? AND status='marching')<${MAX_ACTIVE_MARCHES}${duplicateGuard} ON CONFLICT DO NOTHING`,...columns.map(k=>row[k]),...args,row.actor_id,...(family?[row.actor_id,row.target_castle_id,row.target_player_id||'',marchTargetBranch(row)]:[]));
}
// The whole wave is authorized by one immutable receipt before any member is
// inserted. A collision must abort that batch; silently skipping a member
// could leave an escrowed army without its reservation.
export function insertEdoSalvoMarch(db,row,guard,args){
 const columns=['id','actor_id','request_id','kind','campaign_id','source_castle_id','target_castle_id','target_player_id','target_campaign_id','target_name','troops','food_cost','command_cost','departed_ms','arrives_ms','duration_ms','distance_km','status','request_hash','payload_json','commit_token','created_at','updated_at'];
 return S(db,`INSERT INTO battle_marches(${columns.join(',')}) SELECT ${columns.map(()=>'?').join(',')} WHERE ${guard}`,...columns.map(k=>row[k]),...args);
}
export function finishMarchStatement(db,row,status,result,now,parentGate,parentArgs){return S(db,`UPDATE battle_marches SET status=?,result_json=?,revision=revision+1,updated_at=? WHERE id=? AND status='marching' AND revision=? AND ${parentGate}`,status,JSON.stringify({...result,resolvedAt:new Date(now).toISOString()}),now,row.id,row.revision,...parentArgs);}
export async function advanceReservedMarch(ctx,saved,clock){
 const {db,user,now,helpers:h}=ctx,save=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock}),before=JSON.parse(JSON.stringify(save));
 await restoreServerMarch(db,user.id,save);
 if(h.reconcileCovertProgress)await h.reconcileCovertProgress(db,user.id,save);
 const branches=await h.branchStateGuard(db,user.id,save.state.walking.campaignId);await h.reconcileBranchProgress(db,user.id,save,clock);
 const shared=user.is_staff&&!user.is_admin?await h.staffBaseDto(db,user,clock,now):null;
 const maintenanceAuthority=protectMaintenance(branches,await maintenanceContext(db,user.id,save,clock));
 if(maintenanceAuthority.hasMore||maintenanceAuthority.asOfElapsedMs>clock.elapsedMs)h.fail(409,'CLOCK_STALE','維持費の時間経過を同期しています。最新の保存へ同期してください。');
 const courtEstate=await h.courtEstateContext(db,user,save,clock,now);
 const game=GameEngine.fromSave(save,GAME_OFFICERS,{courtEstateProjection:courtEstate.projection,infrastructureProjection:courtEstate.infrastructureProjection,totsukaExpiresElapsedMs:user.totsuka_expires_ms,isMilitaryOfficer:!!user.is_military_officer,isSecondaryOperator:!!user.is_secondary_operator,isSento:!!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor,isNabeshima:isNabeshima(user),isAdmin:!!user.is_admin,isDeputy:!!user.is_deputy,isStaff:!!user.is_staff,isCourtProtected:!!user.is_court_protected,staffBase:shared,maintenanceAuthority,branchAuthority:{resolvedElapsedMs:branches.resolvedElapsedMs}});
 // Keep the server marker present: travelling troops cannot defend the home or
 // earn income from a castle they have not reached. Stop before a new cycle so
 // the existing cycle receipt transaction remains the sole award authority.
 const result=game.applyWorldClock(clock,{maxSeconds:86400,deferCycleSettlement:true});
 if(!result.ok||result.pending||result.courtEstatePending)h.fail(409,'MARCH_RETRY','進軍中の本拠を共通時刻へ同期しています。');
 const next=h.normalizeGameSave(JSON.parse(game.exportSave()),user,now,{clock}),guard={sql:branches.guard.sql+(shared?" AND EXISTS(SELECT 1 FROM staff_base WHERE id='kyoto_gosho' AND revision=?)":''),args:[...branches.guard.args,...(shared?[shared.revision]:[])]};
 return{save:next,before,game,branches:{...branches,guard:withCourtEstateGuard(guardLordSupport(guard,user),courtEstate)},result,resolvedElapsedMs:next.state.worldClock?.elapsedMs||0};
}
export async function cancelBattleMarch(ctx,row,message,extraStatements=()=>[]){
 const {db,user,now,helpers:h}=ctx,current=await S(db,'SELECT * FROM battle_marches WHERE id=?',row.id).first();
 if(!current||current.status!=='marching'||current.revision!==row.revision)return false;
 const saved=await h.getSyncRow(db,user.id);if(!saved?.save_json)return false;
 const clock=await h.getWorldClock(db,now),journey=await advanceReservedMarch(ctx,saved,clock),save=journey.save;
 save.state.troops=Math.min(100000000,save.state.troops+(row.kind==='rally'?0:Number(row.troops)));
 save.state.resources.rice=Math.min(100000000,save.state.resources.rice+Number(row.food_cost));
 save.state.command=Math.min(journey.game.commandMax(),save.state.command+Number(row.command_cost));
 GameEngine.setActiveMarches(save.state,GameEngine.activeMarches(save.state).filter(m=>m.id!==row.id));
 const cpuLosses=await prepareResidencyCpuLosses(db,{userId:user.id,events:journey.game.takeHomeDefenseLosses?.()||[],now,state:save.state});
 const result={message,battle:null,refund:{troops:row.kind==='rally'?0:Number(row.troops),rice:Number(row.food_cost),command:Number(row.command_cost)}},nonce=crypto.randomUUID();
 const guard="EXISTS(SELECT 1 FROM battle_marches WHERE id=? AND status='cancelled' AND commit_token=?)",args=[row.id,nonce];
 const role=user.ban_active?{sql:"(?=CASE WHEN ?=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'') THEN 1 ELSE 0 END) AND COALESCE((SELECT COALESCE(sm.term_id,'legacy:'||sm.appointed_at) FROM staff_members sm WHERE sm.user_id=?),'')=?",args:[user.is_admin?1:0,user.id,user.id,user.staff_term||'']}:h.roleCommitGuard(user);
 const statements=[S(db,`UPDATE battle_marches SET status='cancelled',result_json=?,commit_token=?,revision=revision+1,updated_at=? WHERE id=? AND status='marching' AND revision=? AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=?) AND EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=?) AND ${journey.branches.guard.sql} AND ${role.sql} AND ${cpuLosses.guard.sql}`,JSON.stringify({...result,resolvedAt:new Date(now).toISOString()}),nonce,now,row.id,current.revision,user.id,saved.revision,h.worldClockId,clock.revision,...journey.branches.guard.args,...role.args,...cpuLosses.guard.args),S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=? WHERE user_id=? AND ${guard}`,JSON.stringify(h.normalizeGameSave(save,user,now,{clock})),now,user.id,...args),...h.branchProgressStatements(db,user.id,save,now,guard,args,{resolvedElapsedMs:journey.resolvedElapsedMs}),...h.covertIncidentStatements(db,user.id,save,now,guard,args),...extraStatements(guard,args),...cpuLosses.statements(guard,args)];
 const personal=h.staffPersonalProgressStatement?await h.staffPersonalProgressStatement(db,user,save,now,guard,args,journey.game.getStaffPersonalProgress?.()):null;if(personal)statements.push(personal);
 if(h.saveAchievements)for(const event of h.saveAchievements(journey.before,save))statements.push(h.achievementStatement(db,user.id,event,now,guard,args));
 await db.batch(statements);return (await S(db,'SELECT status FROM battle_marches WHERE id=?',row.id).first())?.status==='cancelled';
}
export async function replayMarch(ctx,row,deviceId,idempotent=true){
 const {db,user,now,helpers:h}=ctx,clock=await h.getWorldClock(db,now),snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),user,deviceId,now),dto=marchDto(row,clock,now),result=row.result_json?JSON.parse(row.result_json):null;
 return{...snapshot,accepted:row.status==='marching',marching:row.status==='marching',march:dto,battle:result?.battle||null,idempotent};
}
