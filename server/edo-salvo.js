import {isNabeshima} from './nabeshima.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {maintenanceContext,protectMaintenance} from './maintenance.js';
import {branchStateGuard,branchProgressStatements} from './branches.js';
import {guardLordSupport,prepareResidencyCpuLosses} from './residency.js';
import {activeMarches,restoreServerMarch,marchRecord,marchDto,serverMarchMarker,insertEdoSalvoMarch,MAX_EDO_ACTIVE_MARCHES} from './marches.js';
import {allSql} from './sql-conditions.js';

const S=(db,sql,...args)=>db.prepare(sql).bind(...args);
const KIND='edo_salvo',MAX_TARGETS=35;
const GATE="EXISTS(SELECT 1 FROM reward_requests WHERE actor_id=? AND request_id=? AND kind='edo_salvo' AND commit_token=?)";
const clone=value=>JSON.parse(JSON.stringify(value));

function input(raw,h){
 const fields=['requestId','deviceId','expectedRevision','campaignId','targets','troops','tactic','confirmationKey'];
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!fields.includes(key)))h.fail(400,'INVALID_INPUT','一斉攻撃の送信内容を確認してください。');
 const body={};
 for(const key of ['requestId','deviceId','campaignId']){body[key]=h.idField(raw[key],key);if(body[key].length>90)h.fail(400,'INVALID_INPUT','操作番号が長すぎます。');}
 if(!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)h.fail(400,'INVALID_INPUT','保存の更新番号を確認してください。');
 if(!Array.isArray(raw.targets)||!raw.targets.length||raw.targets.length>MAX_TARGETS)h.fail(400,'INVALID_SALVO_TARGETS','一斉攻撃の拠点を1〜35件で選んでください。');
 body.targets=raw.targets.map(target=>{
  if(!target||typeof target!=='object'||Array.isArray(target)||Object.keys(target).some(key=>!['kind','targetId'].includes(key))||!['castle','branch'].includes(target.kind))h.fail(400,'INVALID_SALVO_TARGETS','天下地図の城か支拠点を選んでください。');
  return{kind:target.kind,targetId:h.idField(target.targetId,'攻撃先')};
 });
 if(new Set(body.targets.map(target=>target.kind+':'+target.targetId)).size!==body.targets.length)h.fail(400,'DUPLICATE_SALVO_TARGET','同じ拠点を重複して選ぶことはできません。');
 if(!Number.isSafeInteger(raw.troops)||raw.troops<300*body.targets.length||raw.troops>1000000*body.targets.length||raw.troops>GameEngine.ASSET_CAP)h.fail(400,'INVALID_TROOP_AMOUNT','総兵数は1拠点あたり300〜1,000,000人の範囲で指定してください。');
 if(typeof raw.tactic!=='string'||!globalThis.SENGOKU_DATA.tactics.some(tactic=>tactic.id===raw.tactic))h.fail(400,'INVALID_TACTIC','一斉攻撃の戦法を選んでください。');
 if(typeof raw.confirmationKey!=='string'||!raw.confirmationKey.length||raw.confirmationKey.length>20000)h.fail(400,'INVALID_SALVO_CONFIRMATION','確認した攻撃先・兵数・消費を送信してください。');
 return{...body,expectedRevision:raw.expectedRevision,troops:raw.troops,tactic:raw.tactic,confirmationKey:raw.confirmationKey};
}

async function prior(ctx,requestId,digest){
 const row=await S(ctx.db,'SELECT * FROM reward_requests WHERE actor_id=? AND request_id=?',ctx.user.id,requestId).first();
 if(row&&(row.kind!==KIND||row.request_hash!==digest))ctx.helpers.fail(409,'REQUEST_ID_REUSED','この操作番号は別の指示に使用されています。');
 return row;
}

async function response(ctx,record,deviceId,idempotent){
 const {db,user,helpers:h}=ctx;await h.requireAccountAccess(db,user);
 const current=await h.getUser(db,user.id),now=Date.now(),clock=await h.getWorldClock(db,now),receipt=JSON.parse(record.result_json);
 const found=await S(db,'SELECT * FROM battle_marches WHERE actor_id=? AND id IN(SELECT value FROM json_each(?))',user.id,JSON.stringify(receipt.marchIds)).all();
 const byId=new Map((found.results||[]).map(row=>[row.id,row]));
 const marches=receipt.marchIds.map(id=>byId.get(id)).filter(Boolean).map(row=>marchDto(row,clock,now));
 const snapshot=await h.syncSnapshot(db,await h.getSyncRow(db,user.id),current,deviceId,now);
 return{...snapshot,accepted:marches.some(march=>march.status==='marching'),marching:marches.some(march=>march.status==='marching'),salvo:receipt,result:receipt,marches,idempotent};
}

