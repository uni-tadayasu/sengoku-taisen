const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D} = require('../engine.js');
const scope = {window:{}};
vm.createContext(scope);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../officers-data.js'),'utf8'),scope);
const roster = JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS));
const IEYASU = 'of_b0616adde162';
const create = options => new E({officers:roster,seed:17,...options});
let count=0;
function test(name,fn){fn();count++;console.log('PASS '+name);}

test('ordinary Tokugawa starts with Ieyasu SSS and cannot choose Edo',()=>{
  assert.throws(()=>create({clan:'徳川家',startCastle:'edo'}),/大都市拠点/);
  const g=create({clan:'徳川家',startCastle:'okazaki'});
  assert.equal(g.isAdmin,false);
  assert.equal(g.state.home,'okazaki');
  assert.equal(g.officer(IEYASU).rank,'SSS');
  assert(g.ownsVariant(IEYASU,'SSS'));
  assert.equal(g.ownsVariant(IEYASU,'U'),false);
  assert.equal(g.canOwnCastle('edo'),false);
  assert.equal(g.canOwnOfficerVariant(IEYASU,'U'),false);
  assert.equal(g.collection().totalVariants,2073);
  assert.equal(g.unificationTarget(),126);
  const before=structuredClone(g.state);
  assert.equal(g.selectAdminCastle().ok,false);
  assert.equal(g.restoreAdminAssets().ok,false);
  assert.equal(g._grantOfficerVariant(IEYASU,'U'),null);
  assert.deepEqual(g.state,before);
  assert.equal(g.officer(IEYASU,'U').variantOwned,false,'artwork preview remains available');
});

test('direct recruitment and battlefield return grant ordinary Ieyasu at SSS',()=>{
  let g=create();
  g.state.resources.gold=999999;
  g.state.buildings.keep=12;
  assert.equal(g.recruitmentCost(IEYASU),1900);
  assert.equal(g.canRecruitOfficer(IEYASU).requiredLevel,12);
  assert(g.recruitOfficer(IEYASU).ok);
  assert.equal(g.highestOwnedRank(IEYASU),'SSS');
  g=create();
  for(const o of roster.filter(o=>o.clan==='徳川家'&&o.id!==IEYASU))g._grantOfficerVariant(o.id,o.rank);
  const target=g.adjacentTargets()[0].id;
  g.state.castles[target].owner='徳川家';
  g.state.castles[target].troops=100;
  g.state.troops=50000;
  g.state.resources.rice=999999;
  g.random=()=>0;
  const result=g.attack(target);
  assert(result.ok&&result.battle.won);
  assert.equal(result.battle.capturedOfficer,IEYASU);
  assert(g.ownsVariant(IEYASU,'SSS'));
  assert.equal(g.ownsVariant(IEYASU,'U'),false);
});

test('ordinary U draw pool contains 255 eligible people at the displayed exact odds',()=>{
  const g=create();
  g.state.magatama=999999;
  const pool=g.gachaPool('U');
  assert.equal(pool.length,255);
  assert.equal(pool.some(o=>o.id===IEYASU),false);
  assert.equal(g.gachaOdds().find(r=>r.rank==='U').perOfficerRate,1/255);
  for(let i=0;i<pool.length;i++){
    const rolls=[.995,(i+.5)/pool.length];g.random=()=>rolls.shift();
    const result=g.drawOfficers(1);
    assert(result.ok);
    assert.equal(result.results[0].officerId,pool[i].id);
    assert.equal(result.results[0].rank,'U');
  }
  let lower=0;
  for(const row of D.gacha.rates){
    if(row.rank==='U')continue;
    const eligible=g.gachaPool(row.rank),index=eligible.findIndex(o=>o.id===IEYASU);
    assert.equal(eligible.length,256);
    const rolls=[(lower+row.rate/2)/100,(index+.5)/eligible.length];g.random=()=>rolls.shift();
    const result=g.drawOfficers(1);assert(result.ok);
    assert.equal(result.results[0].officerId,IEYASU);
    assert.equal(result.results[0].rank,row.rank);
    lower+=row.rate;
  }
  assert.deepEqual(g.ownedRanks(IEYASU),D.ranks.filter(r=>r!=='U'));
  assert.equal(g.gachaPool('invalid').length,0);
});

