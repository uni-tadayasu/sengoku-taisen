import assert from 'node:assert/strict';
import {
 INSEI_POLICIES,INSEI_DUTIES,INSEI_DECREES,INSEI_PROJECTS,
 initialInseiAccount,normalizeInseiAccount,authorityState,
 projectRequiredProgress,projectEffectBps,quoteInseiAction
} from './insei-catalog.js';
const copy=structuredClone,MAX=Number.MAX_SAFE_INTEGER,CORE=['gold','rice','wood','stone'];
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
const state=()=>({...initialInseiAccount(),activePolicies:[]});
const action=(kind,targetId,extra={})=>({kind,targetId,quantity:1,...extra});
const quote=(value,kind,targetId,extra={})=>quoteInseiAction(value,action(kind,targetId,extra));

test('all thirty-eight choices have unique catalog IDs, public descriptions, categories and real project destinations',()=>{
 assert.deepEqual([INSEI_POLICIES.length,INSEI_DUTIES.length,INSEI_DECREES.length,INSEI_PROJECTS.length],[8,12,12,6]);
 for(const rows of [INSEI_POLICIES,INSEI_DUTIES,INSEI_DECREES,INSEI_PROJECTS]){
  assert.equal(new Set(rows.map(row=>row.id)).size,rows.length);assert(Object.isFrozen(rows));
  for(const row of rows){assert(row.name&&row.description&&row.effect&&row.category);assert(row.tags.length);assert(Object.isFrozen(row));assert(Object.isFrozen(row.tags));}
 }
 for(const rows of [INSEI_DUTIES,INSEI_DECREES])for(const row of rows){assert(INSEI_PROJECTS.some(project=>project.id===row.projectId));const result=quote(state(),rows===INSEI_DUTIES?'duty':'decree',row.id);assert(result.authorityGained>0);assert.equal(result.projectChanges[0].id,row.projectId);}
 for(const row of INSEI_PROJECTS)assert(quote(state(),'project',row.id).projectChanges[0].progressGained>0);
 for(const row of INSEI_POLICIES)assert.deepEqual(quote(state(),'policy',row.id,{enabled:true}).cost,{gold:500});
});

test('version-one migration preserves the selected policy, earned authority and chronology without minting assets',()=>{
 const legacy={version:1,policyId:'culture',policyChangedDay:'2026-11-28',authority:1500,lastDay:'2026-11-28'},before=copy(legacy),migrated=normalizeInseiAccount(legacy);
 assert.deepEqual(legacy,before);assert.equal(migrated.version,2);assert.deepEqual(migrated.activePolicies,['culture']);assert.equal(migrated.authority,1500);assert.equal(migrated.lastDay,legacy.lastDay);
 assert(Object.values(migrated.projects).every(row=>row.level===0&&row.progress===0));assert(Object.values(migrated.stats).every(value=>value===0));assert(!Object.hasOwn(migrated,'resources'));assert(!Object.hasOwn(migrated,'magatama'));
 assert.deepEqual(normalizeInseiAccount(migrated),migrated);migrated.projects.academy.level=2;assert.equal(normalizeInseiAccount(legacy).projects.academy.level,0);
});

test('malformed saved policies, progress, counters and chronologies are rejected without sanitizing earned values',()=>{
 const mutations=[s=>{s.version=3;},s=>{s.authority=-1;},s=>{s.authority=1.5;},s=>{s.activePolicies=['balanced','balanced'];},s=>{s.activePolicies=['forged'];},s=>{delete s.projects.temples;},s=>{s.projects.unknown={level:0,progress:0};},s=>{s.projects.roads.level=-1;},s=>{s.projects.roads.level=.5;},s=>{s.projects.roads.progress=100;},s=>{s.projects.roads.progress=-1;},s=>{s.projects.roads.extra=true;},s=>{s.stats.actions=-1;},s=>{s.stats.extra=1;},s=>{s.lastDay='2026-02-30';},s=>{s.authorized=true;}];
 for(const mutate of mutations){const invalid=state();mutate(invalid);assert.throws(()=>normalizeInseiAccount(invalid),error=>error.code==='INSEI_ACCOUNT_INVALID');}
 const missingStats=state();delete missingStats.stats;assert.deepEqual(normalizeInseiAccount(missingStats).stats,initialInseiAccount().stats);
});

