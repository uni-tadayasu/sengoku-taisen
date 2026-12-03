/* Shared officer indexes exist only during a synchronous read-only paint. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('../tools/audit-economy.cjs');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function fullGame(){
 const game=fixture(16,8);
 game.state.officers=officers.map(row=>row.id);
 game.state.officerVariants=officers.flatMap(row=>D.ranks.filter(rank=>game.canOwnOfficerVariant(row.id,rank)).map(rank=>row.id+':'+rank));
 game.state.army=game.state.officers.slice(0,3);
 game.state.officerHealth={version:1,asOfElapsedMs:0,values:Object.fromEntries(game.state.officers.map((id,index)=>[id,index%101]))};
 game.state.realtime.elapsed=12.345;
 return game;
}
test('eight officer cards and army reads share one health projection without sharing returned views',()=>{
 const game=fullGame(),ids=game.state.officers.slice(0,8),expected=ids.map(id=>game.officerHealth(id)),army=game.armyHealth(ids),stats=game.armyStats(),before=structuredClone(game.state),raw=game.state.officerHealth;
 let projections=0;
 Object.defineProperty(game.state,'officerHealth',{enumerable:true,configurable:true,get(){projections++;return raw;}});
 game.withReadSnapshot(()=>{
  const rows=ids.map(id=>game.officerHealth(id));assert.deepEqual(rows,expected);
  rows[0].current=0;rows[0].marching=true;
  assert.deepEqual(game.officerHealth(ids[0]),expected[0]);
  assert.deepEqual(game.armyHealth(ids),army);assert.deepEqual(game.armyStats(),stats);
  assert.equal(game.officerHealth('not-owned'),null);
 });
 assert.equal(projections,1,'a paint normalizes the full health table once');
 assert.deepEqual(game.state,before);
});
test('time, marching formations, injury and same-length variant edits are fresh on the next paint',()=>{
 const game=fullGame(),id=game.state.officers[0],read=()=>game.withReadSnapshot(()=>({health:game.officerHealth(id),rank:game.highestOwnedRank(id),stats:game.armyStats([id])}));
 game.state.officerVariants=[id+':D'];const first=read();
 game.state.officerVariants[0]=id+':U';game.state.realtime.elapsed+=6;
 const recovered=read();assert(recovered.health.current>first.health.current);assert.equal(recovered.rank,'U');
 game.state.march={army:[id],departedElapsedMs:0};const marching=read();assert.equal(marching.health.current,0);assert.equal(marching.health.marching,true);assert.equal(marching.health.recovering,false);
 game.state.march=null;game.state.officerHealth.values[id]=50;assert(read().health.current>50);
 game.state=structuredClone(game.state);game.state.officerHealth.values[id]=100;assert.equal(read().health.current,100);
 game.setRoleAccess({isAdmin:true});assert.deepEqual(game.withReadSnapshot(()=>game.officer(D.adminAssets.officerId,'U')),game.officer(D.adminAssets.officerId,'U'));
});
test('scopes end on exceptions and state replacement; unscoped calls always see direct edits',()=>{
 const game=fullGame(),id=game.state.officers[0];
 assert.throws(()=>game.withReadSnapshot(()=>{game.officerHealth(id);game.ownedRanks(id);throw Error('failed paint');}),/failed paint/);
 game.state.officerHealth.values[id]=70;assert(game.officerHealth(id).current>70);
 game.state.officerVariants=[id+':D'];assert.equal(game.highestOwnedRank(id),'D');
 game.state.officerVariants[0]=id+':U';assert.equal(game.highestOwnedRank(id),'U');
 game.withReadSnapshot(()=>{
  game.officerHealth(id);game.ownsVariant(id,'U');game.state=structuredClone(game.state);
  game.state.officerHealth.values[id]=100;game.state.officerVariants[0]=id+':D';
  assert.equal(game.officerHealth(id).current,100);assert.equal(game.ownsVariant(id,'U'),false);
 });
});
test('catalog and appointment paging enter a fresh synchronous scope even without a whole-page render',()=>{
 const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
 for(const name of ['officersResults','officerChoiceResults']){
  const start=source.indexOf('  function '+name+'('),end=source.indexOf('\n  function ',start+5),definition=source.slice(start,end);
  assert(start>=0&&end>start);let scopes=0;
  const scope={game:{withReadSnapshot(read){scopes++;return 'scoped';}}};vm.createContext(scope);vm.runInContext(definition,scope);
  assert.equal(scope[name](),'scoped');assert.equal(scopes,1);
 }
});
console.log(checks+' officer read-cache correctness and lifetime groups passed.');
