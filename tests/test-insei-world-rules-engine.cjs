'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
globalThis.window=globalThis;require('../officers-data.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js'),officers=globalThis.SENGOKU_OFFICERS,copy=structuredClone;
const neutral={production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,recruitCostPercent:0};
const effects=(production={},constructionCostPercent=0,recruitCostPercent=0)=>({production:{...neutral.production,...production},constructionCostPercent,recruitCostPercent});
const point=(revision,effectiveElapsedMs,value=neutral,planId=revision?'test-plan-'+revision:'neutral')=>({revision,effectiveElapsedMs,planId,effects:copy(value)});
const clock=elapsedMs=>({id:'insei-world-rule-clock',elapsedMs,running:true,speed:1,revision:0});
function fresh(options={},elapsed=1000){const g=new E({officers,clan:'織田家',seed:17,...options});g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};g.state.realtime.elapsed=elapsed/1000;g._cpuTurn=()=>[];return g;}
function projection(g,points=[point(0,0)],changes={}){return{version:1,campaignId:g.state.walking.campaignId,revision:1,proof:'verified-world-rule-proof',asOfElapsedMs:180000,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},worldRules:{version:1,revision:points.at(-1).revision,points:copy(points)},...changes};}
function apply(g,p){const result=g.setCourtEstateProjection(p);assert(result.ok,result.message);return result;}
function current(g,value,changes={}){return projection(g,[point(0,0),point(1,1000,value)],changes);}
function assertPrice(before,after,percent){for(const key of D.resources)if(Object.hasOwn(before,key))assert.equal(after[key],Math.ceil(before[key]*(100+percent)/100),key);assert.equal(after.seconds,before.seconds);assert.equal(after.turns,before.turns);}
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}

test('neutral authority leaves the existing economy and all prices unchanged',()=>{
 const g=fresh(),before=copy(g.state),income=g.income(),cost=g.costs('farm'),research=g.researchCost('commerce'),recruits=[100,101,999,2000,19999].map(n=>g.recruitTroopCost(n));
 apply(g,projection(g));assert.deepEqual(g.income(),income);assert.deepEqual(g.costs('farm'),cost);assert.deepEqual(g.researchCost('commerce'),research);assert.deepEqual([100,101,999,2000,19999].map(n=>g.recruitTroopCost(n)),recruits);assert.deepEqual(g.state,before);assert.deepEqual(g.getWorldRuleEffects(),neutral);
});

test('ordinary, admin, staff, deputy, Sento and court roles receive the same world rules without acquiring new ownership',()=>{
 const value=effects({gold:-25,rice:30,wood:45,stone:20},-20,-15);
 for(const options of [{},{isAdmin:true},{isStaff:true},{isDeputy:true},{isSento:true},{isSento:true,isDeputy:true},{isCourtRegent:true,isCourtProtected:true}]){
  const g=fresh(options),before=copy(g.state),income=g.income(),price=g.costs('farm'),capacity=g.troopCapacity(),held=g.ownedCastleIds(),baseMultiplier=g._recruitCostMultiplier();apply(g,current(g,value));const changed=g.income();
  for(const key of D.resources){assert.equal(changed.gross[key],Math.floor(income.gross[key]*(100+value.production[key])/100),JSON.stringify(options)+' '+key);assert.equal(changed.rawNet[key],changed.gross[key]-income.facilityUpkeep[key]-income.troopUpkeep[key]-income.governorSalary[key]);}
  assert.equal(changed.grossRice,changed.gross.rice);assert.deepEqual(changed.rankRiceBonus,income.rankRiceBonus);assert.deepEqual(changed.facilityUpkeep,income.facilityUpkeep);assert.deepEqual(changed.troopUpkeep,income.troopUpkeep);if(g.isAdmin||g.isSento){assert.equal(price,null);assert.equal(g.costs('farm'),null);}else assertPrice(price,g.costs('farm'),-20);
  assert.deepEqual(g.recruitTroopCost(2000),{gold:Math.ceil(2000*.32*baseMultiplier*85/100),rice:Math.ceil(2000*.45*baseMultiplier*85/100),wood:0,stone:0});assert.equal(g.troopCapacity(),capacity);assert.deepEqual(g.ownedCastleIds(),held);assert.deepEqual(g.state,before);assert.deepEqual(g.getWorldRuleEffects(),value);assert.equal(g.courtEstateEffects().active,false);assert.equal(g.getCourtEstateStatus().worldRulesRevision,1);
 }
});

