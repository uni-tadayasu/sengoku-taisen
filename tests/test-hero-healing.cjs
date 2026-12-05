'use strict';
const assert=require('node:assert/strict');
const H=require('../hero-model.js'),{SengokuEngine:E}=require('../engine.js');
const copy=structuredClone;
const game=(options={})=>{const g=new E({seed:123,officers:[],...options});g.state.resources={gold:0,rice:1000000,wood:0,stone:0};return g;};
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}

test('full healing restores 1052 / 6697 at level 100 with exactly 5645 rice and no other cost',()=>{
 const g=game({isAdmin:true});assert(g.createHero({name:'葵'}).ok);const hero=g.state.hero;
 hero.xp=H.MAX_XP;hero.bond=100;hero.inventory.muramasa=H.MAX_UPGRADE;
 for(const slot of H.slots.slice(1)){hero.equipment[slot]=slot+'_08';hero.inventory[hero.equipment[slot]]=H.MAX_UPGRADE;}
 hero.hp=1052;hero.stamina=0;g.state.command=0;
 const before=copy(g.state),q=g.getHeroStatus().healing;
 assert.equal(q.ok,true);assert.deepEqual(q.cost,{rice:5645});assert.equal(q.current,1052);assert.equal(q.max,6697);assert.equal(q.hpGain,5645);
 assert.deepEqual(g.state,before,'Reading a quote must not charge or heal');
 const result=g.healHero();assert.equal(result.ok,true);assert.equal(result.previousHp,1052);assert.equal(result.hp,6697);assert.equal(result.hpGain,5645);
 assert.deepEqual(g.state.resources,{...before.resources,rice:before.resources.rice-5645});
 for(const key of ['stamina','bond','xp','training','cared','sorties','troops','equipment','inventory'])assert.deepEqual(hero[key],before.hero[key],key);
 assert.equal(hero.revision,before.hero.revision+1);assert.equal(g.state.command,0);assert.equal(g.state.magatama,before.magatama);
 assert.equal(hero.healingSequence,1);
 const loaded=E.fromSave(g.exportSave(),[],{isAdmin:true});assert.deepEqual(loaded.getHeroStatus().health,{current:6697,max:6697});assert.deepEqual(loaded.state.resources,g.state.resources);
 const full=copy(g.state);assert.equal(g.getHeroStatus().healing.code,'HERO_HP_FULL');assert.equal(g.healHero().ok,false);assert.deepEqual(g.state,full);
});

test('zero HP can recover for ordinary, Edo and imperial characters at their current maximum',()=>{
 for(const options of [{},{isAdmin:true},{isSecondaryOperator:true},{isSento:true},{isSento:true,isCloisteredEmperor:true},{isStaff:true}]){
  const g=game(options);assert(g.createHero({name:'復帰'}).ok);const hero=g.state.hero;
  hero.xp=H.MAX_XP;hero.hp=0;hero.bond=73;hero.inventory.head_01=17;
  const q=g.getHeroStatus().healing;g.state.resources.rice=q.max;
  assert.equal(q.hpGain,q.max);assert(g.healHero().ok);assert.equal(g.state.resources.rice,0);assert.equal(hero.hp,q.max);
  assert.equal(E.fromSave(g.exportSave(),[],options).state.hero.hp,q.max);
  assert.equal(E.fromSave(g.exportSave(),[],options).state.hero.healingSequence,1);
 }
});
test('the recovery marker survives role and cycle changes and rejects malformed saved values',()=>{
 const g=game();assert(g.createHero({name:'回復の記録'}).ok);g.state.hero.hp=0;assert(g.healHero().ok);
 assert(g.setRoleAccess({isSecondaryOperator:true}).ok);assert.equal(g.state.hero.healingSequence,1);
 g._settleCycle(1);assert.equal(g.state.hero.healingSequence,1);
 for(const marker of [-1,1.5,'1',null,1000000001]){const invalid=JSON.parse(g.exportSave());invalid.state.hero.healingSequence=marker;assert.throws(()=>E.fromSave(invalid,[],{isSecondaryOperator:true}));}
});

test('missing characters, insufficient rice, deployment and lost home cannot partially heal or charge',()=>{
 const g=game();const missing=copy(g.state);assert.equal(g.healHero().code,'HERO_REQUIRED');assert.deepEqual(g.state,missing);
 assert(g.createHero({name:'傷兵'}).ok);g.state.hero.hp=0;
 const max=g.getHeroStatus().health.max;g.state.resources.rice=max-1;
 const poor=copy(g.state);assert.equal(g.healHero().code,'HERO_HEAL_RICE_REQUIRED');assert.deepEqual(g.state,poor);
 g.state.resources.rice=1000000;assert(g.deployHero('map','kiyosu').ok);const deployed=copy(g.state);
 assert.equal(g.healHero().code,'HERO_DEPLOYED');assert.deepEqual(g.state,deployed);
 g.state.hero.deployment=null;g.state.gameOver=true;const defeated=copy(g.state);
 assert.equal(g.healHero().code,'HERO_HOME_REQUIRED');assert.deepEqual(g.state,defeated);
});

test('the paid amount is recomputed on activation after equipment or available rice changes',()=>{
 const g=game({isAdmin:true});assert(g.createHero({name:'最新の兵糧'}).ok);g.state.hero.hp=10;
 const original=g.getHeroStatus().healing;g.state.hero.inventory.head_01=30;
 const changed=g.getHeroStatus().healing;assert(changed.max>original.max);assert.equal(changed.cost.rice,changed.max-10);
 g.state.resources.rice=original.cost.rice;const before=copy(g.state);assert.equal(g.healHero().code,'HERO_HEAL_RICE_REQUIRED');assert.deepEqual(g.state,before);
 g.state.resources.rice=changed.cost.rice;assert(g.healHero().ok);assert.equal(g.state.hero.hp,changed.max);assert.equal(g.state.resources.rice,0);
 const curse=H.spendMuramasaHealth(g.state.hero,'tokugawa');assert.equal(curse.hp,Math.floor(changed.max/2));
});
console.log('PASS full healing: '+checks+' groups');
