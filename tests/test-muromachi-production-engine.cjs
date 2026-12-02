'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
globalThis.window=globalThis;require('../officers-data.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const officers=globalThis.SENGOKU_OFFICERS,cap=E.ASSET_CAP,keys=[...D.resources,'magatama'];
const zero=()=>Object.fromEntries(keys.map(key=>[key,0]));
const collected={collect:true};
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
function fresh(options={}){
 const game=new E({officers,clan:'上杉家',seed:125,isSecondaryOperator:true,productionOverflow:collected,...options});
 game.state.troops=0;game._cpuTurn=()=>[];return game;
}
function full(game){for(const key of D.resources)game.state.resources[key]=cap;game.state.magatama=cap;return game;}
function state(game){return JSON.parse(game.exportSave()).state;}
function reload(game,remainders){const next=E.fromSave(game.exportSave(),officers,{isSecondaryOperator:true,productionOverflow:{collect:true,initialRemainders:remainders}});next._cpuTurn=()=>[];return next;}
function near(actual,expected,label){assert(Math.abs(actual-expected)<1e-7,label+': '+actual+' vs '+expected);}

test('only each full resource produces a separate equal-per-recipient amount',()=>{
 const game=full(fresh()),income=game.income();game.state.resources.rice=1000;game.state.resources.stone=2000;
 game._advanceRealtime(30);const receipt=game.takeProductionOverflow();
 assert.deepEqual(receipt.amounts,{gold:Math.floor(income.operatingNet.gold/2),rice:0,wood:Math.floor(income.operatingNet.wood/2),stone:0,magatama:0});
 for(const key of ['gold','wood'])near(receipt.remainders[key],income.operatingNet[key]/2%1,key+' fractional surplus');assert.equal(game.state.resources.gold,cap);assert.equal(game.state.resources.wood,cap);
 assert.equal(game.state.resources.rice,1000+Math.floor(income.operatingNet.rice/2));
 assert.deepEqual(game.takeProductionOverflow().amounts,zero(),'draining does not replay a receipt');
});

test('a cap crossing fills the source gap before distributing the remainder',()=>{
 const game=full(fresh()),rate=game.income().operatingNet.gold;game.state.resources.gold=cap-10;
 game._advanceRealtime(3);const receipt=game.takeProductionOverflow(),surplus=rate*3/60-10;
 assert.equal(game.state.resources.gold,cap);assert.equal(receipt.amounts.gold,Math.floor(surplus));near(receipt.remainders.gold,surplus-Math.floor(surplus),'cap crossing fraction');
});

test('spending below the cap suspends that asset while preserving its fractional carry',()=>{
 const game=full(fresh()),rate=game.income().operatingNet.gold,shortTick=45/rate;game._advanceRealtime(shortTick);
 const first=game.takeProductionOverflow();assert.equal(first.amounts.gold,0);near(first.remainders.gold,.75,'initial fractional production');
 game.state.resources.gold-=100;game._advanceRealtime(1);const paused=game.takeProductionOverflow();assert.equal(paused.amounts.gold,0);near(paused.remainders.gold,first.remainders.gold,'carry while rebuilding reserve');
 const productionCarry=game.state.realtime.incomeRemainders.gold;game.state.resources.gold=cap;game._advanceRealtime(shortTick);const resumed=game.takeProductionOverflow(),expected=1.5+productionCarry;assert.equal(resumed.amounts.gold,Math.floor(expected));near(resumed.remainders.gold,expected%1,'carry after resuming');
});

test('one long interval and short ticks with trusted reloads yield identical totals',()=>{
 const baseline=full(fresh()),long=reload(baseline,zero());let short=reload(baseline,zero()),total=zero(),remainders=zero();
 long._advanceRealtime(29.9);const expected=long.takeProductionOverflow();
 for(let i=0;i<299;i++){
  short._advanceRealtime(.1);const receipt=short.takeProductionOverflow();for(const key of keys)total[key]+=receipt.amounts[key];remainders=receipt.remainders;
  if(i%7===0)short=reload(short,remainders);
 }
 assert.deepEqual(total,expected.amounts);for(const key of keys)near(remainders[key],expected.remainders[key],key+' fractional carry');
 assert.deepEqual(short.state.resources,long.state.resources);
});

test('overflow uses the existing operating net after upkeep and surplus adjustment',()=>{
 const game=full(fresh());for(const key of Object.keys(game.state.muromachiDevelopment.buildings))game.state.muromachiDevelopment.buildings[key]=128;
 const income=game.income();assert(income.gross.gold>income.operatingNet.gold);assert(income.surplusAdjustment.gold>0);
 game._advanceRealtime(30);const receipt=game.takeProductionOverflow();
 for(const key of D.resources){assert.equal(receipt.amounts[key],Math.floor(income.operatingNet[key]/2));assert(receipt.amounts[key]<income.gross[key]/2);}
});

test('negative production neither distributes nor consumes previously accumulated carry',()=>{
 const game=full(fresh({productionOverflow:{collect:true,initialRemainders:{gold:.7,rice:.2}}}));game.state.troops=10000000;
 const income=game.income();assert(income.operatingNet.gold<0);assert(income.operatingNet.rice<0);
 game._advanceRealtime(1,{rebalanceTroops:false});const receipt=game.takeProductionOverflow();assert.equal(receipt.amounts.gold,0);assert.equal(receipt.amounts.rice,0);assert.equal(receipt.remainders.gold,.7);assert.equal(receipt.remainders.rice,.2);assert(game.state.resources.gold<cap);
});

test('monthly magatama distributes only its uncredited part and never ordinary rewards',()=>{
 const game=full(fresh());game.state.magatama=cap-7;
 game._gain({gold:9000,rice:9000,wood:9000,stone:9000});assert.deepEqual(game.takeProductionOverflow().amounts,zero());
 game._advanceRealtime(60);assert.equal(game.takeProductionOverflow().amounts.magatama,D.gacha.monthlyReward-7);assert.equal(game.state.magatama,cap);
 game._gain({magatama:120});assert.equal(game.takeProductionOverflow().amounts.magatama,0);
 game.applyGift({gold:100,magatama:100},'overflow-does-not-recurse');assert.deepEqual(game.takeProductionOverflow().amounts,zero());
 game._advanceMonth();assert.equal(game.takeProductionOverflow().amounts.magatama,D.gacha.monthlyReward);
});

test('the collector stays opt-in and can never restore itself from a save',()=>{
 const game=full(fresh({productionOverflow:undefined}));game._advanceRealtime(60);assert.deepEqual(game.takeProductionOverflow(),{amounts:zero(),remainders:zero()});
 const raw=JSON.parse(game.exportSave());raw.state.productionOverflow={collect:true,amounts:{gold:cap},initialRemainders:{gold:.9}};
 const restored=E.fromSave(raw,officers,{isSecondaryOperator:true});restored._cpuTurn=()=>[];restored._advanceRealtime(1);assert.deepEqual(restored.takeProductionOverflow(),{amounts:zero(),remainders:zero()});assert.equal(state(restored).productionOverflow,undefined);
 const authorized=full(fresh());authorized._advanceRealtime(.1);assert.equal(state(authorized).productionOverflow,undefined);assert.equal(JSON.parse(authorized.exportSave()).productionOverflow,undefined);
});

test('ordinary lords, 法皇, and a revoked 上皇 cannot generate distribution',()=>{
 for(const role of [{isSecondaryOperator:false},{isSecondaryOperator:false,isSento:true}]){const game=full(fresh(role));game._advanceRealtime(60);assert.deepEqual(game.takeProductionOverflow().amounts,zero());}
 const dismissed=full(fresh());dismissed._advanceRealtime(.1);dismissed.takeProductionOverflow();assert(dismissed.setRoleAccess({}).ok);dismissed._advanceRealtime(60);assert.deepEqual(dismissed.takeProductionOverflow().amounts,zero());
});

test('observing overflow preserves the source game state and existing cap behavior',()=>{
 const base=full(fresh()),plain=E.fromSave(base.exportSave(),officers,{isSecondaryOperator:true}),observed=reload(base,zero());plain._cpuTurn=()=>[];
 for(const seconds of [.01,2.75,28,37,121]){plain._advanceRealtime(seconds);observed._advanceRealtime(seconds);observed.takeProductionOverflow();}
 assert.deepEqual(state(observed),state(plain));
});

test('trusted carry inputs are validated and detached from caller mutation',()=>{
 for(const initialRemainders of [[],{gold:-.1},{wood:1},{rice:NaN},{gold:Infinity},{rice:'0.2'},{tokens:.5}])assert.throws(()=>fresh({productionOverflow:{collect:true,initialRemainders}}),/端数/);
 const initial={gold:.25},game=fresh({productionOverflow:{collect:true,initialRemainders:initial}});initial.gold=.9;
 const receipt=game.takeProductionOverflow();assert.equal(receipt.remainders.gold,.25);receipt.remainders.gold=.8;receipt.amounts.gold=cap;assert.equal(game.takeProductionOverflow().remainders.gold,.25);assert.deepEqual(game.takeProductionOverflow().amounts,zero());
});

function withLargeProduction(game){
 const income=game._operatingIncome();
 game._operatingIncome=()=>({...income,operatingNet:Object.fromEntries(D.resources.map(key=>[key,cap*3]))});
 return game;
}

test('large accumulated output cannot exceed one recipient depot per replay',()=>{
 const game=withLargeProduction(full(fresh()));
 game._advanceRealtime(30);const receipt=game.takeProductionOverflow();
 for(const key of D.resources){assert.equal(receipt.amounts[key],cap);assert(Number.isSafeInteger(receipt.amounts[key]));assert(receipt.remainders[key]>=0&&receipt.remainders[key]<1);}
});

const clock=elapsedMs=>({id:'world-v1',elapsedMs,running:true,speed:1});
const proof=game=>game.exportSnapshot().productionEvidence;
test('automatic evidence records a real local purchase before the next cloud save',()=>{
 const game=full(fresh({productionOverflow:undefined}));assert(game.applyWorldClock(clock(0)).ok);const baseline=proof(game);
 assert(game.upgrade('farm').ok);assert(game.state.resources.gold<cap);assert(game.applyWorldClock(clock(1000)).ok);assert(game.state.resources.gold<cap);
 const evidence=proof(game);assert.equal(evidence.id,baseline.id);assert.equal(evidence.fromElapsedMs,0);assert.equal(evidence.throughElapsedMs,1000);assert.equal(evidence.clockId,'world-v1');assert.equal(evidence.campaignId,game.state.walking.campaignId);assert.equal(evidence.amounts.gold,0);assert.equal(evidence.remainders.gold,0);
 assert.deepEqual(game.takeProductionOverflow().amounts,zero(),'automatic evidence never enables the explicit replay collector');
});

test('small local spending reduces evidence even when the reserve fills again',()=>{
 const game=full(fresh());game.applyWorldClock(clock(0));game.exportSave();const rate=game.income().operatingNet.gold;
 game._pay({gold:100});game.applyWorldClock(clock(30000));assert.equal(game.state.resources.gold,cap);
 const first=proof(game);assert.equal(first.amounts.gold,Math.floor(rate/2-100));near(first.remainders.gold,rate/2-100-first.amounts.gold,'spend-refill fraction');
 assert.deepEqual(proof(game),first,'repeated exports do not drain the evidence');game.takeProductionOverflow();assert.deepEqual(proof(game),first,'draining replay amounts cannot drain cumulative evidence');
 game.applyWorldClock(clock(45000));const next=proof(game);assert.equal(next.id,first.id);assert.equal(next.fromElapsedMs,first.fromElapsedMs);assert.equal(next.throughElapsedMs,45000);near(next.amounts.gold+next.remainders.gold-first.amounts.gold-first.remainders.gold,rate/4,'delta between accepted exports');
});

test('a new runtime rejects imported evidence and starts a new epoch at its saved clock',()=>{
 const game=full(fresh());game.applyWorldClock(clock(0));game.applyWorldClock(clock(1000));const prior=proof(game),raw=game.exportSnapshot();
 raw.productionEvidence.amounts.gold=Number.MAX_SAFE_INTEGER;raw.productionEvidence.remainders.gold=.9;
 const restored=E.fromSave(raw,officers,{isSecondaryOperator:true}),next=proof(restored);
 assert.notEqual(next.id,prior.id);assert.equal(next.fromElapsedMs,1000);assert.equal(next.throughElapsedMs,1000);assert.deepEqual(next.amounts,zero());assert.deepEqual(next.remainders,zero());
 const unprivileged=E.fromSave(raw,officers);assert.equal(proof(unprivileged),undefined,'a supplied title/proof does not grant the runtime role');
});

test('server replays can suppress exported evidence without suppressing their collector',()=>{
 const game=full(fresh({productionEvidence:false}));game.applyWorldClock(clock(0));game.applyWorldClock(clock(30000));assert.equal(proof(game),undefined);assert(game.takeProductionOverflow().amounts.gold>0);
 const restored=E.fromSave(game.exportSave(),officers,{isSecondaryOperator:true,productionEvidence:false,productionOverflow:collected});restored.applyWorldClock(clock(40000));assert.equal(proof(restored),undefined);assert(restored.takeProductionOverflow().amounts.gold>0);
});

test('cumulative evidence continues beyond one depot and stays outside the game state',()=>{
 const game=withLargeProduction(full(fresh()));
 game.applyWorldClock(clock(0));game.applyWorldClock(clock(30000));const first=proof(game);assert(first.amounts.gold>cap);assert(Number.isSafeInteger(first.amounts.gold));
 game.applyWorldClock(clock(45000));const second=proof(game);assert.equal(second.id,first.id);assert(second.amounts.gold>first.amounts.gold);assert(Number.isSafeInteger(second.amounts.gold));assert.equal(game.state.productionEvidence,undefined);
 second.amounts.gold=0;assert(proof(game).amounts.gold>cap,'exported evidence is detached from internal counters');
 assert(game.setRoleAccess({}).ok);assert.equal(proof(game),undefined);assert(game.setRoleAccess({isSecondaryOperator:true}).ok);assert.notEqual(proof(game).id,first.id);assert.deepEqual(proof(game).amounts,zero());
});

test('browser and server engines remain identical',()=>{
 assert.equal(fs.readFileSync(require.resolve('../engine.js'),'utf8'),fs.readFileSync(require.resolve('../server/game-engine.js'),'utf8'));
});
console.log(JSON.stringify({ok:true,checks}));
