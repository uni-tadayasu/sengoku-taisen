import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const post=(p,body,expected=200)=>({method:'POST',token:p.token,body,expected});
const row=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const save=(h,p)=>JSON.parse(row(h,p).save_json);
const count=(h,p)=>h.sql.prepare("SELECT COUNT(*) AS n FROM battle_marches WHERE actor_id=? AND status='marching'").get(p.user.id).n;
const status=async(h,p)=>(await h.api('/marches?deviceId='+p.deviceId,{token:p.token})).data;
const fieldBody=(h,p,t,extra={})=>({targetPlayerId:t.user.id,targetCastleId:save(h,t).state.home,deviceId:p.deviceId,expectedRevision:row(h,p).revision,requestId:crypto.randomUUID(),troops:1000,tactic:'balanced',...extra});
const campaignBody=(h,p,targetId='inabayama')=>({kind:'castle',targetId,tactic:'balanced',troops:1000,campaignId:save(h,p).state.walking.campaignId,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision});
async function player(h,name,home='kiyosu',{army=[]}={}){
 const p=await h.session(name);p.deviceId='concurrent-'+p.user.id;
 const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data,s=h.fresh(home);
 s.state.troops=10000;s.state.resources.rice=1000000;s.state.army=army;
 s.state.worldClock={id:lease.clock.id,elapsedMs:lease.clock.elapsedMs};s.state.turn=Math.floor(lease.clock.elapsedMs/60000);s.state.realtime.elapsed=lease.clock.elapsedMs%60000/1000;
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:lease.revision,save:s}});return p;
}
async function targets(h){return Promise.all(['okazaki','inuyama','inabayama'].map((id,i)=>player(h,'目標'+i,id)));}
async function depart(h,p,t,extra={}){return(await h.api('/field/attack',post(p,fieldBody(h,p,t,extra)))).data;}
let scenarios=0,calls=0;
async function scope(name,fn,{throughMigration=Infinity}={}){
 const h=harness({throughMigration}),batch=h.db.batch.bind(h.db);
 h.db.batch=statements=>{for(const s of statements)assert(s.params.length<=100,'D1 binding limit');return batch(statements);};
 try{await fn(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}

await scope('migration retains an existing pending army and changes only the slot constraint',async h=>{
 // Keep the pre-0080 march index while supplying the current worker's unrelated schemas.
 for(const {tag} of JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.filter(entry=>entry.idx>80&&entry.idx!==88)){
  const currentSchema=readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8');
  for(const sql of currentSchema.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))h.sql.exec(sql);
 }
 const p=await player(h,'移行する領主'),t=await player(h,'移行先','inuyama'),accepted=await depart(h,p,t);
 const before=h.sql.prepare('SELECT * FROM battle_marches WHERE id=?').get(accepted.march.id),saved=row(h,p).save_json;
 const migration=readFileSync(new URL('./drizzle/0080_concurrent_marches.sql',import.meta.url),'utf8');
 for(const sql of migration.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))h.sql.exec(sql);
 // The historical slot migration is followed by the latest narrow Edo salvo
 // exception; ordinary armies still retain the three-slot contract below.
 for(const sql of readFileSync(new URL('./drizzle/0088_edo_salvo.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean))h.sql.exec(sql);
 assert.deepEqual(h.sql.prepare('SELECT * FROM battle_marches WHERE id=?').get(accepted.march.id),before);assert.equal(row(h,p).save_json,saved);
 assert.equal(h.sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='index' AND name='battle_marches_one_army'").get().n,0);
 const health=(await h.api('/health')).data;assert.equal(health.features.concurrentMarches,true);assert.equal(health.features.maxConcurrentMarches,3);
 assert.equal((await status(h,p)).active.length,1);
},{throughMigration:79});

await scope('three field armies reserve independently, the fourth is rejected, and all arrive despite sibling cooldowns',async h=>{
 const p=await player(h,'三方向へ進軍'),ts=await targets(h),initial=save(h,p).state,departures=[],requests=[];
 for(const t of ts){const body=fieldBody(h,p,t);requests.push(body);departures.push((await h.api('/field/attack',post(p,body))).data);}
 assert.equal(count(h,p),3);assert.equal(save(h,p).state.marchQueue.length,2);assert.equal(save(h,p).state.troops,initial.troops-3000);assert.equal(save(h,p).state.resources.rice,initial.resources.rice-1350);assert.equal(save(h,p).state.command,0);
 const current=await status(h,p);assert.equal(current.active.length,3);assert.equal(current.marchLimit,3);assert.equal(GameEngine.fromSave(current.save,GAME_OFFICERS).reservedTroops(),3000);
 const before=row(h,p);assert.equal((await h.api('/field/attack',post(p,fieldBody(h,p,ts[0]),409))).data.error.code,'ARMY_MARCHING');assert.equal(row(h,p).save_json,before.save_json);assert.equal(row(h,p).revision,before.revision);
 const replay=(await h.api('/field/attack',post(p,requests[0]))).data;assert(replay.idempotent);assert.equal(replay.march.id,departures[0].march.id);assert.equal(count(h,p),3);
 const ordered=departures.map(r=>r.march).sort((a,b)=>a.arrivesAtMs-b.arrivesAtMs),origin=h.now;
 for(let i=0;i<ordered.length;i++){
  h.now=origin+ordered[i].remainingMs;const view=await status(h,p);assert.equal(view.active.length,2-i);assert.equal(view.history.find(m=>m.id===ordered[i].id)?.status,'resolved');assert.equal(GameEngine.activeMarches(view.save.state).length,2-i);
 }
 const done=await status(h,p),lost=done.history.reduce((sum,m)=>sum+m.battle.attackerLost+(m.battle.capture?.garrison||0),0);
 assert.equal(done.save.state.troops,initial.troops-lost);assert.equal(done.save.state.march,null);assert.deepEqual(done.save.state.marchQueue,[]);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM field_battles WHERE attacker_id=?').get(p.user.id).n,3);
 const final=row(h,p).save_json;await status(h,p);assert.equal(row(h,p).save_json,final);
});

await scope('the database rejects a fourth insert or reactivation without changing any reservation',async h=>{
 const p=await player(h,'台帳の上限'),ts=await targets(h);for(const t of ts)await depart(h,p,t);
 const original=h.sql.prepare('SELECT * FROM battle_marches WHERE actor_id=? LIMIT 1').get(p.user.id),columns=Object.keys(original),insert=h.sql.prepare('INSERT INTO battle_marches('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')');
 const fourth={...original,id:'fourth-march',request_id:'fourth-request'};
 assert.throws(()=>insert.run(...columns.map(k=>fourth[k])),/battle_marches_limit/);assert.equal(count(h,p),3);
 fourth.status='cancelled';insert.run(...columns.map(k=>fourth[k]));
 assert.throws(()=>h.sql.prepare("UPDATE battle_marches SET status='marching' WHERE id=?").run(fourth.id),/battle_marches_limit/);assert.equal(count(h,p),3);
});

await scope('a saved active queue cannot be erased, duplicated, or replaced with an old one-army save',async h=>{
 const p=await player(h,'全隊を保存'),ts=await targets(h);await depart(h,p,ts[0]);const old=save(h,p);await depart(h,p,ts[1]);await depart(h,p,ts[2]);
 const original=row(h,p),snapshot=save(h,p),put=async(s,expected)=>(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:s},expected})).data;
 assert.equal((await put(old,409)).error.code,'ARMY_MARCHING');assert.equal(row(h,p).save_json,original.save_json);
 const missing=structuredClone(snapshot);missing.state.marchQueue=[];assert.equal((await put(missing,409)).error.code,'ARMY_MARCHING');assert.equal(count(h,p),3);
 const duplicate=structuredClone(snapshot);duplicate.state.marchQueue[1]=structuredClone(duplicate.state.marchQueue[0]);await put(duplicate,400);assert.equal(row(h,p).save_json,original.save_json);
 const kept=await put(snapshot,200);assert.equal(GameEngine.activeMarches(kept.save.state).length,3);assert.deepEqual(new Set(GameEngine.activeMarches(kept.save.state).map(m=>m.id)),new Set(GameEngine.activeMarches(snapshot.state).map(m=>m.id)));
});

await scope('a cancelled army refunds only its own escrow and frees one slot while sibling armies stay pending',async h=>{
 const p=await player(h,'一隊だけ帰還'),ts=await targets(h),far=await depart(h,p,ts[0]),near=await depart(h,p,ts[1]),middle=await depart(h,p,ts[2]);
 const target=save(h,ts[1]);target.state.castles.inuyama.owner='斎藤家';target.state.castles.naegi.owner=target.state.clan;target.state.home='naegi';h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(target),ts[1].user.id);
 h.now+=near.march.remainingMs;const view=await status(h,p);assert.equal(view.history.find(m=>m.id===near.march.id)?.status,'cancelled');assert.equal(view.active.length,2);assert.equal(view.save.state.troops,8000);assert.deepEqual(new Set(view.active.map(m=>m.id)),new Set([far.march.id,middle.march.id]));
 const replacement=(await h.api('/marches/campaign',post(p,campaignBody(h,p)))).data;assert(replacement.marching);assert.equal(count(h,p),3);assert.equal(save(h,p).state.troops,7000);
 const unchanged=row(h,p).save_json;await status(h,p);assert.equal(row(h,p).save_json,unchanged);
});