test('production includes every owned castle and branch, applies after rank rice and before upkeep, and never multiplies reserves',()=>{
 const g=fresh();g.state.prestige=20000;g.state.castles.nijo.owner=g.state.clan;g.state.castles.nijo.level=8;g.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:3,fallen:false,facilities:{market:2,farm:2}}];
 const before=copy(g.state),base=g.income();assert(g.branchFacilityBonuses().income.gold>0);assert(base.rankRiceBonus.amount>0);apply(g,current(g,effects({gold:100,rice:-50,wood:100,stone:-50})));const result=g.income();
 assert.equal(result.gross.gold,base.gross.gold*2);assert.equal(result.gross.rice,Math.floor((base.rankRiceBonus.baseRice+base.rankRiceBonus.amount)*.5));assert.equal(result.gross.wood,base.gross.wood*2);assert.equal(result.gross.stone,Math.floor(base.gross.stone*.5));assert.deepEqual(result.facilityUpkeep,base.facilityUpkeep);assert.deepEqual(g.state,before);
});

test('building, castle, branch, branch-facility and research quotes share the construction factor while seconds stay unchanged',()=>{
 const g=fresh();g.state.castles.nijo.owner=g.state.clan;g.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:3,fallen:false}];
 const quotes=()=>[g.costs('farm'),g.castleUpgradeCost('nijo'),g.branchQuote('nijo','south').cost,g.branchQuote('nijo','north').cost,g.branchFacilityQuote('nijo_north','market').cost,g.researchCost('commerce')],before=quotes();apply(g,current(g,effects({},-20)));const after=quotes();before.forEach((row,index)=>assertPrice(row,after[index],-20));
 assert.deepEqual(E.scaleUpgradeCost({gold:100,rice:0,wood:50,stone:25,seconds:60,turns:1},1),{gold:100,rice:0,wood:50,stone:25,seconds:60,turns:1},'the pure territory-scaling helper has no account authority');
});

test('recruitment preview, budget and the actual debit use the same lawful factor',()=>{
 const g=fresh({clan:'伊達家'});g.state.tech.conscription=3;apply(g,current(g,effects({},0,-15)));const cost=g.recruitTroopCost(100),preview=g.previewRecruitment(100),budget=g.recruitmentBudget(),before=copy(g.state.resources),troops=g.state.troops;
 assert.deepEqual(preview.cost,cost);assert(budget.affordableMax>=100);assert(g.recruitTroops(100).ok);assert.equal(g.state.troops,troops+100);for(const key of D.resources)assert.equal(g.state.resources[key],before[key]-cost[key]);
 const quote=g.previewRecruitment(budget.recommendedMax);assert.deepEqual(quote.cost,g.recruitTroopCost(budget.recommendedMax));
});

test('changes and repeal integrate only their exact fractional-second intervals',()=>{
 const g=fresh({},0),save=g.exportSave(),first=effects({gold:30,rice:-10,wood:25,stone:20}),second=effects({gold:-10,rice:30,wood:-20,stone:40});
 const p=projection(g,[point(0,0),point(1,5125,first),point(2,15250,second),point(3,35500,neutral)],{asOfElapsedMs:55000});apply(g,p);
 const reference=E.fromSave(save,officers);reference._cpuTurn=()=>[];
 for(const [seconds,value] of [[5.125,neutral],[10.125,first],[20.25,second],[19.5,neutral]]){reference.getWorldRuleEffects=()=>copy(value);reference._advanceRealtime(seconds);}
 g._advanceRealtime(55);assert.deepEqual(g.state.resources,reference.state.resources);for(const key of D.resources)assert(Math.abs(g.state.realtime.incomeRemainders[key]-reference.state.realtime.incomeRemainders[key])<1e-8,key);assert.deepEqual(g.getWorldRuleEffects(),neutral);assert.equal(g.getWorldRuleEffects(5124).production.gold,0);assert.equal(g.getWorldRuleEffects(5125).production.gold,30);assert.equal(g.getWorldRuleEffects(15250).production.gold,-10);
});

