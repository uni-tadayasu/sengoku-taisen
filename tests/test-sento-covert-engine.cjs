'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js'),Travel=require('../travel.js'),context={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),context);
const officers=JSON.parse(JSON.stringify(context.window.SENGOKU_OFFICERS)),copy=value=>JSON.parse(JSON.stringify(value)),SOURCE='sento_gosho',target={kind:'castle',castleId:'nijo'};
const create=(options={})=>{const game=new E({officers,seed:17,...options});game.state.resources.gold=game.state.resources.rice=100000;game.state.command=game.commandMax();return game;};
const request=game=>({requestId:'sento-dispatch-'+game.state.covert.sequence,campaignId:game.state.walking.campaignId,sequence:game.state.covert.sequence});
const at=(game,elapsed)=>{game.state.turn=Math.floor(elapsed/60000);game.state.realtime.elapsed=elapsed%60000/1000;};
const hire=(game,count=100)=>game.hireCovert(SOURCE,count,request(game));
let checks=0;const test=(name,run)=>{run();checks++;console.log('PASS '+name);};

test('Sento is a dispatch source without changing metropolitan rules or untouched legacy saves',()=>{
 assert.deepEqual(D.majorCityIds,['edo','kyoto_gosho','nijo','osaka','nagoya']);assert.equal(D.castles.find(c=>c.id===SOURCE).majorCity,false);
 assert.deepEqual(D.covert.sourceCastleIds,[...D.majorCityIds,SOURCE]);
 for(const options of [{},{isAdmin:true},{isStaff:true},{isSento:true}]){
  const game=create(options),before=copy(game.state.covert),restored=E.fromSave(game.exportSave(),officers,options);
  assert(!Object.hasOwn(before.reserves,SOURCE));assert.deepEqual(restored.state.covert,before);
  assert.equal(game.covertStatus().targets.length,129);assert(!game.covertStatus().targets.some(t=>t.kind==='castle'&&t.castleId===SOURCE));
 }
 const source=create({isSento:true}).covertStatus().sources.find(s=>s.castleId===SOURCE);
 assert.equal(source.unitType,'kuge');assert.equal(source.unitName,'公家');assert.equal(source.reserve,0);assert(source.available);assert.deepEqual(source.hireCost,D.covert.hire.ashigaru);
});

test('only a current Sento holder may hire or dispatch even when an unauthorized save claims ownership',()=>{
 for(const options of [{},{isAdmin:true},{isStaff:true},{isDeputy:true}]){
  const game=create(options);game.state.castles[SOURCE].owner=game.state.clan;game.state.covert.reserves[SOURCE]=20;
  const before=copy(game.state);assert.equal(game._covertSourceAvailable(SOURCE),false);assert.equal(hire(game,1).ok,false);
  assert.equal(game.departCovertDispatch(SOURCE,target,1,'scout',request(game)).ok,false);assert.deepEqual(game.state,before);
 }
 const game=create({isSento:true}),before=copy(game.state),intent=request(game),result=game.hireCovert(SOURCE,100,intent);
 assert(result.ok);assert.equal(result.result.goldCost,100);assert.equal(result.result.foodCost,100);assert.equal(game.state.command,before.command-1);assert.equal(game.state.troops,before.troops);
 const committed=copy(game.state);assert(game.hireCovert(SOURCE,100,intent).idempotent);assert.deepEqual(game.state,committed);
 const source=game.covertStatus().sources.find(s=>s.castleId===SOURCE);assert.equal(source.capacity,Math.min(20000,Math.floor(game.troopCapacity()/4)));
 game.state.command=game.commandMax();assert.equal(hire(game,source.capacity).code,'COVERT_CAPACITY');
});

