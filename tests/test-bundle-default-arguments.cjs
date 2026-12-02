'use strict';

// Execute the shipped code: source-only tests do not catch optional method calls
// whose receiver is lost while lowering default arguments for older browsers.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parse}=require('acorn');
const {setup}=require('./helpers/dom-model.cjs');
const root=path.join(__dirname,'..'),bundleRoot=process.env.SENGOKU_BUNDLE_TEST_ROOT||root;
const cache=new Map();
function bundle(filename){
  if(!cache.has(filename)){
    const source=fs.readFileSync(path.join(bundleRoot,filename),'utf8');
    cache.set(filename,{source,tree:parse(source,{ecmaVersion:'latest'})});
  }
  return cache.get(filename);
}
function walk(node,visit,parents=[]){
  visit(node,parents);
  for(const value of Object.values(node)){
    if(Array.isArray(value)){for(const child of value)if(child?.type)walk(child,visit,parents.concat(node));}
    else if(value?.type)walk(value,visit,parents.concat(node));
  }
}
function namedFunction(filename,name){
  const {source,tree}=bundle(filename),matches=[];
  walk(tree,node=>{if(node.type==='FunctionDeclaration'&&node.id?.name===name)matches.push(node);});
  assert.equal(matches.length,1,'Expected one bundled '+name);
  return source.slice(matches[0].start,matches[0].end);
}
function exportedModule(filename,name){
  const {source,tree}=bundle(filename),matches=[];
  walk(tree,(node,parents)=>{
    if(node.type!=='AssignmentExpression'||node.left.type!=='MemberExpression'||node.left.property.name!==name)return;
    const owner=parents.findLast(parent=>parent.type==='FunctionExpression');
    assert(owner,'Expected an IIFE exporting '+name);matches.push(owner);
  });
  assert.equal(matches.length,1,'Expected one module exporting '+name);
  return '('+source.slice(matches[0].start,matches[0].end)+')(window);';
}
const receiptFunctions=['heroHealingKey','pendingHeroHealing'].map(name=>namedFunction('game-interface.bundle.js',name)).join('\n');
const meterModules=['SengokuOfficerHealthUI','SengokuDurabilityUI'].map(name=>exportedModule('game-core.bundle.js',name)).join('\n');
function healingFixture(){
  const storage=new Map(),reads=[];let userReads=0,stateReads=0;
  const social={user:{id:'player/one'},getUser(){assert.equal(this,social,'getUser must retain its receiver');userReads++;return this.user;}};
  const gameState={walking:{campaignId:'campaign one'}};
  const context={window:{SengokuSocial:social},state(){stateReads++;return gameState;},localStorage:{getItem(key){reads.push(key);return storage.get(key)||null;}}};
  vm.createContext(context);vm.runInContext(receiptFunctions,context,{filename:'game-interface.bundle.js'});
  const receipt={playerId:social.user.id,campaignId:gameState.walking.campaignId,requestId:'heal-request-001',deviceId:'device-one',expectedRevision:7};
  function save(row=receipt){storage.set(context.heroHealingKey(row.playerId,row.campaignId),JSON.stringify(row));}
  return{context,social,gameState,receipt,save,storage,reads,counts:()=>({userReads,stateReads})};
}
function meterFixture(){
  const {doc,host}=setup();doc.hidden=false;let bridgeReads=0;
  const game={officerHealth(){return{current:67,factor:.8};},castle(){return{durability:{current:43,max:100,recoveryPerMonth:10}};}};
  const bridge={game,getGame(){assert.equal(this,bridge,'getGame must retain its receiver');bridgeReads++;return this.game;}};
  const win={document:doc,SengokuBridge:bridge,SENGOKU_AT_TITLE:false};
  vm.runInNewContext(meterModules,{window:win},{filename:'game-core.bundle.js'});
  host.innerHTML=win.SengokuOfficerHealthUI.markup(game,'officer-one',{deferred:true})+win.SengokuDurabilityUI.markup({current:1,max:100},{kind:'castle',id:'edo',live:true});
  return{doc,host,game,bridge,win,reads:()=>bridgeReads};
}
let checks=0,failures=0;
function test(name,run){try{run();checks++;console.log('PASS '+name);}catch(error){failures++;console.error('FAIL '+name+'\n'+error.stack);}}

