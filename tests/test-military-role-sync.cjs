'use strict';
// Real app authority resolver, cloud coordinator, social /me and engine. No live data.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js');
const {harness,deferred,until}=require('./test-court-protection-sync.cjs');
const {setup}=require('./helpers/dom-model.cjs');
const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8'),app=read('app.js');
function fn(name){const start=app.indexOf('  function '+name+'('),line=app.indexOf('\n',start);assert(start>=0);return app.slice(start,app.slice(start,line).endsWith('}')?line:app.indexOf('\n  }',start)+4);}
function militaryHarness(active=false,revision=0){
 const h=harness();h.server.military={isMilitaryOfficer:active,militaryRevision:revision};
 vm.runInContext(fn('resolveMilitaryProfile'),h.c);h.bridge.resolveMilitaryProfile=h.c.resolveMilitaryProfile;
 const original=h.bridge.getRoleAccess;h.bridge.getRoleAccess=()=>({...original(),isMilitaryOfficer:h.c.game.isMilitaryOfficer,playerId:h.c.setRoleAccess.militaryProfile?.id||'',militaryRevision:h.c.setRoleAccess.militaryProfile?.militaryRevision||0,militaryRank:h.c.setRoleAccess.militaryProfile?.militaryRank||null,militaryRankName:h.c.setRoleAccess.militaryProfile?.militaryRankName||null,militaryRankLevel:h.c.setRoleAccess.militaryProfile?.militaryRankLevel||0});
 h.server.hook=(_call,result)=>result.user?{...result,user:{...result.user,...h.server.military}}:result;
 const snapshot=h.snapshot;h.snapshot=()=>{const result=snapshot();result.user={...result.user,...h.server.military};return result;};
 h.privateRole=(active,revision,id='court-player-a',militaryRank)=>h.c.setRoleAccess({source:'social',playerId:id,isMilitaryOfficer:active,militaryRevision:revision,militaryRank});
 return h;
}
function socialHarness(){
 const {doc}=setup(),roles=[],storage=new Map(),requests=[];let response={ok:true};
 const c={console,URL,URLSearchParams,AbortController,Date,Intl,Map,setTimeout:()=>1,clearTimeout(){},document:doc,SENGOKU_API_BASE:'https://api.example.invalid',
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  SengokuBridge:{getState:()=>({clan:'織田家',home:'kiyosu'}),hasStarted:()=>true,setRoleAccess:role=>roles.push({...role}),setSyncAccess(){},applyCourtAccess(){},refreshAffiliation(){}},
  SengokuCloudSync:{stop(){},start(){},getStatus:()=>({linked:true,ready:true,writable:true}),getDevice:()=>({id:'test-device',name:'test'})},
  fetch:async(url,options)=>{requests.push(new URL(url).pathname);const value=typeof response==='function'?await response(url,options):response;return{ok:true,status:200,json:async()=>structuredClone(value)};}};
 c.window=c;vm.createContext(c);vm.runInContext(fn('resolveMilitaryProfile'),c);c.SengokuBridge.resolveMilitaryProfile=c.resolveMilitaryProfile;
 vm.runInContext(read('public-court.js'),c);
 vm.runInContext(read('social.js').replace('global.SengokuSocial={open','global.__militaryTest={s,api,loadMe,acceptUser,getEventContext};global.SengokuSocial={open'),c);
 const t=c.__militaryTest;t.s.identity={id:'military-self',token:'x'.repeat(64)};t.s.connected=true;
 return{c,t,roles,requests,storage,respond:value=>{response=value;}};
}
const player=(active,revision,id='military-self')=>({id,name:'検証領主',clan:'織田家',isMilitaryOfficer:active,militaryRevision:revision,isAdmin:false,isStaff:false,isDeputy:false,isSecondaryOperator:false});
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('all five private ranks reach runtime metadata without changing saves or the fixed combat multiplier',async()=>{
  const h=militaryHarness();try{
   await h.start();const saved=h.storage.getItem('save'),game=h.c.game,state=JSON.stringify(game.state),epoch=h.c.roleEpoch;
   const ranks=[['konoe_shoso','近衛将曹'],['konoe_shogen','近衛将監'],['konoe_shosho','近衛少将'],['konoe_chujo','近衛中将'],['konoe_taisho','近衛大将']];
   for(const [i,[militaryRank,name]]of ranks.entries()){
    h.server.military={isMilitaryOfficer:true,militaryRevision:i+1,militaryRank};await h.sync.refresh();
    assert.equal(h.bridge.getRoleAccess().militaryRank,militaryRank);assert.equal(h.bridge.getRoleAccess().militaryRankName,name);assert.equal(h.bridge.getRoleAccess().militaryRankLevel,i+1);assert.equal(game.militaryStrengthMultiplier(),1.5);
   }
   assert.strictEqual(h.c.game,game);assert.equal(JSON.stringify(game.state),state);assert.equal(h.storage.getItem('save'),saved);assert.equal(h.c.roleEpoch,epoch+1,'Rank-only updates do not restart gameplay authority or strategies');
   h.server.military={isMilitaryOfficer:false,militaryRevision:6,militaryRank:null};await h.sync.refresh();assert.equal(h.bridge.getRoleAccess().militaryRank,null);assert.equal(game.militaryStrengthMultiplier(),1);
  }finally{h.sync.stop();}
 });
 await test('delayed cloud rank and a newer complete save cannot reverse a confirmed promotion or demotion',async()=>{
  const h=militaryHarness(true,3);try{
   h.server.military.militaryRank='konoe_shosho';await h.start();const gate=deferred();let held=false;
   h.server.hook=async(call,result)=>{const reply=result.user?{...result,user:{...result.user,...h.server.military}}:result;if(call.route.startsWith('/sync?')&&!held){held=true;await gate.promise;}return reply;};
   const pending=h.sync.refresh();await until(()=>held);h.privateRole(true,4,'court-player-a','konoe_taisho');gate.resolve();await pending;assert.equal(h.bridge.getRoleAccess().militaryRank,'konoe_taisho');
   h.privateRole(true,5,'court-player-a','konoe_shogen');const old=h.snapshot();old.revision++;old.save.state.resources.gold+=3;assert((await h.sync.acceptSnapshot(old)).ok);assert.equal(h.bridge.getRoleAccess().militaryRank,'konoe_shogen');assert.equal(h.c.game.militaryStrengthMultiplier(),1.5);
  }finally{h.sync.stop();}
 });
 await test('legacy rank enrichment is one-way and same revision cannot replace a known rank or dismissal',async()=>{
  const h=militaryHarness(true,1);try{
   await h.start();assert.equal(h.bridge.getRoleAccess().militaryRank,'konoe_shoso');
   h.privateRole(true,1,'court-player-a','konoe_chujo');assert.equal(h.bridge.getRoleAccess().militaryRank,'konoe_chujo');
   h.privateRole(true,1);h.privateRole(true,1,'court-player-a','konoe_taisho');h.privateRole(true,1,'court-player-a','<img onerror=alert(1)>');assert.equal(h.bridge.getRoleAccess().militaryRank,'konoe_chujo');
   h.privateRole(false,1);h.privateRole(true,1,'court-player-a','konoe_taisho');assert.equal(h.bridge.getRoleAccess().militaryRank,null);
  }finally{h.sync.stop();}
 });
 await test('social profile and event metadata retain the latest rank despite an older /me response',async()=>{
  const h=socialHarness(),prior={...player(true,7),militaryRank:'konoe_shogen'},latest={...player(true,8),militaryRank:'konoe_taisho'};h.t.acceptUser(prior);
  const gate=deferred();h.respond(()=>gate.promise);const pending=h.t.loadMe();await until(()=>h.requests.length===1);h.t.acceptUser(latest);gate.resolve({ok:true,user:prior,friends:[],requests:[]});await pending;
  assert.equal(h.t.s.user.militaryRank,'konoe_taisho');assert.equal(h.roles.at(-1).militaryRank,'konoe_taisho');assert.equal(h.t.getEventContext().user.militaryRankName,'近衛大将');assert.equal(h.storage.size,0);
 });
 await test('private military grants and dismissals reach the engine at unchanged save revisions',async()=>{
  const h=militaryHarness();try{
   await h.start();const original=h.c.game,stored=h.storage.getItem('save'),state=JSON.stringify(original.state);
   h.server.military={isMilitaryOfficer:true,militaryRevision:1};await h.sync.refresh();assert.strictEqual(h.c.game,original);assert.equal(original.isMilitaryOfficer,true);
   assert.equal(original.isAdmin,false);assert.equal(original.isSecondaryOperator,false);assert.equal(original.state.home,'himeji');
   h.server.military={isMilitaryOfficer:false,militaryRevision:2};await h.sync.refresh();assert.equal(original.isMilitaryOfficer,false);assert.equal(h.bridge.getRoleAccess().militaryRevision,2);
   assert.equal(JSON.stringify(original.state),state);assert.equal(h.storage.getItem('save'),stored);assert.equal(h.requests.filter(r=>r.method==='PUT').length,0);
  }finally{h.sync.stop();}
 });
 for(const newerActive of [false,true])await test('a delayed cloud reply cannot reverse a newer '+(newerActive?'reappointment':'dismissal'),async()=>{
  const h=militaryHarness(!newerActive,4);try{
   await h.start();const gate=deferred();let held=false;
   h.server.hook=async(call,result)=>{const reply=result.user?{...result,user:{...result.user,...h.server.military}}:result;if(call.route.startsWith('/sync?')&&!held){held=true;await gate.promise;}return reply;};
   const pending=h.sync.refresh();await until(()=>held);h.privateRole(newerActive,5);assert.equal(h.c.game.isMilitaryOfficer,newerActive);const epoch=h.c.roleEpoch;
   gate.resolve();await pending;assert.equal(h.c.game.isMilitaryOfficer,newerActive);assert.equal(h.bridge.getRoleAccess().militaryRevision,5);assert.equal(h.c.roleEpoch,epoch);
   const old=h.snapshot();old.revision++;old.save.state.resources.gold+=3;assert((await h.sync.acceptSnapshot(old)).ok);
   assert.equal(h.c.game.isMilitaryOfficer,newerActive,'An old role on a newer complete save must also preserve the accepted role revision');assert.equal(h.applied.at(-1).isMilitaryOfficer,newerActive);
  }finally{h.sync.stop();}
 });
 await test('same-revision contradictions, public/file flags and foreign metadata cannot restore a dismissed role',async()=>{
  const h=militaryHarness(true,2);try{
   await h.start();h.privateRole(false,3);h.privateRole(true,3);h.privateRole(true,2);assert.equal(h.c.game.isMilitaryOfficer,false);
   const forged=JSON.parse(h.c.game.exportSave());forged.isMilitaryOfficer=true;forged.state.isMilitaryOfficer=true;forged.state.militaryRevision=999;
   for(const meta of [{},{source:'file',playerId:'court-player-a',isMilitaryOfficer:true,militaryRevision:999},{source:'cloud',playerId:'foreign',isMilitaryOfficer:true,militaryRevision:999},{source:'cloud',playerId:'court-player-a',isMilitaryOfficer:true,militaryRevision:'999'}]){
    assert(h.c.applyCloudSave(forged,meta).ok);assert.equal(h.c.game.isMilitaryOfficer,false);
   }
   assert.equal(E.fromSave(forged,h.c.roster).isMilitaryOfficer,false);
  }finally{h.sync.stop();}
 });
 await test('exports and a fresh page never carry military authority without a new private confirmation',async()=>{
  const old=militaryHarness(true,5);let exported;try{await old.start();exported=JSON.parse(old.c.game.exportSave());assert.equal(exported.state.isMilitaryOfficer,undefined);assert.equal(exported.state.militaryRevision,undefined);assert.equal(E.fromSave(exported,old.c.roster).isMilitaryOfficer,false);}finally{old.sync.stop();}
  const fresh=militaryHarness(false,6);try{fresh.server.save=exported;await fresh.start();assert.equal(fresh.c.game.isMilitaryOfficer,false);fresh.privateRole(true,5);assert.equal(fresh.c.game.isMilitaryOfficer,false);assert.equal(fresh.bridge.getRoleAccess().militaryRevision,6);}finally{fresh.sync.stop();}
 });
 await test('logout, pending authentication and BAN immediately remove military combat authority',async()=>{
  for(const action of ['logout','pending','ban']){const h=militaryHarness(true,5);try{await h.start();if(action==='logout')h.sync.stop();else if(action==='pending')h.sync.invalidateAccountAccess({playerId:'court-player-a'});else h.sync.suspendAccount({playerId:'court-player-a'});assert.equal(h.c.game.isMilitaryOfficer,false,action);}finally{h.sync.stop();}}
 });
 await test('an old account response cannot transfer its military appointment to a newly connected identity',async()=>{
  const h=militaryHarness(true,5);try{
   const gate=deferred();let held=false;h.server.hook=async(call,result)=>{const reply=result.user?{...result,user:{...result.user,...h.server.military}}:result;if(call.id==='court-player-a'&&call.route.startsWith('/sync?')&&!held){held=true;await gate.promise;}return reply;};
   const pending=h.start();await until(()=>held);h.server.military={isMilitaryOfficer:false,militaryRevision:0};await h.start('court-player-b');gate.resolve();await pending;assert.equal(h.c.game.isMilitaryOfficer,false);assert.equal(h.bridge.getRoleAccess().playerId,'court-player-b');
  }finally{h.sync.stop();}
 });
 for(const newerActive of [false,true])await test('a delayed /me reply keeps the newer private '+(newerActive?'appointment':'dismissal')+' in profile and runtime metadata',async()=>{
  const h=socialHarness(),prior=player(!newerActive,7),latest=player(newerActive,8);h.t.acceptUser(prior);
  const gate=deferred();h.respond(()=>gate.promise);const pending=h.t.loadMe(),shared=h.t.api('/me');await until(()=>h.requests.length===1);h.t.acceptUser(latest);
  gate.resolve({ok:true,user:prior,friends:[],requests:[]});await pending;const stale=await shared;h.t.acceptUser(stale.user);
  assert.equal(h.t.s.user.isMilitaryOfficer,newerActive);assert.equal(h.t.s.user.militaryRevision,8);assert.equal(h.roles.at(-1).isMilitaryOfficer,newerActive);assert.equal(h.roles.at(-1).militaryRevision,8);
  assert.equal(h.t.getEventContext().user.isMilitaryOfficer,newerActive);assert.equal(h.storage.size,0,'Authority must never be written into local saves/preferences');
 });
 await test('public military display metadata never grants the private runtime role',async()=>{
  const h=socialHarness();h.t.acceptUser(player(false,2));h.c.SengokuPublicCourt.update({players:[player(true,999)]});h.t.acceptUser(player(false,2));
  assert.equal(h.t.s.user.isMilitaryOfficer,false);assert.equal(h.roles.at(-1).isMilitaryOfficer,false);assert.equal(h.roles.at(-1).militaryRevision,2);
 });
 console.log(count+' military role freshness / real app, cloud, social and engine groups passed. No live requests.');
})().catch(error=>{console.error(error);process.exitCode=1;});
