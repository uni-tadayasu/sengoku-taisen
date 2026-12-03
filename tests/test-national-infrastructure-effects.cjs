'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('../national-infrastructure-model.js'),R=require('../national-infrastructure-runtime.js');
const Travel=require('../travel.js'),H=require('../hero-model.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const scope={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),scope);
const officers=JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS));
const copy=structuredClone,T=20*M.DAY;
const game=options=>{const g=new E({officers,seed:27,...options});g._cpuTurn=()=>[];g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};return g;};
const project=(facilityId,extra={})=>({region:'東海',facilityId,level:20,targetLevel:0,startedAt:T,completesAt:T,createdAt:T,activeFrom:T,maintenanceUntil:T+M.DAY,previousMaintenanceUntil:T+M.DAY,history:[],investment:{gold:0,rice:0,wood:0,stone:0},renown:0,...extra});
const projection=(projects,extra={})=>({version:1,revision:1,serverNow:T,elapsedMs:0,speed:1,running:true,clockCoverageFrom:T,clockEvents:[{realMs:T,elapsedMs:0,running:true,speed:1}],projects,...extra});
const attach=(g,projects,extra={})=>{const p=projection(projects,extra);assert(g.setNationalInfrastructureProjection(p).ok);return p;};
const elapsed=g=>g.state.turn*60000+Math.round(g.state.realtime.elapsed*1000);
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}

test('regional production affects current income, respects expiry, and never directly mints stock',()=>{
  const g=game(),before=copy(g.state),base=g.income().gross;
  attach(g,[project('central_market'),project('common_fields'),project('logging_camp'),project('quarry')]);
  const effects=g.nationalInfrastructureEffects(),boosted=g.income().gross;
  for(const key of ['gold','rice','wood','stone'])assert.equal(boosted[key],Math.floor(base[key]*(1+effects[key+'Production'])));
  assert.deepEqual(g.state,before);
  assert.equal(R.forState(g.state,'edo').riceProduction,0);
  assert.equal(g.nationalInfrastructureEffects(undefined,M.DAY).riceProduction,0);
  assert.equal(g.nationalInfrastructureEffects(undefined,M.DAY-1).riceProduction,.05);
});

test('long production catch-up splits at construction and lease boundaries identically to small steps',()=>{
  const first=game(),second=game(),baseline=game();
  const p=project('common_fields',{createdAt:T+20000,activeFrom:T+20000,startedAt:T+20000,completesAt:T+20000,maintenanceUntil:T+40000,previousMaintenanceUntil:T+40000});
  attach(first,[p]);attach(second,[p]);
  const ordinary=baseline.income().operatingNet.rice;
  const active=first.nationalInfrastructureEffects(undefined,20000).riceProduction;
  const boostedGame=game();attach(boostedGame,[project('common_fields')]);const boosted=boostedGame.income().operatingNet.rice;
  assert(active>0);
  first._advanceRealtime(50,{rebalanceTroops:false,settleRepairs:false});
  for(let i=0;i<50;i++)second._advanceRealtime(1,{rebalanceTroops:false,settleRepairs:false});
  baseline._advanceRealtime(50,{rebalanceTroops:false,settleRepairs:false});
  assert.deepEqual(first.state.resources,second.state.resources);
  for(const key of D.resources)assert(Math.abs(first.state.realtime.incomeRemainders[key]-second.state.realtime.incomeRemainders[key])<1e-7);
  assert.equal(first.state.resources.rice,1000000+Math.trunc(ordinary*30/60+boosted*20/60));
  assert(first.state.resources.rice>baseline.state.resources.rice);
  assert.equal(first.nationalInfrastructureEffects().riceProduction,0);
});

