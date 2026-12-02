'use strict';
// Compare the actual campaign picker and first territory page on the same saved state.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {performance}=require('node:perf_hooks');
const {officers}=require('./audit-economy.cjs');

if(!process.argv[2])throw Error('Pass the path to the previous source checkout.');
function extract(source,name){
  const start=source.indexOf('  function '+name+'(');
  assert(start>=0,name);
  const firstLine=source.indexOf('\n',start);
  const end=source.slice(start,firstLine).endsWith('}')?firstLine:source.indexOf('\n  }',firstLine)+4;
  return source.slice(start,end);
}
function fixture(directory,savedState){
  const {SengokuEngine,SENGOKU_DATA:data}=require(path.join(directory,'engine.js'));
  const travel=require(path.join(directory,'travel.js')),game=new SengokuEngine({clan:'武田家',officers,seed:307});
  if(savedState)game.state=structuredClone(savedState);
  else {
    let count=game.ownedCastleIds().length;
    for(const c of data.castles)if(count<90&&game.canOwnCastle(c.id)&&game.state.castles[c.id].owner!==game.state.clan){game.state.castles[c.id].owner=game.state.clan;count++;}
  }
  let castleDetails=0,publicOwnerReads=0;
  const castle=game.castle.bind(game);
  game.castle=id=>{castleDetails++;return castle(id);};
  const context=vm.createContext({
    game,data,window:{SengokuTravel:travel},state:()=>game.state,
    selectedCastle:game.state.home,staffBaseId:data.staffBaseId,regionalAttackSourceCastleId:'',
    regionalAttackRegion:'all',regionalAttackQuery:'',regionalAttackSignature:'',
    mapRegion:'all',territoryState:'all',mapQuery:'',territoryPage:1,
    courtEstateHolding:()=>null,campaignMarchContext:()=>({marches:[],clock:{elapsedMs:0}}),campaignTargetMarchStatus:()=>null,
    campaignOwnerInfo:()=>{publicOwnerReads++;return {label:'未確認',owners:[]};},
    esc:String,num:String,clanCrest:()=>'',campaignOwnerMarkup:()=>'',campaignCastleOwnerAppearance:()=>null,
    campaignCastleGrowth:c=>({level:c.level,summary:String(c.level)}),durabilityMarkup:c=>String(c.durability?.current),
    catalogChips:()=>'',pageControls:()=>'',catalogMatches:(text,query)=>text.includes(query)
  });
  const source=fs.readFileSync(path.join(directory,'app.js'),'utf8');
  vm.runInContext(['campaignAttackSources','courtEstateCastle','regionalAttackRows','territoryRows','territoryResults'].map(name=>extract(source,name)).join('\n'),context);
  const ledger=()=>game.withReadSnapshot(()=>{
    const header=game.income(),rank=game.evaluation(),panels=game.income(),capacity=game.troopCapacity();
    return [header,rank,panels,capacity];
  });
  return {state:game.state,ledger,picker:()=>context.regionalAttackRows(),territories:()=>context.territoryResults(),counts(read){castleDetails=0;publicOwnerReads=0;read();return {castleDetails,publicOwnerReads};}};
}
const previous=fixture(path.resolve(process.argv[2])),current=fixture(path.resolve(__dirname,'..'),previous.state);
function compare(name,count){
  const before=previous[name],after=current[name];
  assert.equal(JSON.stringify(before()),JSON.stringify(after()),'Both versions must render the same decisions and details');
  for(let i=0;i<5;i++){before();after();}
  const a=[],b=[],sample=fn=>{const start=performance.now();for(let i=0;i<count;i++)fn();return (performance.now()-start)/count;};
  for(let i=0;i<9;i++){if(i%2===0)a.push(sample(before));b.push(sample(after));if(i%2===1)a.push(sample(before));}
  const median=s=>s.sort((x,y)=>x-y)[4],beforeMs=median(a),afterMs=median(b);
  return {beforeMs,afterMs,reductionPercent:100*(1-afterMs/beforeMs),beforeReads:previous.counts(before),afterReads:current.counts(after)};
}
console.log(JSON.stringify({scenario:'131 castles, 90 owned, nine alternating warmed Node samples. Territory first page, regional target calculation and synchronous income/rank/capacity reads; no network or GPU.',ledger:compare('ledger',180),territories:compare('territories',120),picker:compare('picker',30)},null,2));
