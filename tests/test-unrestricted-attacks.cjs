'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const Travel=require('../travel.js');
const roster={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),roster);
const officers=JSON.parse(JSON.stringify(roster.window.SENGOKU_OFFICERS));
const copy=value=>structuredClone(value);
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
function game(options={}){
  const g=new E({officers,seed:1,...options});
  g._cpuTurn=()=>[];
  for(const resource of D.resources)g.state.resources[resource]=1000000;
  return g;
}
function weak(g,id){Object.assign(g.state.castles[id],{owner:'在地衆',troops:100,wall:1,level:1});}
function restore(g){const h=E.fromSave(g.exportSave(),officers);h._cpuTurn=()=>[];return h;}
function advance(g,seconds){
  const receipts=[];
  for(let left=seconds;left>1e-9;){const step=Math.min(left,1);receipts.push(...g.tick(step).marchResults);left-=step;}
  return receipts;
}

test('every eligible enemy castle is selectable regardless of region, while scouting remains adjacent',()=>{
  const g=game(),before=copy(g.state),targets=g.attackTargets(),ids=new Set(targets.map(c=>c.id));
  for(const id of ['uchijo','hirado','ishikawa']){
    assert(ids.has(id),id);
    assert(!g.adjacentTargets().some(c=>c.id===id),id);
    assert(g.previewBattle(id,'balanced',300).ok,id);
  }
  for(const c of D.castles)assert.equal(ids.has(c.id),(g.canOwnCastle(c.id)||c.id==='kagoshima')&&g.state.castles[c.id].owner!==g.state.clan,c.id);
  for(const id of [g.state.home,'edo','kyoto_gosho','sento_gosho'])assert(!ids.has(id),id);
  assert.equal(g.scout('uchijo').ok,false);
  assert.deepEqual(g.state,before,'enumeration, previews and rejected scouting do not mutate the campaign');
});

test('remote castle departure keeps distance timing, survives save reload and resolves only at arrival',()=>{
  const g=game();weak(g,'uchijo');g.random=()=>0;
  const near=g.previewBattle('inuyama','balanced',1500),far=g.previewBattle('uchijo','balanced',1500),before=copy(g.state);
  assert(far.ok);assert(far.travel.distanceKm>500);
  assert(far.travel.durationMs>near.travel.durationMs);
  const result=g.departAttack('uchijo','balanced',1500);
  assert(result.ok&&result.marching,result.message);
  assert.equal(result.march.travel.sourceCastleId,'kiyosu');
  assert.equal(result.march.travel.durationMs,far.travel.durationMs);
  assert.equal(g.state.troops,before.troops-1500);
  assert.equal(g.state.resources.rice,before.resources.rice-far.foodCost);
  assert.equal(g.state.command,before.command-1);
  assert.equal(g.state.castles.uchijo.owner,'在地衆');
  advance(g,7.25);
  const h=restore(g),remaining=h.getMarchStatus().remainingMs;
  assert.equal(remaining,result.march.travel.durationMs-7250);
  assert.deepEqual(h.state,g.state);
  advance(h,remaining/1000-.001);
  assert(h.state.march);assert.equal(h.state.stats.battles,before.stats.battles);
  const [receipt]=h.tick(.001).marchResults;
  assert.equal(receipt.status,'resolved');assert.equal(receipt.resolvedElapsedMs,result.march.arrivesElapsedMs);
  assert.equal(receipt.battle.castleId,'uchijo');assert(receipt.battle.won);
  assert.equal(h.state.castles.uchijo.owner,h.state.clan);
  assert.equal(h.state.stats.battles,before.stats.battles+1);
  const settled=copy(h.state);assert.deepEqual(h.resolveDueMarches(),[]);assert.deepEqual(h.state,settled);
  assert.deepEqual(restore(h).state,h.state);
});

test('the closest owned castle can launch without a road connection to the remote destination',()=>{
  const g=game();g.state.castles.himeji.owner=g.state.clan;
  assert(!g.castle('kiyosu').neighbors.includes('uchijo'));
  assert(!g.castle('himeji').neighbors.includes('uchijo'));
  const origin=Travel.plan({sourceCastleId:'himeji',targetCastleId:'uchijo'});
  assert(origin.distanceKm<Travel.plan({sourceCastleId:'kiyosu',targetCastleId:'uchijo'}).distanceKm);
  const result=g.departAttack('uchijo','balanced',300);
  assert(result.ok,result.message);assert.equal(result.march.sourceCastleId,'himeji');
  assert.equal(result.march.travel.distanceKm,origin.distanceKm);
  assert.equal(result.march.travel.durationMs,origin.durationMs);
});