test('public court units keep exact outward and return deadlines, reports, maintenance and save restoration',()=>{
 let game=create({isSento:true});assert(hire(game).ok);const before=copy(game.state),maintenance=game.maintenance().troops.covert;
 const result=game.departCovertDispatch(SOURCE,target,40,'scout',request(game));assert(result.accepted);assert.equal(result.result.foodCost,28);assert.equal(result.result.commandCost,1);
 assert.deepEqual(result.march.travel,Travel.plan({sourceCastleId:SOURCE,targetCastleId:target.castleId}));assert.equal(game.state.covert.reserves[SOURCE],60);
 at(game,result.march.arrivesElapsedMs-1);assert.deepEqual(game.settleCovertDue(),[]);assert.equal(game.state.covert.reports.length,0);
 at(game,result.march.arrivesElapsedMs);game.settleCovertDue();const back=copy(game.state.covert.dispatches[0]);assert.equal(back.phase,'returning');assert.equal(game.state.covert.reports.length,1);assert.equal(game.state.covert.reserves[SOURCE],60);
 game=E.fromSave(game.exportSave(),officers,{isSento:true});assert.equal(game.maintenance().troops.covert,maintenance);assert.deepEqual(game.state.covert.dispatches[0],back);
 at(game,back.arrivesElapsedMs-1);assert.deepEqual(game.settleCovertDue(),[]);at(game,back.arrivesElapsedMs);game.settleCovertDue();assert.equal(game.state.covert.reserves[SOURCE],100);assert.equal(game.state.covert.dispatches.length,0);
 assert.equal(game.state.resources.rice,before.resources.rice-28);assert.equal(game.state.resources.gold,before.resources.gold);assert.equal(game.state.covert.reports.length,1);
});

test('station type is canonical and free recall remains possible after losing the retirement seat',()=>{
 const game=create({isSento:true});hire(game);const deployed=game.dispatchCovert(SOURCE,target,40,'station',request(game));assert(deployed.ok);
 const raw=JSON.parse(game.exportSave());raw.state.covert.stations[0].unitType='ninja';raw.state.covert.stations[0].unitName='偽装';
 const restored=E.fromSave(raw,officers,{isSento:false}),station=restored.state.covert.stations[0];assert.equal(station.unitType,'kuge');assert.equal(station.unitName,'公家');
 assert.equal(restored.covertStatus().sources.find(s=>s.castleId===SOURCE).available,false);assert.equal(hire(restored,1).code,'COVERT_SOURCE_UNAVAILABLE');
 const before=copy(restored.state),result=restored.recallCovert(station.id,request(restored));assert(result.accepted);assert.equal(result.result.foodCost,0);assert.equal(result.result.commandCost,0);assert.deepEqual(restored.state.resources,before.resources);
 at(restored,result.march.arrivesElapsedMs);restored.settleCovertDue();assert.equal(restored.state.covert.reserves[SOURCE],100);assert.equal(restored.state.covert.stations.length,0);assert.equal(restored.state.covert.dispatches.length,0);assert.doesNotThrow(()=>E.fromSave(restored.exportSave(),officers));
});

test('Sento retaliation has the same power, losses and incident consumption as foot soldiers',()=>{
 const results=[];
 for(const sento of [false,true]){
  const game=create(sento?{isSento:true}:{}),source=sento?SOURCE:'osaka';game.state.castles[source].owner=game.state.clan;game.state.tech.discipline=3;
  assert(game.hireCovert(source,100,request(game)).ok);const deployed=game.dispatchCovert(source,target,40,'station',request(game));assert(deployed.ok);
  game._recordCovertIncident(source,'nijo');game.random=()=>0;const station=game.state.covert.stations[0],incident=game.state.covert.incidents[0],intent=request(game),result=game.retaliateCovert(station.id,incident.id,intent);
  assert(result.ok);assert.equal(result.result.foodCost,66);assert.equal(result.result.commandCost,1);assert.equal(game.state.covert.incidents[0].used,true);const before=copy(game.state);assert(game.retaliateCovert(station.id,incident.id,intent).idempotent);assert.deepEqual(game.state,before);
  results.push(result.result.battle);
 }
 assert.deepEqual(results[1],results[0]);
});

assert.equal(fs.readFileSync(require.resolve('../engine.js'),'utf8'),fs.readFileSync(require.resolve('../server/game-engine.js'),'utf8'));
console.log(checks+' Sento court dispatch engine scenarios passed.');
