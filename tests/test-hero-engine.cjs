'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const H=require('../hero-model.js'),{SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const copy=structuredClone;
function game(options={}){const g=new E({seed:123,officers:[],...options});g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};g._cpuTurn=()=>[];return g;}
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
test('catalog has exactly 48 unique equipment items in five slots with one exclusive sword',()=>{
 assert.equal(H.catalog.length,48);assert.equal(new Set(H.catalog.map(i=>i.id)).size,48);
 assert.deepEqual(H.slots.map(slot=>H.catalog.filter(i=>i.slot===slot).length),[16,8,8,8,8]);
 assert.equal(H.getItem('kusanagi').name,'草薙の剣');assert.equal(H.catalog.filter(i=>i.exclusiveRole).length,1);
 for(const i of H.catalog)for(const key of ['gold','tier','unlockLevel','attack','defense','vitality','agility'])assert(Number.isSafeInteger(i[key])&&i[key]>=0,i.id+' '+key);
});
test('one optional character preserves old saves and creation rejects duplicate and invalid inputs atomically',()=>{
 const g=game(),before=copy(g.state);assert.equal(g.getHeroStatus().created,false);assert.equal(E.fromSave(g.exportSave(),[]).state.hero,undefined);
 for(const options of [{name:''},{name:'a'.repeat(25)},{name:'<img>'},{name:'武蔵',palette:'evil'},{name:'武蔵',face:Infinity}]){assert.equal(g.createHero(options).ok,false);assert.deepEqual(g.state,before);}
 assert(g.createHero({name:'武蔵',palette:'jade',face:2}).ok);assert.equal(g.state.hero.name,'武蔵');const created=copy(g.state);
 assert.equal(g.createHero({name:'二人目'}).code,'HERO_ALREADY_CREATED');assert.deepEqual(g.state,created);
 assert.deepEqual(E.fromSave(g.exportSave(),[]).state.hero,g.state.hero);assert.equal(g.getHeroStatus().role,'samurai');
});
test('training consumes exact resources and stamina; care restores stamina and grows bond',()=>{
 const g=game();g.createHero({name:'千代'});const before=copy(g.state),q=g.getHeroStatus().training;
 assert(g.trainHero().ok);assert.equal(g.state.hero.xp,q.xp);assert.equal(g.state.hero.stamina,100-q.staminaCost);
 for(const key of ['gold','rice'])assert.equal(g.state.resources[key],before.resources[key]-q.cost[key]);
 const after=copy(g.state),care=g.getHeroStatus().care;assert(g.careHero().ok);assert.equal(g.state.hero.stamina,100);assert.equal(g.state.hero.bond,3);assert.equal(g.state.resources.rice,after.resources.rice-care.cost.rice);
 for(let i=0;i<10;i++)assert(g.trainHero().ok);const empty=copy(g.state);assert.equal(g.trainHero().ok,false);assert.deepEqual(g.state,empty);
 assert(g.careHero().ok);assert(g.getHeroStatus().level>1);
 g.state.resources.gold=0;const broke=copy(g.state);assert.equal(g.trainHero().ok,false);assert.equal(g.careHero().ok,false);assert.deepEqual(g.state,broke);
});
test('shop ownership, slot mapping, upgrade costs and both strength and patrol progression are meaningful',()=>{
 const g=game();g.createHero({name:'義久'});g.state.hero.xp=H.MAX_XP;
 const base=g.getHeroStatus(),buy=g.buyHeroEquipment('weapon_15');assert(buy.ok);assert.equal(g.state.hero.inventory.weapon_15,0);assert.equal(g.state.hero.equipment.weapon,'weapon_01');
 assert(g.equipHeroEquipment('weapon_15').ok);const equipped=g.getHeroStatus();assert(equipped.stats.attack>base.stats.attack);assert(equipped.patrol.xpPerInterval>base.patrol.xpPerInterval);
 const before=copy(g.state),quote=equipped.equipment.find(e=>e.slot==='weapon').upgradeQuote;assert(g.upgradeHeroEquipment('weapon').ok);assert.equal(g.state.hero.inventory.weapon_15,1);for(const [key,value]of Object.entries(quote.cost))assert.equal(g.state.resources[key],before.resources[key]-value);
 assert(g.getHeroStatus().stats.power>equipped.stats.power);
 const paid=copy(g.state);for(const action of [()=>g.buyHeroEquipment('weapon_15'),()=>g.buyHeroEquipment('missing'),()=>g.equipHeroEquipment('head_08'),()=>g.upgradeHeroEquipment('__proto__')]){assert.equal(action().ok,false);assert.deepEqual(g.state,paid);}
 g.state.hero.inventory.weapon_15=30;const max=copy(g.state);assert.equal(g.upgradeHeroEquipment('weapon').ok,false);assert.deepEqual(g.state,max);
});
test('Muramasa follows the Edo character across creation, old saves, reload and role changes',()=>{
 const options={isAdmin:true},newGame=game(options);
 assert(newGame.createHero({name:'葵'}).ok);
 assert.equal(newGame.getHeroStatus().roleLabel,'武士');
 assert.equal(H.modelKind(newGame.getHeroStatus().role),'tokugawa');
 assert.equal(newGame.state.hero.equipment.weapon,'muramasa');
 assert.equal(H.getItem('muramasa').name,'村正');

 const old=game();
 old.createHero({name:'千秋',face:2,palette:'jade'});old.trainHero();old.upgradeHeroEquipment('head');
 const before=copy(old.state.hero),resources=copy(old.state.resources);
 const migrated=E.fromSave(old.exportSave(),[],options),hero=migrated.state.hero;
 assert.equal(hero.equipment.weapon,'muramasa');assert.equal(hero.inventory.muramasa,0);
 assert.deepEqual(hero.inventory,{...before.inventory,muramasa:0});
 for(const key of ['name','face','palette','xp','training','stamina','bond'])assert.equal(hero[key],before[key]);
 assert.deepEqual(migrated.state.resources,resources);
 assert(migrated.upgradeHeroEquipment('weapon').ok);assert.equal(hero.inventory.muramasa,1);
 assert(migrated.equipHeroEquipment('weapon_01').ok);
 const reloaded=E.fromSave(migrated.exportSave(),[],options);
 assert.deepEqual(reloaded.state.hero,hero,'Repeated loads preserve upgrades and the chosen weapon');
 assert(reloaded.equipHeroEquipment('muramasa').ok);
 assert(reloaded.setRoleAccess({isSecondaryOperator:true}).ok);
 assert(!Object.hasOwn(reloaded.state.hero.inventory,'muramasa'));
 assert.equal(reloaded.state.hero.equipment.weapon,'kusanagi');
 for(const role of [{},{isStaff:true},{isSento:true},{isSento:true,isCloisteredEmperor:true},{isDeputy:true},{isSecondaryOperator:true}]){
   const other=game(role);other.createHero({name:'城守'});
   assert(!Object.hasOwn(other.state.hero.inventory,'muramasa'));
   assert(!other.getHeroStatus().shop.some(item=>item.id==='muramasa'));
   assert.equal(other.buyHeroEquipment('muramasa').ok,false);
   assert.equal(other.equipHeroEquipment('muramasa').ok,false);
 }
});
test('character HP starts at vitality and a historical save initializes it after the authenticated role is applied',()=>{
 const ordinary=game();ordinary.createHero({name:'千秋'});
 const initial=ordinary.getHeroStatus();
 assert.deepEqual(initial.health,{current:initial.stats.vitality,max:initial.stats.vitality});
 assert.equal(ordinary.state.hero.hp,initial.health.current);
 const historical=JSON.parse(ordinary.exportSave());
 delete historical.state.hero.hp;
 for(const options of [{},{isAdmin:true},{isSecondaryOperator:true},{isSento:true},{isSento:true,isCloisteredEmperor:true}]){
   const loaded=E.fromSave(historical,[],options),status=loaded.getHeroStatus();
   assert.deepEqual(status.health,{current:status.stats.vitality,max:status.stats.vitality});
   assert.deepEqual(H.health(loaded.state.hero,status.role),status.health);
   assert.equal(loaded.state.hero.hp,status.stats.vitality);
   assert.deepEqual(E.fromSave(loaded.exportSave(),[],options).state.hero,loaded.state.hero);
 }
});
test('explicit HP validates against the saved equipment before role migration and stays within the new vitality',()=>{
 const edo=game({isAdmin:true});edo.createHero({name:'葵'});
 const before=edo.getHeroStatus(),save=JSON.parse(edo.exportSave());
 const departed=E.fromSave(save,[]),ordinary=departed.getHeroStatus();
 assert(ordinary.health.max<before.health.max);
 assert.equal(departed.state.hero.hp,ordinary.health.max);
 for(const hp of [ordinary.health.max+1,-1,0.5,'10',null]){
   const invalid=JSON.parse(departed.exportSave());invalid.state.hero.hp=hp;
   assert.throws(()=>E.fromSave(invalid,[],{isAdmin:true}));
 }
 const invalid=copy(save);invalid.state.hero.hp=before.health.max+1;
 assert.throws(()=>E.fromSave(invalid,[]));
 for(const hp of [0,1,13]){
   const injured=copy(save);injured.state.hero.hp=hp;
   const g=E.fromSave(injured,[]);assert.equal(g.getHeroStatus().health.current,hp);
   assert(g.setRoleAccess({isAdmin:true}).ok);assert.equal(g.getHeroStatus().health.current,hp);
   assert.equal(E.fromSave(g.exportSave(),[],{isAdmin:true}).state.hero.hp,hp);
 }
});
test('Muramasa spends half the current Edo hero HP with integer rounding and rejects empty HP or other roles atomically',()=>{
 const g=game({isAdmin:true});g.createHero({name:'葵'});
 assert(g.equipHeroEquipment('weapon_01').ok);
 const hero=g.state.hero,max=H.stats(hero,'tokugawa').vitality;
 hero.hp=13;
 for(const [before,after] of [[13,6],[6,3],[3,1],[1,0]]){
   const revision=hero.revision,result=H.spendMuramasaHealth(hero,'tokugawa');
   assert.deepEqual(result,{ok:true,previousHp:before,hp:after,maxHp:max,hpCost:before-after});
   assert.equal(hero.hp,after);assert.equal(hero.revision,revision+1);
   assert.deepEqual(g.getHeroStatus().health,{current:after,max});
 }
 const exhausted=copy(hero);assert.equal(H.spendMuramasaHealth(hero,'tokugawa').ok,false);assert.deepEqual(hero,exhausted);
 assert.equal(H.spendMuramasaHealth(undefined,'tokugawa').ok,false);
 hero.hp=7;
 for(const role of ['samurai','court','joko','hoo']){
   const before=copy(hero);assert.equal(H.spendMuramasaHealth(hero,role).ok,false);assert.deepEqual(hero,before);
 }
});
test('Muramasa repeatedly halves 1052 of 6697 HP and preserves each result across reloads',()=>{
 let g=game({isAdmin:true});assert(g.createHero({name:'葵'}).ok);
 const hero=g.state.hero;
 hero.xp=H.MAX_XP;hero.bond=100;hero.inventory.muramasa=H.MAX_UPGRADE;
 for(const slot of H.slots.slice(1)){
   hero.equipment[slot]=slot+'_08';hero.inventory[hero.equipment[slot]]=H.MAX_UPGRADE;
 }
 hero.hp=1052;
 assert.deepEqual(g.getHeroStatus().health,{current:1052,max:6697});
 let before=1052;
 for(const after of [526,263,131]){
   const result=H.spendMuramasaHealth(g.state.hero,'tokugawa');
   assert.deepEqual(result,{ok:true,previousHp:before,hp:after,maxHp:6697,hpCost:before-after});
   g=E.fromSave(g.exportSave(),[],{isAdmin:true});
   assert.deepEqual(g.getHeroStatus().health,{current:after,max:6697});
   before=after;
 }
});
test('gear changes clamp an overfull health bar and never refill expended HP',()=>{
 const g=game({isAdmin:true});g.createHero({name:'葵'});
 const greatMax=g.getHeroStatus().health.max;
 assert(g.equipHeroEquipment('weapon_01').ok);
 const reduced=g.getHeroStatus().health;
 assert(reduced.max<greatMax);assert.equal(reduced.current,reduced.max);assert.equal(g.state.hero.hp,reduced.current);
 assert(g.equipHeroEquipment('muramasa').ok);
 assert.deepEqual(g.getHeroStatus().health,{current:reduced.current,max:greatMax});
 const spent=H.spendMuramasaHealth(g.state.hero,'tokugawa');assert(spent.ok);
 for(const id of ['weapon_01','muramasa']){
   assert(g.equipHeroEquipment(id).ok);assert.equal(g.getHeroStatus().health.current,spent.hp);
 }
 assert.equal(E.fromSave(g.exportSave(),[],{isAdmin:true}).state.hero.hp,spent.hp);
});
test('patrol levels restore only their earned HP on both manual and end-of-cycle returns',()=>{
 for(const returnAtBoundary of [false,true]){
   const g=game({isAdmin:true});assert(g.createHero({name:'葵丸'}).ok);
   const hero=g.state.hero,spent=H.spendMuramasaHealth(hero,'tokugawa');
   assert(spent.ok);assert(g.deployHero('field','azuchi').ok);
   g._advanceRealtime(600);
   if(returnAtBoundary)g._settleCycle(1);
   else assert(g.recallHero().ok);
   const status=g.getHeroStatus();
   assert(status.level>=3,'One patrol awards multiple levels');
   assert.equal(status.health.current,spent.hp+35*(status.level-1));
   assert.equal(status.health.max-status.health.current,spent.hpCost);
   assert.equal(hero.deployment,null);
   assert.deepEqual(E.fromSave(g.exportSave(),[],{isAdmin:true}).getHeroStatus().health,status.health);
 }
});
test('only newly gained levels replenish an exhausted character, including the last level',()=>{
 const g=game({isAdmin:true});g.createHero({name:'千秋'});
 const hero=g.state.hero;
 hero.xp=H.MAX_XP-1;hero.hp=0;
 assert.equal(g.getHeroStatus().level,99);
 assert(g.trainHero().levelUp);assert.equal(hero.hp,35);
 const spent=H.spendMuramasaHealth(hero,'tokugawa');
 assert.equal(spent.hp,17);assert.equal(spent.hpCost,18);
 assert.equal(g.trainHero().ok,false);
 assert(g.deployHero('map','edo').ok);g._advanceRealtime(60);
 assert.equal(g.recallHero().levelUp,false);assert.equal(hero.hp,17);
});
test('authenticated imperial roles choose nobles and grant Kusanagi once without forged save privileges',()=>{
 const g=game();g.createHero({name:'尊氏'});const before=copy(g.state.resources);assert(g.setRoleAccess({isSecondaryOperator:true}).ok);
 assert.equal(g.getHeroStatus().role,'joko');assert.equal(g.state.hero.equipment.weapon,'kusanagi');assert.equal(g.state.hero.inventory.kusanagi,0);assert.deepEqual(g.state.resources,before);
 assert(g.upgradeHeroEquipment('weapon').ok);const trained=copy(g.state.hero);g.setRoleAccess({isSecondaryOperator:true});assert.deepEqual(g.state.hero,trained);
 const reload=E.fromSave(g.exportSave(),[],{isSecondaryOperator:true});assert.equal(reload.state.hero.inventory.kusanagi,1);
 const forged=JSON.parse(g.exportSave());forged.isSecondaryOperator=true;forged.state.isSecondaryOperator=true;forged.state.hero.role='joko';
 const ordinary=E.fromSave(forged,[]);assert.equal(ordinary.getHeroStatus().role,'samurai');assert(!Object.hasOwn(ordinary.state.hero.inventory,'kusanagi'));assert.notEqual(ordinary.state.hero.equipment.weapon,'kusanagi');assert.equal(ordinary.buyHeroEquipment('kusanagi').ok,false);
 assert(g.setRoleAccess({isSento:true,isCloisteredEmperor:true}).ok);assert.equal(g.getHeroStatus().role,'hoo');assert(!Object.hasOwn(g.state.hero.inventory,'kusanagi'));
 const hoo=game({isSento:true,isCloisteredEmperor:true});hoo.createHero({name:'雅仁'});assert.equal(hoo.state.hero.equipment.weapon,'kyonezu');assert.equal(hoo.getHeroStatus().role,'hoo');
});
test('old characters choose a model from verified court status without rewriting growth or equipment',()=>{
 const g=game();g.createHero({name:'雪丸',palette:'jade',face:3});g.trainHero();g.upgradeHeroEquipment('head');
 assert(g.deployHero('field','edo').ok);
 const old=copy(g.state.hero),ordinarySave=g.exportSave();
 for(const [role,identity,expected] of [
   [{},{},'samurai'],[{isStaff:true},{},'court'],[{},{courtMember:true},'court'],
   [{},{courtLineage:{class:'kuge'}},'court'],[{},{courtLineage:{class:'imperial'}},'court'],
   [{isSecondaryOperator:true},{courtMember:true},'joko'],[{isSento:true},{courtMember:true},'court'],[{isSento:true,isCloisteredEmperor:true},{courtMember:true},'hoo']
 ]){
   assert.equal(H.roleFor(role,identity),expected);
   assert.equal(H.modelKind(expected),{samurai:'samurai',court:'court',joko:'retired-emperor',hoo:'cloistered-emperor'}[expected]);
 }
 const staff=E.fromSave(ordinarySave,[],{isStaff:true});
 assert.equal(staff.getHeroStatus().role,'court');
 assert.equal(H.modelKind(staff.getHeroStatus().role),'court');
 assert.deepEqual(staff.state.hero,old,'Loading the historical save retains inventory, patrol, XP, face and palette');
 assert(!Object.hasOwn(staff.state.hero.inventory,'kusanagi'));
 const returned=E.fromSave(staff.exportSave(),[]);assert.equal(returned.getHeroStatus().role,'samurai');
 assert.deepEqual(returned.state.hero,old);
});
test('status and public summaries are pure and never expose inventory, progression or private role fields',()=>{
 const g=game({isSecondaryOperator:true});g.createHero({name:'後鳥羽院'});const before=copy(g.state);for(let i=0;i<3;i++)g.getHeroStatus();assert.deepEqual(g.state,before);
 const summary=H.publicSummary(g.state.hero,g,g.state);assert.equal(summary.role,'joko');assert.equal(summary.equipment.weapon,'kusanagi');assert.equal(summary.name,'後鳥羽院');
 for(const key of ['inventory','xp','bond','resources','isSecondaryOperator','isAdmin','training','cared'])assert.equal(Object.hasOwn(summary,key),false,key);
});
test('sorties use a single valid destination and award elapsed patrol experience once on recall',()=>{
 const g=game();g.createHero({name:'出雲'});const before=copy(g.state);for(const args of [['invalid','kiyosu'],['map','missing'],['field','__proto__']]){assert.equal(g.deployHero(...args).ok,false);assert.deepEqual(g.state,before);}
 assert(g.deployHero('map','osaka').ok);const departing=copy(g.state);assert.equal(g.deployHero('field','edo').ok,false);assert.equal(g.trainHero().ok,false);assert.equal(g.careHero().ok,false);assert.equal(g.upgradeHeroEquipment('head').ok,false);assert.deepEqual(g.state,departing);
 g._advanceRealtime(45);const status=g.getHeroStatus();assert.equal(status.deployment.castleName,'大坂城');assert.equal(status.deployment.elapsedSeconds,45);assert.equal(status.deployment.xpReady,3*status.deployment.xpPerInterval);
 const xp=status.deployment.xpReady;assert(g.recallHero().ok);assert.equal(g.state.hero.xp,xp);assert.equal(g.state.hero.deployment,null);const recalled=copy(g.state);assert.equal(g.recallHero().ok,false);assert.deepEqual(g.state,recalled);
 assert(g.deployHero('field','edo').ok);g._advanceRealtime(1200);const capped=g.getHeroStatus().deployment;assert.equal(capped.xpReady,40*capped.xpPerInterval);assert(g.recallHero().ok);assert.equal(g.state.hero.patrolSeconds,645);
});
test('clock migration preserves time already spent on patrol without awarding a new time origin',()=>{
 const g=game();g.createHero({name:'時守'});g.deployHero('map','azuchi');g._advanceRealtime(30);const xp=g.getHeroStatus().deployment.xpReady;
 assert(g.applyWorldClock({id:'hero-clock',elapsedMs:4000000,running:true,speed:1}).ok);assert.equal(g.getHeroStatus().deployment.xpReady,xp);assert.equal(g.getHeroStatus().deployment.elapsedSeconds,30);
 assert.doesNotThrow(()=>E.fromSave(g.exportSave(),[]));
});
test('cycle settlement and residence changes preserve progression and equipment while returning the hero',()=>{
 const g=game();g.createHero({name:'巡る命'});g.trainHero();g.upgradeHeroEquipment('head');g.deployHero('field','azuchi');const old=copy(g.state.hero);
 g._settleCycle(1);assert.equal(g.state.hero.name,old.name);assert.deepEqual(g.state.hero.inventory,old.inventory);assert.equal(g.state.hero.deployment,null);assert(g.state.hero.xp>=old.xp);
 assert(g.deployHero('map','edo').ok);const deployed=copy(g.state.hero);const moved=g.relocateResidence('inuyama',{role:'lord'});assert(moved.ok);assert.equal(g.state.hero.name,deployed.name);assert.deepEqual(g.state.hero.inventory,deployed.inventory);assert.equal(g.state.hero.deployment,null);assert.doesNotThrow(()=>E.fromSave(g.exportSave(),[]));
});
test('malformed saves reject non-finite growth, unknown gear, mismatched slots, unowned gear and future patrols',()=>{
 const g=game();g.createHero({name:'守護'});const save=JSON.parse(g.exportSave());
 const bad=[h=>h.xp=Infinity,h=>h.xp=-1,h=>h.xp=H.MAX_XP+1,h=>h.stamina=101,h=>h.face=4,h=>h.inventory.unknown=0,h=>h.inventory.head_01=31,h=>h.equipment.head='weapon_01',h=>h.equipment.weapon='weapon_15',h=>h.deployment={surface:'map',castleId:'azuchi',startedElapsedMs:1},h=>h.deployment={surface:'field',castleId:'not-a-castle',startedElapsedMs:0},h=>h.name='a'.repeat(25),h=>h.bond=1.5];
 for(const mutate of bad){const value=copy(save);mutate(value.state.hero);assert.throws(()=>E.fromSave(value,[]));}
 assert.equal(fs.readFileSync(require.resolve('../hero-model.js'),'utf8'),fs.readFileSync(require.resolve('../server/hero-model.js'),'utf8'));
 assert.equal(fs.readFileSync(require.resolve('../engine.js'),'utf8'),fs.readFileSync(require.resolve('../server/game-engine.js'),'utf8'));
});
console.log('PASS personal character engine: '+checks+' scenario groups');
