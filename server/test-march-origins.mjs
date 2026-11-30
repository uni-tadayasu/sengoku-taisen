import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture as courtFixture} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {insertMarch,marchRecord,marchDto,serverMarchMarker} from './marches.js';
const post=(p,body,expected=200)=>({method:'POST',token:p.token,body,expected});
const row=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const save=(h,p)=>JSON.parse(row(h,p).save_json);
const count=(h,p)=>h.sql.prepare("SELECT COUNT(*) AS n FROM battle_marches WHERE actor_id=? AND status='marching'").get(p.user.id).n;
const status=async(h,p)=>(await h.api('/marches?deviceId='+p.deviceId,{token:p.token})).data;
async function player(h,name,home='kiyosu',{origins=[]}={}){
 const p=await h.session(name);p.deviceId='origin-'+p.user.id;
 const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data,s=h.fresh(home);
 s.state.troops=10000;s.state.resources.rice=1000000;s.state.army=[];
 for(const id of origins){s.state.castles[id].owner=s.state.clan;s.state.castles[id].troops=1000;}
 s.state.worldClock={id:lease.clock.id,elapsedMs:lease.clock.elapsedMs};s.state.turn=Math.floor(lease.clock.elapsedMs/60000);s.state.realtime.elapsed=lease.clock.elapsedMs%60000/1000;
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:lease.revision,save:s}});return p;
}
const fieldBody=(h,p,t,extra={})=>({targetPlayerId:t.user.id,targetCastleId:save(h,t).state.home,deviceId:p.deviceId,expectedRevision:row(h,p).revision,requestId:crypto.randomUUID(),troops:1000,tactic:'balanced',...extra});
const campaignBody=(h,p,targetId='inuyama',extra={})=>({kind:'castle',targetId,tactic:'balanced',troops:1000,campaignId:save(h,p).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...extra});
let scenarios=0,calls=0;
async function scope(name,fn){const h=harness(),batch=h.db.batch.bind(h.db);h.db.batch=ss=>{for(const s of ss)assert(s.params.length<=100,'D1 binding limit: '+s.params.length);return batch(ss);};try{await fn(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}

await scope('field departure uses the selected occupied castle and keeps its request replay immutable',async h=>{
 const p=await player(h,'領地発の進軍','kiyosu',{origins:['okazaki']}),t=await player(h,'領地発の攻撃先','inuyama'),before=save(h,p),body=fieldBody(h,p,t,{sourceCastleId:'okazaki'}),route=globalThis.SengokuTravel.plan({sourceCastleId:'okazaki',targetCastleId:'inuyama'});
 const accepted=(await h.api('/field/attack',post(p,body))).data;
 assert(accepted.marching);assert.equal(accepted.march.sourceCastleId,'okazaki');assert.equal(accepted.save.state.home,'kiyosu');assert.equal(accepted.march.durationMs,route.durationMs);assert.equal(accepted.march.distanceKm,route.distanceKm);assert.equal(accepted.save.state.troops,before.state.troops-1000);
 const unchanged=row(h,p).save_json,replay=(await h.api('/field/attack',post(p,body))).data;assert(replay.idempotent);assert.equal(replay.march.id,accepted.march.id);assert.equal(row(h,p).save_json,unchanged);
 const changed=(await h.api('/field/attack',post(p,{...body,sourceCastleId:'kiyosu'},409))).data;assert.equal(changed.error.code,'REQUEST_ID_REUSED');assert.equal(row(h,p).save_json,unchanged);
 h.now+=accepted.march.remainingMs;const done=await status(h,p);assert.equal(done.history.find(m=>m.id===accepted.march.id)?.status,'resolved');
});

await scope('unowned or invalid field origins cannot reserve soldiers or spend resources',async h=>{
 const p=await player(h,'領有確認の領主'),t=await player(h,'領有確認の相手','inuyama'),before=row(h,p);
 for(const sourceCastleId of ['uchijo','missing-castle',null]){const invalid=sourceCastleId!=='uchijo',result=(await h.api('/field/attack',post(p,fieldBody(h,p,t,{sourceCastleId}),invalid?400:409))).data;assert.equal(result.error.code,invalid?'INVALID_MARCH_SOURCE':'MARCH_SOURCE_NOT_OWNED');assert.equal(row(h,p).save_json,before.save_json);assert.equal(row(h,p).revision,before.revision);assert.equal(count(h,p),0);}
});

await scope('a new request for an active target is rejected while three distinct targets remain available',async h=>{
 const p=await player(h,'重複出陣確認','kiyosu',{origins:['okazaki']}),ts=[];for(const [i,home] of ['inuyama','inabayama','naegi'].entries())ts.push(await player(h,'重複確認の相手'+i,home));
 const accepted=(await h.api('/field/attack',post(p,fieldBody(h,p,ts[0],{sourceCastleId:'okazaki'})))).data,before=row(h,p);
 const rejected=(await h.api('/field/attack',post(p,fieldBody(h,p,ts[0],{sourceCastleId:'kiyosu'}),409))).data;assert.equal(rejected.error.code,'TARGET_MARCHING');assert.equal(count(h,p),1);assert.equal(row(h,p).save_json,before.save_json);assert.equal(row(h,p).revision,before.revision);
 for(const t of ts.slice(1))assert((await h.api('/field/attack',post(p,fieldBody(h,p,t,{sourceCastleId:'okazaki'})))).data.marching);
 assert.equal(count(h,p),3);assert.equal(save(h,p).state.troops,7000);assert((await status(h,p)).active.some(m=>m.id===accepted.march.id));
});

await scope('concurrent duplicate dispatch requests reserve exactly one army',async h=>{
 const p=await player(h,'同時クリック','kiyosu',{origins:['okazaki']}),t=await player(h,'同時クリック先','inuyama'),before=row(h,p),a=fieldBody(h,p,t,{sourceCastleId:'okazaki'}),b=fieldBody(h,p,t,{sourceCastleId:'kiyosu'});let waiting=0,release;const both=new Promise(resolve=>release=resolve);
 h.beforeBatch=async statements=>{if(!statements[0]?.sql.startsWith('INSERT INTO battle_marches'))return;if(++waiting===2){h.beforeBatch=null;release();}await both;};
 const results=await Promise.all([h.api('/field/attack',post(p,a,null)),h.api('/field/attack',post(p,b,null))]);assert.deepEqual(results.map(r=>r.response.status).sort(),[200,409]);assert.equal(count(h,p),1);assert.equal(save(h,p).state.troops,9000);assert.equal(row(h,p).revision,before.revision+1);
});

await scope('losing the selected departure territory cancels and refunds only that marching army',async h=>{
 const p=await player(h,'出発地喪失','kiyosu',{origins:['okazaki']}),t=await player(h,'喪失の攻撃先','inuyama'),accepted=(await h.api('/field/attack',post(p,fieldBody(h,p,t,{sourceCastleId:'okazaki'})))).data;
 const changed=save(h,p);changed.state.castles.okazaki.owner='在地衆';h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(changed),p.user.id);
 h.now+=accepted.march.remainingMs;const done=await status(h,p);assert.equal(done.history.find(m=>m.id===accepted.march.id)?.status,'cancelled');assert.equal(done.active.length,0);assert.equal(done.save.state.troops,10000);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM field_battles WHERE attacker_id=?').get(p.user.id).n,0);const unchanged=row(h,p).save_json;await status(h,p);assert.equal(row(h,p).save_json,unchanged);
});

await scope('Kyoto source restrictions keep their legacy display while an occupied origin uses its own authority',async h=>{
 const admin=await courtFixture(h,'出発地別の江戸',{admin:true}),staff=await courtFixture(h,'出発地別の御所',{staff:true,holdings:['nijo']}),targets=(await h.api('/field',{token:staff.token})).data.targets,edo=targets.find(t=>t.playerId===admin.user.id&&t.targetCastleId==='edo');
 assert.equal(edo.attackable,false);assert.match(edo.attackReason,/天皇/);assert.equal(edo.sourceIndependentAttackable,true);assert.equal(edo.sourceIndependentAttackReason,'');
 const unchanged=row(h,staff).save_json,denied=(await h.api('/field/attack',post(staff,fieldBody(h,staff,admin,{sourceCastleId:'kyoto_gosho'}),403))).data;assert.equal(denied.error.code,'COURT_EDO_ATTACK_REQUIRED');assert.equal(row(h,staff).save_json,unchanged);
 const accepted=(await h.api('/field/attack',post(staff,fieldBody(h,staff,admin,{sourceCastleId:'nijo'})))).data;assert(accepted.marching);assert.equal(accepted.march.sourceCastleId,'nijo');assert.equal(accepted.save.state.home,'kyoto_gosho');
});

await scope('campaign departure carries the selected owned origin through arrival and rejects a duplicate',async h=>{
 const p=await player(h,'天下地図の出発地','kiyosu',{origins:['okazaki']}),body=campaignBody(h,p,'inuyama',{sourceCastleId:'okazaki'}),route=globalThis.SengokuTravel.plan({sourceCastleId:'okazaki',targetCastleId:'inuyama'});
 const accepted=(await h.api('/marches/campaign',post(p,body))).data;assert.equal(accepted.march.sourceCastleId,'okazaki');assert.equal(accepted.march.durationMs,route.durationMs);assert.equal(accepted.save.state.home,'kiyosu');
 const unchanged=row(h,p).save_json,rejected=(await h.api('/marches/campaign',post(p,campaignBody(h,p,'inuyama',{sourceCastleId:'kiyosu'}),409))).data;assert.equal(rejected.error.code,'TARGET_MARCHING');assert.equal(row(h,p).save_json,unchanged);
 const reused=(await h.api('/marches/campaign',post(p,{...body,sourceCastleId:'kiyosu'},409))).data;assert.equal(reused.error.code,'REQUEST_ID_REUSED');
 h.now+=accepted.march.remainingMs;const done=await status(h,p);assert.equal(done.history.find(m=>m.id===accepted.march.id)?.status,'resolved');assert.equal(done.save.state.stats.battles,1);assert.equal(done.save.state.home,'kiyosu');
});

await scope('campaign rejects an unowned origin and returns an army when its departure territory is lost',async h=>{
 const p=await player(h,'天下地図の領有確認','kiyosu',{origins:['okazaki']}),before=row(h,p),bad=(await h.api('/marches/campaign',post(p,campaignBody(h,p,'inuyama',{sourceCastleId:'uchijo'}),409))).data;assert.equal(bad.error.code,'MARCH_SOURCE_NOT_OWNED');assert.equal(row(h,p).save_json,before.save_json);
 const accepted=(await h.api('/marches/campaign',post(p,campaignBody(h,p,'inuyama',{sourceCastleId:'okazaki'})))).data,changed=save(h,p);changed.state.castles.okazaki.owner='在地衆';h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(changed),p.user.id);
 h.now+=accepted.march.remainingMs;const done=await status(h,p);assert.equal(done.history.find(m=>m.id===accepted.march.id)?.status,'cancelled');assert.equal(done.save.state.troops,10000);assert.equal(done.save.state.stats.battles,0);
});

