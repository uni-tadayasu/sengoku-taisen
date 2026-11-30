// Actual Worker + SQLite transaction checks. No production data or requests.
import assert from 'node:assert/strict';
import {harness,syncFieldWriter} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {marchRecord,insertMarch} from './marches.js';
import {mapTroopRecallContext} from './map-troop-recall.js';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';

const reports=[],failures=[],clone=x=>structuredClone(x);
const cid=(h,p)=>save(h,p).state.walking.campaignId;
const all=(h,table,field,p)=>h.sql.prepare(`SELECT * FROM ${table} WHERE ${field}=? ORDER BY rowid`).all(p.user.id);
const stable=(h,p)=>clone({saved:row(h,p),branches:all(h,'branch_states','actor_id',p),movement:all(h,'troop_transfer_states','actor_id',p),marches:all(h,'battle_marches','actor_id',p),covert:all(h,'covert_states','actor_id',p),covertRequests:all(h,'covert_requests','actor_id',p),vacant:all(h,'vacant_garrisons','actor_id',p),alliance:all(h,'alliance_units','owner_id',p),receipts:all(h,'branch_deployment_requests','actor_id',p)});
const status=async(h,p)=>(await h.api('/branches?deviceId='+p.deviceId,{token:p.token})).data;
async function body(h,p,extra={}){const snapshot=await status(h,p);return{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,campaignId:cid(h,p),sequence:snapshot.sequence,homeCastleId:snapshot.mapTroopRecall.homeCastleId,confirmationKey:snapshot.mapTroopRecall.confirmationKey,...extra};}
const recall=async(h,p,request,expected=200)=>(await h.api('/branches/recall-all-map-troops',post(p,request||await body(h,p),expected))).data;
function write(h,p,value){h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(value),p.user.id);}
function garrison(h,p,id,troops=100){h.sql.prepare('INSERT INTO vacant_garrisons(actor_id,campaign_id,castle_id,troops,sequence,updated_at) VALUES(?,?,?,?,1,?)').run(p.user.id,cid(h,p),id,troops,h.now);}
function allianceUnit(h,p,id,{troops=70,marchId=null,operationId=null,state='stationed',phase='outbound'}={}){
 h.sql.prepare("INSERT INTO alliance_units(id,guild_id,owner_id,owner_epoch,castle_id,kind,state,troops,sent,expires_at,created_at,home_castle_id,travel_phase,march_id,operation_id) VALUES(?,'test-guild',?,0,'inuyama',?,?,?,?,?,?,?, ?,?,?)").run(id,p.user.id,operationId?'rally':'aid',state,troops,troops,h.now+3600000,h.now,save(h,p).state.home,phase,marchId,operationId);
}
function seedHoldings(h,p){
 const branch={id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:300};
 updateSave(h,p,s=>{s.castles[s.home].troops=1200;s.castles.nijo.owner=s.clan;s.castles.nijo.troops=800;s.branches=[branch];s.troops=4000;s.command=5;});
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,1,?,?,?)').run(p.user.id,cid(h,p),JSON.stringify({branches:[branch],jobs:[]}),save(h,p).state.worldClock.elapsedMs,h.now);
}
function seedCovert(h,p){
 const g=GameEngine.fromSave(save(h,p),GAME_OFFICERS);g.state.covert.reserves.nijo=200;
 const station=g.dispatchCovert('nijo',{kind:'castle',castleId:'uchijo'},40,'station',{requestId:'map-station-'+p.user.id});assert(station.ok,station.message);
 const outbound=g.departCovertDispatch('nijo',{kind:'castle',castleId:'himeji'},30,'scout',{requestId:'map-outbound-'+p.user.id});assert(outbound.ok,outbound.message);
 const remote=g.dispatchCovert('nijo',{kind:'castle',castleId:'nagoya'},20,'station',{requestId:'map-remote-'+p.user.id});assert(remote.ok,remote.message);
 const returning=g.recallCovert(remote.result.stationId,{requestId:'map-returning-'+p.user.id});assert(returning.ok,returning.message);
 for(const d of g.state.covert.dispatches)d.authority='server';
 for(const receipt of g.state.covert.history)if(receipt.march)receipt.march.authority='server';
 g.state.command=5;const value=JSON.parse(g.exportSave());write(h,p,value);
 h.sql.prepare('INSERT INTO covert_states(actor_id,campaign_id,sequence,state_json,updated_at) VALUES(?,?,?,?,?)').run(p.user.id,cid(h,p),value.state.covert.sequence,JSON.stringify(value.state.covert),h.now);
 for(const d of value.state.covert.dispatches){const receipt=value.state.covert.history.find(r=>r.requestId===d.requestId);assert(receipt);h.sql.prepare('INSERT INTO covert_requests(actor_id,request_id,campaign_id,sequence,action,request_hash,commit_token,result_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(p.user.id,d.requestId,cid(h,p),d.sequence,receipt.action,'seed:'+d.id,'seed:'+d.id,JSON.stringify(receipt),h.now);}
 return value.state.covert;
}
async function seedMarch(h,p,{kind='field',target='inuyama',troops=500,operationId=null}={}){
 const saved=save(h,p),clock=(await h.api('/world-clock')).data.clock,travel=globalThis.SengokuTravel.plan({sourceCastleId:saved.state.home,targetCastleId:target});
 const record=marchRecord({user:p.user,requestId:crypto.randomUUID(),kind,save:saved,travel,targetName:target,troops,tactic:'balanced',foodCost:70,clock,now:h.now,digest:crypto.randomUUID(),payload:operationId?{rally:{operationId,units:[],marchId:null}}:{}});
 if(operationId){const payload=JSON.parse(record.payload_json);payload.rally.marchId=record.id;record.payload_json=JSON.stringify(payload);}
 await h.db.batch([insertMarch(h.db,record,'1=1',[])]);
 const marker=JSON.parse(record.payload_json).marker;GameEngine.setActiveMarches(saved.state,[...GameEngine.activeMarches(saved.state),marker]);if(kind!=='rally')saved.state.troops-=troops;write(h,p,saved);return record;
}
async function mixed(h,p){seedHoldings(h,p);const covert=seedCovert(h,p);garrison(h,p,'himeji',100);allianceUnit(h,p,'au_test_'+p.user.id);const march=await seedMarch(h,p);return{covert,march};}
async function rally(h){
 const leader=await fixture(h,'集結の主将',{startCastle:'kiyosu'}),ally=await fixture(h,'集結の参加者',{startCastle:'inuyama'}),enemy=await fixture(h,'集結の目標',{startCastle:'okazaki'});
 const guild=(await h.api('/guild',post(leader,{name:'一括帰還の同盟'}))).data.guild.id;await h.api('/guild/join',post(ally,{guildId:guild}));
 const command=async(p,path,extra)=>(await h.api('/alliance/'+path,post(p,{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...extra}))).data;
 const operationId=(await command(leader,'operations/create',{kind:'attack',title:'帰還する集結部隊',targetPlayerId:enemy.user.id,castleId:'okazaki',tactic:'balanced',startsAt:h.now,expiresAt:h.now+3600000})).result.operationId;
 const own=await command(leader,'rally/join',{operationId,troops:500}),other=await command(ally,'rally/join',{operationId,troops:700});
 h.now+=Math.max(own.result.travel.durationMs,other.result.travel.durationMs);await h.api('/alliance',{token:leader.token});await syncFieldWriter(h,leader);await syncFieldWriter(h,ally);
 const departure=await command(leader,'rally/launch',{operationId});assert.equal(departure.march.troops,1200);
 return{leader,ally,enemy,departure,operationId,ownUnit:own.result.unitId,otherUnit:other.result.unitId};
}
async function scope(name,run){const h=harness(),batch=h.db.batch.bind(h.db);let maxBindings=0,maxStatements=0;h.db.batch=statements=>{maxStatements=Math.max(maxStatements,statements.length);for(const s of statements){maxBindings=Math.max(maxBindings,s.params.length);assert(s.params.length<=100,'D1 binding limit');}return batch(statements);};try{await run(h);reports.push({name,calls:h.calls,maxBindings,maxStatements});console.log('PASS '+name);}catch(error){failures.push(name);console.error('FAIL '+name+'\n'+error.stack);}finally{h.close();}}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Map recall tests must not contact production');};
try{
 await scope('one inventory batch reads the complete recall ledger without separate database requests',async h=>{
  const p=await fixture(h,'一括帰還の読取',{holdings:['nijo']});await mixed(h,p);
  const batch=h.db.batch.bind(h.db);let batches=0,statements=0,directReads=0;
  h.db.batch=queries=>{batches++;statements+=queries.length;return batch(queries);};
  h.beforeStatement=()=>{directReads++;};
  const current=save(h,p),context=await mapTroopRecallContext(h.db,p.user.id,cid(h,p),current);
  h.db.batch=batch;h.beforeStatement=null;
  assert.equal(batches,1);assert.equal(statements,4);assert.equal(directReads,0);
  assert.equal(context.marches.length,1);assert(context.covert);assert.equal(context.vacant.length,1);assert.equal(context.alliance.length,1);
  assert.equal(GameEngine.activeMarches(current.state)[0].id,context.marches[0].id);
  assert.deepEqual(current.state.covert,JSON.parse(context.covert.state_json));
 });

 await scope('the accepted POST alone supplies the complete authoritative save and exact cancelled journey receipts',async h=>{
  const p=await fixture(h,'帰還を直ちに反映',{holdings:['nijo']}),prepared=await mixed(h,p),reviewed=await status(h,p);
  const request={requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,campaignId:reviewed.campaignId,sequence:reviewed.sequence,homeCastleId:reviewed.mapTroopRecall.homeCastleId,confirmationKey:reviewed.mapTroopRecall.confirmationKey};
  const calls=h.calls,response=await recall(h,p,request);assert.equal(h.calls,calls+1,'No follow-up sync GET is needed to observe the committed return');
  assert(response.ok&&response.result.ok);assert.equal(response.idempotent,false);assert.equal(response.user.id,p.user.id);
  assert.equal(response.revision,row(h,p).revision);assert.equal(response.writerDeviceId,p.deviceId);assert.equal(response.writable,true);assert(Date.parse(response.leaseExpiresAt)>h.now);
  assert.equal(response.save.state.troops,reviewed.mapTroopRecall.destinationAfter);assert.equal(response.save.state.troops,save(h,p).state.troops);
  assert.equal(GameEngine.activeMarches(response.save.state).length,0);assert.equal(response.save.state.covert.dispatches.length,0);assert.equal(response.save.state.covert.stations.length,0);
  for(const key of ['clock','maintenanceAuthority','courtEstateProjection','entitlements','staffBase','cloisteredReward','branchResolvedElapsedMs','branchState','parents','sequence','campaignId'])assert(Object.hasOwn(response,key),key+' is required for immediate authoritative adoption');
  assert.equal(response.maintenanceAuthority.campaignId,request.campaignId);assert.equal(response.campaignId,request.campaignId);assert.equal(response.clock.id,response.save.state.worldClock.id);
  const restored=GameEngine.fromSave(response.save,GAME_OFFICERS,{isAdmin:response.user.isAdmin,isStaff:response.user.isStaff,isDeputy:response.user.isDeputy,isSento:response.user.isSento,isCourtProtected:response.user.isCourtProtected,staffBase:response.staffBase,maintenanceAuthority:response.maintenanceAuthority,courtEstateProjection:response.courtEstateProjection,branchAuthority:{resolvedElapsedMs:response.branchResolvedElapsedMs}});
  const advanced=restored.applyWorldClock(response.clock);assert(advanced.ok&&!advanced.pending&&!advanced.courtEstatePending);assert.equal(restored.state.troops,response.save.state.troops);
  assert.deepEqual(response.result.completedMarches.map(m=>m.id),[prepared.march.id]);assert(response.result.completedMarches.every(m=>m.status==='cancelled'&&Number.isSafeInteger(m.resolvedElapsedMs)));
  assert.deepEqual(response.result.sources.filter(s=>s.kind==='covert-dispatch').map(s=>s.id).sort(),prepared.covert.dispatches.map(d=>'covert-dispatch:'+d.id).sort());
  const committed=stable(h,p),replay=await recall(h,p,request);assert(replay.idempotent);assert.deepEqual(replay.result,response.result);assert.equal(replay.save.state.troops,response.save.state.troops);assert.deepEqual(stable(h,p),committed);
 });

 await scope('a reviewed sequence may be submitted directly but stale branch metadata is rejected without changing troops',async h=>{
  const p=await fixture(h,'帰還確認の更新競合',{holdings:['nijo']});await mixed(h,p);const request=await body(h,p);
  h.sql.prepare('UPDATE branch_states SET sequence=sequence+1 WHERE actor_id=? AND campaign_id=?').run(p.user.id,request.campaignId);
  const before=stable(h,p),result=await recall(h,p,request,409);assert.equal(result.error.code,'BRANCH_STATE_CHANGED');assert.deepEqual(stable(h,p),before);
 });

 await scope('all personal map inventories return atomically without refunding costs or changing other owners',async h=>{
  const p=await fixture(h,'全地図の帰還',{holdings:['nijo']}),other=await fixture(h,'別の領主',{startCastle:'matsumoto'});await mixed(h,p);garrison(h,other,'osaka',150);allianceUnit(h,other,'au_other',{troops:90});
  const otherBefore=stable(h,other),before=save(h,p),quote=(await status(h,p)).mapTroopRecall;
  assert(quote.ok,quote.reason);assert.match(quote.confirmationKey,/^[a-f0-9]{64}$/);assert.equal(quote.totalTroops,2970);assert.equal(quote.specialTroops,90);assert.equal(quote.allianceCount,1);assert.equal(quote.vacantCount,1);assert.equal(quote.marchCount,1);
  const result=await recall(h,p),after=save(h,p);assert.equal(result.result.totalReturnedTroops,3060);assert.equal(after.state.troops,6470);assert.equal(after.state.command,before.state.command-1);assert.deepEqual(after.state.resources,before.state.resources);assert.deepEqual(after.state.stats,before.state.stats);
  assert.equal(after.state.castles[after.state.home].troops,0);assert.equal(after.state.castles.nijo.troops,0);assert.equal(after.state.branches[0].stationedTroops,0);assert.equal(after.state.covert.reserves.nijo,200);assert.equal(after.state.covert.stations.length,0);assert.equal(after.state.covert.dispatches.length,0);assert.equal(GameEngine.activeMarches(after.state).length,0);
  assert.equal(all(h,'vacant_garrisons','actor_id',p)[0].troops,0);assert.equal(all(h,'alliance_units','owner_id',p)[0].state,'claimed');assert.equal(all(h,'alliance_units','owner_id',p)[0].troops,0);assert.equal(all(h,'battle_marches','actor_id',p)[0].status,'cancelled');assert.deepEqual(JSON.parse(all(h,'battle_marches','actor_id',p)[0].result_json).refund,{troops:500,rice:0,command:0});
  assert(all(h,'covert_requests','actor_id',p).every(r=>{const receipt=JSON.parse(r.result_json);return receipt.status==='cancelled'&&receipt.recalled&&!receipt.accepted;}));assert.equal(all(h,'branch_deployment_requests','actor_id',p).length,1);assert.deepEqual(stable(h,other),otherBefore);
  const snapshot=(await h.api('/sync?deviceId='+p.deviceId,{token:p.token})).data;assert.equal(snapshot.save.state.troops,6470);assert.equal(snapshot.save.state.covert.reserves.nijo,200);assert.equal((await status(h,p)).mapTroopRecall.totalReturnedTroops,0);
  assert.equal(h.sql.prepare('SELECT vacant_troops,alliance_troops FROM external_troop_accounts WHERE user_id=?').get(p.user.id).vacant_troops,0);assert.equal(h.sql.prepare('SELECT vacant_troops,alliance_troops FROM external_troop_accounts WHERE user_id=?').get(p.user.id).alliance_troops,0);
  assert.equal((await h.api('/health')).data.features.bulkMapTroopRecall,true);
 });

 await scope('real outgoing attack is cancelled before arrival with no battle, loot or defender mutation',async h=>{
  const p=await fixture(h,'進軍を取りやめる',{startCastle:'kiyosu'}),enemy=await fixture(h,'帰還相手',{startCastle:'inuyama'});
  const departure=(await h.api('/field/attack',post(p,{targetPlayerId:enemy.user.id,targetCastleId:'inuyama',troops:500,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision}))).data;
  assert(departure.marching);const before=save(h,p),defender=clone(row(h,enemy));await recall(h,p);const after=save(h,p);assert.deepEqual(after.state.resources,before.state.resources);assert.equal(after.state.command,before.state.command-1);assert.deepEqual(clone(row(h,enemy)),defender);
  h.now+=departure.march.remainingMs+1;const marches=(await h.api('/marches?deviceId='+p.deviceId,{token:p.token})).data;assert.equal(marches.active.length,0);assert.equal(marches.history.find(m=>m.id===departure.march.id).status,'cancelled');assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM field_battles').get().n,0);assert.deepEqual(clone(row(h,enemy)),defender);
 });

 await scope('a rally leader receives only owned contributions while other members retain their returning soldiers',async h=>{
  const{leader,ally,enemy,departure,ownUnit,otherUnit,operationId}=await rally(h),quote=(await status(h,leader)).mapTroopRecall,before=save(h,leader).state.troops,otherBefore=save(h,ally).state.troops,enemyBefore=clone(row(h,enemy));
  assert(quote.rallyWithdrawal);assert.equal(quote.sources.find(s=>s.id==='march:'+departure.march.id).troops,0);assert.equal(quote.sources.find(s=>s.id==='alliance:'+ownUnit).troops,500);
  await recall(h,leader);assert.equal(save(h,leader).state.troops,before+quote.totalTroops);assert.equal(save(h,ally).state.troops,otherBefore);assert.equal(h.sql.prepare('SELECT state FROM alliance_units WHERE id=?').get(ownUnit).state,'claimed');
  const remaining=h.sql.prepare('SELECT * FROM alliance_units WHERE id=?').get(otherUnit);assert.equal(remaining.troops,700);assert.equal(remaining.state,'returning');assert.equal(remaining.march_id,null);assert.equal(h.sql.prepare('SELECT status FROM alliance_operations WHERE id=?').get(operationId).status,'cancelled');assert.deepEqual(clone(row(h,enemy)),enemyBefore);
 });

 await scope('withdrawing from another leader’s frozen rally cannot duplicate troops or allow a stale attack',async h=>{
  const{leader,ally,enemy,departure,ownUnit,otherUnit}=await rally(h),quote=(await status(h,ally)).mapTroopRecall,leaderBefore=clone(row(h,leader)),enemyBefore=clone(row(h,enemy));
  assert(quote.rallyWithdrawal);assert.equal(quote.marchCount,0);assert.equal(quote.sources.find(s=>s.id==='alliance:'+otherUnit).troops,700);await recall(h,ally);assert.deepEqual(clone(row(h,leader)),leaderBefore);
  const returned=save(h,ally).state.troops;assert.equal(h.sql.prepare('SELECT state FROM alliance_units WHERE id=?').get(otherUnit).state,'claimed');
  h.now+=departure.march.remainingMs+1;const settled=(await h.api('/marches?deviceId='+leader.deviceId,{token:leader.token})).data;assert.equal(settled.history.find(m=>m.id===departure.march.id).status,'cancelled');assert.equal(h.sql.prepare('SELECT troops FROM alliance_units WHERE id=?').get(ownUnit).troops,500);assert.equal(h.sql.prepare('SELECT state FROM alliance_units WHERE id=?').get(ownUnit).state,'returning');assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM field_battles').get().n,0);assert.equal(save(h,ally).state.troops,returned);assert.deepEqual(clone(row(h,enemy)),enemyBefore);
 });

 await scope('returning scout receipts keep original paid costs after compact history eviction',async h=>{
  const p=await fixture(h,'長期帰還の履歴',{holdings:['nijo']});seedHoldings(h,p);const covert=seedCovert(h,p),outbound=covert.dispatches.find(d=>d.phase==='outbound'),record=h.sql.prepare('SELECT result_json FROM covert_requests WHERE actor_id=? AND request_id=?').get(p.user.id,outbound.requestId),original=JSON.parse(record.result_json);
  const travel=globalThis.SengokuTravel.plan({sourceCastleId:outbound.targetCastleId,targetCastleId:outbound.sourceCastleId});Object.assign(outbound,{phase:'returning',foodCost:0,commandCost:0,departedElapsedMs:5000,arrivesElapsedMs:5000+travel.durationMs,travel});covert.history=[];
  h.sql.prepare('UPDATE covert_states SET state_json=? WHERE actor_id=?').run(JSON.stringify(covert),p.user.id);updateSave(h,p,s=>{s.covert=covert;});await recall(h,p);
  const finished=JSON.parse(h.sql.prepare('SELECT result_json FROM covert_requests WHERE actor_id=? AND request_id=?').get(p.user.id,outbound.requestId).result_json);assert.equal(finished.foodCost,original.foodCost);assert.equal(finished.commandCost,original.commandCost);assert.equal(finished.createdElapsedMs,original.createdElapsedMs);assert.equal(finished.status,'cancelled');assert.equal(finished.recalled,true);
 });

 await scope('strict inputs, capacity and command checks reject the whole plan',async h=>{
  await h.api('/branches/recall-all-map-troops',{method:'POST',body:{},expected:401});const p=await fixture(h,'一括帰還の条件',{holdings:['nijo']});await mixed(h,p);
  for(const extra of [{confirmationKey:''},{confirmationKey:'not-a-token'},{sources:[]},{externalSources:[]},{authoritative:true},{troops:1},{commandCost:0}])await recall(h,p,await body(h,p,extra),400);
  const changed=await recall(h,p,await body(h,p,{homeCastleId:'nijo'}),409);assert.equal(changed.error.code,'TROOP_HOME_CHANGED');
  updateSave(h,p,s=>{s.troops=GameEngine.ASSET_CAP-1000;});let request=await body(h,p),before=stable(h,p);assert.equal((await recall(h,p,request,409)).error.code,'TROOP_CAPACITY');assert.deepEqual(stable(h,p),before);
  updateSave(h,p,s=>{s.troops=5000;s.command=0;});request=await body(h,p);before=stable(h,p);assert.equal((await recall(h,p,request,409)).error.code,'MAP_TROOP_RECALL_UNAVAILABLE');assert.deepEqual(stable(h,p),before);
 });

 await scope('confirmation binds every external source and commit-time races cannot credit stale troops',async h=>{
  for(const kind of ['vacant','new-vacant','alliance','covert','march']){
   h.resetRates();const p=await fixture(h,'帰還競合'+kind,{holdings:['nijo']});await mixed(h,p);const request=await body(h,p);let expected;
   h.beforeBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;
    if(kind==='vacant')h.sql.prepare('UPDATE vacant_garrisons SET troops=troops-1,sequence=sequence+1 WHERE actor_id=?').run(p.user.id);
    if(kind==='new-vacant')garrison(h,p,'osaka',1);
    if(kind==='alliance')h.sql.prepare('UPDATE alliance_units SET troops=troops-1,revision=revision+1 WHERE owner_id=?').run(p.user.id);
    if(kind==='covert')h.sql.prepare('UPDATE covert_states SET sequence=sequence+1 WHERE actor_id=?').run(p.user.id);
    if(kind==='march')h.sql.prepare("UPDATE battle_marches SET status='cancelled',revision=revision+1 WHERE actor_id=?").run(p.user.id);
    expected=stable(h,p);
   };
   await recall(h,p,request,409);assert(expected,kind);assert.deepEqual(stable(h,p),expected,kind);
  }
  const p=await fixture(h,'確認後の兵数変更',{holdings:['nijo']});await mixed(h,p);const request=await body(h,p);h.sql.prepare('UPDATE alliance_units SET troops=troops-1,revision=revision+1 WHERE owner_id=?').run(p.user.id);const before=stable(h,p);
  assert.equal((await recall(h,p,request,409)).error.code,'MAP_TROOP_RECALL_CHANGED');assert.deepEqual(stable(h,p),before);
 });

 await scope('duplicate requests, a lost response and database rollback preserve all ledgers exactly once',async h=>{
  const p=await fixture(h,'全地図再送',{holdings:['nijo']});await mixed(h,p);const request=await body(h,p);let inner;
  h.beforeBatch=async statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.beforeBatch=null;inner=await recall(h,p,request);};
  const outer=await recall(h,p,request);assert(!inner.idempotent);assert(outer.idempotent);assert.deepEqual(outer.result,inner.result);assert.equal(all(h,'branch_deployment_requests','actor_id',p).length,1);const committed=stable(h,p);assert((await recall(h,p,{...request,expectedRevision:0,deviceId:'another-reader'})).idempotent);assert.deepEqual(stable(h,p),committed);
  assert.equal((await recall(h,p,{...request,confirmationKey:'a'.repeat(64)},409)).error.code,'REQUEST_ID_REUSED');
  const second=await fixture(h,'全地図保存失敗',{holdings:['nijo']});await mixed(h,second);const next=await body(h,second),before=stable(h,second);
  h.sql.exec("CREATE TEMP TRIGGER stop_map_recall BEFORE UPDATE OF troops ON vacant_garrisons WHEN NEW.troops=0 BEGIN SELECT RAISE(ABORT,'map recall test rollback'); END");await recall(h,second,next,500);h.sql.exec('DROP TRIGGER stop_map_recall');assert.deepEqual(stable(h,second),before);
  h.afterBatch=statements=>{if(!statements[0]?.sql.includes('INSERT INTO branch_deployment_requests'))return;h.afterBatch=null;throw Error('map recall test response lost');};await recall(h,second,next,500);const accepted=stable(h,second);assert((await recall(h,second,next)).idempotent);assert.deepEqual(stable(h,second),accepted);
 });

 await scope('1024 special stations, every castle depot and 50 alliance units stay within D1 query bounds',async h=>{
  const p=await fixture(h,'最大配置の一括帰還',{holdings:['nijo']});seedHoldings(h,p);const covert=seedCovert(h,p),template=covert.stations[0];
  covert.stations=Array.from({length:1024},(_,i)=>({...clone(template),id:'cs_mass_'+i,count:1,deploymentSequence:i}));covert.dispatches=[];covert.reserves.nijo=0;covert.sequence=1500;
  h.sql.prepare('UPDATE covert_states SET sequence=?,state_json=? WHERE actor_id=?').run(covert.sequence,JSON.stringify(covert),p.user.id);updateSave(h,p,s=>{s.covert=covert;s.command=5;});
  for(const castle of globalThis.SENGOKU_DATA.castles)garrison(h,p,castle.id,1);
  for(let i=0;i<50;i++)allianceUnit(h,p,'au_mass_'+i,{troops:1});
  for(const target of ['inuyama','matsumoto','himeji'])await seedMarch(h,p,{target,troops:300});
  const current=await status(h,p),quote=current.mapTroopRecall;assert(quote.ok,quote.reason);assert.equal(quote.specialTroops,1024);assert.equal(quote.confirmationKey.length,64);assert.equal(quote.allianceCount,50);assert.equal(quote.vacantCount,globalThis.SENGOKU_DATA.castles.length);assert(quote.sourceCount>1200);assert(Buffer.byteLength(JSON.stringify(current))<2*1024*1024);
  const before=save(h,p).state.troops,result=await recall(h,p);assert.equal(result.save.state.troops,before+quote.totalTroops);assert.equal(result.save.state.covert.reserves.nijo,1024);assert.equal(result.save.state.covert.stations.length,0);assert(all(h,'vacant_garrisons','actor_id',p).every(row=>row.troops===0));assert(all(h,'alliance_units','owner_id',p).every(row=>row.state==='claimed'&&row.troops===0));assert(all(h,'battle_marches','actor_id',p).every(row=>row.status==='cancelled'));
 });
}finally{globalThis.fetch=originalFetch;}
console.log(JSON.stringify({ok:!failures.length,groups:reports.length,failures,calls:reports.reduce((sum,r)=>sum+r.calls,0),maxBindings:Math.max(0,...reports.map(r=>r.maxBindings)),maxStatements:Math.max(0,...reports.map(r=>r.maxStatements)),productionRequests:0},null,2));
if(failures.length)process.exitCode=1;