test('every authenticated operator starts at fixed Edo and receives Ieyasu U once',()=>{
  const g=create({isAdmin:true});
  assert.equal(g.isAdmin,true);
  assert.equal(g.state.home,'edo');
  assert.equal(g.ownedCastles().length,1);
  assert(g.ownsVariant(IEYASU,'U'));
  assert.equal(g.gachaPool('U').length,256);
  assert.equal(g.collection().officers,256);
  assert.equal(g.collection().variants,2048);
  for(const officer of g.gachaPool('D'))assert.deepEqual(g.ownedRanks(officer.id),D.ranks);
  for(const officer of roster.filter(o=>o.courtNoble||o.cloisteredReward||o.secondaryReward))assert(!g.state.officers.includes(officer.id));
  assert.equal(g.collection().totalVariants,2074);
  assert.equal(g.unificationTarget(),127);
  const before=structuredClone(g.state);
  assert.equal(g.restoreAdminAssets().changed,false);
  assert.equal(g.restoreAdminAssets().changed,false);
  assert.deepEqual(g.state,before);
  assert.deepEqual(E.fromSave(g.exportSave(),roster,{isAdmin:true}).state,g.state);
  for(const clan of D.clans){
    const admin=create({isAdmin:true,clan:clan.name,startCastle:clan.home});
    assert.equal(admin.state.home,'edo');
    assert.equal(admin.state.clan,'德川家');
    assert.equal(admin.state.castles.edo.owner,'德川家');
    assert.equal(admin.ownedCastles().length,1);
    assert.deepEqual(admin.state.captureRewards,['edo']);
  }
});

test('operator authentication fixes Edo while retaining both castle progress and campaign assets',()=>{
  const g=create(),home=g.state.home,recruited=g.state.stats.recruited;
  Object.assign(g.state.castles[home],{level:19,wall:7,troops:5432});
  Object.assign(g.state.castles.edo,{level:5,wall:12,troops:6543});
  g.state.resources.gold=987654;g.state.resources.wood=876543;g.state.resources.stone=765432;
  assert(g.upgradeCastle(home).ok);assert(g.upgrade('farm').ok);
  const original=structuredClone(g.state);
  const result=g.setAdminAccess(true);
  assert(result.ok&&result.changed);
  assert.equal(g.state.home,'edo');
  assert.deepEqual(g.state.castles.edo,{owner:g.state.clan,level:256,wall:256,troops:6543});
  assert.deepEqual(g.state.castles[home],{...original.castles[home],owner:'德川家'});
  assert(Object.values(g.state.buildings).every(level=>level===256));
  assert.deepEqual(g.state.jobs,original.jobs.filter(job=>job.kind!=='building'));
  for(const key of ['resources','troops','army','governors','tech','magatama','realtime'])assert.deepEqual(g.state[key],original[key],key);
  assert(g.state.captureRewards.includes(home));assert(g.state.captureRewards.includes('edo'));
  assert(g.ownsVariant(IEYASU,'U'));
  assert.equal(g.state.stats.recruited,recruited+1);
  const before=structuredClone(g.state);
  assert.equal(g.setAdminAccess(true).changed,false);
  assert.deepEqual(g.state,before);
  assert.equal(g.restoreAdminAssets({grantCastle:true}).changed,false);
  assert.equal(g.state.home,'edo');
  assert.equal(g.state.castles.edo.owner,g.state.clan);
  assert(g.selectAdminCastle().ok);
  assert.equal(g.state.home,'edo');
  assert.equal(g.state.castles[home].owner,g.state.clan);
  const selected=structuredClone(g.state);
  assert.equal(g.selectAdminCastle().changed,false);
  assert.equal(g.selectAdminCastle(home).ok,false);
  assert.deepEqual(g.state,selected);
  assert.deepEqual(E.fromSave(g.exportSave(),roster,{isAdmin:true}).state,g.state);
  // Refreshing authentication must not refill a depleted garrison from old home.
  g.state.castles.edo.troops=37;
  assert.equal(g.setAdminAccess(true).changed,false);
  assert.equal(g.state.castles.edo.troops,37);
});