test('multiple policies can coexist and paid activation or free cessation never produces authority or project progress',()=>{
 let current=state();const initial=copy(current);
 for(const id of ['balanced','agriculture','roads']){const result=quote(current,'policy',id,{enabled:true});assert.deepEqual(result.cost,{gold:500});assert.deepEqual(result.reward,{});assert.equal(result.authorityGained,0);assert.deepEqual(result.projectChanges,[]);current=result.nextState;}
 assert.deepEqual(current.activePolicies,['balanced','agriculture','roads']);assert.deepEqual(current.projects,initial.projects);assert.equal(current.authority,0);
 const stopped=quote(current,'policy','agriculture',{enabled:false});assert.deepEqual(stopped.cost,{});assert.deepEqual(stopped.reward,{});assert.equal(stopped.authorityGained,0);assert.deepEqual(stopped.nextState.projects,initial.projects);assert.equal(stopped.nextState.stats.policyChanges,4);assert.equal(stopped.nextState.stats.actions,4);
 assert.throws(()=>quote(stopped.nextState,'policy','balanced',{enabled:true}),error=>error.code==='INSEI_POLICY_SELECTED');assert.throws(()=>quote(stopped.nextState,'policy','agriculture',{enabled:false}),error=>error.code==='INSEI_POLICY_SELECTED');
 assert.deepEqual(initial,state());
});

test('paid duties and declarations can repeat on the same day and authority continues beyond the former final tier',()=>{
 let current=state();current.lastDay='2026-11-28';current.authority=1490;
 const first=quote(current,'duty','audience'),second=quote(first.nextState,'duty','audience'),third=quote(second.nextState,'decree','peace'),fourth=quote(third.nextState,'decree','peace');
 assert.deepEqual(first.cost,second.cost);assert.equal(fourth.nextState.authority,1570);assert.equal(fourth.nextState.lastDay,'2026-11-28');assert.equal(fourth.nextState.stats.duties,2);assert.equal(fourth.nextState.stats.decrees,2);
 for(const [points,level,next] of [[0,1,100],[100,2,300],[300,3,700],[700,4,1500],[1500,5,2500],[2500,6,3500],[9500,13,10500]]){const value=authorityState(points);assert.equal(value.level,level);assert.equal(value.nextLevelAt,next);assert.equal(value.cap,null);assert.equal(value.totalLevels,null);}
});

test('bulk quotes freeze unit prices and effects at the reviewed state even when many project stages finish',()=>{
 const current=state();current.activePolicies=['learning'];current.projects.academy.progress=90;const before=copy(current),one=quote(current,'project','academy'),bulk=quote(current,'project','academy',{quantity:100});
 for(const key of CORE)assert.equal(bulk.cost[key]||0,(one.cost[key]||0)*100);
 for(const [key,value] of Object.entries(one.reward))assert.equal(bulk.reward[key],value*100);
 assert.equal(bulk.authorityGained,one.authorityGained*100);assert.equal(bulk.projectChanges[0].progressGained,one.projectChanges[0].progressGained*100);assert(bulk.projectChanges[0].levelsGained>1);assert.deepEqual(bulk.unit,one.unit);assert.deepEqual(current,before);
 const after=quote(bulk.nextState,'project','academy');assert(after.cost.gold>one.cost.gold);assert(after.unit.progressGained>one.unit.progressGained);assert.equal(bulk.nextState.stats.actions,1);assert.equal(bulk.nextState.stats.investments,100);
});

test('stage thresholds carry every invested point and report aggregate completed stages without completion windfalls',()=>{
 const current=state();current.projects.irrigation.progress=99;const next=quote(current,'project','irrigation');
 assert.deepEqual(next.projectChanges,[{id:'irrigation',fromLevel:0,fromProgress:99,level:1,progress:49,requiredProgress:120,progressGained:50,levelsGained:1}]);
 const bulk=quote(state(),'project','irrigation',{quantity:100});assert.deepEqual(bulk.completedProjects,[{id:'irrigation',levelsGained:18,level:18}]);assert.equal(bulk.nextState.projects.irrigation.progress,140);assert.equal(bulk.projectChanges[0].requiredProgress,460);assert.deepEqual(bulk.reward,{});assert.equal(bulk.authorityGained,2500);
 assert.equal(projectRequiredProgress(0),100);assert.equal(projectRequiredProgress(20),500);assert.equal(projectEffectBps(0),0);assert.equal(projectEffectBps(10),1500);assert(projectEffectBps(10000)>2900);assert(projectEffectBps(MAX)<3000);
});

