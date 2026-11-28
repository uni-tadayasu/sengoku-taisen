import assert from 'node:assert/strict';
import {harness,settleFieldMarch,syncFieldWriter} from './test-support.mjs';
import {fixture,post,row,save,makeImperial,nominateSuccessor,certifySuccessor,updateSave} from './test-court-support.mjs';

let checks=0,calls=0,maxBindings=0;
async function scope(name,run){
 const h=harness(),batch=h.db.batch.bind(h.db);
 h.db.batch=statements=>{for(const statement of statements){maxBindings=Math.max(maxBindings,statement.params.length);assert(statement.params.length<=100,'D1 bind limit');}return batch(statements);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
async function deputyRole(h,admin,p,action='appoint'){
 const state=await get(h,admin,'/admin/deputy');
 return(await h.api('/admin/deputy',post(admin,{targetPlayerId:p.user.id,action,requestId:crypto.randomUUID(),expectedRevision:state.revision}))).data;
}
async function setup(h){
 const admin=await fixture(h,'両拠点の任命者',{admin:true}),deputy=await fixture(h,'鹿児島から即位する皇族',{score:35000});
 await deputyRole(h,admin,deputy);
 updateSave(h,deputy,s=>{s.castles.kagoshima.level=13;s.castles.kagoshima.wall=20;s.castles.kagoshima.troops=777;s.resources.gold=456789;s.magatama=4321;});
 await lease(h,deputy);
 const original=save(h,deputy),membership=(await get(h,deputy,'/court/membership')).membership;
 assert.equal(membership.joinMode,'retained-base');
 await h.api('/court/membership',post(deputy,{requestId:crypto.randomUUID(),deviceId:deputy.deviceId,expectedRevision:membership.expectedRevision,expectedHomeCastleId:membership.homeCastleId,expectedJoinMode:membership.joinMode,expectedOfficeToken:membership.officeAppointmentToken,houseId:'kujo',confirmed:true}));
 makeImperial(h,deputy);
 const accession=(await get(h,deputy,'/court/accession')).accession;
 await h.api('/court/accession',post(deputy,{requestId:crypto.randomUUID(),expectedTermId:accession.termId,confirmed:true}));
 assert.equal((await lease(h,deputy)).save.state.home,'kyoto_gosho');
 const successor=await fixture(h,'次代の京都御所の天皇',{staff:true}),nomination=await nominateSuccessor(h,deputy,successor);
 await certifySuccessor(h,admin,nomination.nomination);
 const retired=await lease(h,deputy);
 const retirement=(await get(h,deputy,'/court/retirement')).retirement;
 await h.api('/court/retirement/ordain',post(deputy,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));
 return{admin,deputy,successor,original,retired};
}
const hasPrivateRole=value=>value&&typeof value==='object'&&(Object.keys(value).some(key=>['isAdmin','isDeputy','canOperate','is_deputy','deputy_term'].includes(key))||Object.values(value).some(hasPrivateRole));
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Dual-residence tests must not contact live services');};
try{
 await scope('an older cached client cannot overwrite Kagoshima with its reset NPC state even at the latest save revision',async h=>{
  const{deputy}=await setup(h),snapshot=await lease(h,deputy),legacy=structuredClone(snapshot.save),s=legacy.state,definition=globalThis.SENGOKU_DATA.castles.find(c=>c.id==='kagoshima');
  // The former engine's mutually exclusive roles reset this castle during
  // fromSave/setRoleAccess, then submitted the reset under the current lease.
  s.castles.kagoshima={owner:definition.clan===s.clan?'在地衆':definition.clan,troops:definition.initialTroops,wall:definition.wall,level:1};
  s.captureRewards=s.captureRewards.filter(id=>id!=='kagoshima');s.jobs=s.jobs.filter(job=>job.kind!=='castle'||job.id!=='kagoshima');
  const before=row(h,deputy),denied=await h.api('/sync',{method:'PUT',token:deputy.token,body:{deviceId:deputy.deviceId,revision:snapshot.revision,save:legacy},expected:409});
  assert.equal(denied.data.error.code,'DEPUTY_SENTO_REFRESH_REQUIRED');assert.deepEqual(row(h,deputy),before);
  const accepted=(await h.api('/sync',{method:'PUT',token:deputy.token,body:{deviceId:deputy.deviceId,revision:snapshot.revision,save:snapshot.save}})).data;
  assert.equal(accepted.save.state.castles.kagoshima.level,13);assert.equal(accepted.save.state.castles.kagoshima.troops,777);assert.equal(accepted.save.state.home,'sento_gosho');
 });
 await scope('Kagoshima survives retained membership, coronation, abdication and ordination without losing its progress',async h=>{
  const{deputy,original,retired}=await setup(h);
  assert.equal(retired.user.isSento,true);assert.equal(retired.user.isDeputy,true);assert.equal(retired.save.state.home,'sento_gosho');
  const snapshot=await lease(h,deputy),s=snapshot.save.state;
  assert(snapshot.user.isSento&&snapshot.user.isDeputy);assert(snapshot.user.canOperate);assert(snapshot.entitlements.kagoshima&&snapshot.entitlements.sentoGosho&&snapshot.entitlements.shimazuU);
  assert.equal(s.home,'sento_gosho');assert.equal(s.castles.kagoshima.owner,s.clan);assert.equal(s.castles.sento_gosho.owner,s.clan);
  assert.equal(s.castles.kagoshima.level,original.state.castles.kagoshima.level);assert.equal(s.castles.kagoshima.wall,original.state.castles.kagoshima.wall);assert.equal(s.castles.kagoshima.troops,original.state.castles.kagoshima.troops);
  assert.equal(s.magatama,original.state.magatama);assert.equal((await get(h,deputy,'/court/retirement')).retirement.kind,'cloistered-emperor');
  const write=(await h.api('/sync',{method:'PUT',token:deputy.token,body:{deviceId:deputy.deviceId,revision:snapshot.revision,save:snapshot.save}})).data;
  assert.equal(write.save.state.castles.kagoshima.owner,s.clan);assert.equal(write.save.state.home,'sento_gosho');
  const reloaded=await lease(h,deputy);assert.equal(reloaded.save.state.castles.kagoshima.level,13);assert.equal(reloaded.save.state.castles.kagoshima.troops,777);assert.equal(reloaded.user.isDeputy,true);
 });
 await scope('both public maps show the same lord at both residences without exposing operational privileges',async h=>{
  const{deputy}=await setup(h);
  for(const path of ['/field?limit=100','/field?view=owners&limit=100']){
   const list=await get(h,null,path),targets=list.targets.filter(t=>t.playerId===deputy.user.id&&['sento_gosho','kagoshima'].includes(t.targetCastleId));
   assert.deepEqual(targets.map(t=>t.targetCastleId).sort(),['kagoshima','sento_gosho']);assert.equal(new Set(targets.map(t=>t.name)).size,1);assert(!hasPrivateRole(list));
   if(!path.includes('view=owners')){const castle=targets.find(t=>t.targetCastleId==='kagoshima');assert.equal(castle.homeCastleId,'sento_gosho');assert.equal(castle.isHome,false);assert.equal(castle.level,13);assert.equal(castle.capturable,false);assert.equal(castle.battleMode,'reward');assert.equal(castle.displayOnly,undefined);}
  }
  const me=await get(h,deputy,'/me');assert(me.user.isDeputy&&me.user.isSento);
  const people=await get(h,null,'/players?q='+encodeURIComponent(deputy.user.name));assert(!hasPrivateRole(people));
  assert.equal(people.players.find(p=>p.id===deputy.user.id).courtOffice.title,'法皇');
 });
 await scope('an existing retired deputy recovers recorded fortifications once without duplicating the garrison moved by the old release',async h=>{
  const{deputy}=await setup(h),definition=globalThis.SENGOKU_DATA.castles.find(c=>c.id==='kagoshima');
  updateSave(h,deputy,s=>{s.castles.sento_gosho.troops+=s.castles.kagoshima.troops;s.castles.kagoshima={owner:definition.clan===s.clan?'在地衆':definition.clan,troops:definition.initialTroops,wall:definition.wall,level:1};});
  const before=save(h,deputy).state,restored=await lease(h,deputy),s=restored.save.state;
  assert.equal(s.castles.kagoshima.owner,s.clan);assert.equal(s.castles.kagoshima.level,13);assert.equal(s.castles.kagoshima.wall,20);assert.equal(s.castles.kagoshima.troops,0);
  assert.equal(s.castles.sento_gosho.troops,before.castles.sento_gosho.troops);assert.deepEqual(s.resources,before.resources);assert.equal(s.magatama,before.magatama);
  const stored=row(h,deputy),again=await get(h,deputy,'/sync');assert.equal(again.revision,stored.revision);assert.equal(row(h,deputy).save_json,stored.save_json);assert.deepEqual(again.save.state.castles.kagoshima,s.castles.kagoshima);
 });
 await scope('a backup from a different campaign cannot restore castle growth into the current campaign',async h=>{
  const{deputy}=await setup(h),definition=globalThis.SENGOKU_DATA.castles.find(c=>c.id==='kagoshima'),backup=h.sql.prepare('SELECT * FROM staff_campaign_backups WHERE user_id=?').get(deputy.user.id),old=JSON.parse(backup.save_json);
  old.state.walking.campaignId=crypto.randomUUID();h.sql.prepare('UPDATE staff_campaign_backups SET save_json=? WHERE user_id=?').run(JSON.stringify(old),deputy.user.id);
  updateSave(h,deputy,s=>{s.castles.kagoshima={owner:definition.clan===s.clan?'在地衆':definition.clan,troops:definition.initialTroops,wall:definition.wall,level:1};});
  const restored=await lease(h,deputy);assert.equal(restored.save.state.castles.kagoshima.owner,restored.save.state.clan);assert.equal(restored.save.state.castles.kagoshima.level,1);assert.equal(restored.save.state.home,'sento_gosho');
 });
 await scope('a dormant Kyoto membership cannot suppress the verified deputy role during current retirement',async h=>{
  const{admin,deputy}=await setup(h);await h.api('/admin/staff',post(admin,{targetPlayerId:deputy.user.id,action:'appoint',requestId:crypto.randomUUID()},409));
  // A historical overlap is harmless: Sento is the effective residence while
  // the server-ledger deputy entitlement continues independently.
  h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id,appointed_elapsed_ms) VALUES(?,?,?,?,0)').run(deputy.user.id,admin.user.id,h.now,crypto.randomUUID());
  const snapshot=await lease(h,deputy);assert(snapshot.user.isSento&&snapshot.user.isDeputy&&snapshot.user.canOperate);assert.equal(snapshot.user.isStaff,false);assert(snapshot.entitlements.shimazuU);
  await h.api('/admin/moderation/bans',{token:deputy.token});
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(deputy.user.id);
  await h.api('/admin/moderation/bans',{token:deputy.token,expected:403});
 });
 await scope('Kagoshima remains a reward-only battle target while Sento is the home',async h=>{
  const{deputy}=await setup(h),attacker=await fixture(h,'保持された鹿児島へ出陣する領主',{startCastle:'inuyama'});
  updateSave(h,attacker,s=>{s.troops=100000;s.resources.rice=900000;s.command=5;});
  const ready=await syncFieldWriter(h,attacker),before=save(h,deputy).state.castles.kagoshima;
  const departure=(await h.api('/field/attack',post(attacker,{targetPlayerId:deputy.user.id,targetCastleId:'kagoshima',troops:90000,tactic:'balanced',requestId:crypto.randomUUID(),deviceId:attacker.deviceId,expectedRevision:ready.revision}))).data;
  assert(departure.marching);await settleFieldMarch(h,attacker,departure);
  const after=save(h,deputy).state;
  assert.equal(after.home,'sento_gosho');assert.equal(after.castles.kagoshima.owner,after.clan);assert.equal(after.castles.kagoshima.level,before.level);
  assert.notEqual(save(h,attacker).state.castles.kagoshima.owner,save(h,attacker).state.clan);
 });
 await scope('a retained Kagoshima target advertised for scouting remains valid through dispatch and arrival',async h=>{
  const{admin,deputy}=await setup(h);await lease(h,admin);
  const input=extra=>{const r=row(h,admin),s=JSON.parse(r.save_json).state;return{requestId:crypto.randomUUID(),deviceId:admin.deviceId,expectedRevision:r.revision,campaignId:s.walking.campaignId,sequence:s.covert.sequence,...extra};};
  await h.api('/covert/hire',post(admin,input({sourceCastleId:'edo',count:5})));
  const current=await get(h,admin,'/covert?deviceId='+admin.deviceId);assert(current.covert.targets.some(t=>t.playerId===deputy.user.id&&t.castleId==='kagoshima'));
  const before=row(h,deputy).save_json,request=input({sourceCastleId:'edo',count:1,mode:'scout',target:{kind:'player',playerId:deputy.user.id,castleId:'kagoshima'}});
  let result=(await h.api('/covert/dispatch',post(admin,request))).data;
  for(let leg=0;leg<2&&result.march.status!=='resolved';leg++){
   h.now+=result.march.remainingMs;await get(h,admin,'/marches?deviceId='+admin.deviceId);await lease(h,admin);result=(await h.api('/covert/dispatch',post(admin,request))).data;
  }
  assert.equal(result.march.status,'resolved');assert.equal(result.result.report.target.castleId,'kagoshima');assert.equal(row(h,deputy).save_json,before);
 });
 await scope('dismissal revokes only Kagoshima ownership and leaves the current cloistered title and palace intact',async h=>{
  const{admin,deputy}=await setup(h);await deputyRole(h,admin,deputy,'dismiss');
  const snapshot=await lease(h,deputy),s=snapshot.save.state;assert.equal(snapshot.user.isDeputy,false);assert.equal(snapshot.user.isSento,true);assert.equal(s.home,'sento_gosho');assert.notEqual(s.castles.kagoshima.owner,s.clan);assert.equal(s.castles.sento_gosho.owner,s.clan);
  assert.equal((await get(h,deputy,'/court/retirement')).retirement.title,'法皇');
  const list=await get(h,null,'/field?view=owners&limit=100');assert(!list.targets.some(t=>t.playerId===deputy.user.id&&t.targetCastleId==='kagoshima'));assert(list.targets.some(t=>t.playerId===deputy.user.id&&t.targetCastleId==='sento_gosho'));
  const forged=structuredClone(snapshot.save);forged.state.castles.kagoshima.owner=s.clan;forged.state.isDeputy=true;
  const attempt=await h.api('/sync',{method:'PUT',token:deputy.token,body:{deviceId:deputy.deviceId,revision:snapshot.revision,save:forged},expected:null});
  assert([400,403,409].includes(attempt.response.status));const reloaded=await get(h,deputy,'/sync');assert.equal(reloaded.user.isDeputy,false);assert.notEqual(reloaded.save.state.castles.kagoshima.owner,reloaded.save.state.clan);
 });
 console.log(`PASS ${checks} dual-residence scenarios, ${calls} local API requests, max ${maxBindings} bindings`);
}finally{globalThis.fetch=network;}
