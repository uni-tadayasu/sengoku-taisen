'use strict';
// Role-bound weapon ownership and save migration only; no live service is used.
const assert=require('node:assert/strict'),fs=require('node:fs');
const H=require('../hero-model.js'),{SengokuEngine:E}=require('../engine.js');
const copy=structuredClone,tests=[];
function game(options={}){const g=new E({seed:123,officers:[],...options});g.state.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};return g;}
function test(name,fn){tests.push([name,fn]);}
test('Kyonezu is a noncommercial hoou weapon with the existing starter stats and dedicated model',()=>{
 const item=H.getItem('kyonezu'),starter=H.getItem('weapon_02');assert.equal(item.name,'京念珠');assert.equal(item.exclusiveRole,'hoo');assert.equal(item.weaponType,'beads');assert.equal(item.gold,0);assert.equal(item.unlockLevel,1);
 for(const key of ['attack','defense','vitality','agility'])assert.equal(item[key],starter[key],key);
 assert.equal(H.catalog.length,48);assert(!H.catalog.includes(item));assert.equal(H.modelKind('hoo'),'cloistered-emperor');assert.equal(H.modelKind('court'),'court');assert.equal(H.modelKind('joko'),'retired-emperor');
 assert.equal(fs.readFileSync(require.resolve('../hero-model.js'),'utf8'),fs.readFileSync(require.resolve('../server/hero-model.js'),'utf8'));
});
test('a new hoou receives and equips exactly one Kyonezu for free',()=>{
 const g=game({isSento:true,isCloisteredEmperor:true}),before=copy(g.state.resources);assert(g.createHero({name:'法皇の分身'}).ok);assert.equal(g.state.hero.inventory.kyonezu,0);assert.equal(g.state.hero.equipment.weapon,'kyonezu');assert.deepEqual(g.state.resources,before);
 const status=g.getHeroStatus(),row=status.shop.filter(item=>item.id==='kyonezu');assert.equal(row.length,1);assert(row[0].owned&&row[0].equipped);assert.equal(row[0].canBuy,false);assert.match(row[0].reason,/販売していません/);
 const original=copy(g.state.hero),starter={...copy(original),equipment:{...original.equipment,weapon:'weapon_02'}};assert.deepEqual(H.stats(original,'hoo'),H.stats(starter,'hoo'));H.applyRole(g.state.hero,'hoo');assert.deepEqual(g.state.hero,original);assert.equal(g.createHero({name:'二人目'}).ok,false);
});
test('existing hoou saves receive the missing weapon once and preserve growth, troops and chosen equipment thereafter',()=>{
 const g=game({isSento:true,isCloisteredEmperor:true});g.createHero({name:'既存の法皇'});g.state.hero.xp=720;g.state.hero.bond=23;g.state.hero.troops=317;delete g.state.hero.inventory.kyonezu;g.state.hero.equipment.weapon='weapon_02';
 const legacy=JSON.parse(g.exportSave()),before=copy(legacy.state.hero),loaded=E.fromSave(legacy,[],{isSento:true,isCloisteredEmperor:true});assert.equal(loaded.state.hero.inventory.kyonezu,0);assert.equal(loaded.state.hero.equipment.weapon,'kyonezu');for(const key of ['name','xp','bond','troops','training','sorties','cared','patrolSeconds'])assert.deepEqual(loaded.state.hero[key],before[key],key);assert.deepEqual(loaded.state.resources,g.state.resources);
 assert(loaded.equipHeroEquipment('weapon_01').ok);const saved=copy(loaded.state.hero);const again=E.fromSave(loaded.exportSave(),[],{isSento:true,isCloisteredEmperor:true});assert.deepEqual(again.state.hero,saved);assert.equal(again.state.hero.equipment.weapon,'weapon_01');assert(again.equipHeroEquipment('kyonezu').ok);
});
test('appointment grants the weapon, role departure removes it and privileged role precedence remains unchanged',()=>{
 const g=game();g.createHero({name:'継承の領主'});const before=copy(g.state.hero),assets=copy(g.state.resources);assert(g.setRoleAccess({isSento:true,isCloisteredEmperor:true}).ok);assert.equal(g.state.hero.equipment.weapon,'kyonezu');assert.equal(g.state.hero.inventory.kyonezu,0);assert.equal(g.state.hero.xp,before.xp);assert.deepEqual(g.state.resources,assets);
 assert(g.setRoleAccess({isSento:false}).ok);assert(!Object.hasOwn(g.state.hero.inventory,'kyonezu'));assert.equal(g.state.hero.equipment.weapon,'weapon_01');assert.equal(g.equipHeroEquipment('kyonezu').ok,false);
 for(const options of [{},{isSento:true},{isCloisteredEmperor:true},{isStaff:true},{isSento:true},{isCloisteredEmperor:true},{isAdmin:true,isSento:true,isCloisteredEmperor:true},{isSecondaryOperator:true,isSento:true,isCloisteredEmperor:true},{isNabeshima:true}]){const other=game(options);other.createHero({name:'別の役職'});assert(!Object.hasOwn(other.state.hero.inventory,'kyonezu'));assert(!other.getHeroStatus().shop.some(item=>item.id==='kyonezu'));assert.equal(other.buyHeroEquipment('kyonezu').ok,false);assert.equal(other.equipHeroEquipment('kyonezu').ok,false);}
 const higher=game({isSento:true,isCloisteredEmperor:true});higher.createHero({name:'交代前'});assert(higher.setRoleAccess({isSecondaryOperator:true}).ok);assert(!Object.hasOwn(higher.state.hero.inventory,'kyonezu'));assert.equal(higher.state.hero.equipment.weapon,'kusanagi');
});
test('forged ownership grants no privilege and public presentation never changes the saved hero',()=>{
 const g=game({isSento:true,isCloisteredEmperor:true});g.createHero({name:'所有確認'});const saved=copy(g.state.hero);assert.throws(()=>H.normalize(saved,{state:g.state,role:'samurai',strictRole:true}));
 const ordinary=H.normalize(saved,{state:g.state,role:'samurai'});assert(!Object.hasOwn(ordinary.inventory,'kyonezu'));assert.equal(ordinary.equipment.weapon,'weapon_01');assert.deepEqual(g.state.hero,saved);
 const publicHero=H.publicSummary(g.state.hero,'hoo',g.state);assert.equal(publicHero.role,'hoo');assert.equal(publicHero.equipment.weapon,'kyonezu');assert.equal(publicHero.inventory,undefined);assert.deepEqual(g.state.hero,saved);
 for(const role of ['samurai','court','joko','hoo','tokugawa'])assert.equal(H.buyQuote(saved,'kyonezu',g.state,role).ok,false);
});
test('an unordained Sento holder retains all MAX facilities without the hoou model or either exclusive imperial weapon',()=>{
 const g=game({isSento:true});assert(g.createHero({name:'未出家の上皇'}).ok);assert.equal(g.isSento,true);assert.equal(g.isCloisteredEmperor,false);assert.equal(g.getHeroStatus().role,'court');assert.equal(H.modelKind(g.getHeroStatus().role),'court');
 assert(Object.values(g.state.sentoDevelopment.buildings).every(level=>level===200));assert.equal(g.state.castles.sento_gosho.level,200);assert.equal(g.state.castles.sento_gosho.wall,200);
 for(const id of ['kyonezu','kusanagi'])assert(!Object.hasOwn(g.state.hero.inventory,id));assert(!g.getHeroStatus().shop.some(item=>item.id==='kyonezu'));
});
test('ordination alone changes the runtime role, while revocation preserves the Sento residence and personal progression',()=>{
 const g=game({isSento:true});g.createHero({name:'出家前の院'});g.state.hero.xp=720;g.state.hero.bond=23;g.state.hero.troops=317;const before=copy(g.state),promoted=g.setRoleAccess({isSento:true,isCloisteredEmperor:true});
 assert(promoted.ok&&promoted.changed&&promoted.isCloisteredEmperor);assert.equal(g.isCloisteredEmperor,true);assert.equal(g.getHeroStatus().role,'hoo');assert.equal(g.state.hero.equipment.weapon,'kyonezu');
 for(const key of ['xp','bond','troops','name'])assert.equal(g.state.hero[key],before.hero[key]);assert.deepEqual(g.state.resources,before.resources);assert.deepEqual(g.state.sentoDevelopment,before.sentoDevelopment);
 const ordained=copy(g.state.hero),same=g.setRoleAccess({isSento:true,isCloisteredEmperor:true});assert(same.ok&&!same.changed);assert.deepEqual(g.state.hero,ordained);
 const revoked=g.setRoleAccess({isSento:true,isCloisteredEmperor:false});assert(revoked.ok&&revoked.changed);assert.equal(g.getHeroStatus().role,'court');assert.equal(g.isCloisteredEmperor,false);assert.equal(g.state.home,'sento_gosho');assert(!Object.hasOwn(g.state.hero.inventory,'kyonezu'));assert.deepEqual(g.state.sentoDevelopment,before.sentoDevelopment);
 const stable=copy(g.state);assert.equal(g.setRoleAccess({isSento:true,isCloisteredEmperor:'true'}).ok,false);assert.deepEqual(g.state,stable);
});
test('the cloistered flag comes only from trusted runtime options and survives authorized role wrappers and battle clones',()=>{
 const g=game({isSento:true,isCloisteredEmperor:true});g.createHero({name:'認可された法皇'});const raw=JSON.parse(g.exportSave());assert.equal(Object.hasOwn(raw.state,'isCloisteredEmperor'),false);assert.equal(Object.hasOwn(raw,'isCloisteredEmperor'),false);
 raw.isCloisteredEmperor=true;raw.state.isCloisteredEmperor=true;raw.state.isSento=true;raw.state.hero.role='hoo';const untrusted=E.fromSave(raw,[]),unordained=E.fromSave(raw,[],{isSento:true}),trusted=E.fromSave(raw,[],{isSento:true,isCloisteredEmperor:true});
 assert.equal(untrusted.isCloisteredEmperor,false);assert.notEqual(untrusted.getHeroStatus().role,'hoo');assert.equal(unordained.getHeroStatus().role,'court');assert(!Object.hasOwn(unordained.state.hero.inventory,'kyonezu'));assert.equal(Object.hasOwn(unordained.state,'isCloisteredEmperor'),false);assert.equal(trusted.getHeroStatus().role,'hoo');
 assert.equal(game({isCloisteredEmperor:true}).isCloisteredEmperor,false);assert(g.setAdminAccess(false).ok);assert.equal(g.isCloisteredEmperor,true);assert(g.setSentoAccess(true).ok);assert.equal(g.isCloisteredEmperor,true);assert.equal(g._edoSalvoClone().getHeroStatus().role,'hoo');
 assert(g.setSentoAccess(false).ok);assert.equal(g.isCloisteredEmperor,false);assert(!Object.hasOwn(g.state.hero.inventory,'kyonezu'));
});
for(const [name,fn] of tests){fn();console.log('PASS '+name);}console.log(tests.length+' Kyonezu ownership and migration scenarios passed. No live requests.');