test('paid construction is never repriced or retimed after a rule change and later reservations pay the new quote',()=>{
 const g=fresh({},0),originalCost=g.costs('farm');assert(g.upgrade('farm').ok);const queue=copy(g.state.jobs),nextOriginal=g.costs('farm');apply(g,current(g,effects({},-20),{asOfElapsedMs:180000}));assert.deepEqual(g.state.jobs,queue);assert.deepEqual(g.costs('farm'),nextOriginal);
 g._advanceRealtime(1);const next=g.costs('farm'),before=copy(g.state.resources);assertPrice(nextOriginal,next,-20);assert(g.upgrade('farm').ok);for(const key of D.resources)assert.equal(g.state.resources[key],before[key]-next[key]);assert.equal(g.state.jobs[0].remainingSeconds,originalCost.seconds-1);assert.equal(g.state.jobs[0].totalSeconds,originalCost.seconds);assert.equal(g.state.jobs[1].totalSeconds,nextOriginal.seconds);
 g._advanceRealtime(originalCost.seconds-1);assert.equal(g.state.buildings.farm,3);assert.equal(g.state.jobs.length,1);g._advanceRealtime(nextOriginal.seconds);assert.equal(g.state.buildings.farm,4);assert.equal(g.state.jobs.length,0);
});

test('paged authority freezes at its verified horizon and a pruned baseline resumes without lost or duplicated income',()=>{
 const source=fresh({},0);source.applyWorldClock(clock(0));const save=source.exportSave(),a=effects({rice:30}),b=effects({gold:30,rice:-10}),c=effects({wood:45,stone:20});
 const all=projection(source,[point(0,0),point(1,10000,a),point(2,30000,b),point(3,40000,c)],{asOfElapsedMs:55000});
 const whole=E.fromSave(save,officers,{courtEstateProjection:all}),parts=E.fromSave(save,officers,{courtEstateProjection:{...copy(all),asOfElapsedMs:20000,hasMore:true,worldRules:{version:1,revision:3,points:[point(0,0),point(1,10000,a)]}}});whole._cpuTurn=parts._cpuTurn=()=>[];
 const pending=parts.applyWorldClock(clock(55000));assert.equal(pending.courtEstatePending,true);assert.equal(parts.state.worldClock.elapsedMs,20000);const paused=copy(parts.state);parts.applyWorldClock(clock(55000));assert.deepEqual(parts.state,paused);
 const restored=E.fromSave(parts.exportSave(),officers,{courtEstateProjection:{...copy(all),worldRules:{version:1,revision:3,points:all.worldRules.points.slice(1)}}});restored._cpuTurn=()=>[];restored.applyWorldClock(clock(55000));whole.applyWorldClock(clock(55000));assert.deepEqual(restored.state.resources,whole.state.resources);for(const key of D.resources)assert(Math.abs(restored.state.realtime.incomeRemainders[key]-whole.state.realtime.incomeRemainders[key])<1e-8);assert.equal(restored.applyWorldClock(clock(55000)).changed,false);
});

test('strict validation rejects malformed rule timelines atomically and independent rule revisions cannot roll back or disappear',()=>{
 const g=fresh(),p=current(g,effects({rice:30}));p.worldRules.revision=4;apply(g,p);const before=copy(g.state),currentProjection=g.getCourtEstateProjection();
 const mutations=[v=>{v.worldRules.version=2;},v=>{v.worldRules.points=[];},v=>{v.worldRules.points[1].effects.production.rice=101;},v=>{v.worldRules.points[1].effects.production.gold=-51;},v=>{v.worldRules.points[1].effects.recruitCostPercent='-15';},v=>{v.worldRules.points[1].effects.extra=1;},v=>{v.worldRules.points[1].effectiveElapsedMs=0;},v=>{v.worldRules.points[1].effectiveElapsedMs=180001;},v=>{v.worldRules.points[1].revision=0;},v=>{v.worldRules.points[1].revision=5;},v=>{v.worldRules.points[1].planId='';},v=>{v.worldRules.points[1].planId='x'.repeat(101);},v=>{v.worldRules.points[0].effects.production.gold=1;},v=>{v.worldRules.points[0].planId='wrong-neutral';},v=>{v.worldRules.points=Array.from({length:514},(_,n)=>point(n,n));v.worldRules.revision=513;}];
 for(const mutate of mutations){const invalid=copy(p);mutate(invalid);assert.equal(g.setCourtEstateProjection(invalid).code,'COURT_ESTATE_PROJECTION_INVALID');assert.deepEqual(g.getCourtEstateProjection(),currentProjection);assert.deepEqual(g.state,before);}
 const lower=copy(p);lower.revision=99;lower.worldRules.revision=3;assert.equal(g.setCourtEstateProjection(lower).code,'COURT_ESTATE_PROJECTION_STALE');const absent=copy(p);delete absent.worldRules;assert.equal(g.setCourtEstateProjection(absent).code,'COURT_ESTATE_PROJECTION_STALE');
 const pruned=copy(p);pruned.worldRules.points.shift();apply(g,pruned);assert.deepEqual(g.getWorldRuleEffects(),p.worldRules.points[1].effects);
});

