'use strict';
const assert=require('node:assert/strict');
globalThis.window=globalThis;
require('../officers-data.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const copy=structuredClone,officers=globalThis.SENGOKU_OFFICERS,roles={isDeputy:true,isSento:true};
const make=options=>new E({clan:'島津家',officers,seed:517,...options});
const save=game=>JSON.parse(game.exportSave());
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
function developedDeputy(){
  const game=make({isDeputy:true}),s=game.state;
  Object.assign(s.castles.kagoshima,{troops:321,level:8,wall:7});
  s.resources={gold:1000000,rice:1000000,wood:1000000,stone:1000000};
  assert(game.upgradeCastle('kagoshima').ok);
  return game;
}

test('verified Sento and deputy authority grants both residences without changing the imperial home',()=>{
  const game=make(roles);
  assert.equal(game.isDeputy,true);assert.equal(game.isSento,true);assert.equal(game.isStaff,false);
  assert.equal(game.state.home,'sento_gosho');assert.equal(game.state.cycle.home,'sento_gosho');
  for(const castleId of ['sento_gosho','kagoshima']){
    assert(game.canOwnCastle(castleId));assert(game.ownedCastleIds().includes(castleId));
    assert.equal(game.canReleaseCastle(castleId),false);
  }
  const commander=game.officer(D.deputyAssets.officerId);
  for(const key of ['lead','valor','intellect','politics'])assert.equal(commander[key],100);
  const staff=make({isStaff:true,isDeputy:true});assert.equal(staff.isDeputy,false);
  const admin=make({...roles,isAdmin:true});assert.equal(admin.isDeputy,false);assert.equal(admin.isSento,false);
});

test('retirement retains Kagoshima construction, garrison, development and assets through both role transition paths',()=>{
  for(const transition of ['reload','live']){
    const previous=developedDeputy(),before=save(previous).state;
    const game=transition==='reload'?E.fromSave(previous.exportSave(),officers,roles):previous;
    if(transition==='live')assert(game.setRoleAccess(roles).ok);
    assert.equal(game.state.home,'sento_gosho');
    assert.deepEqual(game.state.castles.kagoshima,before.castles.kagoshima);
    assert.deepEqual(game.state.jobs,before.jobs);assert.deepEqual(game.state.resources,before.resources);
    assert.deepEqual(game.state.buildings,before.buildings);assert.deepEqual(game.state.army,before.army);
    assert.equal(game.state.walking.campaignId,before.walking.campaignId);
    const sento=copy(game.state.castles.sento_gosho),kagoshima=copy(game.state.castles.kagoshima);
    for(let repeat=0;repeat<3;repeat++){
      assert(game.setRoleAccess(roles).ok);
      const restored=E.fromSave(game.exportSave(),officers,roles);
      assert.deepEqual(restored.state.castles.kagoshima,kagoshima);
      assert.deepEqual(restored.state.castles.sento_gosho,sento);
      assert.deepEqual(restored.state.jobs,before.jobs);
      assert.equal(restored.state.home,'sento_gosho');
    }
  }
});

test('existing Sento accounts recover only their authenticated Kagoshima holding without copying imperial development',()=>{
  const legacy=make({isSento:true});Object.assign(legacy.state.castles.sento_gosho,{troops:777,level:47,wall:12});
  const before=copy(legacy.state.castles),restored=E.fromSave(legacy.exportSave(),officers,roles);
  assert.deepEqual(restored.state.castles.sento_gosho,{...before.sento_gosho,level:200,wall:200});
  assert.deepEqual(restored.state.castles.kagoshima,{...before.kagoshima,owner:restored.state.clan});
  assert.equal(restored.state.home,'sento_gosho');assert.equal(restored.state.cycle.home,'sento_gosho');
  assert.equal(restored.state.castles.kagoshima.level,1);
});

test('repeated world cycles preserve the retained base and paid work without awarding it as captured territory',()=>{
  const game=E.fromSave(developedDeputy().exportSave(),officers,roles),kagoshima=copy(game.state.castles.kagoshima),jobs=copy(game.state.jobs);
  for(const index of [1,2,3]){
    const result=game._settleCycle(index);
    assert.equal(result.captured,0);assert.equal(result.magatama,0);
    assert.equal(game.state.home,'sento_gosho');assert.equal(game.state.cycle.home,'sento_gosho');
    assert.deepEqual(game.state.castles.kagoshima,kagoshima);assert.deepEqual(game.state.jobs,jobs);
    assert(game.ownedCastleIds().includes('sento_gosho'));assert(game.ownedCastleIds().includes('kagoshima'));
  }
});

test('Kagoshima garrison can be used for ordinary troop transfers while both residences survive saving',()=>{
  const game=make(roles),before=game.state.castles.kagoshima.troops;
  const transfer=game.transferTroops('castle:kagoshima','castle:sento_gosho',100);
  assert(transfer.ok,transfer.message);assert.equal(game.state.castles.kagoshima.troops,before-100);
  const restored=E.fromSave(game.exportSave(),officers,roles);
  assert.deepEqual(restored.state.castles.kagoshima,game.state.castles.kagoshima);
  assert.deepEqual(restored.state.castles.sento_gosho,game.state.castles.sento_gosho);
});

test('departure from Sento restores the retained deputy home without overwriting it with imperial castle progress',()=>{
  for(const transition of ['reload','live']){
    const game=E.fromSave(developedDeputy().exportSave(),officers,roles),before=copy(game.state.castles.kagoshima);
    Object.assign(game.state.castles.sento_gosho,{troops:777,level:47,wall:12});
    const restored=transition==='reload'?E.fromSave(game.exportSave(),officers,{isDeputy:true}):game;
    if(transition==='live')assert(restored.setSentoAccess(false).ok);
    assert.equal(restored.isDeputy,true);assert.equal(restored.isSento,false);
    assert.equal(restored.state.home,'kagoshima');assert.equal(restored.state.cycle.home,'kagoshima');
    assert.deepEqual(restored.state.castles.kagoshima,before);
    assert.equal(restored.ownedCastleIds().includes('sento_gosho'),false);
    assert.equal(restored.state.jobs[0].id,'kagoshima');
  }
});

test('deputy dismissal removes Kagoshima access while retaining the current imperial residence',()=>{
  const game=make(roles),sento=copy(game.state.castles.sento_gosho);
  assert(game.setRoleAccess({isSento:true}).ok);
  assert.equal(game.isDeputy,false);assert.equal(game.isSento,true);assert.equal(game.state.home,'sento_gosho');
  assert.equal(game.canOwnCastle('kagoshima'),false);assert.equal(game.ownedCastleIds().includes('kagoshima'),false);
  assert.deepEqual(game.state.castles.sento_gosho,sento);
  const restored=E.fromSave(game.exportSave(),officers,{isSento:true});
  assert.equal(restored.ownedCastleIds().includes('kagoshima'),false);
});

test('saved role flags and ownership cannot grant the second protected residence',()=>{
  const game=make(roles),forged=save(game);forged.state.isDeputy=true;forged.state.isSento=true;
  const ordinarySento=E.fromSave(forged,officers,{isSento:true});
  assert.equal(ordinarySento.isDeputy,false);assert.equal(ordinarySento.canOwnCastle('kagoshima'),false);
  assert.equal(ordinarySento.ownedCastleIds().includes('kagoshima'),false);
  const ordinary=E.fromSave(forged,officers);
  assert.equal(ordinary.isDeputy,false);assert.equal(ordinary.isSento,false);
  assert.equal(ordinary.ownedCastleIds().includes('kagoshima'),false);assert.equal(ordinary.ownedCastleIds().includes('sento_gosho'),false);
});
console.log('PASS retained deputy residence: '+count+' scenarios');
