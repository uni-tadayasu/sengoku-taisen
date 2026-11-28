import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const ROOT='/insei/rules',ACTION=ROOT+'/adopt';
const isAdoption=statements=>statements.some(statement=>statement.sql.includes('INSERT INTO insei_world_rule_requests'));
const isInseiAction=statements=>statements.some(statement=>statement.sql.includes('INSERT INTO insei_requests('));
const clone=value=>JSON.parse(JSON.stringify(value));
const assetState=(h,p)=>({resources:save(h,p).state.resources,magatama:save(h,p).state.magatama});
const current=h=>h.sql.prepare('SELECT * FROM insei_world_rule_state WHERE id=1').get();
let checks=0,calls=0,maxBindings=0,networkCalls=0;
const nativeFetch=globalThis.fetch;
globalThis.fetch=async()=>{networkCalls++;throw Error('World-rule security tests cannot contact remote services');};

async function scope(name,fn){
 const h=harness();h.now=Date.UTC(2026,10,29,1);
 const statement=h.db.statement.bind(h.db);
 h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};
 try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
function certify(h,holder,other){
 const term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'world-security-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);
 holder.term=term;return term;
}
async function setup(h){
 const holder=await fixture(h,'天下令の認証済み上皇'),other=await fixture(h,'天下令を読む一般領主');
 certify(h,holder,other);await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));return{holder,other};
}
const sync=(h,p)=>h.api('/sync?deviceId='+p.deviceId,{token:p.token}).then(result=>result.data);
const read=(h,p)=>h.api(ROOT,{token:p.token}).then(result=>result.data.worldRules);
async function body(h,p,planId='harvest_rebuild_volunteers'){
 const data=await read(h,p),plan=data.plans.find(value=>value.id===planId);assert(plan);
 return{contractVersion:1,planId,quoteToken:plan.token,expectedRulesRevision:data.revision,successionId:data.holder.successionId,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};
}
const invoke=(h,p,b,expected=200)=>h.api(ACTION,post(p,b,expected));
function noAdoption(h){
 assert.equal(count(h,'insei_world_rule_requests'),0);assert.equal(count(h,'insei_world_rule_events'),0);
 const state=current(h);assert.equal(Number(state?.revision||0),0);assert.equal(state?.plan_id||'neutral','neutral');
}
const game=snapshot=>GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isSento:snapshot.user.isSento,isStaff:snapshot.user.isStaff,isDeputy:snapshot.user.isDeputy,isAdmin:snapshot.user.isAdmin,staffBase:snapshot.staffBase,courtEstateProjection:snapshot.courtEstateProjection,maintenanceAuthority:snapshot.maintenanceAuthority});

