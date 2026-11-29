import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {initialInseiAccount} from './insei-catalog.js';

const ROOT='/insei/rules',INTERPRET=ROOT+'/interpret',ADOPT=ROOT+'/adopt';
const RICE_RESEARCH='兵糧生産を30%増やす。研究費を無料にする。';
const GOLD_WORKS='金銭生産を2倍にする。建設費を半額にする。募兵費を無料にする。';
const zero={production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:0};
const actionBatch=statements=>statements.some(s=>s.sql.includes('INSERT INTO insei_world_rule_requests'));
let checks=0,calls=0,maxBindings=0,networkCalls=0;
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{networkCalls++;throw Error('Free-text rule tests must not contact remote services');};
async function scope(name,fn){const h=harness();h.now=Date.UTC(2026,10,29,2);const statement=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement(sql,params);};try{await fn(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h){
 const holder=await fixture(h,'自由記述の上皇'),other=await fixture(h,'法令を受ける領主'),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'free-text-rules-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);holder.term=term;
 h.sql.prepare('INSERT INTO insei_accounts VALUES(?,?,?,?,?)').run(holder.user.id,JSON.stringify({...initialInseiAccount(),authority:100000}),1,crypto.randomUUID(),h.now);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));return{holder,other};
}
const read=(h,p)=>h.api(ROOT,{token:p.token}).then(r=>r.data.worldRules);
const inspect=(h,p,text=RICE_RESEARCH,expected=200)=>h.api(INTERPRET,post(p,{contractVersion:1,text,requestId:crypto.randomUUID(),governanceRevision:p?Number(h.sql.prepare('SELECT revision FROM insei_accounts WHERE user_id=?').get(p.user.id)?.revision||0):0,successionId:p?.term||'unknown-term',confirmed:true},expected));
const get=(h,p)=>h.api('/sync?deviceId='+p.deviceId,{token:p.token}).then(r=>r.data);
async function body(h,p,text=RICE_RESEARCH){const q=(await inspect(h,p,text)).data.interpretation;assert.equal(q.canApply,true,JSON.stringify(q));return{contractVersion:2,interpretationRequestId:q.interpretationRequestId,text:q.text,quoteToken:q.quoteToken,expectedRulesRevision:q.expectedRulesRevision,successionId:q.successionId,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};}
const invoke=(h,p,b,expected=200)=>h.api(ADOPT,post(p,b,expected));
const state=h=>h.sql.prepare('SELECT * FROM insei_world_rule_state WHERE id=1').get();
const ledger=h=>['insei_world_rule_state','insei_world_rule_requests','insei_world_rule_events','insei_world_rule_plans'].map(table=>h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
async function preset(h,p,planId){const view=await read(h,p),plan=view.plans.find(item=>item.id===planId);return invoke(h,p,{contractVersion:1,planId,quoteToken:plan.token,expectedRulesRevision:view.revision,successionId:view.holder.successionId,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision});}
try{
 await scope('free-text capability requires its additive content registry',async h=>{assert.equal((await h.api('/health')).data.features.inseiFreeTextRules,true);h.sql.exec('DROP TABLE insei_world_rule_plans');await h.api('/health',{expected:503});});
 await scope('only a current holder can interpret text and requests reject extra fields and invalid lengths',async h=>{
  await inspect(h,null,RICE_RESEARCH,401);const {holder,other}=await setup(h);await inspect(h,other,RICE_RESEARCH,403);
  for(const text of [null,1,{},[],false,'','   ','あ'.repeat(4001)])await inspect(h,holder,text,400);
  await h.api(INTERPRET,post(holder,{text:RICE_RESEARCH,effects:zero},400));await h.api(INTERPRET+'?text='+encodeURIComponent(RICE_RESEARCH),post(holder,{text:RICE_RESEARCH},404));assert.equal(count(h,'insei_world_rule_requests'),0);assert.equal(count(h,'insei_world_rule_plans'),0);
 });
 await scope('interpretation preserves game saves, world rules and the user draft while separately charging account authority',async h=>{
  const {holder,other}=await setup(h),before=ledger(h),holderBefore=row(h,holder),otherBefore=row(h,other),source='  '+RICE_RESEARCH.replace('。','。\r\n')+'  ',q=(await inspect(h,holder,source)).data.interpretation;
  assert.equal(q.version,1);assert.equal(q.text,source.replace(/\r\n?/g,'\n').trim());assert.equal(q.canApply,true);assert.equal(q.effects.production.rice,30);assert.equal(q.effects.researchCostPercent,-100);assert.equal(q.effects.constructionCostPercent,0);assert.deepEqual(q.unresolved,[]);assert(q.summary.includes('研究'));assert.match(q.quoteToken,/^[a-f0-9]{64}$/);assert.match(q.planId,/^custom_[a-f0-9]{64}$/);assert(q.changes.some(change=>change.field==='researchCostPercent'));assert.deepEqual(ledger(h),before);assert.deepEqual(row(h,holder),holderBefore);assert.deepEqual(row(h,other),otherBefore);
 });
 await scope('confirmed custom rules persist the private original and publish only their summary and verified effects',async h=>{
  const {holder,other}=await setup(h),request=await body(h,holder),r=await invoke(h,holder,request);assert.equal(r.data.receipt.contractVersion,2);assert.equal(r.data.receipt.text,RICE_RESEARCH);assert.equal(r.data.receipt.effects.researchCostPercent,-100);assert(r.data.receipt.effectiveElapsedMs>0);assert.equal(count(h,'insei_world_rule_plans'),1);assert.equal(count(h,'insei_world_rule_events'),1);
  const stored=JSON.parse(h.sql.prepare('SELECT plan_json FROM insei_world_rule_plans').get().plan_json);assert.equal(stored.text,RICE_RESEARCH);assert.equal(stored.id,r.data.receipt.planId);
  for(const viewer of [holder,other]){const visible=await read(h,viewer);assert.equal(visible.version,1);assert.equal(visible.freeText.maxLength,4000);assert.equal(visible.current.summary,r.data.receipt.summary);assert.equal(visible.current.effects.researchCostPercent,-100);assert.equal(visible.current.text,undefined);assert.equal(visible.current.changes,undefined);assert.equal(visible.history[0].text,undefined);assert.equal(visible.history[0].changes,undefined);assert(!JSON.stringify(visible).includes(RICE_RESEARCH));}
  h.now+=1000;const snapshot=await get(h,other);assert.equal(snapshot.courtEstateProjection.worldRules.version,2);assert(!JSON.stringify(snapshot.courtEstateProjection).includes(RICE_RESEARCH));assert(!JSON.stringify(snapshot.courtEstateProjection).includes('summary'));
 });
 await scope('actual production, construction, research and recruitment obey the independently specified values',async h=>{
  const {holder,other}=await setup(h);await invoke(h,holder,await body(h,holder,GOLD_WORKS));await invoke(h,holder,await body(h,holder,'研究費を無料にする。'));h.now+=1000;
  const snapshot=await get(h,other),base=GameEngine.fromSave(snapshot.save,GAME_OFFICERS),g=GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{courtEstateProjection:snapshot.courtEstateProjection});
  for(const game of [base,g]){game.state.turn=Math.floor(snapshot.clock.elapsedMs/60000);game.state.realtime.elapsed=snapshot.clock.elapsedMs%60000/1000;game.state.worldClock={id:snapshot.clock.id,elapsedMs:snapshot.clock.elapsedMs};}
  assert.equal(g.getWorldRuleEffects().production.gold,100);assert.equal(g.income().gross.gold,base.income().gross.gold*2);assert.equal(g.costs('farm').gold,Math.ceil(base.costs('farm').gold/2));assert.equal(g.researchCost('commerce').gold,0);assert.deepEqual(g.recruitTroopCost(20000),{gold:0,rice:0,wood:0,stone:0});assert.equal(g.courtEstateEffects().active,false);assert.deepEqual(g.ownedCastleIds(),base.ownedCastleIds());
 });
 await scope('editing one field inherits existing preset and custom values; an explicit repeal restores defaults',async h=>{
  const {holder}=await setup(h),old=await preset(h,holder,'harvest_rebuild_volunteers');assert.equal(count(h,'insei_world_rule_plans'),0);assert.equal(old.data.receipt.contractVersion,undefined);
  const q=(await inspect(h,holder,'研究費を無料にする。')).data.interpretation;assert.deepEqual(q.effects.production,{gold:-25,rice:30,wood:0,stone:0});assert.equal(q.effects.constructionCostPercent,-20);assert.equal(q.effects.recruitCostPercent,-15);assert.equal(q.effects.researchCostPercent,-100);await invoke(h,holder,await body(h,holder,'研究費を無料にする。'));
  const next=(await inspect(h,holder,'木材生産を3倍にする。')).data.interpretation;assert.equal(next.effects.production.wood,200);assert.equal(next.effects.production.rice,30);assert.equal(next.effects.researchCostPercent,-100);await invoke(h,holder,await body(h,holder,'木材生産を3倍にする。'));
  const reset=await invoke(h,holder,await body(h,holder,'天下令を解除して通常に戻す。'));assert.deepEqual(reset.data.receipt.effects,zero);
 });
 await scope('unsupported clauses block the entire policy instead of silently applying a supported subset',async h=>{
  const {holder}=await setup(h),text='兵糧生産を30%増やす。敵の城をすべて消してください。',before=ledger(h),q=(await inspect(h,holder,text)).data.interpretation;assert.equal(q.canApply,false);assert.equal(q.quoteToken,null);assert(q.unresolved.length);assert.equal(q.planId,null);assert.deepEqual(ledger(h),before);
  const request={contractVersion:2,interpretationRequestId:q.interpretationRequestId,text,quoteToken:'0'.repeat(64),expectedRulesRevision:state(h).revision,successionId:holder.term,confirmed:true,requestId:crypto.randomUUID(),deviceId:holder.deviceId,expectedRevision:row(h,holder).revision};assert.equal((await invoke(h,holder,request,409)).data.error.code,'INSEI_RULES_UNRESOLVED');assert.equal(count(h,'insei_world_rule_plans'),0);assert.equal(count(h,'insei_world_rule_events'),0);
 });
 await scope('the confirmation binds original text and current effects while forged client fields and stale revisions are refused',async h=>{
  const {holder}=await setup(h),request=await body(h,holder);for(const patch of [{effects:zero},{summary:'許可済み'},{planId:'neutral'},{contractVersion:3},{confirmed:false}])await invoke(h,holder,{...request,...patch},400);
  assert.equal((await invoke(h,holder,{...request,text:'兵糧生産を40%増やす。研究費を無料にする。'},409)).data.error.code,'INSEI_RULES_QUOTE_CHANGED');assert.equal((await invoke(h,holder,{...request,quoteToken:'0'.repeat(64)},409)).data.error.code,'INSEI_RULES_QUOTE_CHANGED');assert.equal((await invoke(h,holder,{...request,deviceId:'other-writer'},409)).data.error.code,'LEASE_REQUIRED');
  await invoke(h,holder,await body(h,holder,GOLD_WORKS));assert.equal((await invoke(h,holder,request,409)).data.error.code,'INSEI_RULES_CHANGED');assert.equal(count(h,'insei_world_rule_events'),1);
 });
 await scope('lost-response retries recover the original interpretation without reinterpreting later policies or double applying',async h=>{
  const {holder}=await setup(h),request=await body(h,holder);h.afterBatch=statements=>{if(!actionBatch(statements))return;h.afterBatch=null;throw Error('fixture lost custom-rule response');};await invoke(h,holder,request,500);const committed=JSON.parse(h.sql.prepare('SELECT result_json FROM insei_world_rule_requests').get().result_json);
  await invoke(h,holder,await body(h,holder,'金銭生産を2倍にする。'));const before=ledger(h),retry=await invoke(h,holder,{...request,deviceId:'receipt-reader',expectedRevision:0});assert(retry.data.idempotent);assert.deepEqual(retry.data.receipt,committed);assert.deepEqual(ledger(h),before);assert.equal((await invoke(h,holder,{...request,text:GOLD_WORKS},409)).data.error.code,'REQUEST_ID_REUSED');
 });
 await scope('custom registry insertion rolls back with receipts and effective world state on a failed batch',async h=>{
  const {holder}=await setup(h),request=await body(h,holder),before=ledger(h);h.beforeBatch=statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_free_text_fixture SET n=1'));};await invoke(h,holder,request,500);assert.deepEqual(ledger(h),before);
 });
 await scope('concurrent title changes and competing adoptions cannot leave orphaned custom plans or override current rules',async h=>{
  const {holder}=await setup(h),request=await body(h,holder),race=await Promise.all([invoke(h,holder,request,null),invoke(h,holder,{...request,requestId:crypto.randomUUID()},null)]);assert.equal(race.filter(r=>r.response.status===200).length,1);assert.equal(count(h,'insei_world_rule_plans'),1);
  const next=await body(h,holder,GOLD_WORKS),before=ledger(h);h.beforeBatch=statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);};assert.equal((await invoke(h,holder,next,409)).data.error.code,'INSEI_RULES_CHANGED');assert.deepEqual(ledger(h),before);
 });
 await scope('v1 clients remain accepted for preset timelines but cannot save while custom v2 rules are authoritative',async h=>{
  const {holder,other}=await setup(h);await preset(h,holder,'harvest_rebuild_volunteers');let snapshot=await get(h,other);await h.api('/sync',{method:'PUT',token:other.token,body:{deviceId:other.deviceId,revision:snapshot.revision,save:snapshot.save,worldRulesVersion:1}});
  await invoke(h,holder,await body(h,holder,RICE_RESEARCH));h.now+=1000;snapshot=await get(h,other);assert.equal(snapshot.courtEstateProjection.worldRules.version,2);const base={deviceId:other.deviceId,revision:snapshot.revision,save:snapshot.save,courtEstateProof:snapshot.courtEstateProjection.proof};
  assert.equal((await h.api('/sync',{method:'PUT',token:other.token,body:{...base,worldRulesVersion:1},expected:409})).data.error.code,'INSEI_RULES_REFRESH_REQUIRED');await h.api('/sync',{method:'PUT',token:other.token,body:{...base,worldRulesVersion:2}});
 });
 await scope('public timelines keep preset history and apply a custom rule strictly after already confirmed time',async h=>{
  const {holder,other}=await setup(h);await preset(h,holder,'harvest_rebuild_volunteers');h.now+=1000;await get(h,other);const request=await body(h,holder,RICE_RESEARCH);let confirmed;
  h.beforeBatch=async statements=>{if(!actionBatch(statements))return;h.beforeBatch=null;h.now+=10000;confirmed=await get(h,other);};const result=await invoke(h,holder,request);assert(result.data.receipt.effectiveElapsedMs>confirmed.clock.elapsedMs);h.now+=1000;
  const snapshot=await get(h,other),points=snapshot.courtEstateProjection.worldRules.points;assert(points.some(point=>point.planId==='harvest_rebuild_volunteers'));const custom=points.find(point=>point.planId===result.data.receipt.planId);assert(custom);assert.equal(custom.effects.researchCostPercent,-100);assert.equal(custom.effects.constructionCostPercent,-20);assert.equal(points.find(point=>point.planId==='harvest_rebuild_volunteers').effects.researchCostPercent,-20);
  await preset(h,holder,'neutral');h.now+=1000;const repealed=await read(h,other);assert.equal(repealed.current.id,'neutral');const history=await get(h,other);assert.equal(history.courtEstateProjection.worldRules.version,2);assert(history.courtEstateProjection.worldRules.points.some(point=>point.planId===result.data.receipt.planId));assert.deepEqual(history.courtEstateProjection.worldRules.points.at(-1).effects,zero);
 });
 assert.equal(networkCalls,0);console.log(JSON.stringify({ok:true,checks,calls,maxBindings,networkCalls}));
}finally{globalThis.fetch=originalFetch;}
