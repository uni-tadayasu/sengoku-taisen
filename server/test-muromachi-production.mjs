import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

// Exercise the live save/lease/院政 routes. No supplied amount, resource counter
// or client title is allowed to authorize a grant to another account.
const CAP=100000000,KEYS=['gold','rice','wood','stone','magatama'];
const zero=()=>Object.fromEntries(KEYS.map(key=>[key,0]));
const stocks=state=>({...state.resources,magatama:state.magatama});
const assets=(h,p)=>stocks(save(h,p).state);
const setAssets=(h,p,values)=>updateSave(h,p,state=>{for(const [key,value]of Object.entries(values)){if(key==='magatama')state.magatama=value;else state.resources[key]=value;}});
const snapshot=async(h,p,deviceId=p.deviceId)=>(await h.api('/sync?deviceId='+encodeURIComponent(deviceId),{token:p.token})).data;
const sharing=async(h,p)=>(await h.api('/muromachi',{token:p.token})).data.muromachi.productionSharing;
const readRow=(h,p)=>({...row(h,p)});
const gained=(before,after)=>Object.fromEntries(KEYS.map(key=>[key,after[key]-before[key]]));
const expectedGold=amount=>({...zero(),gold:amount});
const engine=snap=>GameEngine.fromSave(snap.save,GAME_OFFICERS,{
 isSecondaryOperator:!!snap.user.isSecondaryOperator,isSento:!!snap.user.isSento,
 isAdmin:!!snap.user.isAdmin,isStaff:!!snap.user.isStaff,isDeputy:!!snap.user.isDeputy,
 isCourtProtected:!!snap.entitlements?.courtProtected,staffBase:snap.staffBase,
 maintenanceAuthority:snap.maintenanceAuthority,courtEstateProjection:snap.courtEstateProjection
});
async function receive(h,p){
 const snap=await snapshot(h,p);
 // An active writer first saves its pending work. The receipt is part of that
 // accepted upload; GET alone must never invalidate its dirty local snapshot.
 if(!snap.writable)return snap;
 return(await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId:p.deviceId,revision:snap.revision,save:snap.save,productionCreditVersion:1}})).data;
}
async function appoint(h,admin,lord,action='appoint'){
 const registry=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 return h.api('/admin/secondary-operator',post(admin,{targetPlayerId:lord.user.id,action,requestId:crypto.randomUUID(),expectedRevision:registry.revision}));
}
async function setup(h){
 const admin=await fixture(h,'生産還元の運営',{admin:true}),lord=await fixture(h,'生産還元の上皇'),a=await fixture(h,'還元を受ける東の領主'),b=await fixture(h,'還元を受ける西の領主');
 await appoint(h,admin,lord);await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}));
 setAssets(h,lord,{gold:CAP});
 return{admin,lord,a,b};
}
async function advanceSource(h,p,ms,{expected=200,mutate=null,maxSeconds=7200}={}){
 h.now+=ms;
 const snap=(await h.api('/sync/lease',post(p,{deviceId:p.deviceId}))).data;
 const game=engine(snap),income=game.income(),result=game.applyWorldClock(snap.clock,{maxSeconds});
 assert(result.ok&&!result.pending,'Fixture advances to the authoritative clock');
 if(mutate)mutate(game);
 const body={deviceId:p.deviceId,revision:snap.revision,save:JSON.parse(game.exportSave()),productionCreditVersion:1};
 const response=await h.api('/sync',{method:'PUT',token:p.token,body,expected});
 return{...response,body,income};
}
let checks=0,calls=0,maxBindings=0;
async function scope(name,fn){
 if(process.env.SENGOKU_PRODUCTION_TEST_FILTER&&!name.includes(process.env.SENGOKU_PRODUCTION_TEST_FILTER))return;
 const h=harness(),statement=h.db.statement.bind(h.db);
 h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 binding limit: '+params.length);return statement(sql,params);};
 try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Production distribution tests must not contact remote services');};
try{
 await scope('capped production grants the same amount to every other player without changing their saves during fanout',async h=>{
  const {admin,lord,a,b}=await setup(h),before=[a,b,admin].map(p=>assets(h,p)),untouched=[a,b,admin].map(p=>readRow(h,p));
  const first=await advanceSource(h,lord,30000),monthly=first.income.operatingNet.gold;
  assert(monthly>0);assert.equal(assets(h,lord).gold,CAP);
  assert.deepEqual([a,b,admin].map(p=>readRow(h,p)),untouched,'Fanout must not invalidate active recipients\' save revisions');
  for(const [i,p]of [a,b,admin].entries())assert.deepEqual(gained(before[i],stocks((await receive(h,p)).save.state)),expectedGold(Math.floor(monthly/2)));
  await advanceSource(h,lord,30000);
  for(const [i,p]of [a,b,admin].entries())assert.deepEqual(gained(before[i],stocks((await receive(h,p)).save.state)),expectedGold(monthly),'Fractional carry survives separate save intervals');
  const view=await sharing(h,lord);assert(view&&view.version===1);assert.equal(view.automatic,true);assert.equal(view.cap,CAP);assert.deepEqual(view.activeResources,['gold']);assert.equal(view.targetCount,3);
  assert.equal(view.resources.gold,CAP);assert.equal(view.lastDistribution.recipientCount,3);assert(view.lastDistribution.perRecipient.gold>0);
  assert(!JSON.stringify(view).includes(a.user.id),'Public aggregate contains no recipient identities');
 });
 await scope('only overflow after filling the source cap is shared; spending below it pauses grants',async h=>{
  const {lord,a}=await setup(h);setAssets(h,lord,{gold:CAP-100});const before=assets(h,a);
  const first=await advanceSource(h,lord,30000),amount=Math.floor(first.income.operatingNet.gold/2)-100;
  assert(amount>0);assert.deepEqual(gained(before,stocks((await receive(h,a)).save.state)),expectedGold(amount));
  setAssets(h,lord,{gold:CAP-10000});const stable=assets(h,a);await advanceSource(h,lord,1000);await receive(h,a);assert.deepEqual(assets(h,a),stable);
  assert(!(await sharing(h,lord)).activeResources.includes('gold'));
 });
 await scope('recipient cap is retained and overflow is not banked for later spending',async h=>{
  const {lord,a,b}=await setup(h);setAssets(h,a,{gold:CAP-7});setAssets(h,b,{gold:CAP});
  await advanceSource(h,lord,10000);await receive(h,a);await receive(h,b);assert.equal(assets(h,a).gold,CAP);assert.equal(assets(h,b).gold,CAP);
  setAssets(h,a,{gold:CAP-1000});setAssets(h,b,{gold:CAP-1000});await receive(h,a);await receive(h,b);assert.equal(assets(h,a).gold,CAP-1000);assert.equal(assets(h,b).gold,CAP-1000);
 });
 await scope('offline recipient receives through ordinary sync while another active writer is not interrupted by a reading device',async h=>{
  const {lord,a,b}=await setup(h),beforeA=assets(h,a),beforeB=assets(h,b);
  h.sql.prepare('UPDATE player_saves SET lease_expires_at=0 WHERE user_id=?').run(a.user.id);h.sql.prepare('UPDATE users SET last_seen=0 WHERE id=?').run(a.user.id);
  await h.api('/sync/lease',post(b,{deviceId:b.deviceId}));const beforeRowB=readRow(h,b);
  const made=await advanceSource(h,lord,10000),amount=Math.floor(made.income.operatingNet.gold/6);assert(amount>0);
  await snapshot(h,b,'another-reading-device');assert.deepEqual(readRow(h,b),beforeRowB,'Reader does not write over another device\'s active lease');
  assert.deepEqual(gained(beforeA,stocks((await snapshot(h,a)).save.state)),expectedGold(amount));
  assert.deepEqual(gained(beforeB,stocks((await receive(h,b)).save.state)),expectedGold(amount));
 });
 await scope('concurrent recipient sync and source retry cannot grant the same interval twice',async h=>{
  const {lord,a}=await setup(h),before=assets(h,a),produced=await advanceSource(h,lord,10000),amount=Math.floor(produced.income.operatingNet.gold/6);
  const latest=await snapshot(h,a),body={deviceId:a.deviceId,revision:latest.revision,save:latest.save,productionCreditVersion:1};
  const results=await Promise.all([h.api('/sync',{method:'PUT',token:a.token,body,expected:null}),h.api('/sync',{method:'PUT',token:a.token,body,expected:null})]);
  assert(results.some(r=>r.response.status===200));assert(results.every(r=>[200,409].includes(r.response.status)));await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(amount));
  await h.api('/sync',{method:'PUT',token:lord.token,body:produced.body,expected:409});await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(amount));
 });
 await scope('source response loss after committed progress leaves a retryable single distribution',async h=>{
  const {lord,a}=await setup(h),before=assets(h,a);let intercepted=false;
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.includes('UPDATE player_saves SET save_json=')&&s.sql.includes('cycle_commit=?')))return;h.afterBatch=null;intercepted=true;throw Error('fixture source sync response lost after commit');};
  const produced=await advanceSource(h,lord,10000,{expected:500});assert(intercepted);
  await receive(h,a);const amount=Math.floor(produced.income.operatingNet.gold/6);assert.deepEqual(gained(before,assets(h,a)),expectedGold(amount));
  await h.api('/sync',{method:'PUT',token:lord.token,body:produced.body,expected:409});await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(amount));
 });
 await scope('ordinary same-time gifts, forged client counters and non-sovereign capped production cannot authorize sharing',async h=>{
  const {admin,lord,a,b}=await setup(h),before=assets(h,a);
  updateSave(h,lord,state=>{state.resources.rice=CAP;});await receive(h,a);assert.deepEqual(assets(h,a),before,'A balance-only write is not production');
  await advanceSource(h,lord,0,{mutate:game=>{game.state.productionOverflow={gold:99999999};game.state.muromachiProductionSharing={total:99999999};}});await receive(h,a);assert.deepEqual(assets(h,a),before,'Unknown client counters never become grants');
  await appoint(h,admin,lord,'dismiss');const afterDismissal=assets(h,a);setAssets(h,b,{gold:CAP});await advanceSource(h,b,10000);await receive(h,a);assert.deepEqual(assets(h,a),afterDismissal,'Non-sovereign production does not share');
 });
 await scope('monthly magatama production is independently shared only when its own stock is capped',async h=>{
  const {lord,a}=await setup(h);setAssets(h,lord,{gold:1000,magatama:CAP});const before=assets(h,a);
  await advanceSource(h,lord,60000);await receive(h,a);const delta=gained(before,assets(h,a));assert(delta.magatama>0);for(const key of ['gold','rice','wood','stone'])assert.equal(delta[key],0,key+' not capped');
  const view=await sharing(h,lord);assert(view.activeResources.includes('magatama'));assert.equal(delta.magatama,view.monthlyProduction.magatama);
 });
 await scope('ordinary save settles capped production before ninja transfer and receipt retry cannot share or seize twice',async h=>{
  const {lord,a,b}=await setup(h),initial=(await h.api('/muromachi',{token:lord.token})).data.muromachi,before=assets(h,a);
  const produced=await advanceSource(h,lord,10000),expected=expectedGold(Math.floor(produced.income.operatingNet.gold/6));
  await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expected,'The normal pre-command save establishes the production grant');
  const beforeTransfer=[assets(h,lord),assets(h,b)],targetClock=save(h,b).state.worldClock;
  const command={action:'ninja',termId:initial.termId,requestId:crypto.randomUUID(),confirmed:true,targetPlayerId:b.user.id,amounts:{gold:0,rice:1,wood:0,stone:0},deviceId:lord.deviceId,expectedRevision:row(h,lord).revision};
  const accepted=(await h.api('/muromachi/action',post(lord,command))).data;assert.equal(accepted.idempotent,false);
  assert.deepEqual(gained(beforeTransfer[0],assets(h,lord)),{...zero(),rice:1});assert.deepEqual(gained(beforeTransfer[1],assets(h,b)),{...zero(),rice:-1});assert.deepEqual(save(h,b).state.worldClock,targetClock);
  await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expected,'The ninja transfer does not produce another grant');
  const savedAfter=[readRow(h,lord),readRow(h,b)],replay=(await h.api('/muromachi/action',post(lord,command))).data;
  assert.equal(replay.idempotent,true);assert.deepEqual(replay.receipt,accepted.receipt);assert.deepEqual([readRow(h,lord),readRow(h,b)],savedAfter);
  await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expected,'The same receipt never repeats the production credit');
 });
 await scope('all four produced resources are identical per recipient and banned, expelled and unstarted accounts are excluded',async h=>{
  const {admin,lord,a,b}=await setup(h),c=await fixture(h,'第三の受取領主'),d=await fixture(h,'第四の受取領主'),unstarted=await h.session('未開始の領主');
  h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(a.user.id,'fixture',admin.user.id,h.now,h.now);
  h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'kiyosu',0,'lord',?,'fixture',?,?)").run(b.user.id,row(h,b).save_json,admin.user.id,h.now);
  setAssets(h,lord,{gold:CAP,rice:CAP,wood:CAP,stone:CAP});const ignored=[a,b].map(p=>readRow(h,p)),before=[c,d,admin].map(p=>assets(h,p));
  const produced=await advanceSource(h,lord,10000),expected=Object.fromEntries(KEYS.map(key=>[key,key==='magatama'?0:Math.floor(produced.income.operatingNet[key]/6)]));
  assert(Object.values(expected).filter(value=>value>0).length===4);
  for(const [i,p]of [c,d,admin].entries())assert.deepEqual(gained(before[i],stocks((await receive(h,p)).save.state)),expected);
  assert.deepEqual([a,b].map(p=>readRow(h,p)),ignored);assert(!row(h,unstarted));
  for(const p of [a,b,unstarted])assert(!h.sql.prepare('SELECT * FROM muromachi_production_pending WHERE user_id=?').get(p.user.id));
  assert.equal((await sharing(h,lord)).targetCount,3);
 });
 await scope('old-term production is delivered once after dismissal and reappointment never replays it',async h=>{
  const {admin,lord,a}=await setup(h),before=assets(h,a),oldTerm=(await h.api('/muromachi',{token:lord.token})).data.muromachi.termId;
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.includes('UPDATE player_saves SET save_json=')&&s.sql.includes('cycle_commit=?')))return;h.afterBatch=null;throw Error('fixture defer old-term distribution');};
  const first=await advanceSource(h,lord,10000,{expected:500}),firstAmount=Math.floor(first.income.operatingNet.gold/6);assert(h.sql.prepare('SELECT COUNT(*) n FROM muromachi_production_segments').get().n>0);
  await appoint(h,admin,lord,'dismiss');await appoint(h,admin,lord);
  await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(firstAmount));
  const view=(await h.api('/muromachi',{token:lord.token})).data.muromachi;assert.notEqual(view.termId,oldTerm);await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(firstAmount));
  const second=await advanceSource(h,lord,10000);await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(firstAmount+Math.floor(second.income.operatingNet.gold/6)));
  assert.equal(h.sql.prepare('SELECT COUNT(DISTINCT term_id) n FROM muromachi_production_state WHERE source_id=?').get(lord.user.id).n,2);
 });
 await scope('old-term queue uses historical Muromachi authority after the former holder becomes Kyoto staff',async h=>{
  const {admin,lord,a}=await setup(h),before=assets(h,a);
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.includes('UPDATE player_saves SET save_json=')&&s.sql.includes('cycle_commit=?')))return;h.afterBatch=null;throw Error('fixture defer former-holder distribution');};
  const produced=await advanceSource(h,lord,10000,{expected:500}),expected=expectedGold(Math.floor(produced.income.operatingNet.gold/6));
  await appoint(h,admin,lord,'dismiss');await h.api('/admin/staff',post(admin,{targetPlayerId:lord.user.id,action:'appoint',requestId:crypto.randomUUID()}));
  await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expected);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM muromachi_production_segments').get().n,0);
 });
 await scope('a long committed interval keeps bounded replay residue and later sync finishes it without duplication',async h=>{
  const {lord,a}=await setup(h),before=assets(h,a),elapsed=5*3600*1000;
  await advanceSource(h,lord,elapsed,{maxSeconds:86400});
  const queued=h.sql.prepare('SELECT * FROM muromachi_production_segments ORDER BY id').all();assert.equal(queued.length,1,'Four bounded hourly replay chunks leave the fifth hour durable');
  const cursor=JSON.parse(queued[0].before_json).state.worldClock.elapsedMs;assert(cursor>0&&cursor<elapsed);assert.equal(queued[0].through_elapsed_ms,elapsed);
  const partial=h.sql.prepare('SELECT gold FROM muromachi_production_pending WHERE user_id=?').get(a.user.id).gold;
  await receive(h,a);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM muromachi_production_segments').get().n,0);assert(assets(h,a).gold-before.gold>partial);
  const final=assets(h,a);await receive(h,a);assert.deepEqual(assets(h,a),final);
 });
 await scope('a ritual expiry inside one saved interval changes shared production at its exact world-time boundary',async h=>{
  const {lord,a}=await setup(h);
  // Isolate the invulnerable residence so unrelated CPU territorial attacks do
  // not change this explicit ten-month ceremony-rate expectation.
  updateSave(h,lord,state=>{for(const [id,castle]of Object.entries(state.castles))if(id!=='muromachi_dono'&&castle.owner===state.clan){castle.owner='在地衆';castle.troops=0;}});
  const plain=engine(await snapshot(h,lord)).income().operatingNet.gold,view=(await h.api('/muromachi',{token:lord.token})).data.muromachi;
  await h.api('/muromachi/action',post(lord,{action:'ritual',termId:view.termId,requestId:crypto.randomUUID(),confirmed:true}));
  const blessed=engine(await snapshot(h,lord)).income().operatingNet.gold;assert(blessed>plain);const before=assets(h,a);
  await advanceSource(h,lord,700000);await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(Math.floor(blessed*10+plain*100/60)));
 });
 await scope('own GET cannot invalidate dirty local work; only its accepted PUT receives a bounded transient credit',async h=>{
  const {lord,a}=await setup(h),original=await snapshot(h,a),dirty=engine(original),upgrade=dirty.upgrade('farm');assert(upgrade.ok,upgrade.message);
  const dirtySave=JSON.parse(dirty.exportSave()),before=assets(h,a),produced=await advanceSource(h,lord,10000),amount=Math.floor(produced.income.operatingNet.gold/6);
  const observed=await snapshot(h,a);assert.equal(observed.revision,original.revision);assert.deepEqual(assets(h,a),before);assert(!observed.productionCredit);
  const accepted=(await h.api('/sync',{method:'PUT',token:a.token,body:{deviceId:a.deviceId,revision:original.revision,save:dirtySave,productionCreditVersion:1}})).data;
  assert.equal(accepted.save.state.resources.gold,dirtySave.state.resources.gold+amount);assert.deepEqual(accepted.save.state.jobs,dirtySave.state.jobs);
  const credit=accepted.productionCredit;assert(credit&&typeof credit.id==='string'&&credit.id.length>0);assert.deepEqual(credit.amounts,expectedGold(amount));assert.equal(credit.committedRevision,accepted.revision);assert.equal(credit.campaignId,dirtySave.state.walking.campaignId);
  assert.equal(row(h,a).revision,original.revision+2);const readback=await snapshot(h,a);assert(!readback.productionCredit);assert.deepEqual(stocks(readback.save.state),stocks(accepted.save.state));
 });
 await scope('the final earned production before dismissal is captured even without a source autosave',async h=>{
  const {admin,lord,a}=await setup(h),before=assets(h,a),monthly=engine(await snapshot(h,lord)).income().operatingNet.gold;
  h.now+=10000;await appoint(h,admin,lord,'dismiss');await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(Math.floor(monthly/6)));
  const once=assets(h,a);await receive(h,a);assert.deepEqual(assets(h,a),once);
 });
 await scope('a real local farm upgrade before accrual leaves gold below the cap and cannot donate phantom overflow',async h=>{
  const {lord,a}=await setup(h),prior=await snapshot(h,lord),game=engine(prior),upgrade=game.upgrade('farm');assert(upgrade.ok,upgrade.message);
  assert(game.state.resources.gold<CAP);const pendingWork=JSON.parse(game.exportSave()),before=assets(h,a);
  const spent=CAP-game.state.resources.gold;
  const elapsedMs=Math.floor(30000*spent/game.income().operatingNet.gold);
  assert(elapsedMs>0,'Advance through half the time needed to replenish the spent gold');
  h.now+=elapsedMs;const latest=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data,advanced=engine({...latest,save:pendingWork});
  const result=advanced.applyWorldClock(latest.clock);assert(result.ok&&!result.pending);assert(advanced.state.resources.gold<CAP,'The spent gold is still below the cap after production');
  await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:latest.revision,save:JSON.parse(advanced.exportSave()),productionCreditVersion:1}});await receive(h,a);assert.deepEqual(assets(h,a),before);
 });
 await scope('local spending followed by refilling the cap shares only the actual leftover production',async h=>{
  const {lord,a}=await setup(h);updateSave(h,lord,state=>{state.muromachiDevelopment.buildings.market=20;});
  const prior=await snapshot(h,lord),game=engine(prior),monthly=game.income().operatingNet.gold,upgrade=game.upgrade('farm');assert(upgrade.ok,upgrade.message);
  const spent=CAP-game.state.resources.gold,expected=Math.floor(monthly/2-spent);assert(spent>0&&expected>0&&expected<Math.floor(monthly/2),JSON.stringify({spent,monthly,expected}));const before=assets(h,a);
  h.now+=30000;const latest=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data;
  assert(game.setMaintenanceAuthority(latest.maintenanceAuthority).ok);assert(game.setCourtEstateProjection(latest.courtEstateProjection).ok);assert(game.applyWorldClock(latest.clock).ok);assert.equal(game.state.resources.gold,CAP);
  await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:latest.revision,save:JSON.parse(game.exportSave()),productionCreditVersion:1}});await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(expected));
 });
 await scope('one running browser can autosave cumulative evidence repeatedly without replaying prior counters or losing fractions',async h=>{
  const {lord,a}=await setup(h),first=await snapshot(h,lord),game=engine(first),monthly=game.income().operatingNet.gold,before=assets(h,a);let evidenceId=null,lastAmount=0;
  for(let i=0;i<6;i++){
   h.now+=10000;const latest=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data;
   assert(game.setMaintenanceAuthority(latest.maintenanceAuthority).ok);assert(game.setCourtEstateProjection(latest.courtEstateProjection).ok);assert(game.applyWorldClock(latest.clock).ok);
   const outgoing=JSON.parse(game.exportSave()),hint=outgoing.productionEvidence;assert(hint);if(evidenceId)assert.equal(hint.id,evidenceId);else evidenceId=hint.id;assert(hint.amounts.gold>=lastAmount);lastAmount=hint.amounts.gold;
   await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:latest.revision,save:outgoing,productionCreditVersion:1}});
  }
  await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(monthly));
  h.now+=1000;const latest=(await h.api('/sync/lease',post(lord,{deviceId:lord.deviceId}))).data,restarted=engine(latest);assert(restarted.applyWorldClock(latest.clock).ok);
  const outgoing=JSON.parse(restarted.exportSave());assert.notEqual(outgoing.productionEvidence.id,evidenceId);
  outgoing.productionEvidence={...outgoing.productionEvidence,id:'forged-old-cumulative-counter',fromElapsedMs:0,amounts:Object.fromEntries(KEYS.map(key=>[key,90000000]))};
  await h.api('/sync',{method:'PUT',token:lord.token,body:{deviceId:lord.deviceId,revision:latest.revision,save:outgoing,productionCreditVersion:1}});await receive(h,a);assert.deepEqual(gained(before,assets(h,a)),expectedGold(monthly+Math.floor(monthly/60)));
 });
 await scope('cached clients without the credit protocol keep pending grants until a supported writer safely uploads',async h=>{
  const {lord,a}=await setup(h),before=assets(h,a),produced=await advanceSource(h,lord,10000),amount=Math.floor(produced.income.operatingNet.gold/6),latest=await snapshot(h,a);
  const old=(await h.api('/sync',{method:'PUT',token:a.token,body:{deviceId:a.deviceId,revision:latest.revision,save:latest.save}})).data;
  assert(!old.productionCredit);assert.equal(old.revision,latest.revision+1);assert.deepEqual(assets(h,a),before);assert.equal(h.sql.prepare('SELECT gold FROM muromachi_production_pending WHERE user_id=?').get(a.user.id).gold,amount);
  const supported=(await h.api('/sync',{method:'PUT',token:a.token,body:{deviceId:a.deviceId,revision:old.revision,save:old.save,productionCreditVersion:1}})).data;
  assert.equal(supported.revision,old.revision+2);assert.deepEqual(supported.productionCredit.amounts,expectedGold(amount));assert.deepEqual(gained(before,assets(h,a)),expectedGold(amount));assert.equal(h.sql.prepare('SELECT gold FROM muromachi_production_pending WHERE user_id=?').get(a.user.id).gold,0);
 });
 console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:0}));
}finally{globalThis.fetch=originalFetch;}

