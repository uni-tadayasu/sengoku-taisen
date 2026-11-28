import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {WORLD_RULE_PLANS,proposeWorldRules,attachWorldRulesContext} from './insei-world-rules.js';

const ROOT='/insei/rules',ACTION=ROOT+'/adopt';
let checks=0,calls=0;
const isAdoption=statements=>statements.some(statement=>statement.sql.includes('INSERT INTO insei_world_rule_requests'));
async function scope(name,fn){const h=harness();h.now=Date.UTC(2026,10,29,0);try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h){
 const holder=await fixture(h,'天下令を定める上皇'),other=await fixture(h,'一般拠点の領主'),second=await fixture(h,'離れた城の領主',{startCastle:'odawara'});
 const term=crypto.randomUUID();h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'world-rule-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);holder.term=term;
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));return{holder,other,second};
}
async function read(h,p,goal='balanced'){const d=(await h.api(ROOT+'?goal='+goal,{token:p.token})).data.worldRules;assert.equal(d.version,1);assert.equal(d.scope,'all-bases');assert.equal(d.plans.length,37);assert.equal(d.proposals.length,3);return d;}
async function body(h,p,planId='harvest_rebuild_volunteers'){
 const d=await read(h,p),plan=d.plans.find(item=>item.id===planId);assert(plan);
 return{contractVersion:1,planId,quoteToken:plan.token,expectedRulesRevision:d.revision,successionId:d.holder?.successionId||'none',confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};
}
const invoke=(h,p,b,expected=200)=>h.api(ACTION,post(p,b,expected));
const get=(h,p)=>h.api('/sync?deviceId='+p.deviceId,{token:p.token}).then(result=>result.data);
function game(snapshot){return GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isSento:snapshot.user.isSento,isAdmin:snapshot.user.isAdmin,isStaff:snapshot.user.isStaff,isDeputy:snapshot.user.isDeputy,staffBase:snapshot.staffBase,courtEstateProjection:snapshot.courtEstateProjection,maintenanceAuthority:snapshot.maintenanceAuthority});}