await scope('two competing requests for the final slot cannot reserve a fourth army or double-spend troops',async h=>{
 const p=await player(h,'最後の一枠'),ts=await targets(h);await depart(h,p,ts[0]);await depart(h,p,ts[1]);
 const before=row(h,p),a=fieldBody(h,p,ts[2]),b=fieldBody(h,p,ts[2]);let waiting=0,release;const both=new Promise(resolve=>release=resolve);
 h.beforeBatch=async statements=>{if(!statements[0]?.sql.startsWith('INSERT INTO battle_marches'))return;if(++waiting===2){h.beforeBatch=null;release();}await both;};
 const responses=await Promise.all([h.api('/field/attack',post(p,a,null)),h.api('/field/attack',post(p,b,null))]);assert.deepEqual(responses.map(r=>r.response.status).sort(),[200,409]);assert.equal(count(h,p),3);assert.equal(save(h,p).state.troops,7000);assert.equal(row(h,p).revision,before.revision+1);
});

await scope('three offline departures are promoted together without collecting their soldiers twice',async h=>{
 const p=await player(h,'三隊の持ち込み'),game=GameEngine.fromSave(save(h,p),GAME_OFFICERS);
 for(const id of ['inabayama','inuyama','okazaki']){const result=game.departAttack(id,'balanced',1000);assert(result.ok,result.message);}
 const uploaded=JSON.parse(game.exportSave()),synced=(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:uploaded}})).data;
 assert.equal(count(h,p),3);assert.equal(synced.save.state.troops,7000);assert(GameEngine.activeMarches(synced.save.state).every(m=>m.authority==='server'));
 const pending=await status(h,p);h.now+=Math.max(...pending.active.map(m=>m.remainingMs));const done=await status(h,p);assert.equal(done.active.length,0);assert.equal(done.history.length,3);assert(done.history.every(m=>m.status==='resolved'));assert.equal(done.save.state.stats.battles,3);
});

