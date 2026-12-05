/* Bound real residence reads without caching mutable personal development. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {officers}=require('../tools/audit-economy.cjs');
const management=require('../management-model.js'),copy=structuredClone,roles={isSento:true,isDeputy:true};
const neutral={production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,recruitCostPercent:0};
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
function fresh(access=roles){const g=new E({officers,clan:'島津家',seed:57,...access});g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};g._cpuTurn=()=>[];return g;}
function projection(g){return{version:1,campaignId:g.state.walking.campaignId,revision:1,proof:'verified-sento-read-work',asOfElapsedMs:600000,accessWindows:[{fromElapsedMs:0,toElapsedMs:null}],enhancementWindows:[{fromElapsedMs:0,toElapsedMs:null}],base:{id:'kyoto_gosho',revision:1,createdElapsedMs:0,initial:{castleLevel:1,buildings:Object.fromEntries(D.buildings.map(b=>[b.id,b.core?1:0]))},history:[],jobs:[]}};}
function apply(g,p){const result=g.setCourtEstateProjection(p);assert(result.ok,result.message);}
function at(g,ms){g.state.turn=Math.floor(ms/60000);g.state.realtime.elapsed=(ms%60000)/1000;}
function effectiveReference(g,p,ms){
 const shared=p&&ms<=p.asOfElapsedMs&&ms>=p.base.createdElapsedMs&&p.accessWindows.some(w=>w.fromElapsedMs<=ms&&(w.toElapsedMs===null||ms<w.toElapsedMs))&&p.enhancementWindows.some(w=>w.fromElapsedMs<=ms&&(w.toElapsedMs===null||ms<w.toElapsedMs));
 const levels=shared?{...p.base.initial.buildings}:{};
 if(shared)for(const e of [...p.base.history,...p.base.jobs.map(j=>({kind:j.kind,id:j.id,level:j.targetLevel,effectiveElapsedMs:j.completesElapsedMs}))].sort((a,b)=>a.effectiveElapsedMs-b.effectiveElapsedMs)){if(e.kind==='building'&&e.effectiveElapsedMs<=ms)levels[e.id]=e.level;}
 return Object.fromEntries(D.buildings.map(b=>[b.id,Math.max(g.isSento?g.buildingLevel(b.id):g.state.buildings[b.id],g.canManageRetainedDomestic()?g.state.buildings[b.id]:0,levels[b.id]||0)]));
}

test('income, upkeep and research each read one fresh complete facility snapshot for every residence',()=>{
 for(const access of [{},{isSento:true},roles]){
  const g=fresh(access),p=projection(g);p.base.initial.buildings=Object.fromEntries(D.buildings.map(b=>[b.id,20]));apply(g,p);
  const expected={income:g.income(),upkeep:g.maintenance(),research:g.researchCost('commerce'),rows:management.facilityRows(g,g.buildingCatalog())},before=copy(g.state);
  const build=g.effectiveBuildings.bind(g),ensure=g._ensureSentoDevelopment.bind(g);let reads=0,residenceReads=0;
  g.effectiveBuildings=(...args)=>{reads++;return build(...args);};g._ensureSentoDevelopment=()=>{residenceReads++;return ensure();};
  for(const [name,run]of [['income',()=>g.income()],['upkeep',()=>g.maintenance()],['research',()=>g.researchCost('commerce')]]){
   reads=0;residenceReads=0;assert.deepEqual(run(),expected[name]);assert.equal(reads,1,name+' shares one table within the read');assert.equal(residenceReads,g.isSento?1:0,name+' resolves the active private ledger once');
  }
  assert.deepEqual(management.facilityRows(g,g.buildingCatalog()),expected.rows);assert.deepEqual(g.state,before);
  const all=g.effectiveBuildings();assert.equal(Object.keys(all).length,D.buildings.length);for(const b of D.buildings)assert.equal(all[b.id],g.isSento&&D.sentoRules.facilityIds.includes(b.id)?200:20);
  all.farm=0;assert.equal(g.effectiveBuildings().farm,g.isSento?200:20,'returned combined levels cannot poison later reads');
 }
});

test('same-time development, appointments, officer ranks and role changes remain immediately visible',()=>{
 const g=fresh();g.state.sentoDevelopment.buildings.market=1;const personal=copy(g.state.buildings),initial=g.income();
 g.state.sentoDevelopment.buildings.market=4;assert.equal(g.effectiveBuildings().market,4);assert(g.income().gross.gold>initial.gross.gold);
 const id=g.state.officers.find(id=>g.canOwnOfficerVariant(id,'U'));assert(id);g.state.army=[];g.state.officerVariants=[id+':D'];g.state.governors.market=id;
 const low=g.income();assert.equal(low.governorCount,1);assert.equal(low.governorSalary.gold,D.maintenance.governorMonthlyGold);
 g.state.officerVariants[0]=id+':U';assert(g.income().gross.gold>low.gross.gold);g.state.governors={};assert.equal(g.income().governorCount,0);
 g.state=copy(g.state);g.state.sentoDevelopment.buildings.market=5;assert.equal(g.effectiveBuildings().market,5,'replacement state does not reuse an earlier ledger');
 assert(g.setSentoAccess(false).ok);assert.equal(g.effectiveBuildings().market,personal.market);assert.equal(g.state.home,'kagoshima');
 assert(g.setSentoAccess(true).ok);assert.equal(g.effectiveBuildings().market,200);assert.deepEqual(g.state.buildings,personal);assert.equal(g.state.castles.kagoshima.owner,g.state.clan);
});

test('castle-only quotes search the castle history without walking thousands of facility completions',()=>{
 const g=fresh(),p=projection(g);
 for(let level=1;level<=32;level++)for(const b of D.buildings)if(level>p.base.initial.buildings[b.id])p.base.history.push({kind:'building',id:b.id,level,effectiveElapsedMs:level*1000});
 for(let level=2;level<=128;level++)p.base.history.push({kind:'castle',id:'kyoto_gosho',level,effectiveElapsedMs:level*4000});
 apply(g,p);at(g,515000);assert.equal(g.courtEstateEffects().castleLevel,128);
 const view=g._courtEstateView(),events=view.events,castleEvents=view.castleEvents;let generalReads=0,castleReads=0;
 const counted=(items,onRead)=>new Proxy(items,{get(target,key,receiver){if(typeof key==='string'&&/^\d+$/.test(key))onRead();return Reflect.get(target,key,receiver);}});
 view.events=counted(events,()=>generalReads++);view.castleEvents=counted(castleEvents,()=>castleReads++);
 g.state.sentoDevelopment.buildings.farm=199;const price=g.costs('farm');assert(price.gold>0);assert.equal(generalReads,0,'pricing never traverses the facility timeline');assert(castleReads<=Math.ceil(Math.log2(castleEvents.length+1))+1,'castle lookup work is bounded by its small ordered index');
 for(const ms of [0,7999,8000,8001,127999,128000,511999,512000]){at(g,ms);assert.equal(g.courtEstateEffects().castleLevel,Math.min(128,Math.max(1,Math.floor(ms/4000))));}
 const next=copy(p);next.revision++;next.base.revision++;next.proof='verified-new-castle-boundary';next.base.history.find(e=>e.kind==='castle'&&e.level===128).effectiveElapsedMs=520000;
 at(g,515000);apply(g,next);assert.equal(g.courtEstateEffects().castleLevel,127,'a replacement proof receives a replacement index');
 const simultaneous=copy(next);simultaneous.revision++;simultaneous.base.revision++;simultaneous.proof='verified-simultaneous-castles';simultaneous.base.history.find(e=>e.kind==='castle'&&e.level===128).effectiveElapsedMs=508000;
 apply(g,simultaneous);at(g,507999);assert.equal(g.courtEstateEffects().castleLevel,126);at(g,508000);assert.equal(g.courtEstateEffects().castleLevel,128,'all ordered completions at the same timestamp are included');
});

test('grants, completed shared work, expiry and world rules retain their exact millisecond boundaries',()=>{
 const g=fresh({}),p=projection(g),law={production:{gold:25,rice:0,wood:0,stone:0},constructionCostPercent:-20,recruitCostPercent:-15};
 p.asOfElapsedMs=45000;p.accessWindows=[{fromElapsedMs:0,toElapsedMs:12000},{fromElapsedMs:18000,toElapsedMs:40000}];p.enhancementWindows=[{fromElapsedMs:2000,toElapsedMs:8000},{fromElapsedMs:10000,toElapsedMs:12000},{fromElapsedMs:18000,toElapsedMs:30000}];
 p.base.history=[{kind:'building',id:'farm',level:2,effectiveElapsedMs:5000},{kind:'castle',id:'kyoto_gosho',level:2,effectiveElapsedMs:10000}];p.base.jobs=[{kind:'building',id:'market',targetLevel:2,completesElapsedMs:18000},{kind:'castle',id:'kyoto_gosho',targetLevel:3,completesElapsedMs:18000}];
 p.worldRules={version:1,revision:1,points:[{revision:0,effectiveElapsedMs:0,planId:'neutral',effects:neutral},{revision:1,effectiveElapsedMs:8000,planId:'read-work-rule',effects:law}]};apply(g,p);
 const expectedCastle=ms=>ms>=40000||ms>=12000&&ms<18000?0:ms>=18000?3:ms>=10000?2:1;
 for(const boundary of [2000,5000,8000,10000,12000,18000,30000,40000])for(const ms of [boundary-1,boundary,boundary+1]){
  at(g,ms);assert.deepEqual(g.effectiveBuildings(),effectiveReference(g,p,ms),String(ms));assert.equal(g.courtEstateEffects().castleLevel,expectedCastle(ms));assert.deepEqual(g.getWorldRuleEffects(),ms<8000?neutral:law);
  const income=g.income(),upkeep=g.maintenance();assert.deepEqual(income.facilityUpkeep,upkeep.facilityUpkeep);assert.deepEqual(income.governorSalary,upkeep.governorSalary);assert.equal(income.facilityLevels.townLevels,Object.values(effectiveReference(g,p,ms)).reduce((a,b)=>a+b,0));
 }
 at(g,18000);const shared=g.courtEstateEffects();shared.enhancements.buildings.farm=32;assert.equal(g.effectiveBuildings().farm,2);
 const replacement=copy(p);replacement.revision++;replacement.base.revision++;replacement.proof='verified-new-facility-boundary';replacement.base.history.push({kind:'building',id:'farm',level:3,effectiveElapsedMs:16000});apply(g,replacement);assert.equal(g.effectiveBuildings().farm,3,'same-time projection replacement invalidates shared enhancement reads');
 const restored=E.fromSave(g.exportSave(),officers,{courtEstateProjection:replacement});assert.deepEqual(restored.income(),g.income());assert.deepEqual(restored.state.sentoDevelopment,g.state.sentoDevelopment);
 g.state.walking.campaignId='replacement-campaign';assert.equal(g.getCourtEstateProjection(),null);assert.deepEqual(g.getWorldRuleEffects(),neutral);assert.equal(g.effectiveBuildings().farm,2);
});

console.log(`${checks} residence performance and temporal correctness groups passed. No persistent personal-state cache.`);