test('clock speed changes and pauses preserve real lease windows during historical replay',()=>{
  const g=game();
  const events=[
    {realMs:T,elapsedMs:0,running:true,speed:1},
    {realMs:T+20000,elapsedMs:20000,running:false,speed:1},
    {realMs:T+40000,elapsedMs:20000,running:true,speed:2},
    {realMs:T+50000,elapsedMs:40000,running:true,speed:4}
  ];
  attach(g,[project('common_fields',{activeFrom:T+25000,maintenanceUntil:T+45000})],{serverNow:T+60000,elapsedMs:80000,speed:4,clockEvents:events});
  assert.equal(g.nationalInfrastructureEffects(undefined,19999).riceProduction,0);
  assert.equal(g.nationalInfrastructureEffects(undefined,20000).riceProduction,.05);
  assert.equal(g.nationalInfrastructureEffects(undefined,29999).riceProduction,.05);
  assert.equal(g.nationalInfrastructureEffects(undefined,30000).riceProduction,0);
  assert.equal(R.boundaryAfter(g,0),20000);
  assert.equal(R.boundaryAfter(g,20000),30000);
  const one=game(),split=game();
  const p=g.getNationalInfrastructureProjection();assert(one.setNationalInfrastructureProjection(p).ok);assert(split.setNationalInfrastructureProjection(p).ok);
  one._advanceRealtime(50,{rebalanceTroops:false,settleRepairs:false});
  for(let i=0;i<50;i++)split._advanceRealtime(1,{rebalanceTroops:false,settleRepairs:false});
  assert.deepEqual(one.state.resources,split.state.resources);
  // At a paused instant, elapsed time alone cannot identify the current real
  // instant. Current actions must use the latest authoritative sample.
  const paused=game();paused.state.realtime.elapsed=20;
  attach(paused,[project('infirmary',{activeFrom:T+22000,maintenanceUntil:T+30000})],{serverNow:T+35000,elapsedMs:20000,running:false,clockEvents:events.slice(0,2)});
  assert.equal(paused.nationalInfrastructureEffects().healingReduction,0);
  assert.equal(R.boundaryAfter(paused,20000),Infinity);
});

test('coverage, malformed snapshots, duplicates, and stale revisions cannot add benefits',()=>{
  const g=game(),p=attach(g,[project('highway')]);
  const expected=g.nationalInfrastructureEffects().marchReduction;
  for(const change of [
    {speed:3},{running:'yes'},{clockEvents:[{realMs:T,elapsedMs:0,running:1,speed:1}]},
    {clockEvents:[{realMs:T,elapsedMs:1,running:true,speed:1},{realMs:T+1,elapsedMs:0,running:true,speed:1}],serverNow:T+1},
    {clockEvents:[{realMs:T,elapsedMs:0,running:true,speed:1},{realMs:T,elapsedMs:0,running:true,speed:1}]},
    {projects:[project('highway'),project('highway')]},{projects:[project('unknown')]},
    {clockCoverageFrom:T+1}
  ])assert.equal(g.setNationalInfrastructureProjection({...p,...change}).ok,false);
  assert.equal(g.nationalInfrastructureEffects().marchReduction,expected);
  assert.equal(g.setNationalInfrastructureProjection({...p,revision:0,projects:[]}).ignored,true);
  assert.equal(g.nationalInfrastructureEffects().marchReduction,expected);
  assert(g.setNationalInfrastructureProjection({...p,revision:2,serverNow:T+30000,elapsedMs:30000,clockCoverageFrom:T+20000}).ok);
  assert.equal(g.nationalInfrastructureEffects(undefined,19999).marchReduction,0);
  assert.equal(g.nationalInfrastructureEffects(undefined,20000).marchReduction,expected);
  const supplied=g.getNationalInfrastructureProjection();supplied.projects[0].level=1;
  assert.equal(g.getNationalInfrastructureProjection().projects[0].level,20);
});

