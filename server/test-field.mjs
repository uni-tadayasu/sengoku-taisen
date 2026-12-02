import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const h=harness(),{api,sql:database,env,db}=h;
const tick=milliseconds=>{h.now+=milliseconds;};
const base=h.fresh();
const post=(token,body,expected=200)=>({method:'POST',token,body,expected});
const write=(token,deviceId,revision,save,expected=200)=>({method:'PUT',token,body:{deviceId,revision,save},expected});
const session=async name=>(await api('/session',post(null,{name,clan:'織田家'}))).data;
const lease=async (token,deviceId,takeOver=false)=>(await api('/sync/lease',post(token,{deviceId,deviceName:deviceId,takeOver}))).data;
const presence=async (token,deviceId,online)=>(await api('/presence',post(token,{deviceId,deviceName:deviceId,online}))).data;

const getClock=async()=>(await api('/world-clock')).data.clock;
const snapshot=async player=>(await api('/sync?deviceId='+player.deviceId,{token:player.token})).data;
async function advanceControl(player){
  const value=await snapshot(player),game=GameEngine.fromSave(value.save,GAME_OFFICERS,{isAdmin:value.user.isAdmin,isStaff:value.user.isStaff,staffBase:value.staffBase,maintenanceAuthority:value.maintenanceAuthority,branchAuthority:{resolvedElapsedMs:value.branchResolvedElapsedMs}});
  const result=game.applyWorldClock(value.clock,{maxSeconds:86400,deferCycleSettlement:true});assert(result.ok&&!result.pending&&!result.settlementRequired);return game;
}
async function upload(player) {
  await lease(player.token,player.deviceId);
  let prior=await snapshot(player);const current=await getClock();
  while(prior.save&&prior.save.state.cycle.index<Math.floor(current.elapsedMs/(672*60000)))prior=(await api('/sync/settle',post(player.token,{deviceId:player.deviceId,revision:prior.revision}))).data;
  const save=prior.save||h.fresh(player.initialHome);
  save.state.worldClock={id:current.id,elapsedMs:current.elapsedMs};save.state.turn=Math.floor(current.elapsedMs/60000);save.state.realtime.elapsed=current.elapsedMs%60000/1000;
  if(!prior.save){save.state.resources={gold:30000,rice:50000,wood:20000,stone:20000};save.state.troops=5000;save.state.castles[save.state.home].troops=1500;save.state.command=3;}
  return (await api('/sync',write(player.token,player.deviceId,prior.revision,save))).data;
}
async function player(name,home){const p=await session(name);p.initialHome=home;p.deviceId='device-'+p.user.id;await upload(p);return p;}
const attackBody=(actor,target,revision,requestId=crypto.randomUUID(),troops=3000)=>({targetPlayerId:target.user.id,deviceId:actor.deviceId,expectedRevision:revision,requestId,troops,tactic:'balanced'});
const attack=async (actor,body,expected=200)=>(await api('/field/attack',post(actor.token,body,expected))).data;
const diplomacyBody=(actor,target,revision,action,requestId=crypto.randomUUID())=>({targetPlayerId:target.user.id,deviceId:actor.deviceId,expectedRevision:revision,requestId,action});
const diplomacy=async (actor,body,expected=200)=>(await api('/field/diplomacy',post(actor.token,body,expected))).data;
const me=async p=>(await api('/field/me?deviceId='+p.deviceId,{token:p.token})).data;
const publicBase=async p=>(await api('/field?limit=100')).data.players.find(row=>row.playerId===p.user.id);
const dbSave=p=>JSON.parse(database.prepare('SELECT save_json FROM player_saves WHERE user_id=?').get(p.user.id).save_json);
async function developBase(player,keepLevel,castleLevel) {
  await lease(player.token,player.deviceId);
  const prior=await snapshot(player),save=prior.save;
  save.state.buildings.keep=keepLevel;save.state.castles[save.state.home].level=castleLevel;
  return (await api('/sync',write(player.token,player.deviceId,prior.revision,save))).data;
}
const battles=()=>Number(database.prepare('SELECT COUNT(*) AS n FROM field_battles').get().n);
try {
  const a=await player('共有領主A','kiyosu'),b=await player('共有領主B','inuyama'),c=await player('共有領主C','okazaki'),admin=await session('共有地図の運営');admin.deviceId='operator-device';
  await api('/admin/claim',post(admin.token,{key:env.SENGOKU_ADMIN_KEY}));await upload(admin);
  const missing=await session('未保存の領主');missing.deviceId='missing-save';
  await presence(a.token,a.deviceId,true);
  const publicList=(await api('/field?limit=2')).data;
  assert.equal(publicList.total,4);assert.equal(publicList.players.length,2);assert(publicList.nextCursor);assert(publicList.players.every(p=>!p.self&&!p.attackable));
  const next=(await api('/field?limit=2&cursor='+publicList.nextCursor)).data;assert.equal(next.players.length,2);assert.equal(next.nextCursor,null);
  const all=(await api('/field?limit=100',{token:a.token})).data;
  assert.deepEqual(new Set(all.players.filter(p=>p.playerId!==admin.user.id).map(p=>p.homeCastleId)),new Set(['kiyosu','inuyama','okazaki']),'each independently admitted castle lord has a public field home');
  assert.equal(all.players.find(p=>p.playerId===admin.user.id).homeCastleId,'edo');assert.equal(all.players.find(p=>p.playerId===admin.user.id).attackable,true);assert.equal(all.players.find(p=>p.playerId===admin.user.id).battleMode,'reward');assert.equal(all.players.find(p=>p.playerId===admin.user.id).capturable,false);
  assert(all.players.find(p=>p.playerId===a.user.id).self);assert(all.players.find(p=>p.playerId===a.user.id).online);
  assert.equal(all.players.find(p=>p.playerId===b.user.id).online,false);assert(all.players.find(p=>p.playerId===b.user.id).attackable);
  assert(all.players.every(p=>p.keepLevel===(p.playerId===admin.user.id?256:base.state.buildings.keep)),'initial uploaded bases publish their completed keep level');
  const publicText=JSON.stringify(publicList);for(const secret of ['token','writer_device','deviceName','resources','save_json','request_hash','commit_token'])assert(!publicText.includes(JSON.stringify(secret)+':'));
  assert((await me(a)).attack.ready);assert.equal((await me(missing)).self,null);assert.equal((await me(missing)).attack.ready,false);
  await api('/field?limit=101',{expected:400});await api('/field/me',{expected:401});
  await api('/field/attack',post(null,attackBody(a,b,1),401));
  assert.equal((await attack(a,attackBody(a,a,1),400)).error.code,'INVALID_TARGET');
  assert.equal((await attack(a,{...attackBody(a,b,1),targetPlayerId:'u_absent'},404)).error.code,'FIELD_PLAYER_NOT_FOUND');
  assert.equal((await attack(a,{...attackBody(a,b,1),deviceId:'other-device'},409)).error.code,'LEASE_REQUIRED');
  assert.equal((await attack(a,attackBody(a,b,0),409)).error.code,'REVISION_CONFLICT');
  await attack(a,{...attackBody(a,b,1),won:true},400);await attack(a,attackBody(a,b,1,crypto.randomUUID(),299),400);
  await attack(a,attackBody(a,b,1,crypto.randomUUID(),100000001),400);await attack(a,{...attackBody(a,b,1),tactic:'forged'},400);
  assert.equal((await attack(a,attackBody(a,b,1,crypto.randomUUID(),10000),409)).error.code,'INSUFFICIENT_FORCE');
  const beforeA=dbSave(a),beforeB=dbSave(b),request=attackBody(a,b,1),departure=await attack(a,request);
  assert.equal(departure.idempotent,false);assert.equal(departure.revision,2);assert.equal(battles(),0);
  tick(departure.march.remainingMs);
  // Independent control engines accrue ordinary income, upkeep and completed
  // work to the actual battle timestamp before either side suffers damage.
  const transit=await advanceControl(a),defenderTransit=await advanceControl(b);
  const arrived=(await api('/marches?deviceId='+a.deviceId,{token:a.token})).data,receipt=arrived.history.find(entry=>entry.id===departure.march.id);assert.equal(receipt?.status,'resolved');const battle=receipt.battle;assert(battle);assert.equal(battle.attackerRevision,3);assert.equal(battle.defenderRevision,2);assert.equal(battles(),1);
  const afterA=dbSave(a),afterB=dbSave(b);
  assert.equal(afterA.state.home,beforeA.state.home);assert.equal(afterB.state.home,beforeB.state.home);
  assert.deepEqual(Object.fromEntries(Object.entries(afterB.state.castles).map(([id,s])=>[id,s.owner])),Object.fromEntries(Object.entries(defenderTransit.state.castles).map(([id,s])=>[id,s.owner])));
  assert(battle.attackerLost<=Math.floor(request.troops*.35));assert(battle.defenderLost.troops<=defenderTransit.state.troops*.1);assert(battle.defenderLost.garrison<=defenderTransit.state.castles[beforeB.state.home].troops*.1);
  assert.equal(afterA.state.troops,transit.state.troops+request.troops-battle.attackerLost);assert.equal(afterB.state.troops,defenderTransit.state.troops-battle.defenderLost.troops);assert.equal(afterB.state.castles[beforeB.state.home].troops,defenderTransit.state.castles[beforeB.state.home].troops-battle.defenderLost.garrison);
  for(const key of ['worldClock','jobs','claimedQuests','magatama','buildings','tech'])assert.deepEqual(afterB.state[key],defenderTransit.state[key],key+' equals ordinary defender progress');
  for(const resource of ['gold','rice','wood','stone']){assert.equal(battle.loot[resource],battle.won?Math.min(Math.floor(defenderTransit.state.resources[resource]*.5),100000000-transit.state.resources[resource]):0);assert.equal(afterB.state.resources[resource],defenderTransit.state.resources[resource]-battle.loot[resource]);assert.equal(afterA.state.resources[resource]+afterB.state.resources[resource],transit.state.resources[resource]+defenderTransit.state.resources[resource]);}
  const replay=await attack(a,request);assert(replay.idempotent);assert.partialDeepStrictEqual(replay.battle,battle);assert.equal(replay.revision,3);assert.equal(battles(),1);assert.deepEqual(dbSave(a),afterA);assert.deepEqual(dbSave(b),afterB);
  assert.equal((await attack(a,{...request,targetPlayerId:c.user.id},409)).error.code,'REQUEST_ID_REUSED');
  assert.equal((await attack(a,attackBody(a,c,3),409)).error.code,'ATTACK_COOLDOWN');
  const immediatelyAvailable=(await api('/field?limit=100',{token:c.token})).data;
  assert.equal(immediatelyAvailable.rules.defenderProtectionMs,0);
  const recentDefender=immediatelyAvailable.players.find(p=>p.playerId===b.user.id);assert.equal(recentDefender.attackable,true);assert.equal(recentDefender.protectedUntilElapsedMs,0);assert.equal(battle.defenderProtectedUntilElapsedMs,0);
  await lease(b.token,b.deviceId);assert.equal((await api('/sync',write(b.token,b.deviceId,1,beforeB,409))).data.error.code,'REVISION_CONFLICT');
  assert.deepEqual(dbSave(b),afterB,'a stale active defender cannot erase the raid');
  assert.equal((await me(a)).battles[0].id,battle.id);assert.equal((await me(b)).battles[0].id,battle.id);assert.equal((await me(c)).battles.length,0);
  assert.equal((await me(a)).attack.remainingCooldownMs,60000);
  tick(60000);assert.equal((await attack(a,attackBody(a,b,battle.attackerRevision),409)).error.code,'LEASE_REQUIRED');
  const aRevision=(await upload(a)).revision,bRevision=(await upload(b)).revision,cRevision=(await upload(c)).revision;
  const replayAfterSave=await attack(a,request);assert(replayAfterSave.idempotent);assert.equal(replayAfterSave.revision,aRevision,'replay returns current save rather than the old operation snapshot');
  const proposal=diplomacyBody(a,b,aRevision,'propose'),proposalCopies=await Promise.all([diplomacy(a,proposal),diplomacy(a,proposal)]),outgoing=proposalCopies[0];assert.equal(outgoing.relationship.status,'outgoing');
  assert.deepEqual(proposalCopies.map(r=>r.idempotent).sort(),[false,true],'concurrent duplicate proposal changes the relation once');
  assert.equal((await me(b)).relationships[0].status,'incoming');
  assert.equal((await diplomacy(a,diplomacyBody(a,b,aRevision,'accept'),409)).error.code,'DIPLOMACY_STATE');
  assert.equal((await diplomacy(c,diplomacyBody(c,a,cRevision,'accept'),409)).error.code,'DIPLOMACY_STATE');
  const accepted=await diplomacy(b,diplomacyBody(b,a,bRevision,'accept'));assert.equal(accepted.relationship.status,'allied');assert.equal(accepted.relationship.remainingMs,360000);
  const repeatedProposal=await diplomacy(a,proposal);assert(repeatedProposal.idempotent);assert.equal(repeatedProposal.relationship.status,'allied');
  assert.equal((await attack(a,attackBody(a,b,aRevision),409)).error.code,'ALLIED_TARGET');
  assert.equal((await diplomacy(a,diplomacyBody(a,b,aRevision,'cancel'),409)).error.code,'DIPLOMACY_STATE');
  assert.equal((await api('/field',{token:a.token})).data.players.find(p=>p.playerId===b.user.id).relationship,'allied');
  await diplomacy(a,diplomacyBody(a,c,aRevision,'propose'));const cancelled=await diplomacy(a,diplomacyBody(a,c,aRevision,'cancel'));assert.equal(cancelled.relationship,null);
  await diplomacy(c,diplomacyBody(c,a,cRevision,'propose'));const reject=diplomacyBody(a,c,aRevision,'reject');assert.equal((await diplomacy(a,reject)).relationship,null);assert((await diplomacy(a,reject)).idempotent);
  await diplomacy(b,diplomacyBody(b,c,bRevision,'propose'));
  const beforeRace=battles(),raceBody=attackBody(b,c,bRevision);
  const [consent,raid]=await Promise.all([
    api('/field/diplomacy',post(c.token,diplomacyBody(c,b,cRevision,'accept'),null)),
    api('/field/attack',post(b.token,raceBody,null))
  ]);
  assert.equal(consent.response.status,200);assert.equal(consent.data.relationship.status,'allied');
  if(raid.response.status===200){
    assert(raid.data.marching);tick(raid.data.march.remainingMs);
    const cancelled=(await api('/marches?deviceId='+b.deviceId,{token:b.token})).data.history.find(m=>m.id===raid.data.march.id);
    assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.battle,null);
  }else{
    assert.equal(raid.response.status,409);assert(['MARCH_STATE_CHANGED','ALLIED_TARGET'].includes(raid.data.error.code));
  }
  assert.equal(battles(),beforeRace,'consenting allies never resolve a battle against each other');
  const d=await player('同時襲撃の守備領主','inabayama');
  const aRev=(await upload(a)).revision,cRev=(await upload(c)).revision,beforeConcurrent=battles();
  const actors=[a,c],concurrent=await Promise.all([attack(a,attackBody(a,d,aRev)),attack(c,attackBody(c,d,cRev))]);
  assert(concurrent.every(x=>x.marching));assert.equal(battles(),beforeConcurrent);
  tick(Math.max(...concurrent.map(x=>x.march.remainingMs)));
  const statuses=async()=>Promise.all(actors.map(p=>api('/marches?deviceId='+p.deviceId,{token:p.token})));
  await statuses();const results=await statuses();
  assert.deepEqual(results.map(x=>x.data.history[0].status),['resolved','resolved']);
  assert.equal(battles(),beforeConcurrent+2);assert.equal((await snapshot(d)).revision,3,'both attacks commit against successive defender revisions');
  assert(results.every(x=>x.data.history[0].battle.defenderProtectedUntilElapsedMs===0));
  const x=await player('原子更新の攻撃領主','ogaki'),y=await player('原子更新の守備領主','odani'),rollbackRequest=attackBody(x,y,1),beforeY=dbSave(y),beforeRollback=battles();
  const reserved=await attack(x,rollbackRequest),escrow=dbSave(x);tick(reserved.march.remainingMs);
  const realBatch=db.batch.bind(db);
  db.batch=statements=>realBatch(statements.some(s=>s.sql.includes('INSERT INTO field_battles'))?[...statements,db.prepare('INSERT INTO missing_failure_injection(value) VALUES(1)')]:statements);
  const marchStatus=async()=>(await api('/marches?deviceId='+x.deviceId,{token:x.token})).data;
  try{const failed=await marchStatus();assert.equal(failed.active[0].id,reserved.march.id);}finally{db.batch=realBatch;}
  assert.deepEqual(dbSave(x),escrow);assert.deepEqual(dbSave(y),beforeY);assert.equal(battles(),beforeRollback);assert.equal(database.prepare('SELECT COUNT(*) AS n FROM field_requests WHERE actor_id=? AND request_id=?').get(x.user.id,rollbackRequest.requestId).n,0);
  const arrivalRetries=await Promise.all([marchStatus(),marchStatus()]);
  assert.deepEqual(arrivalRetries[0].history[0].battle,arrivalRetries[1].history[0].battle);
  const duplicateRetries=await Promise.all([attack(x,rollbackRequest),attack(x,rollbackRequest)]);
  assert(duplicateRetries.every(r=>r.idempotent));assert.deepEqual(duplicateRetries[0].battle,duplicateRetries[1].battle);assert.equal(battles(),beforeRollback+1);
  // Public artwork follows facility development, independently of castle growth.
  const keeper=await player('天守と城郭を区別する領主','nagoya'),staffKeeper=await player('共同天守を表示するスタッフ','osaka');
  await developBase(keeper,17,6);await developBase(staffKeeper,23,12);
  const keeperPublic=await publicBase(keeper),keeperSelf=(await me(keeper)).self;
  for(const projection of [keeperPublic,keeperSelf]){assert.equal(projection.keepLevel,17);assert.equal(projection.level,6);}
  const validKeeper=dbSave(keeper);
  for(const [keep,expected] of [[undefined,1],[null,1],['25',1],[-3,1],[100,32],[12.8,12]]){
    const legacy=structuredClone(validKeeper);if(keep===undefined)delete legacy.state.buildings.keep;else legacy.state.buildings.keep=keep;
    database.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(JSON.stringify(legacy),keeper.user.id);
    const projected=await publicBase(keeper);assert.equal(projected.keepLevel,expected,'legacy keep values have a bounded numeric projection');assert.equal(projected.level,6);
  }
  database.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(JSON.stringify(validKeeper),keeper.user.id);
  await api('/admin/staff',post(admin.token,{targetPlayerId:staffKeeper.user.id,action:'appoint',requestId:crypto.randomUUID()}));
  const staffSnapshot=await snapshot(staffKeeper);assert.equal(staffSnapshot.save.state.buildings.keep,23,'the staff save retains individual development');
  const sharedBase=JSON.parse(database.prepare("SELECT state_json FROM staff_base WHERE id='kyoto_gosho'").get().state_json);
  sharedBase.castleLevel=41;sharedBase.initial.castleLevel=41;sharedBase.buildings.keep=18;sharedBase.initial.buildings.keep=18;
  database.prepare("UPDATE staff_base SET state_json=?,revision=revision+1 WHERE id='kyoto_gosho'").run(JSON.stringify(sharedBase));
  for(const projection of [await publicBase(staffKeeper),(await me(staffKeeper)).self]){
    assert.equal(projection.homeCastleId,'kyoto_gosho');assert.equal(projection.keepLevel,18,'staff use the shared keep, not private development');assert.equal(projection.level,41);
  }
  const incompleteShared=structuredClone(sharedBase);delete incompleteShared.buildings.keep;
  database.prepare("UPDATE staff_base SET state_json=? WHERE id='kyoto_gosho'").run(JSON.stringify(incompleteShared));
  assert.equal((await publicBase(staffKeeper)).keepLevel,1,'a missing shared keep never falls back to private staff development');
  database.prepare("UPDATE staff_base SET state_json=? WHERE id='kyoto_gosho'").run(JSON.stringify(sharedBase));
  await developBase(admin,32,64);
  const operatorPublic=await publicBase(admin),operatorSelf=(await me(admin)).self;
  for(const projection of [operatorPublic,operatorSelf]){
    assert.equal(projection.homeCastleId,'edo');assert.equal(projection.keepLevel,256);assert.equal(projection.level,256);
    const fortification=projection.durability.fortificationFactor;
    const wall=1+256*.11*fortification,castle=1+(256-1)*.04*fortification;
    const discipline=1+dbSave(admin).state.tech.discipline*.06;
    assert.equal(projection.defensePower,Math.round((projection.defenseTroops+200)*wall*discipline*castle*projection.armySummary.rankPower));
  }
  database.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(staffKeeper.user.id);
  const promoted=await publicBase(staffKeeper);assert.equal(Object.hasOwn(promoted,'isAdmin'),false);assert.equal(Object.hasOwn(promoted,'isStaff'),false);assert.equal(promoted.level,256);assert.equal(promoted.keepLevel,256,'the Edo keep follows the current operator role even before the next save');
  database.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(admin.user.id);
  await api('/admin/staff',post(admin.token,{targetPlayerId:staffKeeper.user.id,action:'dismiss',requestId:crypto.randomUUID()}));
  assert.equal((await publicBase(staffKeeper)).keepLevel,23,'dismissal immediately returns the public keep to individual development');

  const large=672*60000+1;tick(large-(await getClock()).elapsedMs);
  const keeperBeforeSettlement=JSON.stringify(dbSave(keeper));
  assert.equal((await publicBase(keeper)).keepLevel,17,'cycle-pending public summaries preserve facility development');
  assert.equal(JSON.stringify(dbSave(keeper)),keeperBeforeSettlement,'public keep projection does not rewrite a player save');
  await upload(a);await upload(b);await upload(keeper);
  assert.equal((await publicBase(keeper)).keepLevel,17);assert.equal((await me(keeper)).self.keepLevel,17,'settlement retains the same completed keep');
  const expired=(await me(a)).relationships;assert(!expired.some(r=>r.targetPlayerId===b.user.id),'alliances expire using monotonic elapsed time across the calendar loop');
  assert.equal((await getClock()).calendar.cycle,2);assert.equal((await me(a)).attack.remainingCooldownMs,0);
  const shared=await getClock();await api('/world-clock',{method:'PATCH',token:admin.token,body:{running:false,revision:shared.revision}});
  assert.equal((await attack(a,attackBody(a,b,(await snapshot(a)).revision),409)).error.code,'WORLD_PAUSED');
  assert((await api('/field',{token:a.token})).data.players.filter(p=>!p.self).every(p=>!p.attackable));
  const formerOperator=dbSave(admin);formerOperator.state.castles.kiyosu.owner='在地衆';formerOperator.state.castles.osaka.owner=formerOperator.state.clan;
  database.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(JSON.stringify(formerOperator),admin.user.id);
  database.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(b.user.id);
  const recovered=(await snapshot(admin)).save.state;
  const publicRecovered=(await api('/field',{token:a.token})).data.players.find(p=>p.playerId===admin.user.id);
  assert.equal(recovered.home,'osaka');assert.equal(publicRecovered.homeCastleId,recovered.home,'revoked-operator map location matches the same owned-castle migration as sync');
  database.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(admin.user.id);
  console.log(JSON.stringify({ok:true,calls:h.calls,battles:battles(),checks:['independent castle lords and public privacy','operator Edo remains uncapturable and permits reward battles','independent public/self keep and castle levels','safe keep fallback and 1–32 bounds','shared staff keep, role changes and operator priority','keep development preserved before and after cycle settlement','active writer and revision checks','server-owned outcome and bounded losses/loot','atomic updates of both saves','replay idempotence and payload reuse rejection','defender stale-save rejection','common-clock attacker cooldown without defender protection','two-sided consent, rejection, cancellation and expiry','attack-versus-consent race','competing raids on one defender','transaction rollback and safe retry','current snapshot on delayed replay','looping calendar settles territory and clears prior diplomacy','global pause blocks attacks','revoked-role public base agrees with sync migration']},null,2));
}finally{h.close();}

