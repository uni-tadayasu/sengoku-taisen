'use strict';
const assert=require('node:assert/strict');
const Advisor=require('../battle-advisor.js');
const {setup}=require('./helpers/dom-model.cjs');

const choice=extra=>({ok:true,tactic:'balanced',tacticName:'正攻法',troops:5000,winChance:85,estimatedLoss:100,foodCost:1650,attackPower:5500,defensePower:3500,approximate:true,reserveAfter:{troops:245000,rice:98350},...extra});
const candidates=()=>[
 choice({troops:2000,winChance:60,estimatedLoss:300,foodCost:750,reserveAfter:{troops:248000,rice:99250}}),
 choice(),
 choice({troops:250000,winChance:95,estimatedLoss:20000,foodCost:75150,reserveAfter:{troops:0,rice:24850}}),
 choice({tactic:'ambush',tacticName:'伏兵',troops:250000,winChance:95,estimatedLoss:18000,foodCost:82650,reserveAfter:{troops:0,rice:17350}})
];
const options=()=>({style:'balanced',fullForceTroops:250000,currentPlan:{troops:2000,tactic:'balanced'},targetName:'敵の所領',targetDescription:'勝利すると、この占領拠点を占領できます。'});
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}

test('selected and full-force forecasts survive tactic deduplication and the main safety threshold',()=>{
 const input=candidates(),before=JSON.stringify(input),advice=Advisor.compare(input,options());
 assert.equal(advice.troops,5000);assert.equal(advice.recommendation,'attack');
 assert.equal(advice.currentPlan.troops,2000);assert.equal(advice.currentPlan.winChance,60);assert.equal(advice.currentPlan.meetsGoal,false);
 assert.equal(advice.fullForce.ok,true);assert.equal(advice.fullForce.troops,250000);assert.equal(advice.fullForce.tactic,'ambush');
 assert.equal(advice.fullForce.reserveAfter.troops,0);assert.equal(advice.targetDescription,options().targetDescription);
 assert.equal(JSON.stringify(input),before);
 advice.currentPlan.reserveAfter.troops=0;advice.fullForce.reserveAfter.rice=0;
 assert.equal(JSON.stringify(input),before,'Comparison choices cannot mutate the caller’s candidate reserves');
});

test('an unaffordable full army stays unavailable instead of silently using fewer troops',()=>{
 const advice=Advisor.compare(candidates().slice(0,2),options());
 assert.equal(advice.ok,true);assert.equal(advice.fullForce.ok,false);assert.equal(advice.fullForce.troops,250000);
 assert.match(advice.fullForce.message,/250,000人/);assert.match(advice.fullForce.message,/兵糧/);
 const {host}=setup();host.innerHTML=Advisor.markup(advice);
 assert.equal(host.querySelector('[data-battle-advisor-choice="full-force"]'),null);
 assert.match(host.textContent,/全兵力250,000人で出陣できる案がありません/);
});

test('full force preserves exact large troop values and does not manufacture a winning estimate',()=>{
 const troopCount=100000000,advice=Advisor.compare([choice({troops:troopCount,winChance:30,estimatedLoss:30000000,foodCost:30000150,reserveAfter:{troops:0,rice:69999850}})],{fullForceTroops:troopCount});
 assert.equal(advice.fullForce.troops,troopCount);assert.equal(advice.fullForce.winChance,30);assert.equal(advice.recommendation,'prepare');assert.equal(advice.caution,true);
 assert.equal(Advisor.compare([],{fullForceTroops:troopCount}).ok,false);
});

test('current/full-force comparisons show troop costs, power, remaining troops and capture outcome',()=>{
 const {host}=setup(),advice=Advisor.compare(candidates(),options());host.innerHTML=Advisor.markup(advice,{action:'field-apply'});
 const comparison=host.querySelector('.battle-advisor-force');assert(comparison);
 assert.equal(comparison.querySelectorAll('tbody tr').length,3);
 for(const text of ['現在の編成','推奨案','全兵力','250,000人','0人','予想損失','予備兵','守備隊・派遣中の兵は含みません'])assert(comparison.textContent.includes(text),text);
 assert.match(host.textContent,/推定攻撃戦力 \/ 敵守備/);assert.match(host.textContent,/勝利すると、この占領拠点を占領できます/);
 const button=host.querySelector('[data-battle-advisor-choice="full-force"]');assert(button);assert.equal(button.dataset.battleAdvisorAction,'field-apply');
});

test('identical current, recommended and full armies share one comparison row and no redundant action',()=>{
 const selected=choice(),advice=Advisor.compare([selected],{fullForceTroops:selected.troops,currentPlan:{troops:selected.troops,tactic:selected.tactic}}),{host}=setup();
 host.innerHTML=Advisor.markup(advice);
 assert.equal(host.querySelector('.battle-advisor-force').querySelectorAll('tbody tr').length,1);
 assert.match(host.textContent,/現在の編成・推奨案・全兵力/);assert.equal(host.querySelector('[data-battle-advisor-choice="full-force"]'),null);
 const unchanged=Advisor.markup(choice());assert(!unchanged.includes('battle-advisor-force'));assert(!unchanged.includes('data-battle-advisor-choice'));
});

test('comparison labels and unavailable messages escape user-controlled text',()=>{
 const attack='\"><img src=x onerror=alert(1)>',advice=Advisor.compare([choice()],{...options(),targetDescription:attack,fullForceUnavailableMessage:attack,currentPlanUnavailableMessage:attack,currentPlan:{troops:2000,tactic:attack}}),{host}=setup();
 host.innerHTML=Advisor.markup(advice,{action:attack});assert.equal(host.querySelectorAll('img,[onerror]').length,0);assert(host.textContent.includes(attack));
});

test('adopting the full-force alternative re-evaluates the latest advice and refuses stale or blocked choices',()=>{
 const {host}=setup();let latest=Advisor.compare(candidates(),options()),applied=[],unavailable=0;
 Advisor.render(host,latest,{action:'field-apply'});
 const binding=Advisor.bind(host,{action:'field-apply',getAdvice:()=>latest,onApply:choice=>applied.push(choice),onUnavailable:()=>unavailable++});
 const button=host.querySelector('[data-battle-advisor-choice="full-force"]');
 latest=Advisor.compare(candidates().map(c=>c.troops===250000?{...c,foodCost:c.foodCost+10}:c),options());
 button.dispatchEvent({type:'click'});assert.equal(applied.length,1);assert.equal(applied[0],latest.fullForce);assert.equal(applied[0].foodCost,82660);
 latest=Advisor.compare(candidates().slice(0,2),options());button.dispatchEvent({type:'click'});assert.equal(applied.length,1);assert.equal(unavailable,1);
 latest={ok:false,message:'この相手は保護されています。',fullForce:choice()};button.dispatchEvent({type:'click'});assert.equal(applied.length,1);assert.equal(unavailable,2);
 latest=Advisor.compare(candidates(),options());Advisor.render(host,latest,{action:'field-apply',disabled:true});host.querySelector('[data-battle-advisor-choice="full-force"]').dispatchEvent({type:'click'});assert.equal(applied.length,1);
 binding.dispose();
});

console.log(`Full-force battle advisor: ${count} tests passed.`);