test('training, recovery and equipment use present regional support and charge their actual quote',()=>{
  const g=game();assert(g.createHero({name:'普請の稽古'}).ok);g.state.hero.hp=0;
  const before=g.getHeroStatus();attach(g,[project('training_ground'),project('infirmary'),project('public_smithy')]);
  const after=g.getHeroStatus();
  assert.equal(after.training.xp,Math.floor(before.training.xp*1.06));
  assert.equal(after.healing.cost.rice,Math.ceil(before.healing.hpGain*.94));
  const target=after.shop.find(item=>item.canBuy&&item.gold>0);
  assert(target);assert.equal(target.buyQuote.cost.gold,Math.ceil(target.gold*.94));
  const gold=g.state.resources.gold;assert(g.buyHeroEquipment(target.id).ok);assert.equal(gold-g.state.resources.gold,target.buyQuote.cost.gold);
  const upgrade=g.getHeroStatus().equipment.find(item=>item.upgradeQuote.ok);assert(upgrade);
  const stock=copy(g.state.resources),q=upgrade.upgradeQuote;assert(g.upgradeHeroEquipment(upgrade.slot).ok);
  for(const key of ['gold','wood','stone'])assert.equal(stock[key]-g.state.resources[key],q.cost[key]);
  const healing=g.getHeroStatus().healing,rice=g.state.resources.rice;assert(g.healHero().ok);
  assert.equal(rice-g.state.resources.rice,healing.cost.rice);assert.equal(g.state.hero.hp,healing.max);
});

test('patrol experience locks each earned unit to its own support period, not recall time',()=>{
  const g=game();assert(g.createHero({name:'巡察役'}).ok);assert(g.deployHero('map',g.state.home).ok);
  const unit=H.patrolRate(g.state.hero,'samurai').xpPerInterval;
  attach(g,[project('training_ground',{activeFrom:T+30000,maintenanceUntil:T+45000})]);
  g.state.turn=1;g.state.realtime.elapsed=0;
  const view=g.getHeroStatus().deployment;
  // Completed units begin at 0, 15, 30, 45 seconds. Exactly one has support.
  assert.equal(view.xpReady,Math.floor(unit*4+unit*.06));
  assert.equal(R.forState(g.state).heroExperience,0);
  const xp=g.state.hero.xp;assert(g.recallHero().ok);assert.equal(g.state.hero.xp-xp,view.xpReady);
  const renewed=game();assert(renewed.createHero({name:'遅い支援'}).ok);assert(renewed.deployHero('map',renewed.state.home).ok);
  renewed.state.turn=1;renewed.state.realtime.elapsed=0;
  attach(renewed,[project('training_ground',{activeFrom:T+59000})]);
  assert.equal(renewed.getHeroStatus().deployment.xpReady,unit*4,'A last-second renewal cannot boost all prior minutes.');
});

test('paid repair increases only affordable work and retains exact material accounting and max HP',()=>{
  const g=game({clan:'徳川家'}),id=g.state.home,row=g.state.castles[id],max=E.durabilityMax({castleId:id,level:row.level,wall:row.wall});
  row.durability={version:1,current:Math.floor(max/2),max,updatedElapsedMs:0};
  const base=g.repairQuote();attach(g,[project('fire_watch')]);const quote=g.repairQuote();
  assert.equal(quote.requestedHP,Math.floor(base.requestedHP*1.06));
  assert.equal(quote.cost.wood,Math.ceil(quote.repairedHP*.05));assert.equal(quote.cost.stone,Math.ceil(quote.repairedHP*.04));
  g.state.turn=1;const result=g.settleMonthlyRepairs();assert.equal(result.repairedHP,quote.repairedHP);
  assert.deepEqual(E.normalizeRepairState(g.state.repair,g.state.turn),g.state.repair);
  assert(g.state.castles[id].durability.current<=max);
  const reloaded=E.fromSave(g.exportSave(),officers,{infrastructureProjection:g.getNationalInfrastructureProjection()});
  assert.deepEqual(reloaded.state.repair,g.state.repair);
  assert.equal(reloaded.settleMonthlyRepairs().changed,false);
  const scarce=game({clan:'徳川家'});scarce.state.castles[id].durability={version:1,current:Math.floor(max/2),max,updatedElapsedMs:0};
  attach(scarce,[project('fire_watch')]);scarce.state.resources.wood=5;scarce.state.resources.stone=4;scarce.state.turn=1;
  assert.equal(scarce.settleMonthlyRepairs().repairedHP,100);assert.equal(scarce.state.resources.wood,0);assert.equal(scarce.state.resources.stone,0);
  const near=game({clan:'徳川家'});near.state.castles[id].durability={version:1,current:max-1,max,updatedElapsedMs:0};attach(near,[project('fire_watch')]);
  assert.equal(near.repairQuote().repairedHP,1);
});

