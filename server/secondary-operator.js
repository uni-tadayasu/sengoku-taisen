import {isNabeshima} from './nabeshima.js';
import {readSecondaryReward,applySecondaryReward,SECONDARY_REWARD} from './secondary-reward.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {ensureResidency,initialResidencyStatements,prepareResidencyCpuLosses} from './residency.js';
import {advanceReservedMarch} from './marches.js';
import {allSql} from './sql-conditions.js';
const S=(db,sql,...args)=>db.prepare(sql).bind(...args),R=result=>result?.results||[];
const BASE='muromachi_dono',ADMIN="EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=?)";
const GATE='EXISTS(SELECT 1 FROM secondary_role_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const iso=value=>value==null?null:new Date(Number(value)).toISOString();

async function ensureState(db){await S(db,'INSERT INTO secondary_operator_state(id) VALUES(1) ON CONFLICT(id) DO NOTHING').run();}
async function current(ctx){
  await ensureState(ctx.db);
  const {db,helpers:h,now}=ctx,state=await S(db,'SELECT * FROM secondary_operator_state WHERE id=1').first();
  const holder=state.user_id?await h.getUser(db,state.user_id):null;
  return {ok:true,revision:Number(state.revision),secondaryOperator:holder?{...h.mapUser(holder,now),appointedAt:iso(state.appointed_at),baseId:BASE,baseName:'室町殿'}:null};
}
async function change(ctx){
  const {db,user,request,now,helpers:h}=ctx,body=await h.readBody(request);
  await ensureState(db);
  if(!body||Object.keys(body).some(key=>!['targetPlayerId','action','requestId','expectedRevision'].includes(key))||!['appoint','dismiss'].includes(body.action)||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)h.fail(400,'INVALID_INPUT','サブサブ運営の任命・解雇と確認済みの更新番号を指定してください。');
  const targetId=h.idField(body.targetPlayerId,'対象の領主'),requestId=h.idField(body.requestId,'操作番号'),appoint=body.action==='appoint';
  if(targetId===user.id)h.fail(400,'INVALID_TARGET','運営本人をサブサブ運営には変更できません。');
  const digest=await h.hash(JSON.stringify([targetId,body.action,body.expectedRevision]));
  const prior=async()=>{const row=await S(db,'SELECT request_hash FROM secondary_role_requests WHERE actor_id=? AND request_id=? AND '+ADMIN,user.id,requestId,user.id).first();if(row&&row.request_hash!==digest)h.fail(409,'REQUEST_ID_REUSED','この操作番号は別の任命・解雇に使われています。');return row;};
  const respond=async idempotent=>({...await current(ctx),action:body.action,idempotent});
  if(await prior())return respond(true);
  const target=await h.getUser(db,targetId);if(!target)h.fail(404,'PLAYER_NOT_FOUND','対象の領主が見つかりません。');
  if(target.is_admin)h.fail(400,'INVALID_TARGET','運営本人をサブサブ運営には変更できません。');
  if(appoint&&(target.is_staff||target.is_deputy||target.is_sento||target.ban_active||target.expulsion_pending))h.fail(409,'SECONDARY_TARGET_INELIGIBLE','京都御所の役職・BAN・追放後の拠点未選択を解消してから任命してください。');
  if(appoint&&await S(db,"SELECT 1 AS occupied FROM court_retirement_holders WHERE kind='retired-emperor'").first())h.fail(409,'COURT_RETIRED_EMPEROR_OCCUPIED','上皇は定員1人です。現在の上皇の在位中は、新しいサブサブ運営を任命できません。');
  const state=await S(db,'SELECT * FROM secondary_operator_state WHERE id=1').first();
  if(Number(state.revision)!==body.expectedRevision||appoint&&state.user_id||!appoint&&state.user_id!==targetId)h.fail(409,'SECONDARY_CHANGED',appoint?'現在のサブサブ運営を解雇してから、新しいサブサブ運営を任命してください。':'サブサブ運営の在任状況が変わりました。最新の状態を確認してください。');
  await ensureResidency(db,now);
  const clock=await h.getWorldClock(db,now);let row=appoint?await h.ensureStaffCampaign(db,target,now,clock):await h.getSyncRow(db,targetId);
  const firstCampaign=appoint&&!row?.save_json;
  if(!firstCampaign&&!row?.save_json)h.fail(409,'SECONDARY_SAVE_REQUIRED','室町殿の進行を確認できません。最新の状態を確認してください。');
  if(!firstCampaign&&!target.ban_active)row=await h.settlePlayerCycle(db,row,target,now,clock,{deferActive:false});
  const raw=firstCampaign?null:JSON.parse(row.save_json);
  const busy=await S(db,"SELECT 1 AS found FROM battle_marches WHERE actor_id=? AND status='marching' UNION ALL SELECT 1 FROM covert_states WHERE actor_id=? AND json_array_length(state_json,'$.dispatches')>0 LIMIT 1",targetId,targetId).first();
  if(busy||GameEngine.activeMarches(raw?.state||{}).length)h.fail(409,'ARMY_MARCHING','対象の領主の進軍・派遣部隊が帰還してから、任命・解雇してください。');
  await h.budget(db,'secondary-role:'+user.id,30,60000,now);
  const backup=await S(db,'SELECT * FROM secondary_campaign_backups WHERE user_id=?',targetId).first();
  const member=await S(db,'SELECT * FROM castle_residents WHERE user_id=?',targetId).first();
  // A registered lord can start directly at Muromachi. No ordinary castle is
  // selected, reserved or granted; the clan home is only a dismissal fallback.
  let initialGame=null;
  if(firstCampaign){
    initialGame=new GameEngine({officers:GAME_OFFICERS,clan:target.clan,isNabeshima:isNabeshima(target),isSecondaryOperator:true});
    const anchored=initialGame.applyWorldClock(clock);
    if(!anchored.ok||anchored.pending)h.fail(409,'CLOCK_STALE','共通時刻を確認してから任命してください。');
  }
  const originalHome=appoint?member?.castle_id||raw?.state.home||globalThis.SENGOKU_DATA.clans.find(clan=>clan.name===initialGame.state.clan)?.home||'kiyosu':backup?.original_home;
  const nonce=crypto.randomUUID(),targetRole=appoint?h.roleCommitGuard(target):{sql:"EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=? AND term_id=?)",args:[targetId,target.secondary_term]},actorRole=h.roleCommitGuard(user);
  const future={...target,is_secondary_operator:appoint?1:0,secondary_term:appoint?nonce:null,secondary_return_home:originalHome};
  // Settle production and upkeep under the old appointment before changing
  // home; an appointment cannot claim past Muromachi income or lose paid buffs.
  const journey=firstCampaign?{game:initialGame,save:JSON.parse(initialGame.exportSave()),branches:await h.branchStateGuard(db,targetId,initialGame.state.walking.campaignId),resolvedElapsedMs:clock.elapsedMs}:await advanceReservedMarch({...ctx,user:target},row,clock),normalized=journey.save;
  const cpuLosses=await prepareResidencyCpuLosses(db,{userId:targetId,events:journey.game.takeHomeDefenseLosses?.()||[],now,state:normalized.state});
  const engine=GameEngine.fromSave(normalized,GAME_OFFICERS,{isNabeshima:isNabeshima(target),totsukaExpiresElapsedMs:target.totsuka_expires_ms,isMilitaryOfficer:!!target.is_military_officer,isSento:!!target.is_sento,isCloisteredEmperor:!!target.is_cloistered_emperor,isSecondaryOperator:appoint,secondaryReturnHome:originalHome});
  if(!appoint&&backup){const old=JSON.parse(backup.save_json).state.castles[engine.state.home],home=engine.state.castles[engine.state.home];if(old)for(const key of ['wall','level'])home[key]=Math.min(key==='level'?engine.castleLevelLimit(engine.state.home):32,Math.max(home[key],old[key]));}
  const save=h.normalizeGameSave(JSON.parse(engine.exportSave()),future,now,{reading:true,clock});save.savedAt=iso(now);save.state.realtime.running=clock.running&&!save.state.gameOver;
  // The grant is committed with the appointment receipt and personal save.
  const reward=appoint?{...SECONDARY_REWARD,earned:true,earnedAt:now}:await readSecondaryReward(db,targetId);
  applySecondaryReward(save,reward,h.fail);
  const receipt={targetPlayerId:targetId,action:body.action,revision:body.expectedRevision+1,homeCastleId:save.state.home,createdAt:iso(now)};
  const gateArgs=[user.id,requestId,nonce],targetEligibility=appoint?"NOT EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor') AND NOT EXISTS(SELECT 1 FROM deputy_operator_state WHERE user_id=?) AND NOT EXISTS(SELECT 1 FROM staff_members WHERE user_id=?) AND NOT EXISTS(SELECT 1 FROM player_bans WHERE user_id=? AND active=1) AND NOT EXISTS(SELECT 1 FROM player_expulsions WHERE user_id=? AND pending=1)":"1=1";
  // Court/estate proofs expand nested views. The journey proof is already
  // packed; wrapping it in a second scalar SELECT exceeds D1's depth limit.
  // Keep all proofs alongside each other in one balanced atomic fence.
  const commitGuard=allSql([
    'ds.id=1','ds.revision=?',"COALESCE(ds.user_id,'')=?",'COALESCE(ps.revision,0)=?',firstCampaign?'ps.save_json IS NULL':'ps.save_json IS NOT NULL',
    actorRole.sql,targetRole.sql,journey.branches.guard.sql,cpuLosses.guard.sql,
    "EXISTS(SELECT 1 FROM world_clock WHERE id='world-v1' AND revision=?)",targetEligibility,
    "NOT EXISTS(SELECT 1 FROM battle_marches WHERE actor_id=? AND status='marching')",
    "NOT EXISTS(SELECT 1 FROM covert_states WHERE actor_id=? AND json_array_length(state_json,'$.dispatches')>0)"
  ]);
  const statements=[S(db,`INSERT INTO secondary_role_requests(actor_id,request_id,target_id,action,request_hash,commit_token,result_json,created_at)
    SELECT ?,?,?,?,?,?,?,? FROM secondary_operator_state ds LEFT JOIN player_saves ps ON ps.user_id=?
    WHERE ${commitGuard}
    ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING request_id`,user.id,requestId,targetId,body.action,digest,nonce,JSON.stringify(receipt),now,targetId,body.expectedRevision,state.user_id||'',row?.revision||0,...actorRole.args,...targetRole.args,...journey.branches.guard.args,...cpuLosses.guard.args,clock.revision,...(appoint?[targetId,targetId,targetId,targetId]:[]),targetId,targetId),
    ...cpuLosses.statements(GATE,gateArgs),
    // Settle the last interval under the departing 上皇's exact old term before
    // clearing that authority; the normal save trigger intentionally cannot
    // observe an already-dismissed holder.
    ...(!appoint&&journey.resolvedElapsedMs>(raw?.state.worldClock?.elapsedMs??Infinity)?[S(db,`INSERT INTO muromachi_production_segments(source_id,term_id,source_revision,before_json,through_elapsed_ms,created_at)
      SELECT ?,?,?,?,?,? WHERE ${GATE} AND NOT EXISTS(SELECT 1 FROM player_bans WHERE user_id=? AND active=1)
      ON CONFLICT(source_id,term_id,source_revision) DO NOTHING`,targetId,state.term_id,Number(row.revision)+1,row.save_json,journey.resolvedElapsedMs,now,...gateArgs,targetId)]:[]),
    S(db,`UPDATE secondary_operator_state SET user_id=?,term_id=?,revision=revision+1,appointed_by=?,appointed_at=?,updated_at=? WHERE id=1 AND ${GATE}`,appoint?targetId:null,appoint?nonce:null,appoint?user.id:null,appoint?now:null,now,...gateArgs),
    ...(appoint?[S(db,`INSERT INTO muromachi_production_state(source_id,term_id,processed_elapsed_ms,updated_at) SELECT ?,?,?,? WHERE ${GATE} ON CONFLICT(source_id,term_id) DO NOTHING`,targetId,nonce,clock.elapsedMs,now,...gateArgs)]:[]),
    ...(appoint?[S(db,`INSERT INTO secondary_campaign_backups(user_id,term_id,original_home,save_json,active,updated_at) SELECT ?,?,?,?,1,? WHERE ${GATE} ON CONFLICT(user_id) DO UPDATE SET term_id=excluded.term_id,original_home=excluded.original_home,save_json=excluded.save_json,active=1,updated_at=excluded.updated_at`,targetId,nonce,originalHome,JSON.stringify(normalized),now,...gateArgs)]:[S(db,`UPDATE secondary_campaign_backups SET active=0,updated_at=? WHERE user_id=? AND ${GATE}`,now,targetId,...gateArgs)]),
    S(db,`UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=lord_epoch+1,revision=revision+1 WHERE lord_user_id=? AND ${GATE}`,targetId,...gateArgs),
    S(db,`DELETE FROM castle_residents WHERE user_id=? AND ${GATE}`,targetId,...gateArgs),
    S(db,`UPDATE castle_residency_meta SET revision=revision+1 WHERE id=1 AND ${GATE}`,...gateArgs),
    S(db,`INSERT INTO player_saves(user_id,save_json,revision,cycle_index,cycle_home,updated_at,cycle_commit,lease_expires_at)
      SELECT ?,?,1,?,?,?,?,0 WHERE ${GATE}
      ON CONFLICT(user_id) DO UPDATE SET save_json=excluded.save_json,revision=player_saves.revision+1,cycle_index=excluded.cycle_index,cycle_home=excluded.cycle_home,updated_at=excluded.updated_at,cycle_commit=excluded.cycle_commit,writer_device_id=NULL,writer_device_name=NULL,lease_expires_at=0`,targetId,JSON.stringify(save),save.state.cycle.index,save.state.home,now,nonce,...gateArgs)
  ];
  statements.push(...h.branchProgressStatements(db,targetId,save,now,GATE,gateArgs,{resolvedElapsedMs:journey.resolvedElapsedMs}),...h.covertIncidentStatements(db,targetId,save,now,GATE,gateArgs));
  if(!appoint)statements.push(...await initialResidencyStatements(db,{user:future,save,now,gateSql:GATE,gateArgs}));
  const result=await db.batch(statements);
  if(!R(result[0]).length){if(!(await h.getUser(db,user.id))?.is_admin)h.fail(403,'ADMIN_REQUIRED','任命権が変更されました。');if(await prior())return respond(true);h.fail(409,'SECONDARY_CHANGED','役職・拠点・保存が更新されました。最新の状態を確認してください。');}
  return respond(false);
}

export async function handleSecondaryOperator(ctx){
  const {helpers:h}=ctx;const primary=await h.getUser(ctx.db,ctx.user.id);if(!primary?.is_admin)h.fail(403,'ADMIN_REQUIRED','サブサブ運営の任命・解雇は運営本人だけが行えます。');
  if(ctx.method==='GET')return current(ctx);
  if(ctx.method==='POST')return change(ctx);
  h.fail(404,'NOT_FOUND','そのサブサブ運営操作は見つかりませんでした。');
}