test('remote branches can be deployed against before their parent and preserve the saved route',()=>{
  const g=game();weak(g,'osaka');g.random=()=>0;
  g.state.branches=[{id:'osaka_north',parentCastleId:'osaka',direction:'north',level:1,fallen:false}];
  assert(!g.adjacentTargets().some(c=>c.id==='osaka'));
  assert.equal(g.previewBattle('osaka','balanced',1500).code,'BRANCHES_REQUIRED');
  const result=g.departBranchAttack('osaka_north','balanced',1500);
  assert(result.ok&&result.marching,result.message);assert.equal(result.march.travel.branchDirection,'north');
  assert.equal(g.state.branches[0].fallen,false);
  const h=restore(g);
  assert.equal(h.getMarchStatus().targetBranchId,'osaka_north');
  assert.equal(h.getMarchStatus().travel.branchDirection,'north');
  assert.equal(h.getMarchStatus().remainingMs,result.march.travel.durationMs);
  const direct=game();weak(direct,'osaka');direct.random=()=>0;
  direct.state.branches=[{id:'osaka_north',parentCastleId:'osaka',direction:'north',level:1,fallen:false}];
  const battle=direct.attackBranch('osaka_north','balanced',1500);
  assert(battle.ok&&battle.battle.won,battle.message);
  assert.equal(direct.state.branches[0].fallen,true);
  assert.equal(direct.state.castles.osaka.owner,'在地衆');
  assert(direct.previewBattle('osaka','balanced',300).ok);
});

test('remote sorties retain friendly, alliance, protection, army and resource restrictions',()=>{
  for(const mutate of [
    g=>{g.state.castles.uchijo.owner=g.state.clan;},
    g=>{g.state.treaties[g.state.castles.uchijo.owner]=g.state.turn+5;},
    g=>{g.state.command=0;},
    g=>{g.state.resources.rice=0;},
    g=>{g.state.troops=299;},
    g=>{g.state.gameOver=true;}
  ]){
    const g=game();mutate(g);const before=copy(g.state);
    assert.equal(g.departAttack('uchijo','balanced',300).ok,false);assert.deepEqual(g.state,before);
  }
  for(const id of ['edo','kyoto_gosho','sento_gosho','missing']){
    const g=game(),before=copy(g.state);assert.equal(g.departAttack(id,'balanced',300).ok,false,id);assert.deepEqual(g.state,before);
  }
  const g=game();g.state.army=[];
  for(const id of ['uchijo','ishikawa','hirado'])assert(g.departAttack(id,'balanced',300).ok,id);
  const before=copy(g.state);assert.equal(g.departAttack('yuzuki','balanced',300).code,'MARCH_ACTIVE');assert.deepEqual(g.state,before);
});

test('strategy can target a remote castle directly without conquering excluded intervening regions',()=>{
  const g=game();weak(g,'uchijo');
  const compiled=g.compileStrategy('内城を目指す。近畿は攻めない。中国は攻めない。四国は攻めない。1回まで');
  assert(compiled.ok,compiled.message);assert(!g.adjacentTargets().some(c=>c.id==='uchijo'));
  const before=copy(g.state),decision=g.planStrategy(compiled.policy);
  assert.equal(decision.action,'attack',decision.reason);assert.equal(decision.castleId,'uchijo');
  assert(decision.travel.distanceKm>500);assert.deepEqual(g.state,before);
  const result=g.executeStrategy(compiled.policy,decision);
  assert(result.ok&&result.marching,result.message);assert.equal(result.march.targetCastleId,'uchijo');
});

test('strategy region goals and battle advice consider remote targets while enforcing exclusions',()=>{
  const g=game();for(const c of D.castles)if(c.region==='四国')weak(g,c.id);
  const compiled=g.compileStrategy('四国を目指す。東海は攻めない。1回まで');assert(compiled.ok);
  const decision=g.planStrategy(compiled.policy);assert.equal(decision.action,'attack',decision.reason);
  assert.equal(g.castle(decision.castleId).region,'四国');assert(!g.adjacentTargets().some(c=>c.id===decision.castleId));
  weak(g,'hirado');const advice=g.adviseBattle({mode:'castle',targetId:'hirado'});assert(advice.ok,advice.message);assert.equal(advice.targetId,'hirado');
});

console.log(`Unrestricted attacks: ${count} tests passed.`);
