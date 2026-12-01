import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const post=(player,body,expected=200)=>({method:'POST',token:player.token,body,expected});
const read=(h,player,path)=>h.api(path,{token:player.token}).then(result=>result.data);
const row=(h,player)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(player.user.id);
const save=(h,player)=>JSON.parse(row(h,player).save_json);
const amounts={gold:120,rice:230,wood:340,stone:450};
async function start(h,name,home){
 const player=await h.session(name);player.deviceId='ninja-'+player.user.id;
 if(home){const lease=(await h.api('/sync/lease',post(player,{deviceId:player.deviceId}))).data;await h.api('/castles/residency/start',post(player,{deviceId:player.deviceId,revision:lease.revision,requestId:crypto.randomUUID(),castleId:home,mode:'lord',clan:'織田家',difficulty:'normal'}));}
 return player;
}
function assertTransfer(before,after,count=1){
 for(const key of Object.keys(amounts)){
  assert.equal(after[0].state.resources[key],before[0].state.resources[key]+amounts[key]*count,key+' credited to the sovereign');
  assert.equal(after[1].state.resources[key],before[1].state.resources[key]-amounts[key]*count,key+' debited from the selected source');
  assert.equal(after[0].state.resources[key]+after[1].state.resources[key],before[0].state.resources[key]+before[1].state.resources[key],key+' conserved');
 }
}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Ninja receipt tests must not contact production');};
let calls=0;
try{
 for(const independent of [false,true]){
  const h=harness();try{
   const admin=await h.session('忍者の原資と反映を確認する運営');await h.api('/admin/claim',post(admin,{key:h.env.SENGOKU_ADMIN_KEY}));
   const lord=await start(h,'忍者を派遣する上皇',independent?null:'kiyosu'),target=await start(h,'奪取元を確認する領主','inuyama');
   const appointment=await read(h,admin,'/admin/secondary-operator');await h.api('/admin/secondary-operator',post(admin,{action:'appoint',targetPlayerId:lord.user.id,expectedRevision:appointment.revision,requestId:crypto.randomUUID()}));
   const actorSnapshot=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data,targetSnapshot=await read(h,target,'/sync?deviceId='+target.deviceId),termId=(await read(h,lord,'/muromachi')).muromachi.termId;
   const before=[save(h,lord),save(h,target)],beforeRows=[row(h,lord),row(h,target)];
   assert.equal(actorSnapshot.save.state.home,'muromachi_dono');if(independent)assert.equal(actorSnapshot.save.state.cycle.home,'muromachi_dono');
   const command={action:'ninja',requestId:crypto.randomUUID(),termId,confirmed:true,targetPlayerId:target.user.id,amounts,deviceId:lord.deviceId,expectedRevision:row(h,lord).revision};
   const result=(await h.api('/muromachi/action',post(lord,command))).data;
   assert.equal(result.idempotent,false);assert.deepEqual(result.receipt.amounts,amounts);assert.equal(result.receipt.target.id,target.user.id);assert.equal(result.receipt.requestId,command.requestId);assert.equal(result.user.id,lord.user.id);assert.equal(result.user.isSecondaryOperator,true);assert.equal(result.writable,true);assert.equal(result.writerDeviceId,lord.deviceId);
   const accepted=[row(h,lord),row(h,target)];assert.equal(accepted[0].revision,beforeRows[0].revision+1);assert.equal(accepted[1].revision,beforeRows[1].revision+1);assert.equal(result.revision,accepted[0].revision);
   assertTransfer(before,[save(h,lord),save(h,target)]);assert.deepEqual(result.save.state.resources,save(h,lord).state.resources);
   const game=GameEngine.fromSave(result.save,GAME_OFFICERS,{isSecondaryOperator:true,isCourtProtected:result.entitlements.courtProtected,maintenanceAuthority:result.maintenanceAuthority,courtEstateProjection:result.courtEstateProjection});assert.deepEqual(game.state.resources,result.save.state.resources,'The game renders these same canonical resource balances');
   for(const deviceId of [lord.deviceId,'receipt-recovery-device']){
    const replay=(await h.api('/muromachi/action',post(lord,{...command,deviceId}))).data;assert.equal(replay.idempotent,true);assert.equal(replay.revision,result.revision);assert.equal(replay.writable,deviceId===lord.deviceId);assert.deepEqual(replay.save.state.resources,result.save.state.resources);assert.deepEqual([row(h,lord),row(h,target)],accepted);
   }
   const reused=await h.api('/muromachi/action',post(lord,{...command,amounts:{...amounts,gold:amounts.gold+1}},409));assert.equal(reused.data.error.code,'REQUEST_ID_REUSED');assert.deepEqual([row(h,lord),row(h,target)],accepted);
   for(const [player,snapshot]of [[lord,actorSnapshot],[target,targetSnapshot]]){
    const stale=await h.api('/sync',{method:'PUT',token:player.token,body:{deviceId:player.deviceId,revision:snapshot.revision,save:snapshot.save},expected:409});assert.equal(stale.data.error.code,'REVISION_CONFLICT');
   }
   assert.deepEqual([row(h,lord),row(h,target)],accepted,'A pre-transfer autosave cannot undo either side');
   const recovered=await read(h,lord,'/sync?deviceId='+lord.deviceId);assert.deepEqual(recovered.save.state.resources,result.save.state.resources);assert.deepEqual((await read(h,target,'/sync?deviceId='+target.deviceId)).save.state.resources,save(h,target).state.resources);
   const lost={...command,requestId:crypto.randomUUID(),expectedRevision:row(h,lord).revision};let intercepted=false;
   h.afterBatch=statements=>{if(!statements.some(statement=>statement.sql.startsWith('INSERT INTO muromachi_requests')))return;h.afterBatch=null;intercepted=true;throw Error('local fixture lost response after committed ninja transfer');};
   await h.api('/muromachi/action',post(lord,lost,500));assert(intercepted);assertTransfer(before,[save(h,lord),save(h,target)],2);
   const afterLost=[row(h,lord),row(h,target)],receipt=(await h.api('/muromachi/action',post(lord,lost))).data;assert.equal(receipt.idempotent,true);assert.deepEqual(receipt.save.state.resources,save(h,lord).state.resources);assert.deepEqual([row(h,lord),row(h,target)],afterLost);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM muromachi_requests WHERE actor_id=?').get(lord.user.id).n,2);
   for(const conflict of ['access','snapshot']){
    const request={...command,requestId:crypto.randomUUID(),expectedRevision:row(h,lord).revision,amounts:{gold:1,rice:1,wood:1,stone:1}},prior=[save(h,lord),save(h,target)];let committed=false,interrupted=false;
    h.afterBatch=statements=>{if(!statements.some(statement=>statement.sql.startsWith('INSERT INTO muromachi_requests')))return;h.afterBatch=null;committed=true;if(conflict==='access'){interrupted=true;h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)').run(lord.user.id,admin.user.id,h.now,h.now);}};
    h.beforeStatement=sql=>{if(conflict!=='snapshot'||!committed||!sql.startsWith('SELECT 1 AS allowed WHERE '))return;h.beforeStatement=null;interrupted=true;h.sql.prepare("UPDATE world_clock SET revision=revision+1 WHERE id='world-v1'").run();};
    const failed=(await h.api('/muromachi/action',post(lord,request,503))).data;assert(committed&&interrupted);assert.equal(failed.error.code,'MUROMACHI_NINJA_RESULT_PENDING');
    h.beforeStatement=h.afterBatch=null;if(conflict==='access')h.sql.prepare('UPDATE player_bans SET active=0,revision=revision+1,updated_at=? WHERE user_id=?').run(h.now,lord.user.id);
    for(const key of Object.keys(amounts)){assert.equal(save(h,lord).state.resources[key],prior[0].state.resources[key]+1);assert.equal(save(h,target).state.resources[key],prior[1].state.resources[key]-1);}
    const recorded=[row(h,lord),row(h,target)],retry=(await h.api('/muromachi/action',post(lord,request))).data;assert.equal(retry.idempotent,true);assert.deepEqual(retry.save.state.resources,save(h,lord).state.resources);assert.deepEqual([row(h,lord),row(h,target)],recorded,'A postcommit '+conflict+' failure cannot transfer twice');
   }
   console.log('PASS four-resource ninja receipt, source conservation, canonical display, replay, stale autosave, lost response and committed-result recovery ('+(independent?'independent Muromachi start':'existing castle appointment')+')');
  }finally{calls+=h.calls;h.close();}
 }
 console.log(JSON.stringify({ok:true,scenarios:2,calls,productionRequests:0}));
}finally{globalThis.fetch=network;}