export async function handleEdoSalvo(ctx){
 const {db,user,now,helpers:h}=ctx;await h.requireAccountAccess(db,user);
 if(ctx.method!=='POST')h.fail(404,'NOT_FOUND','その一斉攻撃の操作は見つかりませんでした。');
 const body=input(await h.readBody(ctx.request),h),digest=await h.hash(JSON.stringify([KIND,body.campaignId,body.targets,body.troops,body.tactic,body.confirmationKey]));
 const old=await prior(ctx,body.requestId,digest);if(old)return response(ctx,old,body.deviceId,true);
 if(!user.is_admin)h.fail(403,'EDO_SALVO_REQUIRED','一斉攻撃は江戸城の領主だけが使用できます。');
 const saved=await h.settleWriterCycle(db,user,body.deviceId,body.expectedRevision,now),clock=await h.getWorldClock(db,now);
 if(!clock.running)h.fail(409,'WORLD_PAUSED','共通時間が停止中です。');
 const save=h.normalizeGameSave(JSON.parse(saved.save_json),user,now,{reading:true,clock});
 if(save.state.home!=='edo'||save.state.castles.edo?.owner!==save.state.clan)h.fail(403,'EDO_SALVO_REQUIRED','江戸城を本拠とする領主だけが一斉攻撃できます。');
 if(save.state.walking.campaignId!==body.campaignId)h.fail(409,'MARCH_SCOPE_CHANGED','物語が切り替わりました。現在の本拠へ同期してください。');
 if(!save.state.worldClock||Math.abs(clock.elapsedMs-save.state.worldClock.elapsedMs)>15000)h.fail(409,'CLOCK_STALE','本拠と共通時計を同期してから出陣してください。');
 const existing=await activeMarches(db,user.id);await restoreServerMarch(db,user.id,save);
 if(existing.length+body.targets.length>MAX_EDO_ACTIVE_MARCHES)h.fail(409,'EDO_SALVO_LIMIT','進軍中の部隊が到着してから、次の一斉攻撃を指定してください。');
 const branches=await branchStateGuard(db,user.id,body.campaignId);
 await h.reconcileBranchProgress(db,user.id,save,clock);await h.reconcileCovertProgress(db,user.id,save);
 const maintenanceAuthority=protectMaintenance(branches,await maintenanceContext(db,user.id,save,clock));
 if(maintenanceAuthority.hasMore||maintenanceAuthority.asOfElapsedMs>clock.elapsedMs)h.fail(409,'CLOCK_STALE','維持費の時間経過を同期しています。最新の保存へ同期してください。');
 const estate=await h.courtEstateContext(db,user,save,clock,now),imperial=await h.courtImperialAuthority(db,user);
 const game=GameEngine.fromSave(save,GAME_OFFICERS,{courtEstateProjection:estate.projection,infrastructureProjection:estate.infrastructureProjection,totsukaExpiresElapsedMs:user.totsuka_expires_ms,isMilitaryOfficer:!!user.is_military_officer,isSecondaryOperator:!!user.is_secondary_operator,isSento:!!user.is_sento,isCloisteredEmperor:!!user.is_cloistered_emperor,isNabeshima:isNabeshima(user),isAdmin:!!user.is_admin,isDeputy:!!user.is_deputy,isStaff:!!user.is_staff,isCourtProtected:!!user.is_court_protected,isCourtEmperor:imperial.isCourtEmperor,isCourtRegent:imperial.isCourtRegent,maintenanceAuthority,branchAuthority:{resolvedElapsedMs:branches.resolvedElapsedMs}});
 const advanced=game.applyWorldClock(clock,{maxSeconds:86400,deferCycleSettlement:true});
 if(!advanced.ok||advanced.pending||advanced.courtEstatePending||advanced.settlementRequired)h.fail(409,'CLOCK_STALE','共通時計と本拠を同期してください。');
 const result=game.departEdoSalvo(body.targets,{troops:body.troops,tactic:body.tactic,confirmationKey:body.confirmationKey});
 if(!result.ok)h.fail(409,result.code||'EDO_SALVO_UNAVAILABLE',result.message);
 const nonce=crypto.randomUUID(),records=[],replacements=new Map(),courts=[];
 const childPrefix='salvo_'+(await h.hash(body.requestId)).slice(0,48);
 for(let index=0;index<result.marches.length;index++){
  const native=clone(result.marches[index]),nativeId=native.id,target=body.targets[index];
  courts.push(await h.courtAttackAuthority(db,user,native.sourceCastleId,native.targetCastleId));
  const childBody={kind:target.kind,targetId:target.targetId,sourceCastleId:'edo',tactic:body.tactic,troops:native.troops,campaignId:body.campaignId,requestId:childPrefix+'_'+index,deviceId:body.deviceId,expectedRevision:body.expectedRevision};
  const record=marchRecord({user,requestId:childBody.requestId,kind:target.kind,save,travel:native.travel,targetName:result.allocations[index].name,troops:native.troops,tactic:body.tactic,foodCost:native.foodCost,clock,now,digest,payload:{body:childBody,nativeMarch:native,edoSalvoRequestId:body.requestId,edoSalvoToken:nonce}});
  native.id=record.id;native.departedElapsedMs=record.departed_ms;native.arrivesElapsedMs=record.arrives_ms;
  const payload=JSON.parse(record.payload_json);payload.nativeMarch=native;record.payload_json=JSON.stringify(payload);
  records.push(record);replacements.set(nativeId,serverMarchMarker(record));
 }
 GameEngine.setActiveMarches(game.state,GameEngine.activeMarches(game.state).map(march=>replacements.get(march.id)||march));
 const next=h.normalizeGameSave(JSON.parse(game.exportSave()),user,now,{clock});
 const cpuLosses=await prepareResidencyCpuLosses(db,{userId:user.id,events:game.takeHomeDefenseLosses?.()||[],now,state:next.state});
 const receipt={requestId:body.requestId,edoSalvoId:result.edoSalvoId,campaignId:body.campaignId,targets:body.targets,troops:result.troops,foodCost:result.foodCost,commandCost:result.commandCost,marchIds:records.map(row=>row.id),allocations:result.allocations.map((allocation,index)=>({kind:allocation.kind,targetId:allocation.targetId,name:allocation.name,troops:allocation.troops,foodCost:allocation.foodCost,army:allocation.army,marchId:records[index].id})),message:`江戸城から${records.length}拠点へ一斉に出陣しました。`};
 const guards=[guardLordSupport(h.roleCommitGuard(user),user),estate.guard,branches.guard,cpuLosses.guard,...courts.filter(guard=>guard.sql!=='1=1')];
 const guard=allSql([
  "EXISTS(SELECT 1 FROM player_saves WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>? AND json_extract(save_json,'$.state.home')='edo' AND json_extract(save_json,'$.state.walking.campaignId')=?)",
  'EXISTS(SELECT 1 FROM world_clock WHERE id=? AND revision=? AND running=1)',
  "(SELECT COUNT(*) FROM battle_marches WHERE actor_id=? AND status='marching')=?",
  "NOT EXISTS(SELECT 1 FROM battle_marches march WHERE march.actor_id=? AND march.status='marching' AND NOT EXISTS(SELECT 1 FROM json_each(?) expected WHERE json_extract(expected.value,'$[0]')=march.id AND json_extract(expected.value,'$[1]')=march.revision))",
  ...guards.map(guard=>guard.sql)
 ]);
 const guardArgs=[user.id,saved.revision,body.deviceId,now,body.campaignId,h.worldClockId,clock.revision,user.id,existing.length,user.id,JSON.stringify(existing.map(march=>[march.id,march.revision])),...guards.flatMap(guard=>guard.args)];
 const gateArgs=[user.id,body.requestId,nonce];
 await h.budget(db,'edo-salvo:'+user.id,30,60000,now);
 const statements=[S(db,`INSERT INTO reward_requests(actor_id,request_id,request_hash,kind,campaign_id,result_json,commit_token,created_at)
  SELECT ?,?,?,?,?,?,?,? WHERE ${guard} ON CONFLICT(actor_id,request_id) DO NOTHING`,user.id,body.requestId,digest,KIND,body.campaignId,JSON.stringify(receipt),nonce,now,...guardArgs),
  ...records.map(record=>insertEdoSalvoMarch(db,record,GATE,gateArgs)),
  S(db,`UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=?,lease_expires_at=? WHERE user_id=? AND ${GATE}`,JSON.stringify(next),now,now+h.syncLease,user.id,...gateArgs),
  ...branchProgressStatements(db,user.id,next,now,GATE,gateArgs,{resolvedElapsedMs:clock.elapsedMs}),
  ...h.covertIncidentStatements(db,user.id,next,now,GATE,gateArgs),...cpuLosses.statements(GATE,gateArgs)
 ];
 await db.batch(statements);
 const committed=await prior(ctx,body.requestId,digest);
 if(!committed){await h.requireAccountAccess(db,user);h.fieldWriter(await h.getSyncRow(db,user.id),body.deviceId,body.expectedRevision,Date.now());h.fail(409,'EDO_SALVO_CHANGED','出陣前の本拠・部隊・資格が更新されました。内容を確認し直してください。');}
 return response(ctx,committed,body.deviceId,committed.commit_token!==nonce);
}
