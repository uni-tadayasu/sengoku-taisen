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
function cpuDefense({verified=true,home='saga',holdings=['saga']}={}){
 const raw=restore(make().exportSnapshot()).exportSnapshot();raw.state.isNabeshima=true;
 const g=restore(raw,{isNabeshima:verified}),s=g.state;
 s.turn=8;s.realtime.elapsed=59;s.worldClock={id:'world-v1',elapsedMs:539000};
 s.seed=1;s.troops=1000;s.upkeep.settledTurn=8;s.repair.settledTurn=8;
 s.home=home;s.cycle.home=home;
 for(const castle of Object.values(s.castles))Object.assign(castle,{owner:'在地衆',troops:100000,wall:1,level:1});
 for(const id of holdings)Object.assign(s.castles[id],{owner:s.clan,troops:100});
 return g;
}
const cpuClock={id:'world-v1',elapsedMs:540000,running:true,speed:1};
test('the authenticated owned Saga home survives the previously losing CPU catch-up without losing troops or growth',()=>{
 const g=cpuDefense(),before=copy(g.state),peaceful=restore(g.exportSnapshot());peaceful._cpuTurn=()=>[];
 const expected=peaceful.applyWorldClock(cpuClock);assert(expected.ok);const advanced=g.applyWorldClock(cpuClock);
 assert(advanced.ok);assert.equal(g.state.gameOver,false);assert.equal(g.state.home,'saga');assert.equal(g.state.castles.saga.owner,g.state.clan);
 assert.equal(g.state.troops,before.troops);assert.deepEqual(g.state.castles.saga,peaceful.state.castles.saga);assert.deepEqual(g.state.hero,before.hero);
 assert.deepEqual(g.state.resources,peaceful.state.resources);
 assert.deepEqual(g.takeHomeDefenseLosses(),[]);assert.deepEqual(advanced.events,expected.events);
 assert(!g.isCourtProtected&&!g.isAdmin&&!g.isStaff&&!g.isDeputy);
});
test('the same saved house and personal-profile flags cannot protect another player from the same CPU defeat',()=>{
 const g=cpuDefense({verified:false});assert(g.applyWorldClock(cpuClock).ok);
 assert.equal(g.state.gameOver,true);assert.equal(g.state.castles.saga.owner,'在地衆');
 const losses=g.takeHomeDefenseLosses();assert.equal(losses.length,1);assert.equal(losses[0].castleId,'saga');assert.equal(losses[0].occurredElapsedMs,540000);
});
test('the Saga home exemption never protects the account’s other holdings',()=>{
 const g=cpuDefense({holdings:['saga','hirado']});assert(g.applyWorldClock(cpuClock).ok);
 assert.equal(g.state.home,'saga');assert.equal(g.state.gameOver,false);assert.equal(g.state.castles.saga.owner,g.state.clan);
 assert.equal(g.state.castles.hirado.owner,'在地衆');
});
test('a relocated Nabeshima home and the former Saga holding remain exposed to ordinary CPU battles',()=>{
 const moved=cpuDefense({home:'hirado',holdings:['hirado']});assert(moved.applyWorldClock(cpuClock).ok);
 assert.equal(moved.state.gameOver,true);assert.equal(moved.state.castles.hirado.owner,'在地衆');assert.equal(moved.takeHomeDefenseLosses()[0].castleId,'hirado');
 const retained=cpuDefense({home:'hirado',holdings:['saga','hirado']});assert(retained.applyWorldClock(cpuClock).ok);
 assert.equal(retained.state.castles.saga.owner,'在地衆');assert.equal(retained.state.home,'hirado');assert.equal(retained.state.gameOver,false);
});
console.log('PASS Nabeshima engine: '+passed+' scenarios');
