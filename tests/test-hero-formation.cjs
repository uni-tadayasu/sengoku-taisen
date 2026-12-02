'use strict';
const assert=require('node:assert/strict');
const H=require('../hero-model.js'),{SengokuEngine:E}=require('../engine.js');
const copy=structuredClone;
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function game(){
 const g=new E({seed:123,officers:[]});
 g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
 g._cpuTurn=()=>[];assert(g.createHero({name:'千秋'}).ok);return g;
}
test('old characters migrate to zero assigned soldiers and invalid troop balances reject',()=>{
 const g=game(),old=JSON.parse(g.exportSave());delete old.state.hero.troops;
 const loaded=E.fromSave(old,[]);assert.equal(loaded.state.hero.troops,0);
 for(const troops of [-1,.5,'1',null,Infinity,100000001]){
  const raw=copy(old);raw.state.hero.troops=troops;assert.throws(()=>E.fromSave(raw,[]));
 }
 const before=copy(g.state),formation=g.getHeroStatus().formation;
 assert.deepEqual(formation,{troops:0,availableTroops:3400,maxTroops:3400,canEdit:true,reason:'',commandCost:1});
 assert.deepEqual(g.state,before);
});
test('assignment and release conserve soldiers and upkeep while reserving their return capacity',()=>{
 const g=game(),before=g.maintenance(),capacity=g.availableTroopCapacity(),revision=g.state.hero.revision;
 const quote=g.heroFormationQuote(1200);
 assert(quote.ok);assert.equal(quote.from,'army');assert.equal(quote.to,'hero');assert.equal(quote.troops,1200);
 assert(g.setHeroTroops(1200).ok);
 assert.equal(g.state.troops,2200);assert.equal(g.state.hero.troops,1200);assert.equal(g.state.command,2);
 assert.equal(g.availableTroopCapacity(),capacity-1200);assert.equal(g.troopTransportCapacity(),100000000-1200);
 assert.equal(g.maintenance().totalTroops,before.totalTroops);assert.deepEqual(g.maintenance().troopUpkeep,before.troopUpkeep);
 assert.equal(g.maintenance().troops.hero,1200);assert.equal(g.state.hero.revision,revision+1);
 const snapshot=copy(g.state),same=g.setHeroTroops(1200);assert(same.ok);assert.equal(same.changed,false);assert.deepEqual(g.state,snapshot);
 const loaded=E.fromSave(g.exportSave(),[]);assert.equal(loaded.state.hero.troops,1200);assert.equal(loaded.state.troops,2200);
 assert(loaded.setHeroTroops(600).ok);assert.equal(loaded.state.troops,2800);assert.equal(loaded.state.hero.troops,600);
 assert(loaded.setHeroTroops(0).ok);assert.equal(loaded.state.troops,3400);assert.equal(loaded.state.hero.troops,0);
 assert.equal(loaded.maintenance().totalTroops,before.totalTroops);
});
test('failed changes are atomic and soldiers can only move between the character and main army',()=>{
 const g=game(),before=copy(g.state);
 for(const troops of [-1,.5,'20',100000001,3401]){assert.equal(g.setHeroTroops(troops).ok,false);assert.deepEqual(g.state,before);}
 assert.equal(g.transferTroops('castle:'+g.state.home,'hero',100).code,'INVALID_HERO_TROOP_ENDPOINT');assert.deepEqual(g.state,before);
 assert(g.setHeroTroops(500).ok);const assigned=copy(g.state);
 assert.equal(g.transferTroops('hero','castle:'+g.state.home,100).code,'INVALID_HERO_TROOP_ENDPOINT');assert.deepEqual(g.state,assigned);
 g.state.command=0;const exhausted=copy(g.state);assert.equal(g.getHeroStatus().formation.canEdit,false);
 assert.equal(g.setHeroTroops(0).ok,false);assert.deepEqual(g.state,exhausted);
});
test('a deployed character keeps its formation through patrol, reload and ordinary recall',()=>{
 const g=game();assert(g.setHeroTroops(700).ok);const army=g.state.troops;
 assert(g.deployHero('field','osaka').ok);
 assert.equal(g.getHeroStatus().formation.canEdit,false);assert.equal(g.getHeroStatus().deployment.troops,700);
 const summary=H.publicSummary(g.state.hero,g,g.state);assert.equal(summary.troops,700);assert.equal(summary.deployment.troops,700);
 const deployed=copy(g.state);assert.equal(g.setHeroTroops(0).ok,false);assert.equal(g.setHeroTroops(800).ok,false);assert.deepEqual(g.state,deployed);
 const loaded=E.fromSave(g.exportSave(),[]);loaded._cpuTurn=()=>[];loaded._advanceRealtime(30);
 const xp=loaded.getHeroStatus().deployment.xpReady;assert(xp>0);assert(loaded.recallHero().ok);
 assert.equal(loaded.state.hero.troops,700);assert.equal(loaded.state.troops,army);assert.equal(loaded.state.hero.xp,xp);
 const returned=copy(loaded.state);assert.equal(loaded.recallHero().ok,false);assert.deepEqual(loaded.state,returned);
});
test('returning reserved soldiers works above recruitment capacity without overflowing the ownership ceiling',()=>{
 const g=game();g.state.troops=100000000;
 assert(g.setHeroTroops(50000000).ok);assert.equal(g.availableTroopCapacity(),0);assert.equal(g.troopTransportCapacity(),50000000);
 const full=copy(g.state);assert.equal(g.recruitTroops(1).ok,false);assert.equal(g.transferTroops('castle:'+g.state.home,'army',1).ok,false);assert.deepEqual(g.state,full);
 assert(g.heroFormationQuote(0).ok);assert(g.setHeroTroops(0).ok);
 assert.equal(g.state.troops,100000000);assert.equal(g.state.hero.troops,0);
});
test('both complete recalls include deployed character soldiers exactly once and reject overflow atomically',()=>{
 for(const mode of ['holdings','map']){
  const g=game();assert(g.setHeroTroops(1000).ok);assert(g.deployHero('map','azuchi').ok);g._advanceRealtime(30);
  const total=g.maintenance().totalTroops,xp=g.getHeroStatus().deployment.xpReady;
  const quote=mode==='map'?g.mapTroopRecallQuote():g.troopRecallQuote();assert(quote.ok);
  assert.equal(quote.sources.filter(row=>row.kind==='hero').length,1);
  const result=mode==='map'?g.recallAllMapTroops({confirmationKey:quote.confirmationKey}):g.recallAllTroops({confirmationKey:quote.confirmationKey});
  assert(result.ok);assert.equal(g.state.troops,quote.destinationAfter);assert.equal(g.state.hero.troops,0);assert.equal(g.state.hero.deployment,null);assert.equal(g.state.hero.xp,xp);
  assert.equal(g.maintenance().totalTroops,total);
 }
 const g=game();g.state.troops=100000000;assert(g.setHeroTroops(1000).ok);assert(g.deployHero('field','osaka').ok);
 const before=copy(g.state);assert.equal(g.recallAllMapTroops().code,'TROOP_CAPACITY');assert.deepEqual(g.state,before);
});
test('cycle settlement returns the formation to the main army and a new residence cannot carry the troop pool',()=>{
 const g=game(),army=g.state.troops;assert(g.setHeroTroops(800).ok);assert(g.deployHero('map','azuchi').ok);
 g._settleCycle(1);assert.equal(g.state.troops,army);assert.equal(g.state.hero.troops,0);assert.equal(g.state.hero.deployment,null);
 assert(g.setHeroTroops(600).ok);const remaining=g.state.troops,xp=g.state.hero.xp;
 assert(g.relocateResidence('inuyama',{role:'lord'}).ok);assert.equal(g.state.hero.troops,0);assert.equal(g.state.hero.xp,xp);assert(g.state.troops<=remaining);
});
test('monthly shortages reduce assigned soldiers with a durable one-time receipt and tracking stock',()=>{
 const g=game();g.state.troops=30000;assert(g.setHeroTroops(29000).ok);
 g.state.resources.rice=0;g.state.buildings.farm=1;g.state.buildings.market=1;g.state.turn=1;
 const total=g.maintenance().totalTroops,before=g.state.hero.troops,finish=g.beginUpkeepTracking();
 const result=g.settleMonthlyUpkeep(),journal=finish();
 assert(result.changed);assert.equal(g.state.troops,0);assert(g.state.hero.troops<before);
 const removed=before-g.state.hero.troops;assert.equal(g.state.upkeep.heroReductions,removed);
 assert.equal(result.allocations.find(row=>row.kind==='hero').removed,removed);
 assert.equal(g.maintenance().totalTroops,total-result.removed);assert.equal(journal.records.length,1);
 assert.equal(journal.records[0].before.hero,before);assert.equal(journal.records[0].after.hero,g.state.hero.troops);
 const after=copy(g.state);assert.equal(g.settleMonthlyUpkeep().removed,0);assert.deepEqual(g.state,after);
 const loaded=E.fromSave(g.exportSave(),[]);assert.equal(loaded.state.hero.troops,g.state.hero.troops);assert.equal(loaded.state.upkeep.heroReductions,removed);
 for(const heroReductions of [-1,.5,'1'])assert.throws(()=>E.normalizeUpkeepState({...g.state.upkeep,heroReductions},g.state.turn));
});
console.log('PASS personal character formations: '+checks+' scenario groups');
