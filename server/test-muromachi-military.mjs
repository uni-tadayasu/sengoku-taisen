import assert from 'node:assert/strict';
import {harness,settleFieldMarch} from './test-support.mjs';
import {fixture,post,row} from './test-court-support.mjs';
import {getAllianceDefense,prepareRallyAttack} from './alliance.js';

const PATH='/muromachi/military',read=async(h,p,suffix='')=>(await h.api(PATH+suffix,{token:p.token})).data.military;
const role=(h,p)=>h.sql.prepare('SELECT * FROM muromachi_military_officers WHERE user_id=?').get(p.user.id);
const receiptCount=h=>h.sql.prepare('SELECT COUNT(*) n FROM muromachi_military_requests').get().n;
async function setup(h){
 const admin=await fixture(h,'武官試験の運営',{admin:true}),emperor=await fixture(h,'武官試験の上皇',{startCastle:'himeji'});
 const current=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{action:'appoint',targetPlayerId:emperor.user.id,expectedRevision:current.revision,requestId:crypto.randomUUID()}));
 return{admin,emperor};
}
async function input(h,emperor,target,action='appoint'){
 const list=await read(h,emperor,'?q='+encodeURIComponent(target.user.id));
 const found=list.targets.find(t=>t.id===target.user.id);
 return{action,targetPlayerId:target.user.id,termId:list.termId,expectedRevision:found?.revision??0,requestId:crypto.randomUUID(),confirmed:true};
}
async function appoint(h,emperor,target,action='appoint'){
 const body=await input(h,emperor,target,action);return{body,...await h.api(PATH,post(emperor,body))};
}
let cases=0,calls=0,maxBindings=0;const statements=new Map();
async function scope(name,run){const h=harness();try{await run(h);cases++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Military role tests must not contact production');};
try{
 await scope('health readiness requires the military office and receipt schema',async h=>{
  assert.equal((await h.api('/health')).data.features.muromachiMilitary,true);h.sql.exec('ALTER TABLE muromachi_military_officers RENAME TO missing_military_officers');await h.api('/health',{expected:503});
 });
 await scope('only the current Muromachi emperor may appoint; all other player types and multiple seats are supported',async h=>{
  const {admin,emperor}=await setup(h),ordinary=await fixture(h,'武官試験の一般領主',{startCastle:'inuyama'}),staff=await fixture(h,'武官試験の公家',{staff:true}),fresh=await h.session('未出陣の武官候補');
  await h.api(PATH,{expected:401});assert.equal((await read(h,ordinary)).available,false);assert.equal((await read(h,admin)).available,false);
  const denied=await input(h,emperor,ordinary);await h.api(PATH,post(admin,denied,403));await h.api(PATH,post(ordinary,denied,403));
  await h.api(PATH,post(emperor,{...denied,targetPlayerId:emperor.user.id},400));
  const before=[admin,ordinary,staff].map(p=>row(h,p).save_json),roles=h.sql.prepare('SELECT * FROM staff_members ORDER BY user_id').all();
  for(const p of [admin,ordinary,staff,fresh]){
   const result=await appoint(h,emperor,p);assert.equal(result.data.receipt.target.id,p.user.id);assert.equal(result.data.receipt.revision,1);assert.equal(result.data.receipt.strengthMultiplier,1.5);
   const me=(await h.api('/me',{token:p.token})).data.user;assert.equal(me.isMilitaryOfficer,true);assert.equal(me.militaryTitle,'武官');assert.equal(me.militaryStrengthMultiplier,1.5);assert.equal(me.militaryRevision,1);
  }
  assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM muromachi_military_officers WHERE active=1').get().n,4);
  assert.deepEqual([admin,ordinary,staff].map(p=>row(h,p).save_json),before,'Appointment must not overwrite any campaign save');
  assert.deepEqual(h.sql.prepare('SELECT * FROM staff_members ORDER BY user_id').all(),roles,'Military office is additional to the court office');
  assert.equal(row(h,fresh),undefined,'A player without a campaign can hold this office');
  const found=(await read(h,emperor)).targets;assert(!found.some(p=>p.id===emperor.user.id));assert(found.find(p=>p.id===fresh.user.id).isMilitaryOfficer);
 });
 await scope('revision fences, replay, dismissal, role persistence and no forged privilege',async h=>{
  const {admin,emperor}=await setup(h),target=await fixture(h,'武官任免の対象',{startCastle:'inuyama'}),accepted=await appoint(h,emperor,target);
  const replay=(await h.api(PATH,post(emperor,accepted.body))).data;assert.equal(replay.idempotent,true);assert.deepEqual(replay.receipt,accepted.data.receipt);assert.equal(role(h,target).revision,1);
  await h.api(PATH,post(emperor,{...accepted.body,action:'dismiss'},409));await h.api(PATH,post(emperor,{...accepted.body,requestId:crypto.randomUUID()},409));
  for(const change of [{confirmed:false},{strengthMultiplier:50},{isMilitaryOfficer:true},{expectedRevision:-1},{targetPlayerId:'missing-player'}])await h.api(PATH,post(emperor,{...await input(h,emperor,target),...change},change.targetPlayerId?404:400));
  const removed=await appoint(h,emperor,target,'dismiss');assert.equal(removed.data.receipt.revision,2);assert.equal(role(h,target).active,0);
  const me=(await h.api('/me',{token:target.token})).data.user;assert.equal(me.isMilitaryOfficer,false);assert.equal(me.militaryTitle,null);assert.equal(me.militaryStrengthMultiplier,1);assert.equal(me.militaryRevision,2);
  const dismissed=(await read(h,emperor)).targets.find(p=>p.id===target.user.id);assert.equal(dismissed.appointedAt,null);assert.equal(dismissed.revision,2);
  await appoint(h,emperor,target);const militaryBefore={...role(h,target)},state=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
  await h.api('/admin/secondary-operator',post(admin,{action:'dismiss',targetPlayerId:emperor.user.id,expectedRevision:state.revision,requestId:crypto.randomUUID()}));
  assert.deepEqual({...role(h,target)},militaryBefore,'An office survives until explicitly dismissed');assert.equal((await read(h,emperor)).available,false);
  const oldReceipt=(await h.api(PATH,post(emperor,accepted.body))).data;assert.equal(oldReceipt.idempotent,true);assert.equal(oldReceipt.military.available,false,'A committed receipt remains recoverable after authority ends');
  await h.api(PATH,post(emperor,await input(h,emperor,target,'dismiss'),400));
 });
 await scope('directory pagination covers offline users without saves and safely searches literal names',async h=>{
  const {emperor}=await setup(h),created=[];
  for(let n=0;n<55;n++){h.resetRates();created.push(await h.session('武官候補'+String(n).padStart(2,'0')+(n===0?'%_':'')));}
  const seen=new Set();let cursor=null;
  do{const list=await read(h,emperor,'?q='+encodeURIComponent('武官候補')+(cursor?'&cursor='+cursor:''));for(const p of list.targets){assert(!seen.has(p.id));seen.add(p.id);}cursor=list.nextCursor;assert.equal(list.hasMore,!!cursor);}while(cursor);
  assert.equal(seen.size,55);for(const p of created)assert(seen.has(p.user.id));
  const literal=await read(h,emperor,'?q='+encodeURIComponent('%_'));assert.equal(literal.targets.length,1);assert.equal(literal.targets[0].id,created[0].user.id);
  for(const suffix of ['?q=x&q=y','?cursor=x&cursor=y','?ownerId=fake'])await h.api(PATH+suffix,{token:emperor.token,expected:400});
 });
 for(const conflict of ['target-revision','sovereign-term','target-ban','batch-failure'])await scope('atomic appointment rejects '+conflict,async h=>{
  const {admin,emperor}=await setup(h),target=await fixture(h,'競合する武官',{startCastle:'inuyama'}),body=await input(h,emperor,target);
  h.beforeBatch=items=>{
   if(!items.some(item=>item.sql.startsWith('INSERT INTO muromachi_military_requests')))return;h.beforeBatch=null;
   for(const item of items){maxBindings=Math.max(maxBindings,item.params.length);assert(item.params.length<=100);statements.set(item.sql,item.params);}
   if(conflict==='target-revision')h.sql.prepare('INSERT INTO muromachi_military_officers(user_id,active,revision,appointed_by,appointed_term,appointed_at,updated_at) VALUES(?,0,1,?,?,NULL,?)').run(target.user.id,emperor.user.id,body.termId,h.now);
   if(conflict==='sovereign-term')h.sql.prepare('UPDATE secondary_operator_state SET term_id=? WHERE id=1').run(crypto.randomUUID());
   if(conflict==='target-ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(target.user.id,'試験',admin.user.id,h.now,h.now);
   if(conflict==='batch-failure')items.push(h.db.prepare('UPDATE military_missing_test_table SET n=1'));
  };
  await h.api(PATH,post(emperor,body,conflict==='batch-failure'?500:409));assert.equal(receiptCount(h),0);assert(!role(h,target)?.active);
 });
 await scope('lost response retries do not repeat an appointment',async h=>{
  const {emperor}=await setup(h),target=await fixture(h,'通信を失った武官',{startCastle:'inuyama'}),body=await input(h,emperor,target);
  h.afterBatch=items=>{if(items.some(item=>item.sql.startsWith('INSERT INTO muromachi_military_requests'))){h.afterBatch=null;throw Error('Test lost response after commit');}};
  await h.api(PATH,post(emperor,body,500));assert.equal(role(h,target).revision,1);
  const retry=(await h.api(PATH,post(emperor,body))).data;assert.equal(retry.idempotent,true);assert.equal(role(h,target).revision,1);assert.equal(receiptCount(h),1);
 });
 await scope('a sovereign change after commit cannot turn an accepted appointment into a definitive failure',async h=>{
  const {emperor}=await setup(h),target=await fixture(h,'応答直前の武官',{startCastle:'inuyama'}),body=await input(h,emperor,target);
  h.afterBatch=items=>{if(items.some(item=>item.sql.startsWith('INSERT INTO muromachi_military_requests'))){h.afterBatch=null;h.sql.prepare('UPDATE secondary_operator_state SET term_id=? WHERE id=1').run(crypto.randomUUID());}};
  const result=(await h.api(PATH,post(emperor,body))).data;assert.equal(result.receipt.id,body.requestId);assert.equal(role(h,target).active,1);
  const retry=(await h.api(PATH,post(emperor,body))).data;assert.equal(retry.idempotent,true);assert.deepEqual(retry.receipt,result.receipt);
 });
 await scope('public defense is multiplied once and returns immediately after dismissal',async h=>{
  const {emperor}=await setup(h),target=await fixture(h,'防衛する武官',{startCastle:'inuyama'});
  const base=async()=>(await h.api('/field?limit=100')).data.players.find(p=>p.playerId===target.user.id);
  const before=await base(),original=row(h,target).save_json;await appoint(h,emperor,target);const appointed=await base();
  assert(Math.abs(appointed.defensePower-before.defensePower*1.5)<=1);assert.equal(appointed.defenseTroops,before.defenseTroops);assert.equal(appointed.militaryTitle,'武官');assert.equal(appointed.militaryRevision,1);
  const profile=(await h.api('/players/'+target.user.id+'/profile')).data;assert(JSON.stringify(profile).includes('"militaryTitle":"武官"'));
  await appoint(h,emperor,target,'dismiss');const after=await base();assert.equal(after.defensePower,before.defensePower);assert.equal(after.militaryRevision,2);assert.equal(row(h,target).save_json,original);
 });
 await scope('allied troops retain their own military multiplier and role races invalidate the snapshot',async h=>{
  const {emperor}=await setup(h),leader=await fixture(h,'武官援軍の盟主',{startCastle:'kiyosu'}),ally=await fixture(h,'武官の援軍',{startCastle:'inuyama'}),enemy=await fixture(h,'武官集結の目標',{startCastle:'okazaki'});
  const guild=(await h.api('/guild',post(leader,{name:'武官の連合'}))).data.guild.id;
  await h.api('/guild/join',post(ally,{guildId:guild}));
  const command=async(p,path,more)=>(await h.api('/alliance/'+path,post(p,{requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,...more}))).data;
  await command(ally,'reinforcements/send',{targetPlayerId:leader.user.id,castleId:'kiyosu',troops:500,hours:1});
  h.sql.exec("UPDATE alliance_units SET travel_phase='stationed' WHERE kind='aid'");
  const defense=()=>getAllianceDefense(h.db,{id:leader.user.id,guild_id:guild},'kiyosu',h.now);
  const view=async()=>(await h.api('/field?limit=100')).data.players.find(p=>p.playerId===leader.user.id);
  const baseline=await view();assert.equal((await defense()).militaryStrengthTroops,500);
  await appoint(h,emperor,ally);const militaryAid=await defense(),boosted=await view();assert.equal(militaryAid.troops,500);assert.equal(militaryAid.militaryStrengthTroops,750);assert(boosted.defensePower>baseline.defensePower);assert.equal(boosted.defenseTroops,baseline.defenseTroops);
  await appoint(h,emperor,ally,'dismiss');assert.equal(h.sql.prepare('SELECT 1 allowed WHERE '+militaryAid.guard.sql).get(...militaryAid.guard.args),undefined);assert.equal((await view()).defensePower,baseline.defensePower);
  const operation=(await command(leader,'operations/create',{kind:'attack',title:'武官の共同出陣',note:'',targetPlayerId:enemy.user.id,castleId:'okazaki',tactic:'balanced',startsAt:h.now,expiresAt:h.now+3600000})).result.operationId;
  await command(leader,'rally/join',{operationId:operation,troops:1200});await command(ally,'rally/join',{operationId:operation,troops:1800});
  h.sql.exec("UPDATE alliance_units SET travel_phase='stationed' WHERE kind='rally'");
  const helpers={idField:value=>value,fail:(status,code,message)=>{throw Object.assign(Error(message),{status,code});}};
  const rally=()=>prepareRallyAttack(h.db,{id:leader.user.id,guild_id:guild},operation,h.now,helpers);
  await appoint(h,emperor,ally);const joined=await rally();assert.equal(joined.troops,3000);assert.equal(joined.militaryStrengthMultiplier,1.3,'Only the military contributor has 1.5 strength');
  await appoint(h,emperor,ally,'dismiss');assert.equal(h.sql.prepare('SELECT 1 allowed WHERE '+joined.guard.sql).get(...joined.guard.args),undefined);assert.equal((await rally()).militaryStrengthMultiplier,1);
  await appoint(h,emperor,leader);assert.equal((await rally()).militaryStrengthMultiplier,1.2,'Leader appointment must not boost another player’s ordinary troops');
 });
 const powers={},defenses={};
 for(const scenario of ['ordinary','appointed','dismissed-in-flight','appointed-in-flight','defender-appointed','defender-dismissed-in-flight'])await scope('field attack uses current authority at arrival: '+scenario,async h=>{
  const {emperor}=await setup(h),attacker=await fixture(h,'進軍武官',{startCastle:'kiyosu'}),defender=await fixture(h,'進軍目標',{startCastle:'inuyama'});
  if(['appointed','dismissed-in-flight'].includes(scenario))await appoint(h,emperor,attacker);
  if(scenario.startsWith('defender-'))await appoint(h,emperor,defender);
  const departure=(await h.api('/field/attack',post(attacker,{requestId:crypto.randomUUID(),targetPlayerId:defender.user.id,targetCastleId:'inuyama',deviceId:attacker.deviceId,expectedRevision:row(h,attacker).revision,troops:3000,tactic:'balanced'}))).data;
  if(scenario==='dismissed-in-flight')await appoint(h,emperor,attacker,'dismiss');
  if(scenario==='appointed-in-flight')await appoint(h,emperor,attacker);
  if(scenario==='defender-dismissed-in-flight')await appoint(h,emperor,defender,'dismiss');
  const battle=await settleFieldMarch(h,attacker,departure);powers[scenario]=battle.attackPower;defenses[scenario]=battle.defensePower;
  assert(battle.attackPower>0);assert.equal(battle.troops,3000);
 });
 assert.equal(defenses['defender-dismissed-in-flight'],defenses.ordinary);assert(Math.abs(defenses['defender-appointed']-defenses.ordinary*1.5)<=1);
 assert.equal(powers['dismissed-in-flight'],powers.ordinary);assert.equal(powers['appointed-in-flight'],powers.appointed);assert(Math.abs(powers.appointed-powers.ordinary*1.5)<=1);
 console.log('PASS military server: '+cases+' scenarios, '+calls+' API calls, appointment max bindings '+maxBindings);
}finally{globalThis.fetch=network;}