test('movement benefits are fixed at departure and retain canonical travel on save/reload',()=>{
  const g=game();g.state.resources.rice=1000000;
  for(const c of g.adjacentTargets()){g.state.castles[c.id].troops=100;g.state.castles[c.id].wall=1;}
  const target=g.adjacentTargets()[0].id,ordinary=g.previewBattle(target,'balanced',500).travel;
  attach(g,[project('highway')]);const boosted=g.previewBattle(target,'balanced',500).travel;
  assert.equal(boosted.infrastructureReduction,.06);assert(boosted.durationMs<=ordinary.durationMs);
  const launched=g.departAttack(target,'balanced',500);assert(launched.accepted,launched.message);
  const arrival=launched.march.arrivesElapsedMs;
  g.setNationalInfrastructureProjection({...g.getNationalInfrastructureProjection(),revision:2,projects:[]});
  assert.equal(g.state.march.arrivesElapsedMs,arrival);
  const loaded=E.fromSave(g.exportSave(),officers);assert.equal(loaded.state.march.arrivesElapsedMs,arrival);
  assert.deepEqual(loaded.state.march.travel,boosted);
  for(const reduction of [-.01,.200001,NaN,Infinity])assert.equal(Travel.plan({sourceCastleId:'kiyosu',targetCastleId:'edo',infrastructureReduction:reduction}),null);
  const tampered=JSON.parse(g.exportSave());tampered.state.march.travel.infrastructureReduction=.2;assert.throws(()=>E.fromSave(tampered,officers));
});

test('account spending marker and state binding survive relocation, cycle and save reload',()=>{
  const g=game();assert(g.createHero({name:'本拠移転'}).ok);g.state.infrastructureSequence=17;
  attach(g,[project('training_ground',{region:'関東'})]);
  assert.equal(R.forState(g.state).heroExperience,0);const priorState=g.state;
  assert(g.relocateResidence('hachioji',{role:'lord'}).ok);
  assert.equal(g.state.infrastructureSequence,17);assert.equal(R.forState(g.state).heroExperience,.06);
  assert.equal(R.forState(priorState).heroExperience,0,'Detached state references must not borrow a new residence projection.');
  const base=H.trainingQuote(g.state.hero,copy(g.state)),supported=g.getHeroStatus().training;
  assert.equal(supported.xp,Math.floor(base.xp*1.06));
  g._settleCycle(1);assert.equal(g.state.infrastructureSequence,17);assert.equal(R.forState(g.state).heroExperience,.06);
  const save=JSON.parse(g.exportSave());assert.equal(save.state.infrastructureProjection,undefined);assert.equal(save.infrastructureProjection,undefined);
  save.state.infrastructureProjection=projection([project('common_fields')]);
  const noGrant=E.fromSave(save,officers);assert.deepEqual(noGrant.nationalInfrastructureEffects(),M.emptyEffects());
  const loaded=E.fromSave(g.exportSave(),officers,{infrastructureProjection:g.getNationalInfrastructureProjection()});
  assert.equal(loaded.state.infrastructureSequence,17);assert.equal(R.forState(loaded.state).heroExperience,.06);
});

console.log('National infrastructure effects: '+passed+' integration groups passed.');