test('historical Edo collections gain missing regular ranks while retaining paid rewards, formation and wounds',()=>{
  const g=create({clan:'徳川家'}),noble=roster.find(o=>o.courtNoble);
  assert(g._grantOfficerVariant(noble.id,noble.rank).isNew);
  g.state.officerHealth.values[IEYASU]=23;
  assert(g.drawOfficers(1).ok);
  assert(g.setAdminAccess(true,{restoreAssets:false}).ok);
  assert(g._grantOfficerVariant(IEYASU,'U').isNew);
  const legacy=JSON.parse(g.exportSave()),loaded=E.fromSave(legacy,roster,{isAdmin:true});
  assert.equal(loaded.collection().variants,2049);
  assert.equal(loaded.collection().officers,257);
  assert.deepEqual(loaded.ownedRanks(noble.id),[noble.rank]);
  for(const id of legacy.state.officers)assert.equal(loaded.state.officerHealth.values[id],legacy.state.officerHealth.values[id]);
  for(const key of ['magatama','stats','gachaHistory','army','governors'])assert.deepEqual(loaded.state[key],legacy.state[key]);
  const newOfficer=roster.find(o=>!legacy.state.officers.includes(o.id)&&loaded.state.officers.includes(o.id));
  assert.equal(loaded.state.officerHealth.values[newOfficer.id],100);
  assert.equal(loaded.restoreAdminAssets().changed,false);
  assert.deepEqual(E.fromSave(loaded.exportSave({compact:true}),roster,{isAdmin:true}).state,loaded.state);
});

test('legacy operator loads complete Edo and clear its obsolete castle work',()=>{
  for(const oldLevel of [19,32,64]){
    const g=create({isAdmin:true}),home=oldLevel===64?'nijo':'kiyosu';
    g.state.home=home;
    g.state.buildings=structuredClone(create().state.buildings);
    Object.assign(g.state.castles[home],{owner:g.state.clan,level:oldLevel,wall:9,troops:8765});
    Object.assign(g.state.castles.edo,{level:4,wall:6,troops:500});
    g.state.resources.gold=999999;g.state.resources.wood=999999;g.state.resources.stone=999999;
    assert(g.upgradeCastle('edo').ok);
    assert(g.upgrade('farm').ok);
    const raw=JSON.parse(g.exportSave()),original=structuredClone(raw);
    const loaded=E.fromSave(raw,roster,{isAdmin:true});
    assert.deepEqual(raw,original,'Load must not edit caller input');
    assert.equal(loaded.state.home,'edo');
    const expectedLevel=oldLevel===64?48:oldLevel;
    assert.deepEqual(loaded.state.castles.edo,{owner:g.state.clan,level:256,wall:256,troops:8765});
    assert.deepEqual(loaded.state.castles[home],{...original.state.castles[home],level:expectedLevel});
    assert.deepEqual(loaded.state.resources,g.state.resources);
    assert.equal(loaded.state.jobs.some(j=>j.kind==='building'),false);
    assert.equal(loaded.state.jobs.some(j=>j.kind==='castle'&&j.id==='edo'),false);
    assert.deepEqual(E.fromSave(loaded.exportSave(),roster,{isAdmin:true}).state,loaded.state,'Migrated jobs must remain saveable');
  }
});

test('fixed operator home is independent of optional U restoration and survives CPU invasions',()=>{
  const g=create();
  const result=g.setAdminAccess(true,{restoreAssets:false});
  assert(result.ok);assert.equal(g.state.home,'edo');assert.equal(g.state.castles.edo.owner,g.state.clan);
  assert.equal(g.ownsVariant(IEYASU,'U'),false,'Skipping U restoration does not skip the fixed home');
  g.state.troops=0;g.state.castles.edo.troops=0;
  for(const castle of D.castles)if(castle.id!=='edo')Object.assign(g.state.castles[castle.id],{owner:'武田家',troops:999999});
  g.random=()=>0;
  for(let turn=9;turn<=120;turn+=3){g.state.turn=turn;g._cpuTurn();}
  assert.equal(g.state.home,'edo');assert.equal(g.state.castles.edo.owner,g.state.clan);
  assert.equal(g.state.gameOver,false);
});

