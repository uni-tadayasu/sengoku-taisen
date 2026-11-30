import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const post=(p,body,expected=200)=>({method:'POST',token:p?.token,body,expected});
const row=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const save=(h,p)=>JSON.parse(row(h,p).save_json);
const count=(h,table)=>h.sql.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
let scenarios=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function player(h,name,{home='kiyosu',troops=1000,rice=100000000,holdings=[]}={}){
 const p=await h.session(name);p.deviceId='full-army-'+p.user.id;
 const lease=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data,s=h.fresh(home);
 s.state.troops=troops;s.state.resources.rice=rice;s.state.command=3;
 for(const id of holdings)s.state.castles[id]={owner:s.state.clan,troops:100,wall:1,level:1};
 s.state.worldClock={id:lease.clock.id,elapsedMs:lease.clock.elapsedMs};
 s.state.turn=Math.floor(lease.clock.elapsedMs/60000);s.state.realtime.elapsed=lease.clock.elapsedMs%60000/1000;
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:lease.revision,save:s}});
 assert.equal(save(h,p).state.troops,troops);
 return p;
}
const body=(h,a,d,extra={})=>({targetPlayerId:d.user.id,targetCastleId:save(h,d).state.home,troops:save(h,a).state.troops,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:a.deviceId,expectedRevision:row(h,a).revision,...extra});
async function depart(h,a,request,{won=true,expected=200}={}){
 const original=crypto.getRandomValues;
 crypto.getRandomValues=function(v){return v instanceof Uint32Array&&v.length===1?v.fill(won?0:0xffffffff):original.call(crypto,v);};
 try{return(await h.api('/field/attack',post(a,request,expected))).data;}finally{crypto.getRandomValues=original;}
}
async function arrive(h,a,march){h.now+=march.remainingMs;return(await h.api('/marches?deviceId='+a.deviceId,{token:a.token})).data;}

await scope('health requires the new reservation schema before advertising full armies',async h=>{
 const health=(await h.api('/health')).data;assert.equal(health.status,'ready');assert.equal(health.features.fullArmyFieldAttacks,true);
 // A missing new schema must fail the readiness probe, even when old tables exist.
 const prepare=h.db.prepare.bind(h.db);
 h.db.prepare=query=>query.includes('field_full_army_troops')?{bind(){return this;},async first(){return{n:0};}}:prepare(query);
 try{assert.equal((await h.api('/health',{expected:503})).data.error.code,'SERVICE_UNAVAILABLE');}finally{h.db.prepare=prepare;}
});

for(const troops of [100001,1234567,100000000])await scope('all '+troops+' troops depart, resolve and replay without truncation',async h=>{
 const a=await player(h,'全兵出陣'+troops,{troops}),d=await player(h,'全兵目標'+troops,{home:'inuyama'}),other=await player(h,'別の全兵目標'+troops,{home:'sunpu'});
 const before=save(h,a).state,me=(await h.api('/field/me?deviceId='+a.deviceId,{token:a.token})).data;
 assert.equal(me.rules.maxTroops,GameEngine.ASSET_CAP);assert.equal(me.rules.fullArmyAttacks,true);
 assert.equal(me.attack.availableTroops,troops);assert.equal(me.attack.maxTroops,troops);
 const request=body(h,a,d),accepted=await depart(h,a,request);
 assert(accepted.marching);assert.equal(accepted.march.troops,troops);assert.equal(accepted.save.state.troops,0);
 assert.equal(accepted.save.state.resources.rice,before.resources.rice-(Math.ceil(troops*.3)+150));
 assert.equal(accepted.save.state.command,before.command-1);
 assert.equal(accepted.save.state.castles[before.home].troops,before.castles[before.home].troops,'Separate castle garrisons are not deployed');
 assert.equal(GameEngine.fromSave(accepted.save,GAME_OFFICERS).state.march.troops,troops,'The client save normalizer accepts the complete reserved army');
 const replay=(await h.api('/field/attack',post(a,request))).data;
 assert(replay.idempotent);assert.equal(replay.march.id,accepted.march.id);assert.deepEqual(replay.save.state,accepted.save.state);
 const whileMarching=(await h.api('/field/me?deviceId='+a.deviceId,{token:a.token})).data;
 assert.equal(whileMarching.attack.ready,false);assert.equal(whileMarching.attack.availableTroops,0);assert.equal(whileMarching.attack.maxTroops,0);
 assert.equal((await depart(h,a,body(h,a,d,{troops}),{expected:409})).error.code,'TARGET_MARCHING');
 assert.equal((await depart(h,a,body(h,a,other,{troops}),{expected:409})).error.code,'INSUFFICIENT_FORCE');
 const arrived=await arrive(h,a,accepted.march),battle=arrived.history.find(v=>v.id===accepted.march.id).battle;
 assert(battle.won);assert.equal(battle.troops,troops);assert.equal(battle.capture.captured,false);
 assert.equal(arrived.save.state.troops,troops-battle.attackerLost);
 assert.equal(arrived.save.state.march,null);assert.equal(count(h,'field_battles'),1);
 const final=(await h.api('/field/attack',post(a,request))).data;
 assert(final.idempotent);assert.equal(final.battle.id,battle.id);assert.deepEqual(final.save,arrived.save);
 assert.equal(count(h,'battle_marches'),1);assert.equal(count(h,'field_battles'),1);
});

