import assert from 'node:assert/strict';
import {harness,settleFieldMarch} from './test-support.mjs';
import {fixture,post,row,save,count} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {playerNameKey} from './player-names.js';

const SOURCE='sento_gosho',TARGET={kind:'castle',castleId:'nijo'};
const isCommit=ss=>ss.some(s=>s.sql.includes('INSERT INTO covert_requests'));
const body=(h,p,extra={})=>({requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,campaignId:save(h,p).state.walking.campaignId,sequence:save(h,p).state.covert.sequence,...extra});
const act=(h,p,action,extra={},expected=200)=>h.api('/covert/'+action,post(p,body(h,p,extra),expected)).then(r=>r.data);
async function setup(h,{cloistered=false}={}){
 const holder=await fixture(h,cloistered?'派遣する法皇':'派遣する上皇'),other=await fixture(h,'通常の領主',{startCastle:'kawagoe'}),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'sento-dispatch-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);
 if(cloistered)h.sql.prepare('INSERT INTO court_cloistered_emperors VALUES(?,?,?,1)').run(holder.user.id,term,h.now);
 const snapshot=(await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}))).data;
 assert(snapshot.user.isSento);assert.equal(snapshot.save.state.home,SOURCE);return{holder,other};
}
async function align(h,p){
 const snapshot=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
 if(snapshot.save.state.worldClock.elapsedMs===snapshot.clock.elapsedMs)return snapshot;
 const game=GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isSento:snapshot.user.isSento,isAdmin:snapshot.user.isAdmin,isStaff:snapshot.user.isStaff,isDeputy:snapshot.user.isDeputy,staffBase:snapshot.staffBase,maintenanceAuthority:snapshot.maintenanceAuthority,courtEstateProjection:snapshot.courtEstateProjection,branchAuthority:{resolvedElapsedMs:snapshot.branchResolvedElapsedMs}});
 const advanced=game.applyWorldClock(snapshot.clock,{maxSeconds:86400,deferCycleSettlement:true});assert(advanced.ok&&!advanced.pending&&!advanced.settlementRequired);
 return(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snapshot.revision,save:JSON.parse(game.exportSave())}})).data;
}
async function finish(h,p,action,request,response){
 for(let leg=0;leg<2;leg++){
  assert.equal(response.march.status,'marching');h.now+=response.march.remainingMs;
  await h.api('/marches?deviceId='+p.deviceId,{token:p.token});await h.api('/sync/lease',post(p,{deviceId:p.deviceId}));
  response=(await h.api('/covert/'+action,post(p,request))).data;assert(response.idempotent);
  if(response.march.status!=='marching')return response;
  assert.equal(response.march.phase,'returning');
 }
 assert.fail('Both travel legs must settle at the existing deadlines');
}
async function dispatch(h,p,{mode='station',count=40,target=TARGET}={}){
 const request=body(h,p,{sourceCastleId:SOURCE,count,mode,target}),departure=(await h.api('/covert/dispatch',post(p,request))).data;
 return{request,departure,result:await finish(h,p,'dispatch',request,departure)};
}
let checks=0,calls=0,maxBindings=0;
async function scope(name,run){const h=harness(),statement=h.db.statement.bind(h.db);h.db.statement=(sql,args)=>{maxBindings=Math.max(maxBindings,args.length);assert(args.length<=100);return statement(sql,args);};try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Sento dispatch tests must not contact a live service');};
try{
 for(const cloistered of [false,true])await scope((cloistered?'cloistered':'retired')+' holders hire court units once at foot-soldier costs without changing existing sources',async h=>{
  const {holder,other}=await setup(h,{cloistered}),before=save(h,holder),request=body(h,holder,{sourceCastleId:SOURCE,count:100});
  const health=(await h.api('/health')).data;assert.equal(health.features.sentoKugeDispatch,true);
  assert(!Object.hasOwn(before.state.covert.reserves,SOURCE));assert(!Object.hasOwn(save(h,other).state.covert.reserves,SOURCE));
  const result=(await h.api('/covert/hire',post(holder,request))).data,source=result.covert.sources.find(s=>s.castleId===SOURCE),after=save(h,holder);
  assert.equal(source.unitType,'kuge');assert.equal(source.unitName,'公家');assert.equal(source.reserve,100);assert.equal(result.result.goldCost,100);assert.equal(result.result.foodCost,100);assert.deepEqual(source.hireCost,{gold:1,rice:1});
  assert.equal(after.state.resources.gold,before.state.resources.gold-100);assert.equal(after.state.resources.rice,before.state.resources.rice-100);assert.equal(after.state.command,before.state.command-1);assert.equal(after.state.troops,before.state.troops);
  assert.equal(result.covert.targets.filter(t=>t.kind==='castle').length,129);assert(!result.covert.targets.some(t=>t.kind==='castle'&&t.castleId===SOURCE));
  const committed=row(h,holder).save_json,replay=(await h.api('/covert/hire',post(holder,request))).data;assert(replay.idempotent);assert.deepEqual(replay.result,result.result);assert.equal(row(h,holder).save_json,committed);assert.equal(count(h,'covert_requests'),1);
  assert.equal((await act(h,other,'hire',{sourceCastleId:SOURCE,count:1},409)).error.code,'COVERT_SOURCE_UNAVAILABLE');
  assert.equal((await act(h,holder,'hire',{sourceCastleId:SOURCE,count:20000},409)).error.code,'COVERT_CAPACITY');
  assert(!Object.hasOwn(save(h,other).state.covert.reserves,SOURCE));
 });

 await scope('court scouting keeps both travel legs private and unchanged by target rename or stale inventory import',async h=>{
  const {holder,other}=await setup(h);await act(h,holder,'hire',{sourceCastleId:SOURCE,count:100});
  const initial=save(h,holder),targetSave=row(h,other).save_json,mailCount=count(h,'mail_campaigns'),request=body(h,holder,{sourceCastleId:SOURCE,count:40,mode:'scout',target:{kind:'player',playerId:other.user.id,castleId:'kawagoe'}});
  const outbound=(await h.api('/covert/dispatch',post(holder,request))).data;assert.equal(outbound.result.foodCost,28);assert.equal(outbound.covert.sources.find(s=>s.castleId===SOURCE).inTransit,40);assert.equal(outbound.covert.reports.length,0);
  h.sql.prepare('UPDATE users SET name=?,name_key=? WHERE id=?').run('改名した領主',playerNameKey('改名した領主'),other.user.id);
  h.now+=outbound.march.remainingMs;await h.api('/marches?deviceId='+holder.deviceId,{token:holder.token});await align(h,holder);
  const returning=(await h.api('/covert/dispatch',post(holder,request))).data;assert.equal(returning.march.phase,'returning');assert.equal(returning.covert.reports[0].target.playerId,other.user.id);assert.equal(returning.covert.sources.find(s=>s.castleId===SOURCE).reserve,60);
  assert.equal(row(h,other).save_json,targetSave);assert.equal(count(h,'mail_campaigns'),mailCount);
  const canonical=structuredClone(save(h,holder).state.covert),forged=save(h,holder);forged.state.covert=initial.state.covert;
  await h.api('/sync',{method:'PUT',token:holder.token,body:{deviceId:holder.deviceId,revision:row(h,holder).revision,save:forged}});assert.deepEqual(save(h,holder).state.covert,canonical);
  const done=await finish(h,holder,'dispatch',request,returning);assert.equal(done.march.status,'resolved');assert.equal(done.covert.sources.find(s=>s.castleId===SOURCE).reserve,100);assert.equal(done.covert.reports.length,1);assert.equal(count(h,'covert_requests'),2);
 });

 await scope('stationed court units retain their identity and free recall after the holder loses Sento access',async h=>{
  const {holder}=await setup(h);await act(h,holder,'hire',{sourceCastleId:SOURCE,count:100});const {result}=await dispatch(h,holder),station=result.covert.stations[0];
  assert.equal(station.unitType,'kuge');assert.equal(station.unitName,'公家');assert.equal(result.covert.sources.find(s=>s.castleId===SOURCE).reserve,60);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);await align(h,holder);
  const unavailable=(await h.api('/covert',{token:holder.token})).data;assert.equal(unavailable.covert.sources.find(s=>s.castleId===SOURCE).available,false);
  assert.equal((await act(h,holder,'hire',{sourceCastleId:SOURCE,count:1},409)).error.code,'COVERT_SOURCE_UNAVAILABLE');
  assert.equal((await act(h,holder,'dispatch',{sourceCastleId:SOURCE,count:1,mode:'scout',target:TARGET},409)).error.code,'COVERT_SOURCE_UNAVAILABLE');
  const before=save(h,holder),request=body(h,holder,{stationId:station.id}),returning=(await h.api('/covert/recall',post(holder,request))).data;
  assert.equal(returning.result.foodCost,0);assert.equal(returning.result.commandCost,0);assert.deepEqual(save(h,holder).state.resources,before.state.resources);
  const done=await finish(h,holder,'recall',request,returning);assert.equal(done.covert.stations.length,0);assert.equal(done.covert.sources.find(s=>s.castleId===SOURCE).reserve,100);assert.equal(done.covert.sources.find(s=>s.castleId===SOURCE).available,false);
 });

 await scope('a real attack on Sento unlocks exactly one existing counterattack and keeps palace protection',async h=>{
  const {holder,other}=await setup(h);await act(h,holder,'hire',{sourceCastleId:SOURCE,count:100});const {result}=await dispatch(h,holder),station=result.covert.stations[0];await align(h,other);
  const protectedBefore=save(h,holder).state.castles[SOURCE],attack=(await h.api('/field/attack',post(other,{targetPlayerId:holder.user.id,targetCastleId:SOURCE,troops:1000,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:other.deviceId,expectedRevision:row(h,other).revision}))).data;
  const hit=await settleFieldMarch(h,other,attack);assert.equal(hit.battleMode,'reward');assert.deepEqual(hit.defenderLost,{troops:0,garrison:0});await align(h,holder);assert.equal(save(h,holder).state.castles[SOURCE].owner,protectedBefore.owner);
  const visible=(await h.api('/covert',{token:holder.token})).data.covert,incident=visible.incidents.find(i=>i.id===hit.id);assert(incident?.available);assert.equal(incident.sourceCastleId,SOURCE);assert(incident.stationIds.includes(station.id));
  const request=body(h,holder,{stationId:station.id,incidentId:hit.id}),counter=(await h.api('/covert/retaliate',post(holder,request))).data;assert(counter.result.battle);assert.equal(counter.result.foodCost,66);assert.equal(counter.result.battle.attackPower,80);assert.equal(counter.result.battle.captured,false);
  const committed=row(h,holder).save_json;assert((await h.api('/covert/retaliate',post(holder,request))).data.idempotent);assert.equal(row(h,holder).save_json,committed);
  await act(h,holder,'retaliate',{stationId:station.id,incidentId:hit.id},409);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM covert_requests WHERE incident_id=?').get(hit.id).n,1);
 });

 for(const phase of ['hire','dispatch'])await scope('losing retirement authority during '+phase+' rolls back inventory, fees and receipts',async h=>{
  const {holder}=await setup(h);if(phase==='dispatch')await act(h,holder,'hire',{sourceCastleId:SOURCE,count:100});
  const before=save(h,holder),receipts=count(h,'covert_requests'),request=body(h,holder,{sourceCastleId:SOURCE,count:10,...(phase==='dispatch'?{mode:'station',target:TARGET}:{})});
  h.beforeBatch=ss=>{if(!isCommit(ss))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);};
  const denied=(await h.api('/covert/'+phase,post(holder,request,409))).data;assert.equal(denied.error.code,'COVERT_STATE_CHANGED');assert.equal(count(h,'covert_requests'),receipts);assert.deepEqual(save(h,holder).state.resources,before.state.resources);assert.deepEqual(save(h,holder).state.covert,before.state.covert);
 });

 await scope('a lost committed dispatch response recovers the same court units without duplicate fees',async h=>{
  const {holder}=await setup(h);await act(h,holder,'hire',{sourceCastleId:SOURCE,count:100});const request=body(h,holder,{sourceCastleId:SOURCE,count:40,mode:'station',target:TARGET}),before=save(h,holder);
  h.afterBatch=ss=>{if(!isCommit(ss))return;h.afterBatch=null;throw Error('lost committed dispatch response');};
  await h.api('/covert/dispatch',post(holder,request,500));assert.equal(count(h,'covert_requests'),2);
  const committed=save(h,holder),replayed=(await h.api('/covert/dispatch',post(holder,request))).data;assert(replayed.idempotent);assert.equal(replayed.march.status,'marching');assert.equal(replayed.covert.sources.find(s=>s.castleId===SOURCE).reserve,60);assert.deepEqual(save(h,holder).state.resources,committed.state.resources);assert.equal(committed.state.resources.rice,before.state.resources.rice-42);
  const done=await finish(h,holder,'dispatch',request,replayed);assert.equal(done.covert.stations.length,1);assert.equal(done.covert.stations[0].unitType,'kuge');assert.equal(count(h,'covert_requests'),2);
 });
 console.log(checks+' Sento court dispatch API scenarios passed ('+calls+' local requests; max '+maxBindings+' D1 parameters).');
}finally{globalThis.fetch=network;}