await scope('reconnecting promotes local additions while preserving an existing server reservation',async h=>{
 const p=await player(h,'進軍中に切断'),t=await player(h,'既存の行先','okazaki'),server=await depart(h,p,t),game=GameEngine.fromSave(server.save,GAME_OFFICERS);
 for(const id of ['inabayama','inuyama']){const result=game.departAttack(id,'balanced',1000);assert(result.ok,result.message);}
 const local=JSON.parse(game.exportSave());assert.equal(local.state.troops,7000);assert.equal(GameEngine.activeMarches(local.state).filter(m=>m.authority==='server').length,1);
 const reconnected=(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:local}})).data;
 assert.equal(count(h,p),3);assert.equal(reconnected.save.state.troops,7000);assert(GameEngine.activeMarches(reconnected.save.state).every(m=>m.authority==='server'));assert.equal(reconnected.save.state.march.id,server.march.id);
 const before=row(h,p);assert.equal((await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:local},expected:409})).data.error.code,'ARMY_MARCHING');assert.equal(row(h,p).save_json,before.save_json);
});

for(const retainServer of [false,true])await scope(retainServer?'mixed imports cannot reuse a canonical server commander even after forging the submitted marker':'offline imports cannot place one commander in multiple departures',async h=>{
 const p=await player(h,retainServer?'混在の武将検証':'持込の武将検証'),armed=save(h,p),[firstOfficer,secondOfficer]=armed.state.officers;
 armed.state.army=[firstOfficer];await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:armed}});
 let game;
 if(retainServer){const existing=(await h.api('/marches/campaign',post(p,campaignBody(h,p,'inabayama')))).data;game=GameEngine.fromSave(existing.save,GAME_OFFICERS);}
 else{game=GameEngine.fromSave(save(h,p),GAME_OFFICERS);assert(game.departAttack('inabayama','balanced',1000).ok);}
 game.state.army=[secondOfficer];assert(game.departAttack('inuyama','balanced',1000).ok);
 const forged=JSON.parse(game.exportSave());forged.state.marchQueue[0].profile.army=[firstOfficer];if(retainServer)forged.state.march.army=[];
 const before=row(h,p),priorCount=count(h,p),rejected=(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:before.revision,save:forged},expected:409})).data;
 assert.equal(rejected.error.code,'OFFICER_MARCHING');assert.equal(row(h,p).save_json,before.save_json);assert.equal(row(h,p).revision,before.revision);assert.equal(count(h,p),priorCount);
});