test('imported role flags cannot authorize U or Edo and never survive validation',()=>{
  const source=create({isAdmin:true,startCastle:'edo'});
  const raw=JSON.parse(source.exportSave());
  raw.isAdmin=true;raw.role='admin';raw.state.isAdmin=true;raw.state.role='admin';
  const normal=E.fromSave(raw,roster);
  assert.equal(normal.isAdmin,false);
  assert.equal(normal.state.home,'okazaki');
  assert.equal(normal.state.castles.edo.owner===normal.state.clan,false);
  assert.equal(normal.ownsVariant(IEYASU,'U'),false);
  assert(normal.ownsVariant(IEYASU,'SSS'));
  assert.equal(Object.hasOwn(normal.state,'isAdmin'),false);
  assert.equal(Object.hasOwn(normal.state,'role'),false);
  assert.equal(E.fromSave(raw,roster,{isAdmin:'true'}).isAdmin,false);
  const authenticated=E.fromSave(raw,roster,{isAdmin:true});
  assert.equal(authenticated.state.home,'edo');
  assert(authenticated.ownsVariant(IEYASU,'U'));
  assert.equal(Object.hasOwn(JSON.parse(authenticated.exportSave()),'isAdmin'),false);
  assert.equal(Object.hasOwn(authenticated.state,'isAdmin'),false);
});

test('legacy Edo-only campaign migrates its castle progress and retains the whole game',()=>{
  const source=create({isAdmin:true,startCastle:'edo'});
  source.state.castles.edo.level=12;source.state.castles.edo.wall=7;source.state.castles.edo.troops=5432;
  source.state.resources.gold=98765;source.state.resources.wood=99999;source.state.resources.stone=99999;
  assert(source.upgradeCastle('edo').ok);
  const raw=JSON.parse(source.exportSave()),original=structuredClone(raw);
  const migrated=E.fromSave(raw,roster);
  assert.deepEqual(raw,original,'import must not mutate the input object');
  assert.equal(Object.keys(migrated.state.castles).length,131);
  assert.equal(migrated.state.home,'okazaki');
  assert.deepEqual(migrated.state.castles.okazaki,{...source.state.castles.edo,owner:'徳川家'});
  assert.deepEqual(migrated.state.resources,source.state.resources);
  assert.deepEqual(migrated.state.army,source.state.army);
  assert.equal(migrated.state.troops,source.state.troops);
  assert.equal(migrated.state.gameOver,false);
  assert.equal(migrated.state.jobs.some(j=>j.kind==='castle'&&j.id==='edo'),false);
  assert.equal(migrated.state.captureRewards.includes('edo'),false);
  assert(migrated.state.captureRewards.includes('okazaki'));
  assert.deepEqual(E.fromSave(migrated.exportSave(),roster).state,migrated.state);
});

test('role revocation safely moves Edo home, deduplicates SSS and is idempotent',()=>{
  const g=create({isAdmin:true});
  g._grantOfficerVariant(IEYASU,'SSS');
  g.selectAdminCastle();
  const resources=structuredClone(g.state.resources),officers=[...g.state.officers];
  assert(g.setAdminAccess(false).changed);
  assert.equal(g.state.home,'okazaki');
  assert.equal(g.state.castles.edo.owner===g.state.clan,false);
  assert.deepEqual(g.ownedRanks(IEYASU),D.ranks.filter(rank=>rank!=='U'));
  assert.deepEqual(g.state.officers,officers);
  assert.deepEqual(g.state.resources,resources);
  assert.equal(g.state.officerVariants.filter(v=>v===IEYASU+':SSS').length,1);
  const before=structuredClone(g.state);
  assert.equal(g.setAdminAccess(false).changed,false);
  assert.deepEqual(g.state,before);
  assert.equal(g.setAdminAccess('true').ok,false);
  assert.equal(g.isAdmin,false);
  assert.deepEqual(g.state,before);
});

test('legacy Ieyasu U history migrates to valid SSS history without duplicate ownership',()=>{
  const g=create({isAdmin:true,clan:'徳川家'});
  g._grantOfficerVariant(IEYASU,'SSS');
  const pool=g.gachaPool('U'),index=pool.findIndex(o=>o.id===IEYASU),rolls=[.995,(index+.5)/pool.length];
  g.random=()=>rolls.shift();assert(g.drawOfficers(1).ok);
  const migrated=E.fromSave(g.exportSave(),roster);
  assert.equal(migrated.state.gachaHistory[0].rank,'SSS');
  assert.equal(migrated.state.officerVariants.filter(v=>v===IEYASU+':SSS').length,1);
  assert.equal(migrated.state.officerVariants.includes(IEYASU+':U'),false);
  assert.equal(migrated.state.stats.gachaDraws,1);
  assert.deepEqual(E.fromSave(migrated.exportSave(),roster).state,migrated.state);
});

