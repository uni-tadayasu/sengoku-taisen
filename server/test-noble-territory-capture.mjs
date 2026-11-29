import assert from 'node:assert/strict';
import {harness,settleFieldMarch} from './test-support.mjs';
import {fixture,post,row,save,makeImperial,nominateSuccessor,certifySuccessor,updateSave} from './test-court-support.mjs';

let checks=0,calls=0,maxBindings=0;
async function scope(name,run){
 const h=harness(),batch=h.db.batch.bind(h.db);
 h.db.batch=statements=>{for(const statement of statements){maxBindings=Math.max(maxBindings,statement.params.length);assert(statement.params.length<=100,'D1 binding limit');}return batch(statements);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const noble=(h,p)=>h.sql.prepare("INSERT INTO court_lineages(user_id,house_id,original_clan,revision,created_at,updated_at) VALUES(?,'konoe','織田家',1,?,?)").run(p.user.id,h.now,h.now);
const revokeNoble=(h,p)=>h.sql.prepare('DELETE FROM court_lineages WHERE user_id=?').run(p.user.id);
const protect=(h,p,officeId='chunagon')=>h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at) VALUES(?,?,?,?,?)').run(officeId,p.user.id,crypto.randomUUID(),h.operator.user.id,h.now);
const count=(h,table)=>h.sql.prepare('SELECT COUNT(*) n FROM '+table).get().n;
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const lease=(h,p)=>h.api('/sync/lease',post(p,{deviceId:p.deviceId}));
const request=(h,a,d,castleId)=>({targetPlayerId:d.user.id,targetCastleId:castleId,troops:3000,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:a.deviceId,expectedRevision:row(h,a).revision});
async function depart(h,a,d,castleId,body=request(h,a,d,castleId),expected=200,won=true){
 const original=crypto.getRandomValues;crypto.getRandomValues=function(v){return v instanceof Uint32Array&&v.length===1?v.fill(won?0:0xffffffff):original.call(crypto,v);};
 try{return(await h.api('/field/attack',post(a,body,expected))).data;}finally{crypto.getRandomValues=original;}
}
const listed=async(h,a,d,id)=>(await get(h,a,'/field?limit=100')).targets.find(t=>t.playerId===d.user.id&&t.targetCastleId===id);
async function pair(h,{home='kiyosu',holdings=['azuchi','nijo'],protectedOwner=true,actorKind='kuge'}={}){
 await fixture(h,'占領条件の任命者',{admin:true});
 const major=globalThis.SENGOKU_DATA.majorCityIds.includes(home);
 const a=await fixture(h,'占領条件の攻め手',{startCastle:'inuyama'}),d=await fixture(h,'占領条件の守り手',{startCastle:major?'kiyosu':home,holdings:[...holdings,...(major?[home]:[])]});
 if(major){updateSave(h,d,s=>{s.home=home;s.cycle.home=home;});h.sql.prepare('UPDATE player_saves SET cycle_home=? WHERE user_id=?').run(home,d.user.id);}
 if(protectedOwner)protect(h,d);
 if(actorKind==='kuge')noble(h,a);else if(actorKind==='imperial')makeImperial(h,a);else if(actorKind==='appointed-warrior')protect(h,a,'sangi');
 else if(actorKind==='emperor'){await crowned(h,a);await lease(h,a);}
 else if(['retired','cloistered'].includes(actorKind)){
  await retired(h,a);
  if(actorKind==='cloistered'){
   const current=(await get(h,a,'/court/retirement')).retirement;
   await h.api('/court/retirement/ordain',post(a,{requestId:crypto.randomUUID(),expectedRevision:current.revision,successionId:current.successionId,confirmed:true}));
  }
 }
 return{a,d};
}
async function deputyRole(h,p,action){const state=await get(h,h.operator,'/admin/deputy');return h.api('/admin/deputy',post(h.operator,{targetPlayerId:p.user.id,action,expectedRevision:state.revision,requestId:crypto.randomUUID()}));}
async function crowned(h,p){
 await h.api('/admin/staff',post(h.operator,{targetPlayerId:p.user.id,action:'appoint',requestId:crypto.randomUUID()}));
 await get(h,p,'/sync?deviceId='+p.deviceId);makeImperial(h,p);
 await h.api('/admin/court/leader',post(h.operator,{targetPlayerId:p.user.id,requestId:crypto.randomUUID()}));
}
async function retired(h,p){
 await crowned(h,p);
 const successor=await fixture(h,'後継の皇族',{staff:true,startCastle:'himeji'}),nomination=(await nominateSuccessor(h,p,successor)).nomination;
 await certifySuccessor(h,h.operator,nomination);await lease(h,p);
 assert.equal(save(h,p).state.home,'sento_gosho');return p;
}
const tokai=globalThis.SENGOKU_DATA.regionConquest.regions.find(r=>r.region==='東海').castleIds;
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Noble capture tests must not contact live services');};
try{
 for(const actorKind of ['buke','appointed-warrior','kuge','imperial'])await scope(actorKind+' gets only its server-authorized occupation rights',async h=>{
  const{a,d}=await pair(h,{actorKind}),allowed=['kuge','imperial'].includes(actorKind);
  for(const id of ['azuchi','nijo']){const target=await listed(h,a,d,id);assert.equal(target.battleMode,allowed?'capture':'raid');assert.equal(target.capturable,allowed);assert.equal(target.attackable,true);assert.equal(target.homeOwnershipProtected,false);}
  const home=await listed(h,a,d,'kiyosu');assert.equal(home.homeOwnershipProtected,true);assert.equal(home.capturable,false);
  const me=await get(h,a,'/field/me?deviceId='+a.deviceId);assert.equal(me.attack.canCaptureOccupiedTerritories,allowed);
  const body=request(h,a,d,'azuchi'),departure=await depart(h,a,d,'azuchi',body),battle=await settleFieldMarch(h,a,departure);
  assert.equal(battle.won,true);assert.equal(battle.capture.captured,allowed);assert.equal(battle.battleMode,allowed?'capture':'raid');
  assert.equal(save(h,d).state.castles.azuchi.owner===save(h,d).state.clan,!allowed);assert.equal(save(h,d).state.home,'kiyosu');assert.equal(count(h,'castle_successions'),0);
  if(allowed){assert.equal(battle.capture.kind,'territory');assert.equal(battle.capture.defenderHomeCastleId,'kiyosu');assert.equal(save(h,a).state.castles.azuchi.owner,save(h,a).state.clan);
   const beforeA=row(h,a),beforeD=row(h,d),retry=await depart(h,a,d,'azuchi',body);assert(retry.idempotent);assert.equal(retry.battle.id,battle.id);assert.deepEqual(row(h,a),beforeA);assert.deepEqual(row(h,d),beforeD);
   const synced=await get(h,d,'/sync?deviceId='+d.deviceId);assert.notEqual(synced.save.state.castles.azuchi.owner,synced.save.state.clan,'a role-protected owner cannot resurrect a committed lost holding');
  }else assert.equal(battle.capture.kind,undefined);
 });
 await scope('ordinary warriors retain existing capture of unprotected major cities',async h=>{
  const{a,d}=await pair(h,{actorKind:'buke',protectedOwner:false});
  assert.equal((await listed(h,a,d,'nijo')).capturable,true);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,'nijo'));assert(battle.capture.captured);assert.equal(battle.capture.kind,undefined);
 });
 await scope('a noble captures a role holder major outpost without changing its protected home',async h=>{
  const{a,d}=await pair(h),homeBefore=save(h,d).state.home;
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,'nijo'));assert(battle.capture.captured);assert.equal(battle.capture.kind,undefined);assert.equal(save(h,d).state.home,homeBefore);assert.notEqual(save(h,d).state.castles.nijo.owner,save(h,d).state.clan);
 });
 for(const home of ['kiyosu','osaka'])await scope('noble capture cannot override a role holder home at '+home,async h=>{
  const{a,d}=await pair(h,{home}),before=h.sql.prepare('SELECT * FROM castle_seats WHERE castle_id=?').get(home);
  const target=await listed(h,a,d,home);assert(target.homeOwnershipProtected);assert.equal(target.capturable,false);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,home));assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.succession,undefined);assert.equal(save(h,d).state.home,home);assert.equal(save(h,d).state.castles[home].owner,save(h,d).state.clan);assert.deepEqual(h.sql.prepare('SELECT * FROM castle_seats WHERE castle_id=?').get(home),before);
 });
 for(const actorKind of ['buke','appointed-warrior','kuge','imperial','emperor','retired','cloistered'])await scope(actorKind+' receives the proper right to capture a unified office-holder territory',async h=>{
  const{a,d}=await pair(h,{holdings:tokai,actorKind}),allowed=!['buke','appointed-warrior'].includes(actorKind),actorHome=save(h,a).state.home;
  const target=await listed(h,a,d,'okazaki');assert(target.regionProtected);assert(target.attackable);assert.equal(target.capturable,allowed);assert.equal(target.battleMode,allowed?'capture':'reward');
  const home=await listed(h,a,d,'kiyosu');assert(home.homeOwnershipProtected);assert.equal(home.capturable,false);
  const body=request(h,a,d,'okazaki'),departure=await depart(h,a,d,'okazaki',body),battle=await settleFieldMarch(h,a,departure);
  assert(battle.won);assert.equal(battle.capture.captured,allowed);assert.equal(battle.battleMode,allowed?'capture':'reward');assert(battle.loot.gold>0);
  const attacked=save(h,d).state;assert.equal(attacked.home,'kiyosu');assert.equal(save(h,a).state.home,actorHome);assert.deepEqual(attacked.cycle.protectedRegions,['東海']);assert.equal(count(h,'castle_successions'),0);
  for(const id of tokai)assert.equal(attacked.castles[id].owner===attacked.clan,!allowed||id!=='okazaki',id+' changes ownership only when the entitled attacker captures that territory');
  assert.equal(attacked.cycle.releasedCastles?.includes('okazaki')||false,allowed);
  if(allowed){assert.equal(battle.capture.kind,'territory');assert.equal(save(h,a).state.castles.okazaki.owner,save(h,a).state.clan);}
  const actorReceipt=row(h,a),defenderReceipt=row(h,d),retry=await depart(h,a,d,'okazaki',body);
  assert(retry.idempotent);assert.equal(retry.battle.id,battle.id);assert.deepEqual(row(h,a),actorReceipt);assert.deepEqual(row(h,d),defenderReceipt);
  assert.equal(count(h,'field_battles'),1);assert.equal(count(h,'field_requests'),1);
 });
 await scope('a noble captures a unified major-city outpost without taking the office-holder home',async h=>{
  const{a,d}=await pair(h,{holdings:tokai});assert.equal((await listed(h,a,d,'nagoya')).capturable,true);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,'nagoya'));assert(battle.capture.captured);assert.equal(battle.battleMode,'capture');
  assert.equal(save(h,d).state.home,'kiyosu');assert.equal(save(h,d).state.castles.kiyosu.owner,save(h,d).state.clan);assert.notEqual(save(h,d).state.castles.nagoya.owner,save(h,d).state.clan);assert.equal(save(h,a).state.castles.nagoya.owner,save(h,a).state.clan);assert(save(h,d).state.cycle.releasedCastles.includes('nagoya'));
 });
 for(const home of ['kiyosu','nagoya'])await scope('unified-region capture cannot override the protected home at '+home,async h=>{
  const{a,d}=await pair(h,{home,holdings:tokai}),target=await listed(h,a,d,home);assert(target.regionProtected);assert(target.homeOwnershipProtected);assert.equal(target.capturable,false);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,home));assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'reward');assert.equal(save(h,d).state.home,home);assert(!save(h,d).state.cycle.releasedCastles?.includes(home));
  for(const id of tokai)assert.equal(save(h,d).state.castles[id].owner,save(h,d).state.clan,id);
 });
 await scope('a defeated noble cannot transfer a unified territory or write a lost-territory record',async h=>{
  const{a,d}=await pair(h,{holdings:tokai}),body=request(h,a,d,'okazaki'),battle=await settleFieldMarch(h,a,await depart(h,a,d,'okazaki',body,200,false));
  assert.equal(battle.won,false);assert.equal(battle.battleMode,'capture');assert.equal(battle.capture.captured,false);assert.deepEqual(battle.loot,{gold:0,rice:0,wood:0,stone:0});assert(!save(h,d).state.cycle.releasedCastles?.includes('okazaki'));
  for(const id of tokai)assert.equal(save(h,d).state.castles[id].owner,save(h,d).state.clan,id);
 });
 await scope('a captured unified territory cannot be restored by a save or the next cycle',async h=>{
  const{a,d}=await pair(h,{holdings:tokai,protectedOwner:false}),battle=await settleFieldMarch(h,a,await depart(h,a,d,'okazaki'));assert(battle.capture.captured);
  const snapshot=(await lease(h,d)).data,put=value=>h.api('/sync',{method:'PUT',token:d.token,body:{deviceId:d.deviceId,revision:row(h,d).revision,save:value},expected:null});
  assert.equal((await put(snapshot.save)).response.status,200,'A canonical save containing the recorded lost territory remains writable');
  const canonical=row(h,d);
  for(const change of [s=>s.castles.okazaki.owner=s.clan,s=>s.cycle.releasedCastles=s.cycle.releasedCastles.filter(id=>id!=='okazaki'),s=>delete s.cycle.releasedCastles]){
   const forged=save(h,d);change(forged.state);const denied=await put(forged);assert.equal(denied.response.status,409);assert.equal(denied.data.error.code,'REGION_INHERITANCE_REQUIRED');assert.deepEqual(row(h,d),canonical);
  }
  h.sql.prepare("UPDATE world_clock SET base_elapsed_ms=?,anchor_real_ms=? WHERE id='world-v1'").run(672*60000,h.now);
  await lease(h,d);const next=(await h.api('/sync/settle',post(d,{deviceId:d.deviceId,revision:row(h,d).revision}))).data.save.state;
  assert.deepEqual(next.cycle.protectedRegions,['東海']);assert(next.cycle.releasedCastles.includes('okazaki'));assert.notEqual(next.castles.okazaki.owner,next.clan);
  for(const id of tokai.filter(id=>id!=='okazaki'))assert.equal(next.castles[id].owner,next.clan,id+' is still inherited');
 });
 await scope('fixed imperial residences never become capturable through noble identity',async h=>{
  const{a}=await pair(h),target=await listed(h,a,h.operator,'edo');assert.equal(target.battleMode,'reward');assert(target.homeOwnershipProtected);assert.equal(target.capturable,false);
  const battle=await settleFieldMarch(h,a,await depart(h,a,h.operator,'edo'));assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'reward');
 });
 for(const castleId of ['kyoto_gosho','sento_gosho','kagoshima'])await scope('unified holdings do not expose the fixed residence '+castleId+' to noble capture',async h=>{
  const{a,d}=await pair(h,{holdings:tokai,protectedOwner:false});
  if(castleId==='sento_gosho')await retired(h,d);
  else if(castleId==='kagoshima')await deputyRole(h,d,'appoint');
  else await h.api('/admin/staff',post(h.operator,{targetPlayerId:d.user.id,action:'appoint',requestId:crypto.randomUUID()}));
  await lease(h,d);const target=await listed(h,a,d,castleId);assert.equal(target.battleMode,'reward');assert.equal(target.capturable,false);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,castleId));assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(save(h,d).state.home,castleId);assert.equal(save(h,d).state.castles[castleId].owner,save(h,d).state.clan);
 });
 await scope('client-provided noble or capture flags never authorize occupation',async h=>{
  const{a,d}=await pair(h,{actorKind:'buke'}),before=row(h,a);
  for(const extra of [{nobleTerritoryCapture:true},{isSento:true},{courtLineage:{class:'imperial'}},{capturable:true}])await depart(h,a,d,'azuchi',{...request(h,a,d,'azuchi'),...extra},400);
  assert.deepEqual(row(h,a),before);assert.equal(count(h,'battle_marches'),0);assert.equal((await listed(h,a,d,'azuchi')).capturable,false);
 });
 for(const initialNoble of [true,false])await scope((initialNoble?'losing':'gaining')+' noble identity during travel cannot produce unauthorized occupation',async h=>{
  const{a,d}=await pair(h,{actorKind:initialNoble?'kuge':'buke'}),departure=await depart(h,a,d,'azuchi');
  if(initialNoble)revokeNoble(h,a);else noble(h,a);
  const battle=await settleFieldMarch(h,a,departure);assert(battle.won);assert.equal(battle.battleMode,'raid');assert.equal(battle.capture.captured,false);assert.equal(save(h,d).state.castles.azuchi.owner,save(h,d).state.clan);
 });
 for(const initialNoble of [true,false])await scope((initialNoble?'losing':'gaining')+' noble identity during travel cannot capture a unified territory',async h=>{
  const{a,d}=await pair(h,{actorKind:initialNoble?'kuge':'buke',holdings:tokai}),departure=await depart(h,a,d,'okazaki');
  const recorded=JSON.parse(h.sql.prepare('SELECT payload_json FROM battle_marches WHERE id=?').get(departure.march.id).payload_json);assert.equal(recorded.nobleTerritoryCapture,initialNoble);
  if(initialNoble)revokeNoble(h,a);else noble(h,a);
  const battle=await settleFieldMarch(h,a,departure);assert(battle.won);assert.equal(battle.battleMode,'reward');assert.equal(battle.capture.captured,false);assert(!save(h,d).state.cycle.releasedCastles?.includes('okazaki'));
  for(const id of tokai)assert.equal(save(h,d).state.castles[id].owner,save(h,d).state.clan,id);
 });
 for(const phase of ['departure','arrival'])for(const initialNoble of [true,false])await scope((initialNoble?'revoking':'granting')+' noble identity at unified-region '+phase+' cannot commit stale capture rights',async h=>{
  const{a,d}=await pair(h,{actorKind:initialNoble?'kuge':'buke',holdings:tokai}),body=request(h,a,d,'okazaki');
  let departure;
  if(phase==='arrival'){departure=await depart(h,a,d,'okazaki',body);h.now+=departure.march.remainingMs;}
  const beforeA=row(h,a),beforeD=row(h,d);let invoked=false;
  h.beforeBatch=items=>{
   if(!items[0]?.sql.startsWith(phase==='departure'?'INSERT INTO battle_marches':'INSERT INTO field_requests'))return;
   h.beforeBatch=null;invoked=true;if(initialNoble)revokeNoble(h,a);else noble(h,a);
  };
  if(phase==='departure'){
   const denied=await depart(h,a,d,'okazaki',body,409);assert(invoked);assert.equal(denied.error.code,'MARCH_STATE_CHANGED');assert.equal(count(h,'battle_marches'),0);
  }else{
   const pending=await get(h,a,'/marches?deviceId='+a.deviceId);assert(invoked);assert.equal(pending.active[0]?.id,departure.march.id);
  }
  assert.deepEqual(row(h,a),beforeA);assert.deepEqual(row(h,d),beforeD);assert.equal(count(h,'field_battles'),0);
  if(phase==='arrival'){
   const result=await get(h,a,'/marches?deviceId='+a.deviceId),battle=result.history.find(item=>item.id===departure.march.id).battle;
   assert(battle.won);assert.equal(battle.battleMode,'reward');assert.equal(battle.capture.captured,false);assert.equal(count(h,'field_battles'),1);assert.equal(save(h,d).state.castles.okazaki.owner,save(h,d).state.clan);assert(!save(h,d).state.cycle.releasedCastles?.includes('okazaki'));
  }
 });
 for(const initialNoble of [true,false])await scope((initialNoble?'revoked':'gained')+' identity racing departure cannot escrow against stale rights',async h=>{
  const{a,d}=await pair(h,{actorKind:initialNoble?'kuge':'buke'}),before=row(h,a);let invoked=false;
  h.beforeBatch=items=>{if(!items[0]?.sql.startsWith('INSERT INTO battle_marches'))return;h.beforeBatch=null;invoked=true;if(initialNoble)revokeNoble(h,a);else noble(h,a);};
  const denied=await depart(h,a,d,'azuchi',request(h,a,d,'azuchi'),409);assert(invoked);assert.equal(denied.error.code,'MARCH_STATE_CHANGED');assert.deepEqual(row(h,a),before);assert.equal(count(h,'battle_marches'),0);
 });
 for(const initialNoble of [true,false])await scope((initialNoble?'revoked':'gained')+' identity racing arrival leaves the battle pending until revalidated',async h=>{
  const{a,d}=await pair(h,{actorKind:initialNoble?'kuge':'buke'}),departure=await depart(h,a,d,'azuchi'),beforeA=row(h,a),beforeD=row(h,d);h.now+=departure.march.remainingMs;let invoked=false;
  h.beforeBatch=items=>{if(!items[0]?.sql.startsWith('INSERT INTO field_requests'))return;h.beforeBatch=null;invoked=true;if(initialNoble)revokeNoble(h,a);else noble(h,a);};
  const pending=await get(h,a,'/marches?deviceId='+a.deviceId);assert(invoked);assert.equal(pending.active[0]?.id,departure.march.id);assert.deepEqual(row(h,a),beforeA);assert.deepEqual(row(h,d),beforeD);assert.equal(count(h,'field_battles'),0);
  const completed=await get(h,a,'/marches?deviceId='+a.deviceId),battle=completed.history.find(m=>m.id===departure.march.id).battle;assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'raid');assert.equal(count(h,'field_battles'),1);
 });
 await scope('a noble home raid does not upgrade when that home becomes an outpost during travel',async h=>{
  const{a,d}=await pair(h,{home:'osaka'}),departure=await depart(h,a,d,'osaka');
  await h.api('/admin/staff',post(h.operator,{targetPlayerId:d.user.id,action:'appoint',requestId:crypto.randomUUID()}));await get(h,d,'/sync?deviceId='+d.deviceId);
  assert.equal(save(h,d).state.home,'kyoto_gosho');
  const battle=await settleFieldMarch(h,a,departure);assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'raid');
 });
 await scope('a new protected home is rechecked when a noble army arrives',async h=>{
  const{a,d}=await pair(h),departure=await depart(h,a,d,'azuchi');
  updateSave(h,d,s=>{s.home='azuchi';s.cycle.home='azuchi';});
  h.sql.prepare('UPDATE player_saves SET cycle_home=? WHERE user_id=?').run('azuchi',d.user.id);
  h.sql.prepare('UPDATE castle_seats SET lord_user_id=NULL,lord_epoch=lord_epoch+1 WHERE lord_user_id=?').run(d.user.id);
  h.sql.prepare('UPDATE castle_residents SET castle_id=? WHERE user_id=?').run('azuchi',d.user.id);
  h.sql.prepare('UPDATE castle_seats SET lord_user_id=?,lord_epoch=lord_epoch+1 WHERE castle_id=?').run(d.user.id,'azuchi');
  const battle=await settleFieldMarch(h,a,departure);assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'raid');assert.equal(save(h,d).state.home,'azuchi');assert.equal(save(h,d).state.castles.azuchi.owner,save(h,d).state.clan);
 });
 await scope('capturing a retired sovereign former home updates its return destination without resurrection',async h=>{
  const{a,d}=await pair(h,{protectedOwner:false,holdings:['azuchi']});await retired(h,d);
  const former=save(h,d).state.imperialResidence.returnHome;assert.equal(former,'kiyosu');assert.equal(save(h,d).state.castles[former].owner,save(h,d).state.clan);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,former));assert(battle.capture.captured);assert.equal(battle.capture.kind,'territory');
  const after=save(h,d).state;assert.equal(after.home,'sento_gosho');assert.notEqual(after.imperialResidence.returnHome,former);assert.notEqual(after.castles[former].owner,after.clan);
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(d.user.id);
  const exited=(await lease(h,d)).data;assert.notEqual(exited.save.state.home,former);assert.notEqual(exited.save.state.castles[former].owner,exited.save.state.clan);assert.equal(save(h,a).state.castles[former].owner,save(h,a).state.clan);
 });
 await scope('a current cloistered sovereign without a selected house can capture a normal occupied territory',async h=>{
  const{a,d}=await pair(h,{actorKind:'buke'});await retired(h,a);const state=(await get(h,a,'/court/retirement')).retirement;
  await h.api('/court/retirement/ordain',post(a,{requestId:crypto.randomUUID(),expectedRevision:state.revision,successionId:state.successionId,confirmed:true}));revokeNoble(h,a);await lease(h,a);
  assert.equal((await listed(h,a,d,'azuchi')).capturable,true);
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,'azuchi'));assert(battle.capture.captured);assert.equal(save(h,a).state.home,'sento_gosho');
 });
 await scope('a deputy captured former home is not recreated when the appointment ends',async h=>{
  const{a,d}=await pair(h,{protectedOwner:false,holdings:['azuchi']});await deputyRole(h,d,'appoint');await lease(h,d);
  updateSave(h,d,s=>{s.castles.kiyosu.owner=s.clan;});
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,'kiyosu'));assert(battle.capture.captured);assert.equal(save(h,d).state.home,'kagoshima');
  const backup=h.sql.prepare('SELECT * FROM deputy_campaign_backups WHERE user_id=?').get(d.user.id);assert.notEqual(backup.original_home,'kiyosu');
  await deputyRole(h,d,'dismiss');const result=(await lease(h,d)).data;assert.notEqual(result.save.state.home,'kiyosu');assert.notEqual(result.save.state.castles.kiyosu.owner,result.save.state.clan);assert.equal(save(h,a).state.castles.kiyosu.owner,save(h,a).state.clan);
 });
 console.log(JSON.stringify({ok:true,checks,calls,maxBindings}));
}finally{globalThis.fetch=network;}