test('bundled healing lookup opens a linked character room with no saved receipt',()=>{
  const f=healingFixture();assert.equal(f.context.pendingHeroHealing(),null);
  assert.deepEqual(f.counts(),{userReads:1,stateReads:1});
  assert.deepEqual(f.reads,['sengoku-hero-heal-v1:player%2Fone:campaign%20one']);
});
test('bundled healing defaults retain the social receiver and recover the correct receipt',()=>{
  const f=healingFixture();f.save();
  assert.deepEqual(JSON.parse(JSON.stringify(f.context.pendingHeroHealing())),f.receipt);
  assert.deepEqual(f.counts(),{userReads:1,stateReads:1});
});
test('bundled healing keeps explicit identity arguments and null different from omitted values',()=>{
  const f=healingFixture(),explicit={...f.receipt,playerId:'another-owner',campaignId:'another-campaign'};f.save(explicit);
  assert.deepEqual(JSON.parse(JSON.stringify(f.context.pendingHeroHealing(explicit.playerId,explicit.campaignId))),explicit);
  assert.equal(f.context.pendingHeroHealing(null,explicit.campaignId),null);
  assert.equal(f.context.pendingHeroHealing(explicit.playerId,null),null);
  assert.deepEqual(f.counts(),{userReads:0,stateReads:0});
  f.save();assert.deepEqual(JSON.parse(JSON.stringify(f.context.pendingHeroHealing(undefined,undefined))),f.receipt);
});
test('bundled healing handles absent social state and absent campaigns without a reference error',()=>{
  for(const social of [undefined,{}, {getUser:()=>null}]){
    const f=healingFixture();f.context.window.SengokuSocial=social;
    assert.equal(f.context.pendingHeroHealing(),null);assert.equal(f.reads.length,0);
  }
  const f=healingFixture();delete f.gameState.walking;assert.equal(f.context.pendingHeroHealing(),null);assert.equal(f.reads.length,0);
});
test('bundled healing ignores malformed and mismatched saved receipts',()=>{
  const f=healingFixture(),key=f.context.heroHealingKey(f.receipt.playerId,f.receipt.campaignId);
  for(const value of ['not json',JSON.stringify({...f.receipt,playerId:'someone-else'}),JSON.stringify({...f.receipt,expectedRevision:-1})]){
    f.storage.set(key,value);assert.equal(f.context.pendingHeroHealing(),null);
  }
});
test('bundled officer health refresh resolves the default bridge and updates the visible meter',()=>{
  const f=meterFixture();f.win.SengokuOfficerHealthUI.refresh();
  assert.equal(f.reads(),1);assert.equal(f.host.querySelector('[data-health-current]').textContent,'67');
});
test('bundled durability refresh resolves the default bridge and updates the visible meter',()=>{
  const f=meterFixture();f.win.SengokuDurabilityUI.refresh();
  assert.equal(f.reads(),1);assert.equal(f.host.querySelector('[data-durability-current]').textContent,'43');
});
test('bundled meters honor explicit arguments and safely handle unavailable bridge state',()=>{
  for(const name of ['SengokuOfficerHealthUI','SengokuDurabilityUI']){
    const f=meterFixture();f.bridge.getGame=()=>{throw Error('An explicit game must not read the bridge');};
    f.win[name].refresh(f.doc,f.game);f.win[name].refresh(f.doc,null);assert.equal(f.reads(),0);
    delete f.win.SengokuBridge;assert.doesNotThrow(()=>f.win[name].refresh());
    f.win.SengokuBridge={};assert.doesNotThrow(()=>f.win[name].refresh());
    f.win.SengokuBridge={getGame:()=>null};assert.doesNotThrow(()=>f.win[name].refresh());
  }
});
console.log('Bundled default-argument runtime checks: '+checks+' passed, '+failures+' failed.');
if(failures)process.exitCode=1;
