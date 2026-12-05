/* Fresh, bounded reads for titles, production and the 64-facility ledger. */
'use strict';
const assert=require('node:assert/strict');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('../tools/audit-economy.cjs');
const management=require('../management-model.js');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
const keys=D.buildings.map(building=>building.id);
const individual=(game,ids=keys)=>new Map(ids.map(id=>[id,game.costs(id)]));

test('every subset of eight paintings has the same evaluation as its highest painting alone',()=>{
  const officer={id:'test:officer',rank:'C',lead:61,valor:62,intellect:63,politics:64,skill:'farmer'};
  const state={officers:[officer.id,officer.id,'missing'],army:[officer.id],buildings:{farm:1},governors:{farm:officer.id}};
  for(let mask=0;mask<256;mask++){
    const ranks=D.ranks.filter((_,index)=>mask&(1<<index));
    state.officerVariants=ranks.map(rank=>officer.id+':'+rank).reverse();
    const highest=ranks.at(-1),expected=E.evaluateState({...state,officerVariants:highest?[officer.id+':'+highest]:[]},{officers:[officer]});
    state.officerVariants.push('missing:U',officer.id+':UNKNOWN',null,1,{},':U');
    assert.deepEqual(E.evaluateState(state,{officers:[officer]}),expected);
  }
  const base={officers:['',1],officerVariants:[':U','1:U']};
  const unusual=[{...officer,id:'',rank:'D'},{...officer,id:1,rank:'D'}];
  assert.deepEqual(E.evaluateState(base,{officers:unusual}),E.evaluateState({...base,officerVariants:[]},{officers:unusual}));
});

test('a full collection, same-length rank changes and replaced campaigns remain fresh and immutable',()=>{
  const game=fixture(16,100);game.state.officers=officers.map(officer=>officer.id);
  game.state.officerVariants=officers.flatMap(officer=>D.ranks.filter(rank=>game.canOwnOfficerVariant(officer.id,rank)).map(rank=>officer.id+':'+rank));
  const before=structuredClone(game.state),full=game.evaluation();
  const highest=game.state.officers.map(id=>{const rank=game.highestOwnedRank(id);return rank?id+':'+rank:null;}).filter(Boolean);
  assert.deepEqual(E.evaluateState({...game.state,officerVariants:highest},{officers}),full);
  assert.deepEqual(game.state,before);
  const id=officers.find(officer=>officer.lead<80&&game.canOwnOfficerVariant(officer.id,'U')).id;
  game.state.officers=[id];game.state.army=[id];game.state.governors={};game.state.officerVariants=[id+':D'];
  const lower=game.evaluation();game.state.officerVariants[0]=id+':U';assert(game.evaluation().score>lower.score);
  game.state={...game.state,officerVariants:[id+':D']};assert.deepEqual(game.evaluation(),lower);
});

test('batch facility prices match individual quotes for every role, queue and residence',()=>{
  for(const role of [{},{isAdmin:true},{isStaff:true},{isDeputy:true},{isSento:true},{isSento:true,isDeputy:true}]){
    const game=new E({officers,seed:532,clan:'島津家',...role});
    game.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
    const jobs=game.isSentoDomestic()?game.state.sentoDevelopment.jobs:game.state.jobs;
    jobs.push({kind:'building',id:'farm',targetLevel:3},{kind:'building',id:'farm',targetLevel:4},{kind:'research',id:'commerce',targetLevel:2});
    const ids=[...keys,'unknown','__proto__','farm'],before=structuredClone(game.state);
    assert.deepEqual(game.buildingCosts(ids),individual(game,ids));assert.deepEqual(game.state,before);
    jobs[1].targetLevel=5;assert.deepEqual(game.buildingCosts(ids),individual(game,ids));
    const copy=game.buildingCosts(['farm']);
    if(game.isAdmin||game.isSentoDomestic()){assert.equal(copy.get('farm'),null);copy.set('farm',{gold:-1});}
    else copy.get('farm').gold=-1;
    assert.deepEqual(game.buildingCosts(['farm']),individual(game,['farm']));
    if(game.canManageRetainedDomestic()){
      game.state.buildings.farm=17;assert(game.setDomesticBase('kagoshima').ok);
      assert.deepEqual(game.buildingCosts(ids),individual(game,ids));assert(game.setDomesticBase('sento_gosho').ok);
      assert.deepEqual(game.buildingCosts(ids),individual(game,ids));
    }
  }
});