test('replay comparison detects accrued production and price changes but ignores future or cosmetic changes',()=>{
 const g=fresh({},0);g._advanceRealtime(20);const p=projection(g,[point(0,0),point(1,5000,effects({rice:30}))],{asOfElapsedMs:60000});assert(g.courtEstateProjectionRequiresReplay(p,{fromElapsedMs:0}));apply(g,p);
 const cosmetic=copy(p);cosmetic.worldRules.revision=2;cosmetic.worldRules.points[1].planId='renamed-same-effects';cosmetic.proof='new-proof';assert(!g.courtEstateProjectionRequiresReplay(cosmetic,{fromElapsedMs:0}));
 const future=copy(p);future.worldRules.revision=2;future.worldRules.points.push(point(2,30000,effects({gold:30})));assert(!g.courtEstateProjectionRequiresReplay(future,{fromElapsedMs:0}));
 const earlier=copy(future);earlier.worldRules.points[2].effectiveElapsedMs=15000;assert(g.courtEstateProjectionRequiresReplay(earlier,{fromElapsedMs:0}));assert(!g.courtEstateProjectionRequiresReplay(earlier,{fromElapsedMs:20000}));
 const price=copy(p);price.worldRules.points[1].effects.constructionCostPercent=-20;assert(g.courtEstateProjectionRequiresReplay(price,{fromElapsedMs:0}));assert(g.courtEstateProjectionRequiresReplay(null,{fromElapsedMs:0}));
});

test('world authority remains outside imported saves, never grants court access, and returned snapshots cannot mutate it',()=>{
 const g=fresh(),p=current(g,effects({gold:30},-20,-15)),base=g.income();apply(g,p);const saved=JSON.parse(g.exportSave());assert(!JSON.stringify(saved).includes('worldRules'));saved.worldRules=p.worldRules;saved.state.worldRules=p.worldRules;saved.state.courtEstateProjection=p;
 const imported=E.fromSave(saved,officers);assert.deepEqual(imported.getWorldRuleEffects(),neutral);assert.deepEqual(imported.income(),base);assert.equal(imported.canOwnCastle('kyoto_gosho'),false);
 const trusted=E.fromSave(saved,officers,{courtEstateProjection:p});assert.deepEqual(trusted.getWorldRuleEffects(),p.worldRules.points[1].effects);assert.equal(trusted.courtEstateEffects().active,false);assert.equal(trusted.isSento,false);assert.equal(trusted.isStaff,false);
 const returned=trusted.getWorldRuleEffects();returned.production.gold=100;const snapshot=trusted.getCourtEstateProjection();snapshot.worldRules.points[1].effects.production.gold=100;assert.equal(trusted.getWorldRuleEffects().production.gold,30);
 trusted.state.walking.campaignId='another-campaign';assert.deepEqual(trusted.getWorldRuleEffects(),neutral);assert.equal(trusted.getCourtEstateProjection(),null);
});