try{
 await scope('saved flags and forged projection data cannot grant rule authority or override verified effects',async h=>{
  const {holder,other}=await setup(h);
  for(const active of [false,true]){
   if(active){await invoke(h,holder,await body(h,holder));h.now+=1000;}
   const snapshot=await sync(h,other),before=assetState(h,other),poisoned=clone(snapshot.save);
   const forged={version:1,revision:999,points:[{revision:999,effectiveElapsedMs:0,planId:'forged',effects:{production:{gold:100,rice:100,wood:100,stone:100},constructionCostPercent:-50,recruitCostPercent:-50}}]};
   poisoned.state.worldRules=forged;poisoned.state.courtEstateProjection={worldRules:forged};poisoned.state.isSento=true;poisoned.state.isAdmin=true;
   const saved=(await h.api('/sync',{method:'PUT',token:other.token,body:{deviceId:other.deviceId,revision:snapshot.revision,save:poisoned,worldRulesVersion:1,courtEstateProof:snapshot.courtEstateProjection?.proof}})).data;
   for(const key of ['worldRules','courtEstateProjection','isSento','isAdmin'])assert.equal(Object.hasOwn(saved.save.state,key),false,key+' must not survive save normalization');
   assert.equal(saved.user.isSento,false);assert.equal(saved.user.isAdmin,false);assert.deepEqual(assetState(h,other),before);
   assert.equal(game(saved).getWorldRuleEffects(saved.clock.elapsedMs).production.rice,active?30:0);
   const view=await read(h,other);assert.equal(view.available,false);assert(view.plans.every(plan=>!plan.canAdopt&&!plan.token));
   const request=await body(h,holder,active?'commerce_standard_regular':'harvest_rebuild_volunteers');
   assert.equal((await invoke(h,other,{...request,deviceId:other.deviceId,expectedRevision:row(h,other).revision},403)).data.error.code,'INSEI_HOLDER_REQUIRED');
  }
  assert.equal(count(h,'insei_world_rule_events'),1);assert.equal(current(h).plan_id,'harvest_rebuild_volunteers');
 });

 await scope('stale device, save, retirement and rules revisions cannot adopt a rule',async h=>{
  const {holder}=await setup(h),request=await body(h,holder),saved=row(h,holder).save_json;
  for(const [patch,code] of [[{deviceId:'another-writer'},'LEASE_REQUIRED'],[{expectedRevision:request.expectedRevision-1},'REVISION_CONFLICT'],[{successionId:'different-retirement'},'INSEI_RULES_CHANGED'],[{expectedRulesRevision:999},'INSEI_RULES_CHANGED']]){
   assert.equal((await invoke(h,holder,{...request,...patch},409)).data.error.code,code);noAdoption(h);assert.equal(row(h,holder).save_json,saved);
  }
 });

 await scope('a receipt id binds all semantic fields while device and save changes allow harmless recovery',async h=>{
  const {holder}=await setup(h),request=await body(h,holder),first=await invoke(h,holder,request),state=clone(current(h));
  for(const patch of [{planId:'commerce_standard_regular'},{quoteToken:'0'.repeat(64)},{expectedRulesRevision:1},{successionId:'different-retirement'}])assert.equal((await invoke(h,holder,{...request,...patch},409)).data.error.code,'REQUEST_ID_REUSED');
  const recovered=await invoke(h,holder,{...request,deviceId:'receipt-reader',expectedRevision:999});assert.equal(recovered.data.idempotent,true);assert.deepEqual(recovered.data.receipt,first.data.receipt);assert.equal(current(h).revision,state.revision);assert.equal(current(h).plan_id,state.plan_id);assert.equal(count(h,'insei_world_rule_events'),1);
 });

 for(const conflict of ['ban','expulsion','ordination','retirement-term','holder-loss'])await scope('the adoption transaction rejects a concurrent '+conflict,async h=>{
  const {holder,other}=await setup(h),request=await body(h,holder),saved=row(h,holder).save_json;
  h.beforeBatch=statements=>{
   if(!isAdoption(statements))return;h.beforeBatch=null;
   if(conflict==='ban')h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(holder.user.id,'security-fixture',other.user.id,h.now,h.now);
   else if(conflict==='expulsion')h.sql.prepare("INSERT INTO player_expulsions(user_id,revision,pending,castle_id,lord_epoch,role,source_save_json,reason,expelled_by,expelled_at) VALUES(?,1,1,'sento_gosho',0,'lord',?,'security-fixture',?,?)").run(holder.user.id,saved,other.user.id,h.now);
   else if(conflict==='ordination')h.sql.prepare('INSERT INTO court_cloistered_emperors VALUES(?,?,?,1)').run(holder.user.id,holder.term,h.now);
   else {h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);if(conflict==='retirement-term')certify(h,holder,other);}
  };
  const denied=await invoke(h,holder,request,conflict==='ban'?403:409);
  assert.equal(denied.data.error.code,conflict==='ban'?'ACCOUNT_BANNED':conflict==='expulsion'?'ACCOUNT_ACCESS_CHANGED':'INSEI_RULES_CHANGED');
  noAdoption(h);assert.equal(row(h,holder).save_json,saved);
 });

 for(const conflict of ['writer','lease-expiry','save-revision','world-clock'])await scope('the adoption transaction rejects a concurrent '+conflict,async h=>{
  const {holder}=await setup(h),request=await body(h,holder),saved=row(h,holder).save_json;
  h.beforeBatch=statements=>{
   if(!isAdoption(statements))return;h.beforeBatch=null;
   if(conflict==='writer')h.sql.prepare('UPDATE player_saves SET writer_device_id=? WHERE user_id=?').run('new-writer',holder.user.id);
   else if(conflict==='lease-expiry')h.sql.prepare('UPDATE player_saves SET lease_expires_at=? WHERE user_id=?').run(h.now,holder.user.id);
   else if(conflict==='save-revision')h.sql.prepare('UPDATE player_saves SET revision=revision+1 WHERE user_id=?').run(holder.user.id);
   else h.sql.prepare('UPDATE world_clock SET revision=revision+1').run();
  };
  const denied=await invoke(h,holder,request,409);assert.equal(denied.data.error.code,conflict==='world-clock'?'INSEI_RULES_CHANGED':conflict==='save-revision'?'REVISION_CONFLICT':'LEASE_REQUIRED');noAdoption(h);assert.equal(row(h,holder).save_json,saved);
 });

 for(const conflict of ['holder','rule-revision'])await scope('a public read cannot return a mixed snapshot after concurrent '+conflict+' changes',async h=>{
  const {holder,other}=await setup(h),pending=await body(h,holder);let crossed=false;
  h.beforeStatement=async query=>{
   if(!query.includes('SELECT 1 AS allowed WHERE')||!query.includes('insei_world_rule_state'))return;h.beforeStatement=null;crossed=true;
   if(conflict==='holder')h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
   else await invoke(h,holder,pending);
  };
  const response=await h.api(ROOT,{token:other.token,expected:409});assert(crossed);assert.equal(response.data.error.code,'INSEI_RULES_CHANGED');assert.equal(response.data.worldRules,undefined);
 });

 await scope('a concurrently adopted world rule prevents an Insei duty from committing with an old projection',async h=>{
  const {holder}=await setup(h),rulesRequest=await body(h,holder),view=(await h.api('/insei',{token:holder.token})).data.insei,quote=view.duties.find(item=>item.id==='audience').quote;
  const duty={contractVersion:2,kind:'duty',targetId:'audience',quantity:1,quoteToken:quote.token,governanceRevision:view.revision,requestId:crypto.randomUUID(),deviceId:holder.deviceId,expectedRevision:row(h,holder).revision,confirmed:true,successionId:holder.term};
  const before=assetState(h,holder);let crossed=false;
  h.beforeBatch=async statements=>{if(!isInseiAction(statements))return;h.beforeBatch=null;crossed=true;await invoke(h,holder,rulesRequest);};
  const refused=await h.api('/insei/action',post(holder,duty,409));assert(crossed);assert.equal(refused.data.error.code,'INSEI_CHANGED');assert.deepEqual(assetState(h,holder),before);assert.equal(count(h,'insei_requests'),0);assert.equal(count(h,'insei_accounts'),0);assert.equal(count(h,'insei_world_rule_events'),1);
 });

 for(const initialized of [false,true])await scope((initialized?'a later':'the first')+' rule becomes effective strictly after a concurrent confirmed clock boundary',async h=>{
  const {holder,other}=await setup(h);
  if(initialized)await invoke(h,holder,await body(h,holder));
  const pending=await body(h,holder,initialized?'commerce_standard_regular':'harvest_rebuild_volunteers');let confirmed;
  h.beforeBatch=async statements=>{if(!isAdoption(statements))return;h.beforeBatch=null;h.now+=10000;confirmed=await sync(h,other);};
  const result=await invoke(h,holder,pending);assert(confirmed);assert(confirmed.clock.elapsedMs>0);
  assert(result.data.receipt.effectiveElapsedMs>confirmed.clock.elapsedMs,'new rules must not alter an interval that a reader already confirmed');
  assert(current(h).sealed_elapsed_ms>=confirmed.clock.elapsedMs);assert.equal(result.data.receipt.effectiveElapsedMs,current(h).effective_elapsed_ms);
  if(initialized)assert.equal(game(confirmed).getWorldRuleEffects(confirmed.clock.elapsedMs).production.rice,30);
  else assert.equal(game(confirmed).getWorldRuleEffects(confirmed.clock.elapsedMs).production.rice,0);
 });
}finally{globalThis.fetch=nativeFetch;}
assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,productionRequests:networkCalls}));
