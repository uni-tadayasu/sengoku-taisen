import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,appoint,makeImperial,nominateSuccessor,certifySuccessor,acceptReaccession} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {readSecondaryReward} from './secondary-reward.js';

const ID='special_gotoba_joko',PAIR=ID+':U',clone=value=>JSON.parse(JSON.stringify(value));
const snapshot=async(h,p)=>(await h.api('/sync?deviceId='+p.deviceId,{token:p.token})).data;
const lease=async(h,p)=>(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
const upload=(h,p,snapshot,imported=snapshot.save,expected=200)=>h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snapshot.revision,save:imported},expected});
async function assignment(h,admin,p,action='appoint'){
 const current=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 return{targetPlayerId:p.user.id,action,requestId:crypto.randomUUID(),expectedRevision:current.revision};
}
const change=(h,admin,body,expected=200)=>h.api('/admin/secondary-operator',post(admin,body,expected));
function assertReward(snapshot){
 const s=snapshot.save.state;assert.equal(snapshot.secondaryReward?.earned,true);assert.equal(snapshot.secondaryReward.officerId,ID);
 assert.equal(s.officers.filter(id=>id===ID).length,1);assert.equal(s.officerVariants.filter(pair=>pair===PAIR).length,1);
 const game=GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isSecondaryOperator:snapshot.user.isSecondaryOperator,isAdmin:snapshot.user.isAdmin,isStaff:snapshot.user.isStaff,isSento:snapshot.user.isSento,isDeputy:snapshot.user.isDeputy,courtEstateProjection:snapshot.courtEstateProjection});
 const officer=game.officer(ID);assert.equal(officer.name,'後鳥羽上皇');assert.equal(officer.rank,'U');assert.equal(officer.secondaryReward,true);
 assert.deepEqual(['lead','valor','intellect','politics'].map(key=>officer[key]),[100,100,100,100]);return game;
}
let checks=0,calls=0;
async function scenario(name,run){const h=harness();try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Secondary reward tests cannot contact live services');};
try{
 await scenario('ordinary accounts, the operator and local role flags cannot manufacture Gotoba or another rank',async h=>{
  const admin=await fixture(h,'上皇褒賞の運営',{admin:true}),p=await fixture(h,'上皇褒賞の未取得者');
  for(const who of [admin,p]){
   const current=await snapshot(h,who);assert.equal(current.secondaryReward.earned,false);assert.equal((await readSecondaryReward(h.db,who.user.id)).earned,false);
   const forged=clone(current.save);forged.state.officers.push(ID);forged.state.officerVariants.push(PAIR);forged.state.officerHealth.values[ID]=100;forged.state.isSecondaryOperator=true;forged.secondaryReward={earned:true};
   const denied=await upload(h,who,current,forged,409);assert.equal(denied.data.error.code,'SECONDARY_REWARD_REQUIRED');
   forged.state.officerVariants[forged.state.officerVariants.length-1]=ID+':SSS';await upload(h,who,current,forged,400);
   assert(!save(h,who).state.officers.includes(ID));
  }
  await h.api('/court/nobles/exchange',post(p,{deviceId:p.deviceId,expectedRevision:row(h,p).revision,requestId:crypto.randomUUID(),officerId:ID},400));
 });
 await scenario('appointment atomically grants one U, preserves assets and retries never duplicate or heal it',async h=>{
  const admin=await fixture(h,'上皇褒賞授与の運営',{admin:true}),p=await fixture(h,'上皇褒賞授与の領主',{startCastle:'inuyama'}),before=clone(save(h,p).state),body=await assignment(h,admin,p);
  const accepted=await change(h,admin,body);assert.equal(accepted.data.secondaryOperator.id,p.user.id);assert(save(h,p).state.officers.includes(ID),'the same appointment transaction persists the officer');
  const current=await lease(h,p),game=assertReward(current);for(const key of ['resources','magatama','army','gachaHistory','stats'])assert.deepEqual(current.save.state[key],before[key],key);
  assert.equal(game.assignArmy([ID]).ok,true);game.state.officerHealth.values[ID]=63;
  const written=(await upload(h,p,current,JSON.parse(game.exportSave()))).data;assertReward(written);assert.equal(written.save.state.officerHealth.values[ID],63);
  const persisted=clone(row(h,p));assert.equal((await change(h,admin,body)).data.idempotent,true);assert.deepEqual(clone(row(h,p)),persisted);
  const again=await snapshot(h,p);assertReward(again);assert.equal(again.save.state.officerHealth.values[ID],63);assert.equal(h.sql.prepare("SELECT COUNT(*) AS n FROM secondary_role_requests WHERE target_id=? AND action='appoint'").get(p.user.id).n,1);
  const publicProfile=(await h.api('/players/'+p.user.id+'/profile')).data;assert.equal(publicProfile.player.commander.officerId,ID);assert.equal(publicProfile.player.commander.rank,'U');
 });
 await scenario('the existing holder receives the reward without reappointment; old imports restore it and false gacha receipts fail',async h=>{
  const admin=await fixture(h,'既存在任者の運営',{admin:true}),p=await fixture(h,'既存在任者',{startCastle:'inuyama'});await change(h,admin,await assignment(h,admin,p));
  const old=save(h,p);old.state.officers=old.state.officers.filter(id=>id!==ID);old.state.officerVariants=old.state.officerVariants.filter(pair=>pair!==PAIR);delete old.state.officerHealth.values[ID];
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(JSON.stringify(old),p.user.id);
  const persisted=clone(row(h,p)),current=await snapshot(h,p);assertReward(current);assert.deepEqual(clone(row(h,p)),persisted,'read-only recovery does not advance or overwrite the personal save');
  const writable=await lease(h,p),restored=(await upload(h,p,writable,old)).data;assertReward(restored);assert(save(h,p).state.officers.includes(ID));
  const forged=clone(restored.save);forged.state.stats.gachaDraws++;forged.state.gachaHistory.push({officerId:ID,rank:'U',isNew:true,isNewOfficer:true,upgraded:false,duplicateRefund:0,turn:forged.state.turn});
  const denied=await upload(h,p,restored,forged,409);assert.equal(denied.data.error.code,'SECONDARY_REWARD_REQUIRED');
 });
 await scenario('dismissal, a new holder, old-campaign imports and ledger redaction preserve the earned character',async h=>{
  const admin=await fixture(h,'保持検証の運営',{admin:true}),a=await fixture(h,'保持する前上皇',{startCastle:'inuyama'}),b=await fixture(h,'次の上皇',{startCastle:'himeji'});
  await change(h,admin,await assignment(h,admin,a));await change(h,admin,await assignment(h,admin,a,'dismiss'));
  assertReward(await snapshot(h,a));assert.equal((await snapshot(h,a)).user.isSecondaryOperator,false);await change(h,admin,await assignment(h,admin,b));assertReward(await snapshot(h,b));assertReward(await snapshot(h,a));
  // Cleanup of the appointing actor's historical requests must not revoke a
  // different person's already-earned reward. Their retained role backup is
  // independently committed proof of that same successful appointment.
  h.sql.prepare('DELETE FROM secondary_role_requests WHERE target_id=?').run(a.user.id);assert.equal((await readSecondaryReward(h.db,a.user.id)).earned,true);
  const current=await lease(h,a);h.sql.prepare('INSERT OR IGNORE INTO reward_accounts(user_id,started_at) VALUES(?,?)').run(a.user.id,h.now);
  const fresh=new GameEngine({officers:GAME_OFFICERS,clan:current.save.state.clan,startCastle:current.save.state.home,seed:19});fresh.applyWorldClock(current.clock);
  const created=(await upload(h,a,current,JSON.parse(fresh.exportSave()))).data;assertReward(created);assert.notEqual(created.save.state.walking.campaignId,current.save.state.walking.campaignId);assert(save(h,a).state.officers.includes(ID));
 });
 await scenario('a rolled-back appointment grants nothing and a lost response recovers exactly one award',async h=>{
  const admin=await fixture(h,'原子処理の運営',{admin:true}),p=await fixture(h,'原子処理の任命候補'),body=await assignment(h,admin,p),before=clone(row(h,p));
  h.beforeBatch=items=>{if(!items.some(item=>item.sql.includes('INSERT INTO secondary_role_requests')))return;h.beforeBatch=null;items.push(h.db.prepare('UPDATE absent_secondary_reward_fixture SET value=1'));};
  await change(h,admin,body,500);assert.deepEqual(clone(row(h,p)),before);assert.equal((await readSecondaryReward(h.db,p.user.id)).earned,false);assert(!(await snapshot(h,p)).save.state.officers.includes(ID));
  h.afterBatch=items=>{if(!items.some(item=>item.sql.includes('INSERT INTO secondary_role_requests')))return;h.afterBatch=null;throw Error('lost appointment response');};
  await change(h,admin,body,500);assert.equal((await change(h,admin,body)).data.idempotent,true);assertReward(await snapshot(h,p));
 });
 await scenario('a former cloistered Emperor keeps both independently earned U rewards',async h=>{
  const admin=await fixture(h,'両褒賞の認証者',{admin:true}),a=await fixture(h,'両褒賞の前天皇',{staff:true}),b=await fixture(h,'両褒賞の後継者',{staff:true});
  makeImperial(h,a);makeImperial(h,b);await appoint(h,a);const nomination=await nominateSuccessor(h,a,b);await certifySuccessor(h,admin,nomination.nomination);
  let retirement=(await h.api('/court/retirement',{token:a.token})).data.retirement;
  await h.api('/court/retirement/ordain',post(a,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));
  await h.api('/admin/staff',post(admin,{action:'appoint',targetPlayerId:a.user.id,requestId:crypto.randomUUID()}));await acceptReaccession(h,a,await appoint(h,a));await appoint(h,null);await h.api('/admin/staff',post(admin,{action:'dismiss',targetPlayerId:a.user.id,requestId:crypto.randomUUID()}));
  await change(h,admin,await assignment(h,admin,a));const current=await snapshot(h,a);assertReward(current);assert.equal(current.cloisteredReward.earned,true);assert.equal(current.save.state.officers.filter(id=>id==='special_goshirakawa_hoo').length,1);assert.equal(current.save.state.officerVariants.filter(pair=>pair==='special_goshirakawa_hoo:U').length,1);
 });
}finally{globalThis.fetch=network;}
console.log(JSON.stringify({ok:true,checks,calls,productionRequests:0}));
