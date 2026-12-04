const assert=require('node:assert/strict');
globalThis.window=globalThis;
require('../officers-data.js');require('../hero-model.js');require('../engine.js');
const G=globalThis.SengokuEngine,H=globalThis.SengokuHero,D=globalThis.SENGOKU_DATA,A=D.nabeshimaAssets;
const copy=value=>structuredClone(value);
const make=()=>new G({clan:'島津家',startCastle:'saga',seed:912});
const restore=(save,options={isNabeshima:true})=>G.fromSave(save,globalThis.SENGOKU_OFFICERS,options);
let passed=0;
function test(name,run){run();passed++;console.log('PASS '+name);}
test('the verified Saga profile preserves its realm while receiving Naoshige U and a companion',()=>{
 const old=make();old.state.resources.gold=43210;old.state.troops=12345;old.state.castles.saga.troops=6789;
 old.state.castles.hirado.owner=old.state.clan;old.state.castles.hirado.level=6;
 const before=copy(old.state),g=restore(old.exportSnapshot()),s=g.state;
 assert.equal(s.clan,'鍋島家');assert.equal(s.home,'saga');assert.equal(s.cycle.home,'saga');
 assert.deepEqual(s.resources,before.resources);assert.equal(s.troops,before.troops);
 assert.deepEqual(s.castles.hirado,{...before.castles.hirado,owner:'鍋島家'});assert.deepEqual(s.castles.saga,{...before.castles.saga,owner:'鍋島家'});
 assert.equal(s.army[0],A.officerId);assert.deepEqual(s.army.slice(1),before.army.slice(0,2));assert.equal(s.nabeshimaProfileVersion,1);
 const o=g.officer(A.officerId);assert.equal(o.name,'鍋島直茂');assert.equal(o.rank,'U');assert.equal(o.skill,'commander');
 assert.deepEqual([o.lead,o.valor,o.intellect,o.politics],[100,100,100,100]);assert(o.nabeshimaExclusive);
 assert.equal(g.getHeroStatus().role,'nabeshima');assert.equal(H.modelKind('nabeshima'),'nabeshima');assert.equal(s.hero.name,'鍋島直茂');
 assert(!g.isAdmin&&!g.isStaff&&!g.isDeputy&&!g.isSecondaryOperator&&!g.isSento&&!g.canAdminAll);
 assert.equal(D.clans.length,8);assert(!D.clans.some(c=>c.name==='鍋島家'));
 assert.deepEqual(restore(g.exportSnapshot()).state,s);
});
test('repeated loading and role refresh do not duplicate, heal, pay, or overwrite later choices',()=>{
 const old=make();old._grantOfficerVariant(A.officerId,'SSS');old.createHero({name:'元の分身'});old.state.hero.xp=240;old.state.hero.hp=71;old.state.hero.inventory.head_01=3;
 old.state.officerHealth.values[A.officerId]=23;
 const g=restore(old.exportSnapshot());assert.equal(g.state.hero.name,'元の分身');assert.equal(g.state.hero.xp,240);assert.equal(g.state.hero.hp,71);assert.equal(g.state.officerHealth.values[A.officerId],23);
 const army=g.state.army.slice().reverse();assert(g.assignArmy(army).ok);const before=copy(g.state);
 for(let i=0;i<4;i++){assert.equal(g.restoreNabeshimaAssets().changed,false);assert(g.setRoleAccess({isNabeshima:true}).ok);}
 assert.deepEqual(g.state,before);assert.deepEqual(restore(g.exportSnapshot()).state,before);
 assert.equal(g.state.officerVariants.filter(v=>v===A.officerId+':U').length,1);
});
test('saved flags, name, clan, and initialization marker never authorize the exclusive appearance',()=>{
 const g=restore(make().exportSnapshot()),raw=g.exportSnapshot();raw.state.isNabeshima=true;raw.state.hero.role='nabeshima';
 const outsider=restore(raw,{});assert(!outsider.isNabeshima);assert(!outsider.officer(A.officerId).nabeshimaExclusive);
 assert.equal(outsider.getHeroStatus().role,'samurai');assert.equal(outsider.restoreNabeshimaAssets().ok,false);
 assert.equal(H.publicSummary(g.state.hero,{isNabeshima:true}).modelKind,'nabeshima');
 assert.equal(H.publicSummary(g.state.hero,{isNabeshima:true}).role,'samurai');
 assert.equal(H.publicSummary(g.state.hero,{}).modelKind,undefined);
 const other=make();other._grantOfficerVariant(A.officerId,'U');assert.equal(other.officer(A.officerId).skill,'strategist');
});
test('the profile does not restore a lost Saga holding or undo an explicit relocation',()=>{
 const g=restore(make().exportSnapshot());g.state.home='hirado';g.state.cycle.home='hirado';g.state.castles.hirado.owner=g.state.clan;g.state.castles.saga.owner='龍造寺家';
 const before=copy(g.state);assert.deepEqual(restore(g.exportSnapshot()).state,before);
});
console.log('PASS Nabeshima engine: '+passed+' scenarios');