test('ordinary campaign can conquer all 126 eligible castles and claim unification while Kagoshima stays a reward target',()=>{
  const g=create();g.state.resources.rice=9999999;
  while(g.ownedCastles().length<126){
    const target=g.adjacentTargets().find(c=>g.canOwnCastle(c.id));assert(target);assert.notEqual(target.id,'edo');assert.notEqual(target.id,'kyoto_gosho');assert.notEqual(target.id,'kagoshima');
    g.state.command=3;g.state.troops=50000;g.state.seed=1;
    const result=g.attack(target.id);assert(result.ok&&result.battle.won);
  }
  assert.equal(g.state.won,true);
  assert.equal(g.questStatus('unify').target,126);
  assert(g.claimQuest('unify').ok);
  assert.deepEqual(g.adjacentTargets().map(c=>c.id),['kagoshima']);assert.equal(g.canOwnCastle('kagoshima'),false);
  const before=structuredClone(g.state);
  assert.equal(g.attack('edo').ok,false);
  assert.equal(g.upgradeCastle('edo').ok,false);
  assert.deepEqual(g.state,before);
  const loaded=E.fromSave(g.exportSave(),roster);
  assert.equal(loaded.state.won,true);
  assert.equal(loaded.state.castles.edo.owner===loaded.state.clan,false);
});

test('the exclusive U uses 德川家 while ordinary Tokugawa variants and selectable house remain unchanged',()=>{
  const ordinary=create({clan:'徳川家'}),operator=create({clan:'徳川家',isAdmin:true}),canonical=roster.find(o=>o.id===IEYASU);
  assert.equal(canonical.name,'徳川家康');assert.equal(ordinary.officer(IEYASU).name,'徳川家康');assert.equal(operator.officer(IEYASU).name,'德川家康');
  for(const rank of D.ranks){const variant=operator.officer(IEYASU,rank);assert.equal(variant.id,IEYASU);assert.equal(variant.clan,rank==='U'?'德川家':'徳川家');assert.equal(variant.name,rank==='U'?'德川家康':'徳川家康');}
  assert.equal(ordinary.officer(IEYASU,'U').name,'德川家康','The unowned exclusive artwork preview uses its variant name');
  assert.equal(ordinary.canOwnOfficerVariant(IEYASU,'U'),false);assert.equal(operator.baseOfficer(IEYASU).name,'徳川家康');assert.equal(D.clans.find(c=>c.name==='徳川家').leader,'徳川家康');
  const loaded=E.fromSave(operator.exportSave(),roster,{isAdmin:true});assert.equal(loaded.officer(IEYASU).name,'德川家康');loaded.setAdminAccess(false);assert.equal(loaded.officer(IEYASU).name,'徳川家康');assert.equal(loaded.highestOwnedRank(IEYASU),'SSS');
});

test('Ieyasu U retains four maximum abilities in his card, active formation and reloaded campaign',()=>{
  const owner=create({isAdmin:true}),abilities=['lead','valor','intellect','politics'];
  const values=officer=>abilities.map(stat=>officer[stat]);
  assert(owner.assignArmy([IEYASU]).ok);
  const loaded=E.fromSave(owner.exportSave(),roster,{isAdmin:true});
  for(const game of [owner,loaded]){
    assert.deepEqual(values(game.officer(IEYASU)),[100,100,100,100]);
    assert.deepEqual(values(game.armyStats()),[100,100,100,100]);
    assert.deepEqual(values(game.officer(IEYASU,'D')),[96,82,94,98]);
    assert.deepEqual(values(game.officer(IEYASU,'SSS')),[100,94,100,100]);
  }
  for(const roles of [{},{isStaff:true},{isDeputy:true},{isSecondaryOperator:true},{isSento:true}]){
    const other=E.fromSave(owner.exportSave(),roster,roles);
    assert.equal(other.ownsVariant(IEYASU,'U'),false);
    assert.equal(other.highestOwnedRank(IEYASU),'SSS');
    assert.deepEqual(values(other.officer(IEYASU)),[100,94,100,100]);
  }
});

