'use strict';
// Real field mounts with a fixed clock and deferred in-memory responses.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs'),StableDOM=require('../stable-dom.js');
const source=fs.readFileSync(require.resolve('../field.js'),'utf8');
const rules={targetCastles:true,specialBaseBattles:true,branchBattles:true};
const player=(ownerId,troops)=>({playerId:ownerId,name:'領主'+ownerId,clan:'織田家',homeCastleId:'edo',homeCastleName:'江戸城',level:3,defenseTroops:troops,defensePower:troops*2,attackable:false,battleMode:'reward',capturable:false,branches:[{id:'edo_north',parentCastleId:'edo',direction:'north',level:3,defenseTroops:troops,defensePower:troops*2,attackable:false}]});
const publicPage=(ownerId,troops)=>({ok:true,players:[player(ownerId,troops)],total:1,nextCursor:null,rules});
const privatePage=(ownerId,troops)=>({ok:true,self:player(ownerId,troops),rules,relationships:[],battles:[],attack:{ready:true,availableTroops:troops,minTroops:300,maxTroops:100000,command:3,rice:9000}});
async function settle(){for(let i=0;i<16;i++)await Promise.resolve();}
function fixture(){
 const {doc}=setup(),reads=[],pending=[],troops=new Map(),latest=new WeakMap();let deferred=false;
 doc.hidden=false;doc.addEventListener=doc.removeEventListener=()=>{};
 const scope={document:doc,Date:class extends Date{static now(){return 100000;}},setTimeout:()=>1,clearTimeout(){},SengokuStableDOM:StableDOM,SENGOKU_DATA:{castles:[{id:'edo',name:'江戸城'}]},SengokuWorldMap:{mount(node,options){const host=node.closest('[data-test-owner]');latest.set(host,options);return{update(next){latest.set(host,next);},destroy(){}};}}};
 scope.window=scope;vm.runInNewContext(source,scope);
 function mount(ownerId,stateKey='troop-invalidation'){
  const host=doc.createElement('div');host.setAttribute('data-test-owner',ownerId);doc.body.appendChild(host);
  const local={home:'edo',troops:9000,command:3,resources:{rice:9000},army:[],tech:{},morale:80};
  const controller=scope.SengokuField.mount(host,{stateKey,identity:{id:ownerId},geography:{castles:{edo:{lon:139.754,lat:35.686}}},getState:()=>local,getSyncStatus:()=>({writable:true}),request:(route,options)=>{
   assert.equal(options.method,'GET');reads.push({ownerId,route});
   if(!deferred)return Promise.resolve(route==='/field/me'?privatePage(ownerId,troops.get(ownerId)||1000):publicPage(ownerId,troops.get(ownerId)||1000));
   return new Promise((resolve,reject)=>pending.push({ownerId,route,resolve:count=>resolve(route==='/field/me'?privatePage(ownerId,count):publicPage(ownerId,count)),reject}));
  }});
  return{host,controller,branch:()=>latest.get(host).castles.flatMap(group=>group.players).find(row=>row.playerId===ownerId).branches[0]};
 }
 return{mount,reads,pending,api:scope.SengokuField,setTroops:(ownerId,count)=>troops.set(ownerId,count),defer:()=>{deferred=true;}};
}
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('returning to the field after a troop transfer reads fresh counts without waiting fifteen seconds',async()=>{
  const f=fixture();let view=f.mount('me');
  try{
   await view.controller.refresh();assert.equal(f.reads.length,2);assert.equal(view.branch().defenseTroops,1000);view.controller.destroy();
   view=f.mount('me');await settle();assert.equal(f.reads.length,2,'an unchanged fresh cache is reused');view.controller.destroy();
   f.setTroops('me',4321);assert.equal(f.api.invalidateTroopState('me'),true);
   view=f.mount('me');await view.controller.refresh();
   assert.equal(f.reads.length,4,'the same-clock remount starts private and public reads immediately');assert.equal(view.branch().defenseTroops,4321);
  }finally{view.controller.destroy();}
 });
 await test('invalidation retires pre-transfer reads and does not let their completion erase a newer request',async()=>{
  for(const order of ['old-first','new-first']){
   const f=fixture(),view=f.mount('me');
   try{
    await view.controller.refresh();f.defer();const old=view.controller.refresh({background:true});await settle();assert.equal(f.pending.length,2);
    assert(f.api.invalidateTroopState('me'));const fresh=view.controller.refresh({background:true});await settle();assert.equal(f.pending.length,4,'a fresh read must not join the retired promise');
    if(order==='old-first'){
     f.pending[0].resolve(777);f.pending[1].resolve(777);await old;
     assert.equal(view.branch().defenseTroops,1000);void view.controller.refresh({background:true});await settle();assert.equal(f.pending.length,4,'the old finally cannot clear the current read');
    }
    f.pending[2].resolve(6543);f.pending[3].resolve(6543);await fresh;assert.equal(view.branch().defenseTroops,6543);
    if(order==='new-first'){f.pending[0].resolve(777);f.pending[1].resolve(777);await old;assert.equal(view.branch().defenseTroops,6543,'late pre-transfer results cannot undo the new count');}
   }finally{view.controller.destroy();}
  }
 });
 await test('cache invalidation matches the exact owner across surfaces and leaves other accounts untouched',async()=>{
  const f=fixture(),mine=f.mount('me'),secondSurface=f.mount('me','second-surface'),other=f.mount('alias:me');let otherAgain,mineAgain,secondAgain;
  try{
   await Promise.all([mine.controller.refresh(),secondSurface.controller.refresh(),other.controller.refresh()]);assert.equal(f.reads.length,6);
   mine.controller.destroy();secondSurface.controller.destroy();other.controller.destroy();
   assert.equal(f.api.invalidateTroopState(''),false);assert.equal(f.api.invalidateTroopState(null),false);assert.equal(f.api.invalidateTroopState('missing'),false);
   assert.equal(f.api.invalidateTroopState('me'),true);otherAgain=f.mount('alias:me');await settle();assert.equal(f.reads.length,6,'a suffix-matching owner retains its fresh cache');
   mineAgain=f.mount('me');secondAgain=f.mount('me','second-surface');await Promise.all([mineAgain.controller.refresh(),secondAgain.controller.refresh()]);
   assert.equal(f.reads.length,10);assert.equal(f.reads.filter(read=>read.ownerId==='alias:me').length,2);
  }finally{for(const view of [mine,secondSurface,other,otherAgain,mineAgain,secondAgain])view?.controller.destroy();}
 });
 console.log(`${count} field troop invalidation checks passed. No live requests.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
