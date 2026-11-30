/* Same-state advisor benchmark. Optional argv[2]: previous engine.js file. */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const {fixture,officers}=require('./audit-economy.cjs');
function battleFixture(){
  const game=fixture(16,100),s=game.state;
  s.officers=officers.map(officer=>officer.id);
  s.officerVariants=officers.flatMap(officer=>D.ranks.filter(rank=>game.canOwnOfficerVariant(officer.id,rank)).map(rank=>officer.id+':'+rank));
  s.army=s.officers.slice(0,3);
  s.governors=Object.fromEntries(D.buildings.map((building,index)=>[building.id,officers[index+3].id]));
  s.troops=500000;s.resources.rice=E.ASSET_CAP;
  s.castles.nijo.owner='在地衆';s.castles.nijo.troops=22000;
  s.castles.saga.owner='在地衆';s.castles.saga.troops=28000;
  s.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:20,fallen:false}];
  return game;
}
const scenarios=[{mode:'castle',targetId:'saga'},{mode:'branch',targetId:'nijo_north'},{mode:'roaming',targetId:'ronin_vanguard'}];
const methods=['armyStats','officer','_facilityEffect','_attackTravel','troopCapacity','castle','branch','ownedCastleIds'];
function readCounts(game,options,read=()=>game.adviseBattle(options)){
  const counts=Object.fromEntries(methods.map(key=>[key,0])),originals=new Map();
  for(const key of methods){originals.set(key,game[key]);game[key]=function(...args){counts[key]++;return originals.get(key).apply(this,args);};}
  try{return{result:read(),counts};}finally{for(const [key,method]of originals)game[key]=method;}
}
function report(previousPath=process.argv[2]){
  const game=battleFixture(),Previous=previousPath?require(path.resolve(previousPath)).SengokuEngine:null;
  const previous=Previous?new Previous({clan:'武田家',officers,seed:4915}):null;
  if(previous)previous.state=structuredClone(game.state);
  const trials=7,iterations=30,median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
  const measure=run=>{const start=performance.now();for(let i=0;i<iterations;i++)run();return(performance.now()-start)/iterations;};
  const measurements={};
  const policy=game.compileStrategy('兵を温存').policy;
  const operations=[...scenarios.map(options=>({name:options.mode,read:engine=>engine.adviseBattle(options)})),{name:'strategy',read:engine=>engine.planStrategy(policy)}];
  for(const {name,read} of operations){
    const afterRead=readCounts(game,null,()=>read(game)),beforeRead=previous?readCounts(previous,null,()=>read(previous)):null;
    assert(afterRead.result.ok);if(beforeRead)assert.deepEqual(afterRead.result,beforeRead.result,'Advice and every alternative must remain identical');
    for(let i=0;i<12;i++){read(game);if(previous)read(previous);}
    const before=[],after=[];
    for(let i=0;i<trials;i++){
      if(previous&&i%2===0)before.push(measure(()=>read(previous)));
      after.push(measure(()=>read(game)));
      if(previous&&i%2===1)before.push(measure(()=>read(previous)));
    }
    const afterMs=median(after),beforeMs=previous?median(before):null;
    measurements[name]={...(previous?{beforeMs}:{}),afterMs,...(previous?{reductionPercent:100*(1-afterMs/beforeMs),beforeReads:beforeRead.counts}:{}),afterReads:afterRead.counts};
  }
  return{scenario:{officers:officers.length,variants:game.state.officerVariants.length,castles:game.ownedCastleIds().length,facilityLevel:16,governors:D.buildings.length,trials,iterationsPerTrial:iterations,unit:'milliseconds/advice',comparison:'same normalized state and exact output equality; alternating baseline/current samples; local Node runtime; no live players, network or physical-device timing'},measurements};
}
if(require.main===module)console.log(JSON.stringify(report(),null,2));
module.exports={battleFixture,scenarios,readCounts,report};
