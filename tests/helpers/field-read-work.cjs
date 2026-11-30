'use strict';
// Actual mounted field code, deterministic DOM and in-memory server responses.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {setup}=require('./dom-model.cjs');
const StableDOM=require('../../stable-dom.js');
const {SENGOKU_DATA:D}=require('../../engine.js');
const Travel=require('../../travel.js');
const copy=value=>JSON.parse(JSON.stringify(value));
function targets(owners=4){return D.castles.filter(c=>c.id!=='muromachi_dono').flatMap((castle,index)=>Array.from({length:owners},(_,owner)=>({playerId:index===0&&owner===0?'me':'player_'+index+'_'+owner,name:'領主 '+index+' '+owner,clan:'織田家',homeCastleId:castle.id,homeCastleName:castle.name,targetCastleId:castle.id,targetCastleName:castle.name,level:3,keepLevel:2,defenseTroops:1200,defensePower:3000,attackable:true,battleMode:'raid',capturable:false})));}
function fixture(source,{rows=targets(),stateKey='field-read-work'}={}){
 const {doc,host}=setup(),listeners=new Map(),counts={groupBuilds:0,regionalSorts:0,mapUpdates:0,mapMounts:0,normalizations:0,networkReads:0};
 doc.hidden=false;const add=host.addEventListener.bind(host);host.addEventListener=(type,fn)=>{listeners.set(type,fn);add(type,fn);};
 let players=copy(rows),relationships=[],publicFailure=false,latest=null,writable=true;
 const state={home:players[0]?.homeCastleId||'kiyosu',clan:'織田家',troops:9000,command:3,resources:{rice:50000},army:[],tech:{},morale:90};
 const rules={targetCastles:true,specialBaseBattles:true,occupiedTerritoryBattles:true,branchBattles:true};
 const scope={document:doc,URLSearchParams,console,SENGOKU_DATA:D,SengokuStableDOM:StableDOM,__fieldCounts:counts,setTimeout:()=>1,clearTimeout(){},
  SengokuWorldMap:{mount(_host,options){counts.mapMounts++;latest=options;return{update(next){counts.mapUpdates++;latest=next;},destroy(){}};}}
 };scope.window=scope;
 const instrumented=source.replace('function groupBases(players,coordinates={},castles=[],identity,selectedTargetId=\'\',rules={}){','function groupBases(players,coordinates={},castles=[],identity,selectedTargetId=\'\',rules={}){global.__fieldCounts.groupBuilds++;').replace('function regionalAttackTargets(players,castles=global.SENGOKU_DATA?.castles||[]){','function regionalAttackTargets(players,castles=global.SENGOKU_DATA?.castles||[]){global.__fieldCounts.regionalSorts++;');
 assert.notEqual(instrumented,source,'work counters must instrument the real functions');
 vm.runInNewContext('const normalize=String.prototype.normalize;String.prototype.normalize=function(...args){window.__fieldCounts.normalizations++;return normalize.apply(this,args);};'+instrumented,scope);
 const controller=scope.SengokuField.mount(host,{stateKey,identity:{id:'me'},geography:{castles:Travel.coordinates},getState:()=>state,getSyncStatus:()=>({writable}),request:async route=>{
  counts.networkReads++;
  if(route==='/field/me')return copy({ok:true,rules,relationships,battles:[],self:players.find(row=>row.playerId==='me'),attack:{ready:true,availableTroops:state.troops,minTroops:300,maxTroops:100000000,command:state.command,rice:state.resources.rice}});
  if(publicFailure)throw Error('public directory fixture failed');
  return copy({ok:true,rules,players,total:new Set(players.map(row=>row.playerId)).size,nextCursor:null});
 }});
 const input=(kind,value)=>{const node=host.querySelector('[data-field-input="'+kind+'"]');assert(node,'input '+kind);node.value=value;listeners.get('input')({type:'input',target:node});};
 const click=async(action,id)=>{const node=host.querySelectorAll('[data-field-action="'+action+'"]').find(node=>!id||node.dataset.targetId===id);assert(node,'action '+action+' '+(id||''));await listeners.get('click')({target:node,stopPropagation(){},preventDefault(){}});};
 return{controller,host,state,counts,input,click,reset(){for(const key of Object.keys(counts))counts[key]=0;},latest:()=>latest,players:()=>copy(players),replace:next=>{players=copy(next);},relationships:next=>{relationships=copy(next);},failPublic:value=>{publicFailure=value;},writable:value=>{writable=value;}};
}
module.exports={fixture,targets};