test('the reserved house cannot be selected by ordinary players, whose Tokugawa choice still round-trips',()=>{
  assert.throws(()=>create({clan:'德川家'}),/運営・スタッフ専用/);
  assert(!D.clans.some(c=>c.name==='德川家'));assert(D.clans.some(c=>c.name==='徳川家'));
  const ordinary=create({clan:'徳川家',startCastle:'himeji'});assert.equal(ordinary.state.home,'himeji');assert.equal(ordinary.state.clan,'徳川家');
  assert.deepEqual(ordinary.ownedCastles().map(c=>c.id),['himeji']);assert.deepEqual(E.fromSave(ordinary.exportSave(),roster).state,ordinary.state);
  for(const clan of D.clans){const admin=create({isAdmin:true,clan:clan.name});assert.equal(admin.state.clan,'德川家');assert.deepEqual(admin.ownedCastles().map(c=>c.id),['edo']);assert.equal(admin.state.castles.okazaki.owner,'徳川家');}
});

test('operator house migration renames only existing holdings and never ordinary Tokugawa CPU land',()=>{
  for(const clan of D.clans){
    const g=create({clan:clan.name,startCastle:'himeji'});g.state.castles.kochi.owner=g.state.clan;g.state.resources.gold=778899;
    const original=structuredClone(g.state),owned=g.ownedCastles().map(c=>c.id),unownedTokugawa=D.castles.filter(c=>!owned.includes(c.id)&&original.castles[c.id].owner==='徳川家').map(c=>c.id);
    g.setAdminAccess(true);assert.equal(g.state.clan,'德川家');assert.deepEqual(g.ownedCastles().map(c=>c.id).sort(),[...owned,'edo'].sort());
    for(const id of owned)assert.deepEqual(g.state.castles[id],{...original.castles[id],owner:'德川家'});
    for(const id of unownedTokugawa)assert.deepEqual(g.state.castles[id],original.castles[id]);
    assert.deepEqual(g.state.resources,original.resources);assert.deepEqual(g.state.army,original.army);
    const loaded=E.fromSave(g.exportSave(),roster,{isAdmin:true});assert.deepEqual(loaded.state,g.state);assert.equal(loaded.setAdminAccess(true).changed,false);
    assert.deepEqual(loaded.ownedCastles().map(c=>c.id).sort(),[...owned,'edo'].sort());
  }
});

test('opening a reserved-house save without its verified role preserves only its actual non-Edo holdings',()=>{
  const g=create({isAdmin:true});g.state.castles.himeji.owner='德川家';g.state.castles.himeji.level=17;g.state.resources.gold=192837;
  const result=E.fromSave(g.exportSave(),roster);assert.equal(result.state.clan,'徳川家');assert.equal(result.state.home,'himeji');
  assert.deepEqual(result.ownedCastles().map(c=>c.id),['himeji']);assert.equal(result.state.castles.himeji.level,17);assert.equal(result.state.resources.gold,192837);
  assert.equal(result.state.castles.okazaki.owner,'在地衆');assert.deepEqual(E.fromSave(result.exportSave(),roster).state,result.state);
});