test('inherited Kyoto facilities and Sento private stages coexist with world rules without multiplying or replacing either ledger',()=>{
 const g=fresh({isSento:true,isDeputy:true}),buildings=Object.fromEntries(D.buildings.map(row=>[row.id,20])),p=projection(g,[point(0,0)],{accessWindows:[{fromElapsedMs:0,toElapsedMs:null}],enhancementWindows:[{fromElapsedMs:0,toElapsedMs:null}]});p.base.initial={castleLevel:12,buildings};apply(g,p);const before=g.income(),privateStages=copy(g.state.sentoDevelopment),sharedLevels=g.effectiveBuildings();
 const changed=copy(p);changed.worldRules={version:1,revision:1,points:[point(0,0),point(1,1000,effects({gold:10,rice:30,wood:45,stone:45},-20))]};apply(g,changed);for(const key of D.resources)assert.equal(g.income().gross[key],Math.floor(before.gross[key]*(100+changed.worldRules.points[1].effects.production[key])/100));assert.deepEqual(g.effectiveBuildings(),sharedLevels);assert.deepEqual(g.state.sentoDevelopment,privateStages);assert.equal(g.buildingLevel('farm'),200);assert.equal(g.state.home,'sento_gosho');assert.equal(g.state.castles.kagoshima.owner,g.state.clan);
});

test('v2 custom rules separate research from construction and implement free recruitment plus extended production',()=>{
 const g=fresh(),baseIncome=g.income(),baseBuilding=g.costs('farm'),baseResearch=g.researchCost('commerce'),p=current(g,effects({gold:10000,rice:-100,wood:200,stone:125},-50,-100));p.worldRules.version=2;
 for(const point of p.worldRules.points)point.effects.researchCostPercent=point.revision?-100:0;apply(g,p);
 assert.equal(g.income().gross.gold,baseIncome.gross.gold*101);assert.equal(g.income().gross.rice,0);assert.equal(g.income().gross.wood,baseIncome.gross.wood*3);assertPrice(baseBuilding,g.costs('farm'),-50);assertPrice(baseResearch,g.researchCost('commerce'),-100);assert.deepEqual(g.recruitTroopCost(20000),{gold:0,rice:0,wood:0,stone:0});assert.equal(g.recruitmentBudget().affordableMax,Math.min(20000,g.availableTroopCapacity()-g.state.troops));
 const before=copy(g.state.resources);assert(g.recruitTroops(100).ok);assert.deepEqual(g.state.resources,before);assert(g.research('commerce').ok);assert.deepEqual(g.state.resources,before);
 const prior=g.getCourtEstateProjection();for(const change of [v=>{v.worldRules.points[1].effects.researchCostPercent=-101;},v=>{v.worldRules.points[1].effects.production.gold=10001;},v=>{v.worldRules.points[1].effects.researchCostPercent='-100';},v=>{v.worldRules.points[1].effects.extra=1;},v=>{delete v.worldRules.points[1].effects.researchCostPercent;}]){const invalid=copy(p);change(invalid);assert.equal(g.setCourtEstateProjection(invalid).code,'COURT_ESTATE_PROJECTION_INVALID');assert.deepEqual(g.getCourtEstateProjection(),prior);}
});

test('upgrading a future timeline from v1 to v2 preserves local progress when past effects remain equivalent',()=>{
 const g=fresh({},0);g._advanceRealtime(20);const prior=projection(g,[point(0,0),point(1,5000,effects({rice:30},-20))],{asOfElapsedMs:60000});apply(g,prior);
 const next=copy(prior);next.worldRules.version=2;next.worldRules.revision=2;for(const entry of next.worldRules.points)entry.effects.researchCostPercent=entry.effects.constructionCostPercent;
 next.worldRules.points.push({...point(2,30000,effects({gold:200},-50),'custom_'+'b'.repeat(64)),effects:{...effects({gold:200},-50),researchCostPercent:-100}});assert.equal(g.courtEstateProjectionRequiresReplay(next,{fromElapsedMs:0}),false);
 const changed=copy(next);changed.worldRules.points[1].effects.researchCostPercent=-100;assert.equal(g.courtEstateProjectionRequiresReplay(changed,{fromElapsedMs:0}),true);
});

test('browser and server engines advertise the rule contract and remain byte identical',()=>{assert.equal(E.worldRulesVersion,2);assert.equal(fs.readFileSync(require.resolve('../engine.js'),'utf8'),fs.readFileSync(require.resolve('../server/game-engine.js'),'utf8'));});
console.log(JSON.stringify({ok:true,checks}));