await scope('simultaneous roaming departures receive distinct completion sequences and stable request replays',async h=>{
 const p=await player(h,'三隊の野良兵戦'),deployment=GameEngine.roamingDeploymentDefaults(),units=GameEngine.roamingDeploymentSummary(deployment).castles.flatMap(c=>GameEngine.roamingDeploymentUnits(deployment,c.castleId)).slice(0,3),bodies=[],accepted=[];
 assert.equal(units.length,3);
 for(const [index,unit] of units.entries()){const armed=save(h,p);armed.state.army=[armed.state.officers[index]];await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:armed}});const body={encounterId:unit.encounterId,unitId:unit.unitId,castleId:unit.castleId,deploymentRevision:deployment.revision,tactic:'balanced',troops:1000,campaignId:save(h,p).state.walking.campaignId,sequence:save(h,p).state.roaming.sequence,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};bodies.push(body);accepted.push((await h.api('/roaming/battle',post(p,body))).data);}
 assert.equal(count(h,p),3);assert.equal(save(h,p).state.roaming.sequence,0);
 h.now+=Math.max(...accepted.map(r=>r.march.remainingMs));const done=await status(h,p);assert.equal(done.active.length,0);assert.equal(done.history.length,3);assert(done.history.every(m=>m.status==='resolved'));assert.equal(done.save.state.roaming.sequence,3);assert.equal(new Set(done.save.state.roaming.history.map(b=>b.sequence)).size,3);
 for(const body of bodies){const replay=(await h.api('/roaming/battle',post(p,body))).data;assert(replay.idempotent);assert.equal(replay.battle.requestId,body.requestId);}
 assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM roaming_battles WHERE actor_id=?').get(p.user.id).n,3);
});

await scope('relocation retires every old reservation and no army reaches its former target later',async h=>{
 const p=await player(h,'三隊の本拠移転'),ts=await targets(h),departures=[];for(const t of ts)departures.push(await depart(h,p,t));
 const request={deviceId:p.deviceId,revision:row(h,p).revision,requestId:crypto.randomUUID(),castleId:'naegi'},moved=(await h.api('/castles/residency/relocate',post(p,request))).data;
 assert.equal(moved.save.state.home,'naegi');assert.equal(GameEngine.activeMarches(moved.save.state).length,0);assert.equal(count(h,p),0);
 for(const departure of departures)assert.equal(h.sql.prepare('SELECT status FROM battle_marches WHERE id=?').get(departure.march.id).status,'cancelled');
 h.now+=40000;await status(h,p);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM field_battles WHERE attacker_id=?').get(p.user.id).n,0);
});

console.log(JSON.stringify({ok:true,scenarios,httpRequests:calls}));