test('all 64 Edo facilities start complete and supply level 256 production and effects',()=>{
  const g=create({isAdmin:true}),catalog=g.buildingCatalog();
  assert.equal(catalog.length,64);
  const before=structuredClone(g.state);
  for(const {id} of catalog){
    assert.equal(g.buildingMax(id),256,id);
    assert.equal(g.buildingLevel(id),256,id);
    assert.equal(g.effectiveBuildings()[id],256,id);
    assert.equal(g.costs(id),null,id);
    assert.equal(g.upgrade(id).ok,false,id);
  }
  assert.deepEqual(g.state,before);
  assert.equal(g.state.castles.edo.wall,256);
  assert.equal(g.castleLevelLimit('edo'),256);
  assert.equal(g.state.castles.edo.level,256);
  assert.equal(g.upgradeCastle('edo').ok,false);
  assert.equal(g.commandMax(),35);
  assert.equal(g.constructionSlots(),34);
  const income=g.income(),extra=category=>catalog.filter(b=>!b.core&&b.category===category).reduce((sum,b)=>sum+256*b.effect,0);
  assert.equal(income.facilityLevels.townLevels,64*256);
  assert.equal(income.gross.gold,180+256*(50+180)+extra('gold')+100+255*15);
  assert.equal(income.rankRiceBonus.baseRice,256*450+extra('rice')+170+255*20);
  assert.equal(income.gross.wood,256*170+extra('wood')+40+255*5);
  assert.equal(income.gross.stone,256*130+extra('stone')+30+255*5);
  const militaryCapacity=catalog.filter(b=>!b.core&&b.category==='military').reduce((sum,b)=>sum+256*b.capacity,0);
  assert.equal(g.troopCapacity(),1500+256*2500+militaryCapacity);
  assert.deepEqual(g.facilityUpkeep('wall'),{gold:512,rice:256,wood:256,stone:256});
  g._advanceRealtime(30);
  for(const id of D.resources)assert.equal(g.state.resources[id],before.resources[id]+Math.trunc(income.operatingNet[id]/2),id);
});

test('old Edo saves converge to 256, remove obsolete facility work, and retain unrelated paid jobs',()=>{
  const owner=create({isAdmin:true});
  owner.state.resources={gold:D.assetCap,rice:D.assetCap,wood:D.assetCap,stone:D.assetCap};
  assert(owner.research('commerce').ok);
  const save=JSON.parse(owner.exportSave()),s=save.state;
  s.buildings.keep=900;s.buildings.wall=300;s.buildings.farm=4;s.buildings.gold_mine=0;
  s.castles.edo.wall=300;s.command=100;
  const research=structuredClone(s.jobs[0]);
  s.jobs.push({kind:'building',id:'wall',targetLevel:301,total:3,remaining:2,totalSeconds:180,remainingSeconds:110});
  const original=structuredClone(save),restored=E.fromSave(save,roster,{isAdmin:true});
  assert.deepEqual(save,original);
  assert(Object.values(restored.state.buildings).every(level=>level===256));
  assert.equal(restored.state.castles.edo.wall,256);assert.equal(restored.state.command,35);
  assert.deepEqual(restored.state.jobs,[research]);assert.deepEqual(restored.state.resources,s.resources);
  assert.deepEqual(E.fromSave(restored.exportSave(),roster,{isAdmin:true}).state,restored.state);
  for(const options of [{},{isDeputy:true},{isStaff:true}]){
    const other=E.fromSave(restored.exportSave(),roster,options);
    assert.equal(other.buildingMax('wall'),32);
    assert(other.buildingLevel('wall')<=32);
  }
});

test('Edo NPC contributions grant exact quantities with no action cost or cooldown and persist on reload',()=>{
  const g=create({isAdmin:true}),keys=['gold','rice','wood','stone','magatama'];
  const balances=state=>({...state.resources,magatama:state.magatama});
  const expected=balances(g.state),command=g.state.command,clock=g.state.turn;
  for(const [index,key] of keys.entries()){
    const amount=123+index;
    for(let i=0;i<3;i++){
      const before=structuredClone(g.state);
      assert(g.edoContributionQuote(key,amount).ok);assert.deepEqual(g.state,before);
      assert(g.receiveEdoContribution(key,amount).ok);expected[key]+=amount;
      assert.deepEqual(balances(g.state),expected);assert.equal(g.state.command,command);assert.equal(g.state.turn,clock);
    }
  }
  assert.deepEqual(balances(E.fromSave(g.exportSave(),roster,{isAdmin:true}).state),expected);
  for(const key of keys){
    if(key==='magatama')g.state.magatama=D.assetCap-2;else g.state.resources[key]=D.assetCap-2;
    let before=structuredClone(g.state);assert.equal(g.receiveEdoContribution(key,3).ok,false);
    assert.deepEqual(g.state,before);assert(g.receiveEdoContribution(key,2).ok);
    before=structuredClone(g.state);assert.equal(g.receiveEdoContribution(key,1).ok,false);assert.deepEqual(g.state,before);
  }
  const clean=create({isAdmin:true});
  for(const [key,n] of [['unknown',1],['__proto__',1],['constructor',1],['wood',0],['wood',-3],['wood',1.5],['wood','8'],['wood',NaN],['wood',Infinity],['wood',Number.MAX_SAFE_INTEGER+1]]){
    const before=structuredClone(clean.state);
    assert.equal(clean.edoContributionQuote(key,n).ok,false);assert.equal(clean.receiveEdoContribution(key,n).ok,false);assert.deepEqual(clean.state,before);
  }
  for(const roles of [{},{isStaff:true},{isDeputy:true},{isSecondaryOperator:true},{isSento:true}]){
    const other=create(roles);
    other.state.home='edo';const before=structuredClone(other.state);
    assert.equal(other.receiveEdoContribution('magatama',9).ok,false);assert.deepEqual(other.state,before);
  }
  clean.state.home='kiyosu';const before=structuredClone(clean.state);
  assert.equal(clean.receiveEdoContribution('wood',10).ok,false);assert.deepEqual(clean.state,before);
});