await scope('atomic target identity distinguishes branches and player owners while rejecting a duplicate row',async h=>{
 const p=await player(h,'台帳の行先確認'),t=await player(h,'台帳の領主','inuyama'),other=await player(h,'別の領主','okazaki'),clock=(await h.api('/world-clock')).data.clock,s=save(h,p),travel=globalThis.SengokuTravel.plan({sourceCastleId:s.state.home,targetCastleId:'inuyama'});
 function record(player,branch){return marchRecord({user:p.user,requestId:crypto.randomUUID(),kind:'field',save:s,travel,targetPlayerId:player.user.id,targetCampaignId:save(h,player).state.walking.campaignId,targetName:'確認先',troops:1000,tactic:'balanced',foodCost:450,clock,now:h.now,digest:'test',payload:{body:{targetBranchId:branch},attackProfile:{army:[]}}});}
 const a=record(t,'branch-one'),duplicate=record(t,'branch-one'),branchTwo=record(t,'branch-two'),differentOwner=record(other,'branch-one');
 await h.db.batch([insertMarch(h.db,a,'1=1',[]),insertMarch(h.db,duplicate,'1=1',[]),insertMarch(h.db,branchTwo,'1=1',[]),insertMarch(h.db,differentOwner,'1=1',[])]);
 assert.equal(count(h,p),3);assert.equal(h.sql.prepare('SELECT id FROM battle_marches WHERE id=?').get(duplicate.id),undefined);assert.equal(marchDto(a,clock).targetBranchId,'branch-one');
});
await scope('legacy branch reservations restore their original target from the native march or saved request',async h=>{
 const p=await player(h,'旧支拠点の進軍'),s=save(h,p),clock=(await h.api('/world-clock')).data.clock,travel=globalThis.SengokuTravel.plan({sourceCastleId:'kiyosu',targetCastleId:'nijo',branchDirection:'north'}),record=marchRecord({user:p.user,requestId:crypto.randomUUID(),kind:'branch',save:s,travel,targetName:'二条城・北支拠点',troops:1000,tactic:'balanced',foodCost:450,clock,now:h.now,digest:'legacy-branch',payload:{body:{kind:'branch',targetId:'nijo_north'},nativeMarch:{targetBranchId:'nijo_north',profile:{army:[]}}}});
 const payload=JSON.parse(record.payload_json);delete payload.marker.targetBranchId;delete payload.marker.army;
 for(const fromRequest of [false,true]){
  if(fromRequest)delete payload.nativeMarch.targetBranchId;
  record.payload_json=JSON.stringify(payload);const marker=serverMarchMarker(record);assert.equal(marker.targetBranchId,'nijo_north');assert.deepEqual(marker.army,[]);assert.equal(marchDto(record,clock).targetBranchId,'nijo_north');
  const restored=structuredClone(s);GameEngine.setActiveMarches(restored.state,[marker]);const game=GameEngine.fromSave(restored,GAME_OFFICERS);assert.equal(game.getMarchStatus(record.id).targetBranchId,'nijo_north');assert.equal(game.getMarchStatus(record.id).sourceCastleId,'kiyosu');
 }
});
console.log('March origins: '+scenarios+' scenarios, '+calls+' requests passed.');
