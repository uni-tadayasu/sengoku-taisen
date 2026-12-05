import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,row,save} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {initialInseiAccount,INSEI_POLICIES,INSEI_DUTIES,INSEI_DECREES,INSEI_PROJECTS} from './insei-catalog.js';
import {sentoSaveAchievements,inseiActionAchievement,inseiTaxAchievement,inseiWorldRuleAchievement} from './sento-achievements.js';

const clone=value=>structuredClone(value),privateText='金銭生産を2倍にしてください。\nよろしくお願いします。';
const records=h=>h.sql.prepare('SELECT * FROM achievement_events ORDER BY occurred_at,id').all();
const sentoRecords=h=>records(h).filter(event=>event.kind.startsWith('sento-')||event.kind.startsWith('insei-'));
const feed=h=>h.api('/achievements?limit=50').then(result=>result.data.events);
const account=(h,p)=>h.sql.prepare('SELECT * FROM insei_accounts WHERE user_id=?').get(p.user.id);
const lease=(h,p)=>h.api('/sync/lease',post(p,{deviceId:p.deviceId})).then(result=>result.data);
const load=snapshot=>GameEngine.fromSave(snapshot.save,GAME_OFFICERS,{isSento:snapshot.user.isSento,isAdmin:snapshot.user.isAdmin,isDeputy:snapshot.user.isDeputy,isStaff:snapshot.user.isStaff,isCourtProtected:snapshot.entitlements.courtProtected,staffBase:snapshot.staffBase,maintenanceAuthority:snapshot.maintenanceAuthority,courtEstateProjection:snapshot.courtEstateProjection});
const write=(h,p,snapshot,next,expected=200)=>h.api('/sync',{method:'PUT',token:p.token,expected,body:{deviceId:p.deviceId,revision:snapshot.revision,save:next,maintenanceRevision:snapshot.maintenanceAuthority.revision,courtEstateProof:snapshot.courtEstateProjection?.proof,worldRulesVersion:2}});
let groups=0,calls=0,maxBindings=0;
async function scope(name,run){const h=harness();h.now=Date.UTC(2026,10,29,4);const statement=h.db.statement.bind(h.db);h.db.statement=(sql,args)=>{assert(args.length<=100);maxBindings=Math.max(maxBindings,args.length);return statement(sql,args);};try{await run(h);groups++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h,{paused=true}={}){
 const holder=await fixture(h,'御触書の上皇'),other=await fixture(h,'御触書を見る領主'),term=crypto.randomUUID();holder.term=term;
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'sento-achievement-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);
 h.sql.prepare('INSERT INTO insei_accounts VALUES(?,?,?,?,?)').run(holder.user.id,JSON.stringify({...initialInseiAccount(),authority:10000}),1,crypto.randomUUID(),h.now);
 const snapshot=await lease(h,holder);if(paused)h.sql.prepare('UPDATE world_clock SET running=0').run();return{holder,other,snapshot};
}
async function governmentBody(h,p,kind,targetId,quantity=1){
 const view=(await h.api('/insei?quantity='+quantity,{token:p.token})).data.insei,group={policy:'policies',duty:'duties',decree:'decrees',project:'projects'}[kind],quote=view[group].find(item=>item.id===targetId).quote;
 return{contractVersion:2,kind,targetId,quantity:quote.quantity,...(kind==='policy'?{enabled:quote.enabled}:{}),quoteToken:quote.token,governanceRevision:view.revision,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,successionId:p.term,confirmed:true};
}
async function paid(h,p,text=privateText){return h.api('/insei/rules/interpret',post(p,{contractVersion:1,text,requestId:crypto.randomUUID(),governanceRevision:account(h,p).revision,successionId:p.term,confirmed:true}));}
function adoptBody(h,p,q){return{contractVersion:2,text:q.text,interpretationRequestId:q.interpretationRequestId,quoteToken:q.quoteToken,expectedRulesRevision:q.expectedRulesRevision,successionId:q.successionId,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};}
async function taxBody(h,p){const tax=(await h.api('/insei/tax?ratePercent=10&resource=gold',{token:p.token})).data.tax;return{contractVersion:1,ratePercent:10,resource:'gold',quoteToken:tax.quoteToken,successionId:tax.holder.successionId,confirmed:true,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision};}
async function ordain(h,p){const retirement=(await h.api('/court/retirement',{token:p.token})).data.retirement;await h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:p.term,confirmed:true}));}
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Sento achievement tests stay local');};
try{
 await scope('Sento deltas cover facilities beyond Lv20 and castles without migration or unchanged-save noise',async()=>{
  const original=JSON.parse(new GameEngine({officers:GAME_OFFICERS,isSento:true,seed:7}).exportSave()),next=clone(original);
  assert.deepEqual(sentoSaveAchievements(null,next),[]);assert.deepEqual(sentoSaveAchievements(original,next),[]);
  const legacy=clone(original);delete legacy.state.sentoDevelopment;assert.deepEqual(sentoSaveAchievements(legacy,next),[]);
  next.state.sentoDevelopment.jobs.push({kind:'building',id:'farm',targetLevel:2});assert.deepEqual(sentoSaveAchievements(original,next),[]);
  original.state.sentoDevelopment.buildings.farm=20;next.state.sentoDevelopment.buildings.farm=21;
  original.state.sentoDevelopment.buildings.market=63;next.state.sentoDevelopment.buildings.market=64;
  // Historical earned fortification levels remain valid in saved achievement deltas.
  original.state.castles.sento_gosho.level=1;next.state.castles.sento_gosho.level=2;
  const events=sentoSaveAchievements(original,next);assert.equal(events.length,3);assert.deepEqual(events.map(event=>event.value),[21,64,2]);assert(events.every(event=>event.title.includes('仙洞御所')));assert.equal(new Set(events.map(event=>event.key)).size,3);
  const restart=clone(next);restart.state.walking.campaignId=crypto.randomUUID();assert.deepEqual(sentoSaveAchievements(original,restart),[]);
  assert.deepEqual(sentoSaveAchievements(next,clone(next)),[]);
 });
 await scope('public factories allow only catalogue actions and adopted rules, never private financial or original text fields',async()=>{
  const secret={text:'PRIVATE_RAW',proclamation:{text:'PRIVATE_RAW'},cost:{gold:987654},reward:{magatama:987654},totals:{gold:987654},targets:[{id:'PRIVATE_TARGET'}],changes:[{source:'PRIVATE_RAW'}],authorityCost:987654};
  const events=[
   inseiActionAchievement({...secret,id:'policy',kind:'policy',targetId:INSEI_POLICIES[0].id,enabled:true,quantity:1}),
   inseiActionAchievement({...secret,id:'duty',kind:'duty',targetId:INSEI_DUTIES[0].id,quantity:2}),
   inseiActionAchievement({...secret,id:'decree',kind:'decree',targetId:INSEI_DECREES[0].id,quantity:1}),
   inseiActionAchievement({...secret,id:'project',kind:'project',targetId:INSEI_PROJECTS[0].id,quantity:1}),
   inseiTaxAchievement({...secret,id:'tax',ratePercent:10,resource:'gold'}),
   inseiWorldRuleAchievement({...secret,id:'world',revision:3,planId:'custom_fixture',summary:'金銭生産：通常比 +100%。'})
  ];
  for(const event of events){assert(event.title.length<=180);assert(event.detail.length<=300);assert(!JSON.stringify(event).includes('PRIVATE_'));assert(!JSON.stringify(event).includes('987654'));}
  assert.equal(events[2].detail,INSEI_DECREES[0].text);
  assert.match(inseiWorldRuleAchievement({id:'reset',planId:'custom_reset',revision:4,effects:{production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,researchCostPercent:0,recruitCostPercent:0},summary:'すべて通常どおり。'}).title,/解除/);
 });
 await scope('every committed government action appears once in the existing public feed, including policy cessation',async h=>{
  const {holder}=await setup(h),cases=[['policy','commerce',1],['policy','commerce',1],['duty',INSEI_DUTIES[0].id,2],['decree',INSEI_DECREES[0].id,1],['project',INSEI_PROJECTS[0].id,2]];
  assert.equal(sentoRecords(h).length,0);
  for(const[kind,targetId,quantity]of cases){const body=await governmentBody(h,holder,kind,targetId,quantity),result=await h.api('/insei/action',post(holder,body)),before=records(h);assert.equal(result.data.idempotent,false);const retry=await h.api('/insei/action',post(holder,body));assert.equal(retry.data.idempotent,true);assert.deepEqual(records(h),before);}
  assert.equal(sentoRecords(h).length,cases.length);const visible=(await feed(h)).filter(event=>event.kind.startsWith('insei-'));
  assert.equal(visible.length,cases.length);assert(visible.every(event=>event.playerId===holder.user.id&&event.title.includes('仙洞御所')));assert(visible.some(event=>event.title.includes('停止')));assert(visible.some(event=>event.title.includes('2回')));assert(visible.some(event=>event.kind==='insei-decree'&&event.detail===INSEI_DECREES[0].text));
  const before=records(h);await feed(h);await feed(h);await h.api('/insei',{token:holder.token});await h.api('/insei/rules',{token:holder.token});assert.deepEqual(records(h),before);
 });
 await scope('automatic 200 MAX migration and later saves never report fictional new construction',async h=>{
  const {holder,snapshot}=await setup(h,{paused:false}),legacy=load(snapshot);legacy.state.sentoDevelopment.buildings.farm=1;assert(legacy.upgrade('farm').ok);
  h.sql.prepare('UPDATE player_saves SET save_json=? WHERE user_id=?').run(legacy.exportSave(),holder.user.id);
  const resources=clone(legacy.state.resources),migrated=await lease(h,holder),game=load(migrated);
  assert(Object.values(migrated.save.state.sentoDevelopment.buildings).every(level=>level===200));assert.deepEqual(migrated.save.state.sentoDevelopment.jobs,[]);assert.deepEqual(migrated.save.state.resources,resources);
  assert.equal(game.upgrade('farm').ok,false);assert.equal(game.upgradeCastle('sento_gosho').ok,false);
  const unchanged=(await write(h,holder,migrated,JSON.parse(game.exportSave()))).data;assert.equal(sentoRecords(h).length,0);
  h.now+=61000;const current=await lease(h,holder),advanced=load(current);assert(advanced.applyWorldClock(current.clock).ok);
  const finished=(await write(h,holder,current,JSON.parse(advanced.exportSave()))).data;assert.equal(finished.save.state.sentoDevelopment.buildings.farm,200);assert.equal(finished.save.state.castles.sento_gosho.level,200);
  assert.deepEqual(sentoRecords(h),[]);await write(h,holder,finished,finished.save);await lease(h,holder);await feed(h);assert.deepEqual(sentoRecords(h),[]);
  assert.notEqual(unchanged.revision,finished.revision);
 });
 await scope('nationwide taxation announces its public rate and asset without exposing payer identities or balances',async h=>{
  const {holder,other}=await setup(h);await ordain(h,holder);const body=await taxBody(h,holder),result=await h.api('/insei/tax',post(holder,body)),events=sentoRecords(h);assert.equal(events.length,1);assert.equal(events[0].kind,'insei-tax');
  const visible=(await feed(h)).find(event=>event.kind==='insei-tax');assert(visible);assert.match(visible.detail,/10%/);assert.match(visible.detail,/金銭/);assert(!JSON.stringify(visible).includes(other.user.id));assert(!JSON.stringify(visible).includes(other.user.name));assert(!JSON.stringify(visible).includes(String(result.data.receipt.totals.gold)));
  await h.api('/insei/tax',post(holder,body));await h.api('/insei/tax',{token:holder.token});assert.deepEqual(sentoRecords(h),events);
 });
 await scope('paid interpretations stay private; only accepted custom and preset rule changes publish the reviewed result',async h=>{
  const {holder}=await setup(h),before=sentoRecords(h),q=(await paid(h,holder)).data.interpretation;assert(q.canApply);assert.deepEqual(sentoRecords(h),before);
  const unresolved=await paid(h,holder,'課金を無料にする。');assert.equal(unresolved.data.interpretation.canApply,false);assert.deepEqual(sentoRecords(h),before);
  const body=adoptBody(h,holder,q),result=await h.api('/insei/rules/adopt',post(holder,body)),events=sentoRecords(h);assert.equal(events.length,1);assert.equal(events[0].kind,'insei-world-rule');assert.equal(events[0].detail,result.data.receipt.summary);
  const visible=(await feed(h)).find(event=>event.kind==='insei-world-rule');assert(!JSON.stringify(visible).includes(privateText));assert(!JSON.stringify(visible).includes('よろしく'));assert(!JSON.stringify(visible).includes('authorityCost'));
  await h.api('/insei/rules/adopt',post(holder,body));assert.deepEqual(sentoRecords(h),events);
  const rules=(await h.api('/insei/rules',{token:holder.token})).data.worldRules,neutral=rules.plans.find(plan=>plan.id==='neutral');await h.api('/insei/rules/adopt',post(holder,{contractVersion:1,planId:'neutral',quoteToken:neutral.token,expectedRulesRevision:rules.revision,successionId:holder.term,confirmed:true,requestId:crypto.randomUUID(),deviceId:holder.deviceId,expectedRevision:row(h,holder).revision}));
  assert.equal(sentoRecords(h).length,2);assert(sentoRecords(h).some(event=>event.title.includes('解除')));
 });
 await scope('failed or racing actions cannot publish an event without the matching committed operation',async h=>{
  const {holder}=await setup(h),body=await governmentBody(h,holder,'duty',INSEI_DUTIES[0].id),before=records(h);
  h.beforeBatch=statements=>{if(!statements.some(statement=>statement.sql.includes('INSERT INTO insei_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_sento_activity_table SET n=1'));};
  await h.api('/insei/action',post(holder,body,500));assert.deepEqual(records(h),before);
  const responses=await Promise.all([h.api('/insei/action',post(holder,body,null)),h.api('/insei/action',post(holder,{...body,requestId:crypto.randomUUID()},null))]);assert.equal(responses.filter(result=>result.response.status===200).length,1);assert.equal(sentoRecords(h).length,1);
  await ordain(h,holder);const tax=await taxBody(h,holder),assetsBefore=save(h,holder).state.resources,events=records(h);h.beforeBatch=statements=>{if(!statements.some(statement=>statement.sql.includes('INSERT INTO insei_tax_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_sento_activity_table SET n=1'));};await h.api('/insei/tax',post(holder,tax,500));assert.deepEqual(records(h),events);assert.deepEqual(save(h,holder).state.resources,assetsBefore);
  const q=(await paid(h,holder)).data.interpretation,adoption=adoptBody(h,holder,q);h.beforeBatch=statements=>{if(!statements.some(statement=>statement.sql.includes('INSERT INTO insei_world_rule_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_sento_activity_table SET n=1'));};await h.api('/insei/rules/adopt',post(holder,adoption,500));assert.deepEqual(records(h),events);
 });
 console.log(JSON.stringify({ok:true,groups,calls,maxBindings}));
}finally{globalThis.fetch=originalFetch;}