test('Edo fills all five assets together from their current balances and rejects a full or ineligible treasury',()=>{
  const g=create({isAdmin:true}),cap=D.assetCap,keys=['gold','rice','wood','stone','magatama'];
  const balances=state=>({...state.resources,magatama:state.magatama});
  Object.assign(g.state.resources,{gold:0,rice:cap,wood:cap-7,stone:53});g.state.magatama=cap-1;
  const before=structuredClone(g.state),amounts={gold:cap,rice:0,wood:7,stone:cap-53,magatama:1};
  const full=Object.fromEntries(keys.map(key=>[key,cap])),quote=g.edoContributionAllQuote();
  assert.equal(quote.ok,true);assert.equal(quote.mode,'all');assert.equal(quote.cap,cap);
  assert.deepEqual(quote.amounts,amounts);assert.deepEqual(quote.balances,balances(before));
  assert.deepEqual(g.state,before,'A bulk quote must not grant resources');
  const received=g.receiveAllEdoContributions();
  assert.equal(received.ok,true);assert.deepEqual(received.amounts,amounts);assert.deepEqual(received.balances,full);
  assert.deepEqual(balances(g.state),full);assert.equal(g.state.command,before.command);
  assert.equal(g.state.troops,before.troops);assert.equal(g.state.turn,before.turn);
  assert.equal(g.state.log.length,before.log.length+1);
  assert.deepEqual(balances(E.fromSave(g.exportSave(),roster,{isAdmin:true}).state),full);
  const fullState=structuredClone(g.state);
  assert.equal(g.edoContributionAllQuote().code,'ASSET_LIMIT');
  assert.equal(g.receiveAllEdoContributions().code,'ASSET_LIMIT');assert.deepEqual(g.state,fullState);
  g.state.resources.gold-=12;g.state.magatama-=3;
  const refill=g.receiveAllEdoContributions();
  assert.deepEqual(refill.amounts,{gold:12,rice:0,wood:0,stone:0,magatama:3});
  assert.deepEqual(balances(g.state),full);
  for(const roles of [{},{isStaff:true},{isDeputy:true},{isSecondaryOperator:true},{isSento:true}]){
    const other=create(roles);other.state.home='edo';const saved=structuredClone(other.state);
    assert.equal(other.edoContributionAllQuote().code,'EDO_RESIDENCE_REQUIRED');
    assert.equal(other.receiveAllEdoContributions().code,'EDO_RESIDENCE_REQUIRED');assert.deepEqual(other.state,saved);
  }
  for(const change of [state=>{state.home='kiyosu';},state=>{state.castles.edo.owner='織田家';}]){
    const other=create({isAdmin:true});change(other.state);const saved=structuredClone(other.state);
    assert.equal(other.receiveAllEdoContributions().code,'EDO_RESIDENCE_REQUIRED');assert.deepEqual(other.state,saved);
  }
});

test('Edo cannot be occupied by any CPU faction, even in an ordinary campaign',()=>{
  const g=create();const owner=g.state.castles.edo.owner;
  for(const castle of D.castles)Object.assign(g.state.castles[castle.id],{troops:castle.id==='edo'?0:999999});
  g.random=()=>0;
  for(let turn=9;turn<=120;turn+=3){g.state.turn=turn;g._cpuTurn();assert.equal(g.state.castles.edo.owner,owner);}
});

console.log(`${count} operator privilege, migration and campaign tests passed.`);