await scope('full-army occupation conserves survivors across return and new castle garrison',async h=>{
 const troops=100000000,a=await player(h,'占領全軍',{troops}),d=await player(h,'占領先の守り',{home:'inuyama',holdings:['nijo']});
 const accepted=await depart(h,a,body(h,a,d,{targetCastleId:'nijo',tactic:'siege'}));
 const arrived=await arrive(h,a,accepted.march),battle=arrived.history.find(v=>v.id===accepted.march.id).battle;
 assert(battle.won&&battle.capture.captured);assert.equal(battle.troops,troops);
 assert.equal(battle.capture.garrison,Math.floor((troops-battle.attackerLost)*.15));
 assert.equal(arrived.save.state.troops+battle.capture.garrison+battle.attackerLost,troops);
 assert.equal(arrived.save.state.castles.nijo.troops,battle.capture.garrison);
 assert.equal(arrived.save.state.castles.nijo.owner,arrived.save.state.clan);
 assert.notEqual(save(h,d).state.castles.nijo.owner,save(h,d).state.clan);
});

await scope('a lost full-army battle returns every survivor and never occupies the target',async h=>{
 const troops=2000001,a=await player(h,'敗戦の全軍',{troops}),d=await player(h,'敗戦の相手',{home:'inuyama'});
 const accepted=await depart(h,a,body(h,a,d),{won:false}),arrived=await arrive(h,a,accepted.march),battle=arrived.history.find(v=>v.id===accepted.march.id).battle;
 assert.equal(battle.won,false);assert.equal(battle.capture.captured,false);assert.equal(arrived.save.state.troops,troops-battle.attackerLost);
 assert(battle.attackerLost>0&&battle.attackerLost<=Math.floor(troops*.35));assert.equal(arrived.save.state.march,null);
});

await scope('invalid force, missing food and stale revisions do not reserve partial armies',async h=>{
 const troops=1250001,a=await player(h,'検証用の全軍',{troops,rice:1000}),d=await player(h,'検証用の相手',{home:'inuyama'});
 const before=row(h,a),request=body(h,a,d);
 for(const value of [0,299,300.5,100000001,Number.MAX_SAFE_INTEGER])assert.equal((await depart(h,a,{...request,requestId:crypto.randomUUID(),troops:value},{expected:400})).error.code,'INVALID_INPUT');
 assert.equal((await depart(h,a,{...request,troops:troops+1},{expected:409})).error.code,'INSUFFICIENT_FORCE');
 assert.equal((await depart(h,a,request,{expected:409})).error.code,'INSUFFICIENT_FORCE');
 assert.equal((await depart(h,a,{...request,expectedRevision:before.revision-1},{expected:409})).error.code,'REVISION_CONFLICT');
 assert.equal(row(h,a).save_json,before.save_json);assert.equal(row(h,a).revision,before.revision);
 assert.equal(count(h,'battle_marches'),0);assert.equal(count(h,'field_battles'),0);
});

await scope('a changed target cancels the full reservation and returns it exactly once',async h=>{
 const troops=2500001,a=await player(h,'全軍帰還',{troops}),d=await player(h,'変更される領地',{home:'inuyama',holdings:['nijo']});
 const request=body(h,a,d,{targetCastleId:'nijo'}),accepted=await depart(h,a,request);
 const changed=save(h,d);changed.state.castles.nijo.owner='在地衆';
 h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(changed),d.user.id);
 const arrived=await arrive(h,a,accepted.march),receipt=arrived.history.find(v=>v.id===accepted.march.id);
 assert.equal(receipt.status,'cancelled');assert.equal(receipt.battle,null);assert.equal(arrived.save.state.troops,troops);assert.equal(arrived.save.state.march,null);
 assert.equal(count(h,'field_battles'),0);
 const stored=JSON.parse(h.sql.prepare('SELECT result_json FROM battle_marches WHERE id=?').get(accepted.march.id).result_json);
 assert.equal(stored.refund.troops,troops);assert.equal(stored.refund.rice,Math.ceil(troops*.3)+150);assert.equal(stored.refund.command,1);
 const repeat=(await h.api('/field/attack',post(a,request))).data;
 assert(repeat.idempotent);assert.equal(repeat.march.status,'cancelled');assert.deepEqual(repeat.save,arrived.save);
});

console.log(`${scenarios} full-army API scenarios passed (${calls} isolated HTTP requests).`);
