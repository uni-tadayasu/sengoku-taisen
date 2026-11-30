'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),Travel=require('../travel.js');
const roster={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),roster);
const officers=JSON.parse(JSON.stringify(roster.window.SENGOKU_OFFICERS));
const game=()=>{const g=new E({officers,seed:1});g._cpuTurn=()=>[];g.state.resources.rice=1000000;g.state.troops=7000;g.state.castles.okazaki.owner=g.state.clan;g.state.castles.inuyama.owner='在地衆';g.state.castles.inuyama.troops=100;g.state.castles.inuyama.wall=1;return g;};
const snapshot=g=>JSON.stringify(g.state);
let passed=0;function test(name,fn){fn();passed++;console.log('PASS '+name);}

test('a selected occupied origin drives previews and departure while home and garrisons stay intact',()=>{
 const g=game(),home=g.state.home,source='okazaki',target='inuyama',expected=Travel.plan({sourceCastleId:source,targetCastleId:target}),before=structuredClone(g.state);
 assert.notEqual(Travel.nearest(g.ownedCastleIds(),target).sourceCastleId,source);
 const preview=g.previewBattle(target,'balanced',500,source);assert(preview.ok,preview.message);assert.deepEqual(preview.travel,expected);
 const result=g.departAttack(target,'balanced',500,source);assert(result.accepted,result.message);assert.deepEqual(result.march.travel,expected);assert.equal(result.march.sourceCastleId,source);assert.equal(g.state.home,home);assert.equal(g.state.troops,before.troops-500);assert.equal(g.state.castles[source].troops,before.castles[source].troops);
});

test('omitting the origin retains automatic nearest-owned-territory selection',()=>{
 const g=game(),expected=Travel.nearest(g.ownedCastleIds(),'inuyama');
 assert.deepEqual(g.previewBattle('inuyama','balanced',500).travel,expected);
 assert.equal(g.departAttack('inuyama','balanced',500).march.sourceCastleId,expected.sourceCastleId);
});

test('invalid or unowned departure castles are refused without resource or state changes',()=>{
 for(const source of ['uchijo','missing',null,{},'__proto__']){const g=game(),before=snapshot(g);assert.equal(g.previewBattle('inuyama','balanced',500,source).code,'MARCH_SOURCE_UNAVAILABLE');assert.equal(g.departAttack('inuyama','balanced',500,source).code,'MARCH_SOURCE_UNAVAILABLE');assert.equal(snapshot(g),before);}
});

test('changing origin, army, tactic or troop count cannot send another force to an active target',()=>{
 const g=game();assert(g.assignArmy([g.state.officers[0]]).ok);const result=g.departAttack('inuyama','balanced',500,'okazaki');assert(result.accepted);assert(g.assignArmy([g.state.officers[1]]).ok);const before=snapshot(g);
 assert.equal(g.previewBattle('inuyama','assault',700,g.state.home).code,'TARGET_MARCHING');assert.equal(g.departAttack('inuyama','assault',700,g.state.home).code,'TARGET_MARCHING');assert.equal(snapshot(g),before);
 const replay=g.departAttack('inuyama','balanced',500,'okazaki');assert(replay.idempotent);assert.equal(replay.march.id,result.march.id);assert.equal(snapshot(g),before);
});

test('branch destinations preserve origin and direction and do not block a different branch',()=>{
 const g=game();for(const direction of ['north','east'])g.state.branches.push({id:'osaka_'+direction,parentCastleId:'osaka',direction,level:1,fallen:false});
 assert(g.assignArmy([g.state.officers[0]]).ok);const first=g.departBranchAttack('osaka_north','balanced',500,'okazaki');assert(first.accepted,first.message);assert.equal(first.march.sourceCastleId,'okazaki');assert.equal(first.march.travel.branchDirection,'north');
 assert(g.assignArmy([g.state.officers[1]]).ok);assert.equal(g.previewBranchBattle('osaka_north','balanced',600,g.state.home).code,'TARGET_MARCHING');const second=g.departBranchAttack('osaka_east','balanced',500,g.state.home);assert(second.accepted,second.message);assert.equal(g.getMarchStatuses().length,2);
});

test('a lost occupied source recalls its army once without cancelling another origin',()=>{
 const g=game();assert(g.assignArmy([g.state.officers[0]]).ok);const first=g.departAttack('inuyama','balanced',500,'okazaki');assert(first.accepted);assert(g.assignArmy([g.state.officers[1]]).ok);const second=g.departAttack('inabayama','balanced',500,g.state.home);assert(second.accepted);const before=g.state.troops;g.state.castles.okazaki.owner='在地衆';
 const receipts=g.resolveDueMarches();assert.equal(receipts.length,1);assert.equal(receipts[0].id,first.march.id);assert.equal(receipts[0].status,'cancelled');assert.equal(g.state.troops,before+500);assert.deepEqual(g.getMarchStatuses().map(m=>m.id),[second.march.id]);assert.deepEqual(g.resolveDueMarches(),[]);
});

test('selected origins survive saving and actual arrival, and cancelled targets can be chosen again',()=>{
 const g=game(),result=g.departAttack('inuyama','balanced',500,'okazaki');assert(result.accepted);const restored=E.fromSave(g.exportSave(),officers);restored._cpuTurn=()=>[];assert.equal(restored.getMarchStatus().sourceCastleId,'okazaki');for(let left=result.march.travel.durationMs/1000;left>0;){const step=Math.min(5,left);restored.tick(step);left-=step;}assert.equal(restored.state.marchHistory[0].status,'resolved');assert.equal(restored.state.marchHistory[0].sourceCastleId,'okazaki');
 const h=game(),m=h.departAttack('inuyama','balanced',500,'okazaki');h._cancelMarch('帰還',m.march.id);assert(h.previewBattle('inuyama','balanced',500,'okazaki').ok);
});

test('advisor and detailed analysis use the selected occupied origin',()=>{
 const g=game(),before=snapshot(g),advice=g.adviseBattle({mode:'castle',targetId:'inuyama',sourceCastleId:'okazaki'});assert(advice.ok,advice.message);assert.equal(advice.policy.sourceCastleId,'okazaki');assert.equal(advice.travel.sourceCastleId,'okazaki');assert.equal(g.battleAnalysis('inuyama','balanced',500,'okazaki').travel.sourceCastleId,'okazaki');assert.equal(snapshot(g),before);
});
console.log('Attack origin engine: '+passed+' scenarios passed.');
