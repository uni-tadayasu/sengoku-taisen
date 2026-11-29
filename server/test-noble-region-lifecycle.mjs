import assert from 'node:assert/strict';
import {harness,settleFieldMarch} from './test-support.mjs';
import {fixture,post,row,save,updateSave,makeImperial,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';

const CYCLE=672*60000;
const tokai=globalThis.SENGOKU_DATA.regionConquest.regions.find(region=>region.region==='東海').castleIds;
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const put=(h,p,value,expected=200)=>h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:row(h,p).revision,save:value},expected});
const count=(h,table)=>h.sql.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
const personal=(h,p,role='staff')=>h.sql.prepare('SELECT * FROM '+role+'_campaign_backups WHERE user_id=?').get(p.user.id);
const noble=(h,p)=>h.sql.prepare("INSERT INTO court_lineages(user_id,house_id,original_clan,revision,created_at,updated_at) VALUES(?,'konoe','織田家',1,?,?)").run(p.user.id,h.now,h.now);
const at=(h,elapsed)=>h.sql.prepare("UPDATE world_clock SET base_elapsed_ms=?,anchor_real_ms=?,running=1,speed=1 WHERE id='world-v1'").run(elapsed,h.now);
const fields=(payload,p)=>payload.targets.filter(target=>target.playerId===p.user.id).map(target=>target.targetCastleId).sort();
const protect=(h,p)=>h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at) VALUES(?,?,?,?,?)').run('chunagon',p.user.id,crypto.randomUUID(),h.operator.user.id,h.now);
const staff=(h,p,action)=>h.api('/admin/staff',post(h.operator,{targetPlayerId:p.user.id,action,requestId:crypto.randomUUID()}));
async function deputy(h,p,action){
 const state=await get(h,h.operator,'/admin/deputy');
 return h.api('/admin/deputy',post(h.operator,{targetPlayerId:p.user.id,action,expectedRevision:state.revision,requestId:crypto.randomUUID()}));
}
async function pair(h,{office=true}={}){
 await fixture(h,'失地検証の任命者',{admin:true});
 const a=await fixture(h,'失地検証の公家',{startCastle:'inuyama'}),d=await fixture(h,'東海を統一した領主',{holdings:tokai});
 noble(h,a);if(office)protect(h,d);
 // These territories have already paid their ordinary first-capture rewards.
 updateSave(h,d,s=>s.captureRewards=[...new Set([...s.captureRewards,...tokai])]);
 assert.deepEqual(save(h,d).state.cycle.protectedRegions,['東海']);
 return{a,d};
}
function request(h,a,d,castleId){return{targetPlayerId:d.user.id,targetCastleId:castleId,troops:3000,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:a.deviceId,expectedRevision:row(h,a).revision};}
async function depart(h,a,body){
 const original=crypto.getRandomValues;
 crypto.getRandomValues=function(values){return values instanceof Uint32Array&&values.length===1?values.fill(0):original.call(crypto,values);};
 try{return(await h.api('/field/attack',post(a,body))).data;}finally{crypto.getRandomValues=original;}
}
async function capture(h,a,d,id){
 const body=request(h,a,d,id),departure=await depart(h,a,body),battle=await settleFieldMarch(h,a,departure);
 assert(battle.won);assert(battle.capture.captured);assert.equal(battle.battleMode,'capture');
 return{body,departure,battle};
}
function lost(state,id){
 assert.deepEqual(state.cycle.protectedRegions,['東海'],'losing one castle preserves the region conquest history');
 assert(state.cycle.releasedCastles.includes(id),'the exact lost castle is excluded from ownership protection and inheritance');
 assert.notEqual(state.castles[id].owner,state.clan);
 assert(state.captureRewards.includes(id),'a lost castle cannot earn its first-capture reward again');
 for(const remaining of tokai.filter(value=>value!==id))assert.equal(state.castles[remaining].owner,state.clan,remaining+' remains owned');
}
async function retire(h,p){
 await staff(h,p,'appoint');await lease(h,p);makeImperial(h,p);
 await h.api('/admin/court/leader',post(h.operator,{targetPlayerId:p.user.id,requestId:crypto.randomUUID()}));
 const successor=await fixture(h,'失地検証の皇位継承者',{staff:true,startCastle:'himeji'});
 const nomination=(await nominateSuccessor(h,p,successor)).nomination;
 await certifySuccessor(h,h.operator,nomination);await lease(h,p);
 assert.equal(save(h,p).state.home,'sento_gosho');
}
let checks=0,calls=0,maxBindings=0;
async function scope(name,run){
 const h=harness(),batch=h.db.batch.bind(h.db);
 h.db.batch=statements=>{for(const statement of statements){maxBindings=Math.max(maxBindings,statement.params.length);assert(statement.params.length<=100,'D1 binding limit');}return batch(statements);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Noble region lifecycle tests must not contact live services');};
try{
 await scope('an office-holder saves a canonical loss while forged ownership and erased histories are rejected',async h=>{
  const{a,d}=await pair(h),before=save(h,d).state;
  await capture(h,a,d,'okazaki');const canonical=await lease(h,d);
  lost(canonical.save.state,'okazaki');assert.equal(canonical.save.state.home,'kiyosu');
  assert.deepEqual(canonical.save.state.cycle.retainedRegions,before.cycle.retainedRegions);
  const written=(await put(h,d,canonical.save)).data;lost(written.save.state,'okazaki');
  const stable=row(h,d);
  for(const change of [
   s=>s.castles.okazaki.owner=s.clan,
   s=>s.cycle.releasedCastles=[],
   s=>delete s.cycle.releasedCastles,
   s=>s.cycle.protectedRegions=[],
   s=>s.captureRewards=s.captureRewards.filter(id=>id!=='okazaki'),
   s=>{s.castles.okazaki.owner=s.clan;s.cycle.releasedCastles=[];}
  ]){
   const forged=save(h,d);change(forged.state);
   const rejected=(await put(h,d,forged,409)).data;
   assert.equal(rejected.error.code,'REGION_INHERITANCE_REQUIRED');assert.deepEqual(row(h,d),stable);
  }
  const targets=(await get(h,a,'/field?limit=100')).targets.filter(target=>target.playerId===d.user.id);
  assert(!targets.some(target=>target.targetCastleId==='okazaki'));
  for(const id of tokai.filter(id=>id!=='okazaki'))assert(targets.find(target=>target.targetCastleId===id)?.regionProtected,id+' keeps region protection');
 });

 await scope('pending public projections and repeated cycle settlements never restore the captured castle',async h=>{
  const{a,d}=await pair(h);await capture(h,a,d,'okazaki');
  const guild=(await h.api('/guild',post(d,{name:'失地を戻さない軍団'}))).data.guild;
  const expected=tokai.filter(id=>id!=='okazaki').sort();
  for(const cycle of [1,2]){
   at(h,CYCLE*cycle);const before=row(h,d);
   for(const path of ['/field?limit=100','/field?view=owners&limit=100'])assert.deepEqual(fields(await get(h,a,path),d),expected);
   assert.equal((await get(h,null,'/guild/rankings')).guilds.find(value=>value.id===guild.id).ownedCastles,expected.length);
   assert.deepEqual(row(h,d),before,'public listings must not mutate the defender save');
   await lease(h,d);
   const settled=(await h.api('/sync/settle',post(d,{deviceId:d.deviceId,revision:row(h,d).revision}))).data;
   lost(settled.save.state,'okazaki');assert.equal(settled.save.state.cycle.index,cycle);
   assert.deepEqual(settled.save.state.cycle.retainedRegions,['東海']);
   assert.deepEqual(fields(await get(h,a,'/field?view=owners&limit=100'),d),expected);
   const synced=(await put(h,d,(await lease(h,d)).save)).data;lost(synced.save.state,'okazaki');
  }
  const receipts=h.sql.prepare('SELECT captured FROM cycle_receipts WHERE user_id=? ORDER BY cycle_index').all(d.user.id);
  assert.equal(receipts.length,2);assert(receipts.every(receipt=>receipt.captured===expected.length-1),'cycle rewards count surviving non-home holdings only');
 });

 await scope('an authorized recapture clears only the recovered castle exclusion and restores its protection',async h=>{
  const{a,d}=await pair(h);noble(h,d);await capture(h,a,d,'okazaki');await lease(h,d);
  await h.api('/field/release',post(d,{requestId:crypto.randomUUID(),deviceId:d.deviceId,expectedRevision:row(h,d).revision,castleId:'nagoya',confirmed:true}));
  assert.deepEqual(new Set(save(h,d).state.cycle.releasedCastles),new Set(['okazaki','nagoya']));
  const recovered=await capture(h,d,a,'okazaki'),state=save(h,d).state;
  assert.equal(state.castles.okazaki.owner,state.clan);assert.deepEqual(state.cycle.releasedCastles,['nagoya']);
  assert.deepEqual(state.cycle.protectedRegions,['東海']);assert(state.captureRewards.includes('okazaki'));
  assert.equal(state.captureRewards.filter(id=>id==='okazaki').length,1);assert.deepEqual(recovered.battle.rewards,{gold:0,rice:0,wood:0,stone:0});
  const target=(await get(h,a,'/field?limit=100')).targets.find(value=>value.playerId===d.user.id&&value.targetCastleId==='okazaki');
  assert(target.regionProtected);assert.equal(target.battleMode,'capture');
  const snapshot=await lease(h,d);await put(h,d,snapshot.save);
  at(h,CYCLE);await lease(h,d);await h.api('/sync/settle',post(d,{deviceId:d.deviceId,revision:row(h,d).revision}));
  const inherited=save(h,d).state;assert.equal(inherited.castles.okazaki.owner,inherited.clan);assert.notEqual(inherited.castles.nagoya.owner,inherited.clan);assert.deepEqual(inherited.cycle.releasedCastles,['nagoya']);
 });

 for(const castleId of ['kiyosu','okazaki'])await scope('a staff personal backup retains the '+castleId+' loss through dismissal',async h=>{
  const{a,d}=await pair(h,{office:false});await staff(h,d,'appoint');await lease(h,d);
  const original=JSON.parse(personal(h,d).save_json).state;
  assert.deepEqual(original.cycle.protectedRegions,['東海']);assert.equal(original.home,'kiyosu');
  await capture(h,a,d,castleId);const active=save(h,d).state,backup=JSON.parse(personal(h,d).save_json).state;
  lost(active,castleId);lost(backup,castleId);assert.equal(active.home,'kyoto_gosho');
  assert.notEqual(backup.home,castleId);assert.notEqual(backup.cycle.home,castleId);
  await staff(h,d,'dismiss');const dismissed=(await lease(h,d)).save.state;
  lost(dismissed,castleId);assert.notEqual(dismissed.home,castleId);assert.notEqual(dismissed.cycle.home,castleId);
  assert.equal(personal(h,d).active,0);await put(h,d,(await lease(h,d)).save);
  assert.equal(save(h,a).state.castles[castleId].owner,save(h,a).state.clan);
 });

 for(const castleId of ['kiyosu','okazaki'])await scope('a deputy dismissal cannot restore its captured '+castleId+' holding',async h=>{
  const{a,d}=await pair(h,{office:false});await deputy(h,d,'appoint');await lease(h,d);
  assert.equal(personal(h,d,'deputy').original_home,'kiyosu');
  await capture(h,a,d,castleId);lost(save(h,d).state,castleId);assert.equal(save(h,d).state.home,'kagoshima');
  if(castleId==='kiyosu'){
   const backup=personal(h,d,'deputy');assert.notEqual(backup.original_home,castleId);lost(JSON.parse(backup.save_json).state,castleId);
  }
  await deputy(h,d,'dismiss');const dismissed=(await lease(h,d)).save.state;
  lost(dismissed,castleId);assert.notEqual(dismissed.home,castleId);assert.equal(personal(h,d,'deputy').active,0);
  await put(h,d,(await lease(h,d)).save);
 });

 await scope('a retired sovereign cannot return to a lost unified former home after its title changes',async h=>{
  const{a,d}=await pair(h,{office:false});await retire(h,d);
  assert.equal(save(h,d).state.imperialResidence.returnHome,'kiyosu');
  await capture(h,a,d,'kiyosu');lost(save(h,d).state,'kiyosu');
  assert.equal(save(h,d).state.home,'sento_gosho');assert.notEqual(save(h,d).state.imperialResidence.returnHome,'kiyosu');
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(d.user.id);
  const exited=(await lease(h,d)).save.state;lost(exited,'kiyosu');assert.notEqual(exited.home,'kiyosu');
  await put(h,d,(await lease(h,d)).save);
 });

 await scope('a failed capture commits neither exclusion nor staff backup and retries exactly once',async h=>{
  const{a,d}=await pair(h,{office:false});await staff(h,d,'appoint');await lease(h,d);
  const body=request(h,a,d,'kiyosu'),departure=await depart(h,a,body);
  const actorBefore=row(h,a),defenderBefore=row(h,d),backupBefore=personal(h,d);
  h.now+=departure.march.remainingMs;
  h.sql.exec("CREATE TRIGGER reject_noble_capture BEFORE INSERT ON field_battles BEGIN SELECT RAISE(ABORT,'test unified capture rollback'); END");
  const pending=await get(h,a,'/marches?deviceId='+a.deviceId);assert.equal(pending.active[0]?.id,departure.march.id);
  assert.deepEqual(row(h,a),actorBefore);assert.deepEqual(row(h,d),defenderBefore);assert.deepEqual(personal(h,d),backupBefore);
  assert.equal(count(h,'field_requests'),0);assert.equal(count(h,'field_battles'),0);
  h.sql.exec('DROP TRIGGER reject_noble_capture');
  const arrived=await get(h,a,'/marches?deviceId='+a.deviceId),battle=arrived.history.find(entry=>entry.id===departure.march.id).battle;
  assert(battle.capture.captured);lost(save(h,d).state,'kiyosu');lost(JSON.parse(personal(h,d).save_json).state,'kiyosu');
  const actorAfter=row(h,a),defenderAfter=row(h,d),backupAfter=personal(h,d),retry=await depart(h,a,body);
  assert(retry.idempotent);assert.equal(retry.battle.id,battle.id);
  assert.deepEqual(row(h,a),actorAfter);assert.deepEqual(row(h,d),defenderAfter);assert.deepEqual(personal(h,d),backupAfter);
  assert.equal(count(h,'field_requests'),1);assert.equal(count(h,'field_battles'),1);
 });
 console.log(JSON.stringify({ok:true,checks,calls,maxBindings}));
}finally{globalThis.fetch=network;}