test('one facility ledger scans ownership and reads world rules once, while completed rows need neither',()=>{
  const game=fixture(16,100),reference=management.facilityRows(game,D.buildings),before=structuredClone(game.state);
  const count=game.upgradeCastleCount.bind(game),rules=game.getWorldRuleEffects.bind(game);let ownershipReads=0,ruleReads=0;
  game.upgradeCastleCount=()=>{ownershipReads++;return count();};
  game.getWorldRuleEffects=()=>{ruleReads++;return rules();};
  assert.deepEqual(management.facilityRows(game,D.buildings),reference);assert.equal(ownershipReads,1);assert.equal(ruleReads,1);
  assert.deepEqual(game.state,before);
  ownershipReads=ruleReads=0;assert.deepEqual(game.buildingCosts([]),new Map());assert.equal(ownershipReads,0);assert.equal(ruleReads,0);
  for(const building of D.buildings)game.state.buildings[building.id]=32;
  const rows=management.facilityRows(game,D.buildings);assert(rows.every(row=>row.status==='complete'));
  assert.equal(ownershipReads,0);assert.equal(ruleReads,0);
});

test('ownership, world-law boundaries, direct queue edits and imported state affect the next price',()=>{
  const game=fixture(8,1),id=D.castles.find(castle=>game.canOwnCastle(castle.id)&&game.state.castles[castle.id].owner!==game.state.clan).id;
  const initial=game.buildingCosts(['farm']).get('farm');
  game.state.castles[id].owner=game.state.clan;const expanded=game.buildingCosts(['farm']).get('farm');assert.equal(expanded.gold,initial.gold*2);
  game.state.castles[id].owner='在地衆';assert.deepEqual(game.buildingCosts(['farm']).get('farm'),initial);
  const neutral={production:{gold:0,rice:0,wood:0,stone:0},constructionCostPercent:0,recruitCostPercent:0};
  const law={...neutral,constructionCostPercent:-20};
  const projection={version:1,campaignId:game.state.walking.campaignId,revision:1,proof:'read-batching-world-rule',asOfElapsedMs:20000,accessWindows:[],base:{id:'kyoto_gosho',revision:0,createdElapsedMs:0,initial:{castleLevel:1},history:[],jobs:[]},worldRules:{version:1,revision:1,points:[{revision:0,effectiveElapsedMs:0,planId:'neutral',effects:neutral},{revision:1,effectiveElapsedMs:10000,planId:'discount',effects:law}]}};
  assert(game.setCourtEstateProjection(projection).ok);
  game.state.realtime.elapsed=9.999;assert.deepEqual(game.buildingCosts(['farm']).get('farm'),initial);
  game.state.realtime.elapsed=10;assert.equal(game.buildingCosts(['farm']).get('farm').gold,Math.ceil(initial.gold*.8));
  game.state.jobs=[{kind:'building',id:'farm',targetLevel:9}];const queued=game.buildingCosts(['farm']).get('farm');
  game.state.jobs[0].targetLevel=10;assert(game.buildingCosts(['farm']).get('farm').gold>queued.gold);
  game.state=structuredClone(game.state);game.state.jobs=[];assert.deepEqual(game.buildingCosts(),individual(game));
});

console.log(`${checks} engine batching/freshness groups passed. A 64-facility ledger uses one ownership scan and one world-rule read.`);
