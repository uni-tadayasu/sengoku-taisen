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
async function depart(h,a,d,castleId,body=request(h,a,d,castleId),expected=200){
 const original=crypto.getRandomValues;crypto.getRandomValues=function(v){return v instanceof Uint32Array&&v.length===1?v.fill(0):original.call(crypto,v);};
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
 return{a,d};
}
async function deputyRole(h,p,action){const state=await get(h,h.operator,'/admin/deputy');return h.api('/admin/deputy',post(h.operator,{targetPlayerId:p.user.id,action,expectedRevision:state.revision,requestId:crypto.randomUUID()}));}
async function retired(h,p){
 await h.api('/admin/staff',post(h.operator,{targetPlayerId:p.user.id,action:'appoint',requestId:crypto.randomUUID()}));
 await get(h,p,'/sync?deviceId='+p.deviceId);makeImperial(h,p);
 await h.api('/admin/court/leader',post(h.operator,{targetPlayerId:p.user.id,requestId:crypto.randomUUID()}));
 const successor=await fixture(h,'後継の皇族',{staff:true,startCastle:'himeji'}),nomination=(await nominateSuccessor(h,p,successor)).nomination;
 await certifySuccessor(h,h.operator,nomination);await lease(h,p);
 assert.equal(save(h,p).state.home,'sento_gosho');return p;
}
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
 await scope('unified ordinary territory remains attackable and noncapturable even to a noble',async h=>{
  const tokai=globalThis.SENGOKU_DATA.regionConquest.regions.find(r=>r.region==='東海').castleIds,{a,d}=await pair(h,{holdings:tokai});
  const target=await listed(h,a,d,'okazaki');assert(target.regionProtected);assert(target.attackable);assert.equal(target.capturable,false);assert.equal(target.battleMode,'reward');
  const battle=await settleFieldMarch(h,a,await depart(h,a,d,'okazaki'));assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'reward');assert(battle.loot.gold>0);
  for(const id of tokai)assert.equal(save(h,d).state.castles[id].owner,save(h,d).state.clan,id);
 });
 await scope('fixed imperial residences never become capturable through noble identity',async h=>{
  const{a}=await pair(h),target=await listed(h,a,h.operator,'edo');assert.equal(target.battleMode,'reward');assert(target.homeOwnershipProtected);assert.equal(target.capturable,false);
  const battle=await settleFieldMarch(h,a,await depart(h,a,h.operator,'edo'));assert(battle.won);assert.equal(battle.capture.captured,false);assert.equal(battle.battleMode,'reward');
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