await scope('world-rule catalogs and inspectable AI compare all 36 combinations without personal data',async h=>{
 const {holder,other}=await setup(h),view=await read(h,holder);assert.equal(view.available,true);assert.equal(view.current.id,'neutral');assert.equal(new Set(WORLD_RULE_PLANS.map(item=>item.id)).size,37);
 for(const goal of ['balanced','livelihood','development','readiness']){const data=await read(h,other,goal);assert.equal(data.available,false);assert(data.plans.every(plan=>!plan.canAdopt&&!plan.token));assert(!JSON.stringify(data.analysis).includes(other.user.id));assert(!Object.hasOwn(data.analysis,'resources'));assert(data.proposals.every(p=>data.plans.some(plan=>plan.id===p.planId)&&p.reasons.length>=2));}
 const stats={foodShortagePercent:90,materialShortagePercent:20,goldShortagePercent:10,developmentPercent:70};assert.notEqual(proposeWorldRules(stats,'livelihood')[0].planId,proposeWorldRules(stats,'readiness')[0].planId);
 await h.api(ROOT,{expected:401});await h.api(ROOT+'?goal=unknown',{token:holder.token,expected:400});
});
await scope('only the current holder may confirm a reviewed rule, never client-selected effects',async h=>{
 const {holder,other}=await setup(h),b=await body(h,holder);
 assert.equal((await invoke(h,other,{...b,deviceId:other.deviceId,expectedRevision:row(h,other).revision},403)).data.error.code,'INSEI_HOLDER_REQUIRED');
 for(const patch of [{confirmed:false},{contractVersion:2},{production:{rice:9999}},{targetPlayerId:other.user.id},{planId:'__proto__'},{expectedRulesRevision:-1},{quantity:100}])await invoke(h,holder,{...b,...patch},400);
 assert.equal((await invoke(h,holder,{...b,quoteToken:'a'.repeat(64)},409)).data.error.code,'INSEI_RULES_QUOTE_CHANGED');assert.equal(count(h,'insei_world_rule_events'),0);
});
await scope('a confirmed rule reaches distinct ordinary bases without granting Kyoto or changing past assets',async h=>{
 const {holder,other,second}=await setup(h),before=save(h,other),b=await body(h,holder),r=await invoke(h,holder,b);
 assert.equal(r.data.receipt.kind,'world-rule');assert.equal(r.data.worldRules.revision,1);assert.equal(count(h,'insei_world_rule_events'),1);assert.equal(r.data.receipt.effectiveElapsedMs,r.data.clock.elapsedMs+1);
 assert.deepEqual(save(h,other).state.resources,before.state.resources);h.now+=1000;
 for(const player of [other,second]){
  const snap=await get(h,player),g=game(snap),without=GameEngine.fromSave(snap.save,GAME_OFFICERS);
  assert.deepEqual(snap.courtEstateProjection.accessWindows,[]);assert.equal(g.courtEstateEffects().active,false);assert.equal(g.isStaff,false);assert.equal(g.state.home,without.state.home);
  assert.equal(g.state.castles.kyoto_gosho.owner,without.state.castles.kyoto_gosho.owner);
  g.state.turn=Math.floor(snap.clock.elapsedMs/60000);g.state.realtime.elapsed=snap.clock.elapsedMs%60000/1000;g.state.worldClock={id:snap.clock.id,elapsedMs:snap.clock.elapsedMs};
  without.state.turn=g.state.turn;without.state.realtime.elapsed=g.state.realtime.elapsed;without.state.worldClock={...g.state.worldClock};
  assert.equal(g.getWorldRuleEffects().production.rice,30);assert.equal(g.income().gross.rice,Math.floor(without.income().gross.rice*1.3));assert(g.costs('farm').gold<without.costs('farm').gold);assert(g.recruitTroopCost(1000).gold<without.recruitTroopCost(1000).gold);
 }
});
await scope('same-day changes and deactivation retain immutable histories and exactly-once receipts',async h=>{
 const {holder}=await setup(h),first=await body(h,holder),accepted=await invoke(h,holder,first),retry=await invoke(h,holder,{...first,deviceId:'another-reader',expectedRevision:0});
 assert.equal(retry.data.idempotent,true);assert.deepEqual(retry.data.receipt,accepted.data.receipt);assert.equal(count(h,'insei_world_rule_events'),1);
 assert.equal((await invoke(h,holder,{...first,planId:'balanced_standard_regular'},409)).data.error.code,'REQUEST_ID_REUSED');
 const next=await body(h,holder,'commerce_industry_regular');await invoke(h,holder,next);const neutral=await body(h,holder,'neutral'),end=await invoke(h,holder,neutral);assert.equal(end.data.worldRules.current.id,'neutral');assert.equal(end.data.worldRules.history.length,3);assert.equal(count(h,'insei_world_rule_events'),3);
 const times=h.sql.prepare('SELECT effective_elapsed_ms AS at FROM insei_world_rule_events ORDER BY revision').all().map(item=>item.at);assert(times.every((at,i)=>!i||at>times[i-1]));
});
await scope('concurrent adoption and role transitions cannot overwrite or duplicate a world rule',async h=>{
 const {holder}=await setup(h),b=await body(h,holder),responses=await Promise.all([invoke(h,holder,b,null),invoke(h,holder,{...b,requestId:crypto.randomUUID()},null)]);assert.equal(responses.filter(result=>result.response.status===200).length,1);assert.equal(count(h,'insei_world_rule_events'),1);
 const next=await body(h,holder,'commerce_standard_regular');h.beforeBatch=statements=>{if(!isAdoption(statements))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);};
 const refused=await invoke(h,holder,next,409);assert.equal(refused.data.error.code,'INSEI_RULES_CHANGED');assert.equal(count(h,'insei_world_rule_events'),1);
 const original=responses.find(result=>result.response.status===200).data.receipt;const retry=await invoke(h,holder,{...b,requestId:original.id});assert.equal(retry.data.idempotent,true);assert.equal(retry.data.worldRules.available,false);
});
await scope('failed and lost responses preserve atomic world state and original receipts',async h=>{
 const {holder}=await setup(h),b=await body(h,holder);
 h.beforeBatch=statements=>{if(!isAdoption(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_world_rule_fixture SET n=1'));};await invoke(h,holder,b,500);assert.equal(count(h,'insei_world_rule_events'),0);assert.equal(count(h,'insei_world_rule_requests'),0);
 h.afterBatch=statements=>{if(!isAdoption(statements))return;h.afterBatch=null;throw Error('fixture response lost');};await invoke(h,holder,b,500);assert.equal(count(h,'insei_world_rule_events'),1);const retry=await invoke(h,holder,b);assert.equal(retry.data.idempotent,true);assert.equal(count(h,'insei_world_rule_events'),1);
});
await scope('old clients and stale proofs cannot save an economy that ignores current world rules',async h=>{
 const {holder,other}=await setup(h);await invoke(h,holder,await body(h,holder));h.now+=1000;const snap=await get(h,other),base={deviceId:other.deviceId,revision:snap.revision,save:snap.save,courtEstateProof:snap.courtEstateProjection.proof};
 const old=await h.api('/sync',{method:'PUT',token:other.token,body:base,expected:409});assert.equal(old.data.error.code,'INSEI_RULES_REFRESH_REQUIRED');
 const bad=await h.api('/sync',{method:'PUT',token:other.token,body:{...base,worldRulesVersion:1,courtEstateProof:'old-proof'},expected:409});assert.equal(bad.data.error.code,'COURT_ESTATE_REFRESH_REQUIRED');
 await h.api('/sync',{method:'PUT',token:other.token,body:{...base,worldRulesVersion:1}});
});
await scope('long rule histories are bounded and can advance from each page boundary',async h=>{
 const {holder,other}=await setup(h);await invoke(h,holder,await body(h,holder));
 const start=h.sql.prepare('SELECT effective_elapsed_ms FROM insei_world_rule_events').get().effective_elapsed_ms;
 const insert=h.sql.prepare('INSERT INTO insei_world_rule_events VALUES(?,?,?,?,?)');for(let revision=2;revision<=530;revision++)insert.run(revision,revision%2?'harvest_rebuild_volunteers':'commerce_standard_regular',start+revision*10,JSON.stringify({id:'fixture-'+revision,revision}),h.now);
 h.sql.prepare('UPDATE insei_world_rule_state SET revision=530,effective_elapsed_ms=? WHERE id=1').run(start+5300);
 const snapshot=save(h,other),clock={elapsedMs:start+6000},context={projection:null,guard:{sql:'1=1',args:[]}},helpers={hash:async value=>'test-proof-'+value.length};
 const first=await attachWorldRulesContext(h.db,other.user,snapshot,clock,context,helpers);assert(first.projection.hasMore);assert.equal(first.projection.worldRules.points.length,513);assert(first.projection.asOfElapsedMs<clock.elapsedMs);
 snapshot.state.worldClock.elapsedMs=first.projection.asOfElapsedMs;const next=await attachWorldRulesContext(h.db,other.user,snapshot,clock,context,helpers);assert(!next.projection.hasMore);assert(next.projection.worldRules.points.length<30);assert.equal(next.projection.asOfElapsedMs,clock.elapsedMs);
});
console.log(JSON.stringify({ok:true,checks,calls}));
