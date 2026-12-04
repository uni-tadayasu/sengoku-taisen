'use strict';
// Exercise the real app authority boundary, cloud coordinator and private self UI.
// All identities and requests stay inside the in-memory harness.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:DATA}=require('../engine.js');
const {harness,deferred,until}=require('./test-court-protection-sync.cjs');
const {setup}=require('./helpers/dom-model.cjs');
const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8'),app=read('app.js'),ID=DATA.nabeshimaAssets.playerId;
function fn(name){const start=app.indexOf('  function '+name+'('),line=app.indexOf('\n',start);assert(start>=0,name);return app.slice(start,app.slice(start,line).endsWith('}')?line:app.indexOf('\n  }',start)+4);}
function cloudHarness(active=true){
 const h=harness();h.c.SENGOKU_DATA=DATA;h.c.data=DATA;
 vm.runInContext(['trustedNabeshimaAccess','clanInfo','fixedStartCastle','canShowRelocation','newGameModal'].map(fn).join('\n'),h.c);
 h.c.drawNewGame=()=>{};h.c.loadAdmissionChoices=()=>{};
 h.server.nabeshima=active;
 const saga=new E({officers:h.c.roster,clan:'織田家',startCastle:'saga',seed:41});
 h.server.save=JSON.parse(E.fromSave(saga.exportSave(),h.c.roster,{isNabeshima:active}).exportSave());
 const baseRole=h.bridge.getRoleAccess;h.bridge.getRoleAccess=()=>({...baseRole(),isNabeshima:h.c.game.isNabeshima});
 const project=result=>result?.user?{...result,user:{...result.user,name:'鍋島',clan:h.server.save.state.clan,isNabeshima:h.server.nabeshima},entitlements:{...result.entitlements,nabeshima:h.server.nabeshima}}:result;
 h.server.hook=(_call,result)=>project(result);
 const baseSnapshot=h.snapshot;h.snapshot=()=>project(baseSnapshot());
 h.privateRole=value=>h.c.setRoleAccess({source:'social',playerId:ID,isNabeshima:value});
 h.startNabeshima=()=>h.start(ID);
 return h;
}
function socialHarness(id=ID){
 const {doc,host}=setup(),roles=[],storage=new Map(),requests=[];let response={ok:true};
 const c={console,URL,URLSearchParams,AbortController,Date,Intl,Map,setTimeout:()=>1,clearTimeout(){},document:doc,SENGOKU_DATA:DATA,SENGOKU_API_BASE:'https://api.example.invalid',
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  SengokuBridge:{getState:()=>({clan:'鍋島家',home:'saga'}),hasStarted:()=>true,setRoleAccess:role=>roles.push({...role}),setSyncAccess(){},applyCourtAccess(){},refreshAffiliation(){}},
  SengokuCloudSync:{stop(){},start(){},refresh(){},invalidateAccountAccess(){},getStatus:()=>({linked:true,ready:true,writable:true}),getDevice:()=>({id:'test-device',name:'test'})},
  fetch:async(url,options)=>{requests.push(new URL(url).pathname);const value=typeof response==='function'?await response(url,options):response;return{ok:true,status:200,json:async()=>structuredClone(value)};}};
 c.window=c;vm.createContext(c);vm.runInContext(read('public-court.js'),c);
 vm.runInContext(read('social.js').replace('global.SengokuSocial={open','global.__nabeshimaTest={s,api,loadMe,acceptUser,getEventContext,profileView,installIdentity,prepareRecovery};global.SengokuSocial={open'),c);
 const t=c.__nabeshimaTest;t.s.identity={id,token:'x'.repeat(64)};t.s.connected=true;
 return{c,t,roles,requests,storage,host,respond:value=>{response=value;}};
}
const player=(active,id=ID)=>({id,name:'鍋島',clan:'鍋島家',homeCastleId:'saga',isNabeshima:active,isAdmin:false,isStaff:false,isDeputy:false,isSecondaryOperator:false});
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('private cloud entitlement reaches the Saga engine and save metadata without operator privileges',async()=>{
  const h=cloudHarness();try{
   assert((await h.startNabeshima()).ok);assert.equal(h.c.game.isNabeshima,true);assert.equal(h.c.game.state.clan,'鍋島家');assert.equal(h.c.game.state.home,'saga');
   assert.equal(h.applied[0].isNabeshima,true);assert.equal(h.applied[0].entitlements.nabeshima,true);assert.equal(h.bridge.getRoleAccess().isNabeshima,true);
   for(const flag of ['isAdmin','isStaff','isDeputy','isSecondaryOperator','canAdminAll'])assert.equal(h.c.game[flag],false,flag);
   assert.equal(h.c.fixedStartCastle(),'','The named account does not turn Saga into a globally fixed base');assert.equal(h.c.canShowRelocation(),true);
   assert.equal(h.c.clanInfo().name,'鍋島家');assert.equal(h.c.clanInfo().leader,'鍋島直茂');
   const exported=JSON.parse(h.c.game.exportSave());assert.equal(exported.state.isNabeshima,undefined);assert.equal(E.fromSave(exported,h.c.roster).isNabeshima,false);
  }finally{h.sync.stop();}
 });
 await test('missing cloud entitlement, public-like flags and a foreign exact identity cannot award the private role',async()=>{
  for(const mode of ['entitlement','foreign']){
   const h=cloudHarness();try{
    if(mode==='entitlement')h.server.hook=(_call,result)=>result.user?{...result,user:{...result.user,isNabeshima:true},entitlements:{...result.entitlements,nabeshima:false}}:result;
    assert((await(mode==='foreign'?h.start('u_same_name'):h.startNabeshima())).ok);assert.equal(h.c.game.isNabeshima,false,mode);
    const forged=JSON.parse(h.c.game.exportSave());forged.state.isNabeshima=true;
    for(const meta of [{},{source:'file',playerId:ID,isNabeshima:true},{source:'cloud',playerId:'u_same_name',isNabeshima:true},{source:'cloud',playerId:ID,isNabeshima:'true'}]){
     assert(h.c.applyCloudSave(forged,meta).ok);assert.equal(h.c.game.isNabeshima,false);
    }
   }finally{h.sync.stop();}
  }
 });
 await test('pending, logout and suspension remove the private projection and cannot accept stale scoped data',async()=>{
  for(const action of ['pending','logout','ban']){
   const h=cloudHarness();try{
    await h.startNabeshima();const snapshot=h.snapshot();
    if(action==='pending')h.sync.invalidateAccountAccess({playerId:ID});else if(action==='ban')h.sync.suspendAccount({playerId:ID});else h.sync.stop();
    assert.equal(h.c.game.isNabeshima,false,action);assert.equal(h.sync.observeBranchSnapshot(snapshot).ok,false);
    assert.equal(h.c.clanInfo().name,'鍋島家','Saved affiliation has its own descriptor during revalidation');
   }finally{h.sync.stop();}
  }
 });
 await test('an older cloud poll and mismatched branch receipt cannot restore a removed entitlement',async()=>{
  const h=cloudHarness();try{
   await h.startNabeshima();const stale=h.snapshot(),gate=deferred();let held=false;
   h.server.hook=async(call,result)=>{const reply=result.user?{...result,user:{...result.user,isNabeshima:h.server.nabeshima},entitlements:{...result.entitlements,nabeshima:h.server.nabeshima}}:result;if(call.route.startsWith('/sync?')&&!held){held=true;await gate.promise;}return reply;};
   const pending=h.sync.refresh();await until(()=>held);h.server.nabeshima=false;h.privateRole(false);
   assert.equal(h.sync.observeBranchSnapshot(stale).ok,false);gate.resolve();await pending;assert.equal(h.c.game.isNabeshima,false);
  }finally{h.sync.stop();}
 });
 await test('verified recovery and new-game clan selection preserve Nabeshima while ordinary houses remain unchanged',async()=>{
  const h=cloudHarness();try{
   await h.startNabeshima();const saved=h.bridge.getSave(),meta={source:'recovery',playerId:ID,isNabeshima:true};
   const prepared=h.c.prepareRecoverySave(saved,meta);assert(prepared.ok);assert.equal(prepared.summary.clan,'鍋島家');assert.equal(prepared.summary.home,'saga');
   assert(h.c.applyRecoverySave(prepared.save,meta).ok);assert.equal(h.c.game.isNabeshima,true);
   h.c.startPending=true;h.c.newGameGeneration=0;h.c.newGameModal();assert.equal(h.c.newClan,'鍋島家');assert.equal(h.c.newStartCastle,'');
   assert.equal(DATA.clans.length,8);assert(!DATA.clans.some(clan=>clan.name==='鍋島家'));
  }finally{h.sync.stop();}
 });
 await test('private self DTO reaches gameplay metadata and public-looking records do not grant the role',async()=>{
  const h=socialHarness();h.t.acceptUser(player(true));
  assert.equal(h.c.SengokuSocial.getUser().isNabeshima,true);assert.equal(h.roles.at(-1).isNabeshima,true);assert.equal(h.t.getEventContext().user.isNabeshima,true);
  assert.equal(h.c.SengokuSocial.getUser().canOperate,false);assert.equal(h.c.SengokuSocial.getUser().canAdminAll,false);
  h.host.innerHTML=h.t.profileView();assert.match(h.host.textContent,/鍋島家/);
  h.t.acceptUser(player(false));h.respond({ok:true,players:[player(true)],total:1});await h.t.api('/online',{auth:false,background:true});
  assert.equal(h.c.SengokuSocial.getUser().isNabeshima,false);assert.equal(h.roles.at(-1).isNabeshima,false);
  const other=socialHarness('u_same_name');other.t.acceptUser(player(true,'u_same_name'));assert.equal(other.c.SengokuSocial.getUser().isNabeshima,false);assert.equal(other.roles.at(-1).isNabeshima,false);
 });
 for(const latest of [false,true])await test('a delayed self read keeps the latest '+(latest?'grant':'removal')+' in profile and runtime metadata',async()=>{
  const h=socialHarness(),prior=player(!latest);h.t.acceptUser(prior);
  const gate=deferred();h.respond(()=>gate.promise);const pending=h.t.loadMe(),joined=h.t.api('/me');await until(()=>h.requests.length===1);h.t.acceptUser(player(latest));
  gate.resolve({ok:true,user:prior,friends:[],requests:[]});await pending;const copy=await joined;h.t.acceptUser(copy.user);
  assert.equal(h.c.SengokuSocial.getUser().isNabeshima,latest);assert.equal(h.roles.at(-1).isNabeshima,latest);assert.equal(h.storage.size,0);
 });
 await test('new identity and logout metadata clear the special self flag before fresh authentication',async()=>{
  const h=socialHarness();h.t.acceptUser(player(true));h.t.installIdentity({id:ID,token:'y'.repeat(64)},player(true));
  assert.equal(h.c.SengokuSocial.getUser().isNabeshima,false);assert.equal(h.roles.at(-1).isNabeshima,false);assert.equal(h.roles.at(-1).pending,true);
  h.t.acceptUser(player(true));h.t.s.identity=null;h.t.acceptUser(null);assert.equal(h.c.SengokuSocial.getUser(),null);assert.equal(h.roles.at(-1).isNabeshima,false);
 });
 console.log(count+' Nabeshima private identity / real app, cloud and self UI scenarios passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