test('simultaneous projects retain their own progress and permanent levels through canonical reload',()=>{
 const a=quote(state(),'project','irrigation',{quantity:3}),b=quote(a.nextState,'project','roads',{quantity:2}),loaded=normalizeInseiAccount(b.nextState);
 assert.deepEqual(loaded.projects.irrigation,a.nextState.projects.irrigation);assert.equal(loaded.projects.irrigation.level,1);assert.equal(loaded.projects.roads.level,1);assert.equal(loaded.projects.academy.level,0);
 const c=quote(loaded,'duty','scholarship');assert.deepEqual(c.nextState.projects.irrigation,loaded.projects.irrigation);assert(c.nextState.projects.academy.progress>0);assert.equal(c.nextState.stats.actions,3);
});

test('matching policy combinations and earned projects affect the quoted action while unrelated policies still charge their disclosed maintenance',()=>{
 const current=state();current.activePolicies=['balanced','agriculture','roads'];current.projects.irrigation.level=10;current.projects.academy.level=10;
 const result=quote(current,'duty','waterworks');assert.deepEqual(result.cost,{gold:1100,rice:800,wood:600,stone:600});assert.equal(result.reward.rice,405);assert.equal(result.reward.wood,120);assert.equal(result.authorityGained,22);assert.equal(result.projectChanges[0].progressGained,46);
 assert.deepEqual(result.effects.matchedPolicies,['balanced','agriculture','roads']);assert.deepEqual(result.effects.maintenanceCost,{gold:300});
 const noMatch=state();noMatch.activePolicies=['commerce'];const base=quote(state(),'duty','relief'),paid=quote(noMatch,'duty','relief');assert.equal(paid.cost.gold,100);assert.deepEqual(paid.reward,base.reward);assert.equal(paid.authorityGained,base.authorityGained);assert.equal(paid.projectChanges[0].progressGained,base.projectChanges[0].progressGained);
});

test('all 256 policy combinations at early and extreme project levels remain a strict resource sink for every bulk duty',()=>{
 let combinations=0;
 for(const level of [0,10,100000])for(let bits=0;bits<256;bits++){
  const current=state();current.activePolicies=INSEI_POLICIES.filter((_,index)=>bits&(1<<index)).map(row=>row.id);for(const row of Object.values(current.projects))row.level=level;
  for(const duty of INSEI_DUTIES){const result=quote(current,'duty',duty.id,{quantity:100});let paid=0,returned=0;
   for(const key of CORE){const cost=result.cost[key]||0,reward=result.reward[key]||0;assert(reward<=Math.floor(cost*.8),`${level}/${bits}/${duty.id}/${key}`);assert(cost>=reward);paid+=cost;returned+=reward;assert.equal(cost,(result.unit.cost[key]||0)*100);assert.equal(reward,(result.unit.reward[key]||0)*100);}
   assert(paid>returned);assert.equal(result.reward.magatama,undefined);combinations++;
  }
 }
 assert.equal(combinations,9216);
});

test('invalid quantities, toggles and catalog IDs cannot create a quote or mutate account state',()=>{
 const current=state(),before=copy(current),invalid=[action('duty','audience',{quantity:0}),action('duty','audience',{quantity:101}),action('duty','audience',{quantity:1.5}),action('duty','audience',{quantity:'1'}),action('duty','audience',{quantity:NaN}),action('decree','peace',{quantity:2}),action('policy','agriculture',{enabled:true,quantity:2}),action('policy','agriculture'),action('duty','audience',{enabled:true}),action('unknown','audience'),action('duty','unknown')];
 for(const input of invalid)assert.throws(()=>quoteInseiAction(current,input),error=>error.code==='INVALID_INPUT');assert.deepEqual(current,before);
});

test('safe-integer arithmetic rejects overflow instead of wrapping or silently clamping accumulated progress',()=>{
 const current=state();current.authority=MAX;const before=copy(current);assert.throws(()=>quote(current,'duty','audience'),error=>error.code==='INSEI_PROGRESS_OVERFLOW');assert.deepEqual(current,before);
 const counter=state();counter.stats.actions=MAX;assert.throws(()=>quote(counter,'policy','agriculture',{enabled:true}),error=>error.code==='INSEI_PROGRESS_OVERFLOW');
 assert(Number.isSafeInteger(authorityState(MAX).level));assert.equal(authorityState(MAX).points,MAX);assert.equal(authorityState(MAX).cap,null);assert.throws(()=>projectRequiredProgress(MAX),error=>error.code==='INSEI_PROGRESS_OVERFLOW');
 const huge=state();huge.projects.roads.level=100000000000000;assert.throws(()=>quote(huge,'project','roads',{quantity:100}),error=>error.code==='INSEI_PROGRESS_OVERFLOW');assert.equal(huge.projects.roads.level,100000000000000);
});

console.log(JSON.stringify({ok:true,checks,economicCombinations:9216}));
