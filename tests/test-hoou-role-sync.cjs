'use strict';
// Real app + cloud + hero authority. Every identity and response is local.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E,SENGOKU_DATA:DATA}=require('../engine.js');
const {harness,deferred,until}=require('./test-court-protection-sync.cjs');
const {setup}=require('./helpers/dom-model.cjs');
const copy=structuredClone,ID='court-player-a',tests=[],test=(name,fn)=>tests.push([name,fn]);
function cloud({active=true,sento=true}={}){
 const h=harness({sentoGosho:sento,protectedOffice:true,writer:true});h.server.userCloistered=active;h.server.cloistered=active;
 const existing=E.fromSave(h.server.save,h.c.roster,{isSento:sento});existing.createHero({name:'既存の院の分身'});h.server.save=JSON.parse(existing.exportSave());
 const role=h.bridge.getRoleAccess;h.bridge.getRoleAccess=()=>({...role(),isCloisteredEmperor:h.c.game.isCloisteredEmperor});
 const project=result=>result?.user?{...result,user:{...result.user,isCloisteredEmperor:h.server.userCloistered},entitlements:{...result.entitlements,cloisteredEmperor:h.server.cloistered}}:result;
 h.server.hook=(_call,result)=>project(result);const snapshot=h.snapshot;h.snapshot=()=>project(snapshot());h.project=project;
 h.privateRole=value=>h.c.setRoleAccess({source:'social',playerId:ID,isCloisteredEmperor:value});
 return h;
}
async function withCloud(options,fn){const h=cloud(options);try{await fn(h);}finally{h.sync.stop();}}
test('only a matching private cloud flag and entitlement grant the model and Kyonezu to an existing hero',()=>withCloud({},async h=>{
 assert((await h.start()).ok);assert.equal(h.c.game.isSento,true);assert.equal(h.c.game.isCloisteredEmperor,true);assert.equal(h.c.game.getHeroStatus().role,'hoo');assert.equal(h.c.game.state.hero.equipment.weapon,'kyonezu');assert.equal(h.c.game.state.hero.inventory.kyonezu,0);
 assert.equal(h.applied[0].isCloisteredEmperor,true);assert.equal(h.applied[0].entitlements.cloisteredEmperor,true);assert.equal(h.applied[0].sentoGoshoCampaignId,h.c.game.state.walking.campaignId);assert.equal(h.c.game.isAdmin,false);assert.equal(h.c.game.isSecondaryOperator,false);assert.equal(h.c.game.state.hero.name,'既存の院の分身');assert.deepEqual(copy(h.c.game.state.resources),h.server.save.state.resources);
}));
test('Sento residency, display flags and nonboolean values alone never grant either exclusive imperial weapon',async()=>{
 for(const [userFlag,entitlement,sento] of [[false,false,true],[true,false,true],[false,true,true],[true,true,false],['true',true,true],[true,1,true]])await withCloud({sento},async h=>{
  h.server.userCloistered=userFlag;h.server.cloistered=entitlement;assert((await h.start()).ok);assert.equal(h.c.game.isCloisteredEmperor,false);assert.notEqual(h.c.game.getHeroStatus().role,'hoo');assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kyonezu'));assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kusanagi'));assert.equal(h.c.game.isSento,sento);
 });
});
test('files, recovery and wrong owner or campaign cannot forge the exclusive role',()=>withCloud({},async h=>{
 await h.start();const save=h.bridge.getSave(),campaign=save.state.walking.campaignId,valid={source:'cloud',playerId:ID,isCloisteredEmperor:true,sentoGoshoCampaignId:campaign,entitlements:{sentoGosho:true,cloisteredEmperor:true}};
 save.isCloisteredEmperor=true;save.state.isCloisteredEmperor=true;save.entitlements={cloisteredEmperor:true};
 for(const meta of [{},{isCloisteredEmperor:true},{...valid,source:'file'},{...valid,playerId:'another-player'},{...valid,sentoGoshoCampaignId:'another-campaign'},{...valid,isCloisteredEmperor:undefined},{...valid,entitlements:{sentoGosho:true,cloisteredEmperor:1}}]){assert(h.c.applyCloudSave(save,meta).ok);assert.equal(h.c.game.isCloisteredEmperor,false);assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kyonezu'));}
 const recovery=h.c.prepareRecoverySave(save,{...valid,source:'recovery'});assert(recovery.ok);assert(!Object.hasOwn(recovery.save.state.hero.inventory,'kyonezu'));assert.equal(E.fromSave(save,h.c.roster).isCloisteredEmperor,false);
}));
test('social notifications cannot promote; authoritative same-campaign changes grant once and removal is immediate',()=>withCloud({active:false},async h=>{
 await h.start();h.privateRole(true);assert.equal(h.c.game.isCloisteredEmperor,false);assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kyonezu'));
 h.server.userCloistered=h.server.cloistered=true;assert((await h.sync.refresh()).ok);assert.equal(h.c.game.isCloisteredEmperor,true);assert.equal(h.c.game.state.hero.inventory.kyonezu,0);const revision=h.c.game.state.hero.revision;await h.sync.refresh();assert.equal(h.c.game.state.hero.revision,revision);
 h.privateRole(false);assert.equal(h.c.game.isCloisteredEmperor,false);assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kyonezu'));assert.equal(h.c.game.isSento,true);
}));
test('pending, bans and disconnect revoke the runtime role without letting branch snapshots restore it',async()=>{
 for(const action of ['pending','ban','disconnect'])await withCloud({},async h=>{await h.start();const stale=h.snapshot();if(action==='pending')h.sync.invalidateAccountAccess({playerId:ID});else if(action==='ban')h.sync.suspendAccount({playerId:ID});else h.sync.stop();assert.equal(h.c.game.isCloisteredEmperor,false);assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kyonezu'));assert.equal(h.sync.observeBranchSnapshot(stale).ok,false);});
});
test('a delayed cloud reply cannot restore a role removed during the read',()=>withCloud({},async h=>{
 await h.start();const gate=deferred(),stale=h.snapshot();let held=false;h.server.hook=async(call,result)=>{const reply=h.project(result);if(call.route.startsWith('/sync?')&&!held){held=true;await gate.promise;}return reply;};const pending=h.sync.refresh();await until(()=>held);h.server.userCloistered=h.server.cloistered=false;h.privateRole(false);assert.equal(h.sync.observeBranchSnapshot(stale).ok,false);gate.resolve();await pending;assert.equal(h.c.game.isCloisteredEmperor,false);assert(!Object.hasOwn(h.c.game.state.hero.inventory,'kyonezu'));
}));
function social(){
 const {doc}=setup(),roles=[],invalidations=[],storage=new Map();let response={ok:true};
 const c={console,URL,URLSearchParams,AbortController,Date,Intl,Map,setTimeout:()=>1,clearTimeout(){},document:doc,SENGOKU_DATA:DATA,SENGOKU_API_BASE:'https://api.example.invalid',localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
 SengokuBridge:{getState:()=>({clan:'天皇家',home:'sento_gosho'}),hasStarted:()=>true,setRoleAccess:role=>roles.push({...role}),setSyncAccess(){},applyCourtAccess(){},refreshAffiliation(){}},SengokuCloudSync:{stop(){},start(){},refresh(){},invalidateAccountAccess:value=>invalidations.push(value),getStatus:()=>({linked:true,ready:true,writable:true}),getDevice:()=>({id:'test-device',name:'test'})},fetch:async()=>({ok:true,status:200,json:async()=>copy(typeof response==='function'?await response():response)})};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync(require.resolve('../public-court.js'),'utf8'),c);vm.runInContext(fs.readFileSync(require.resolve('../social.js'),'utf8').replace('global.SengokuSocial={open','global.__hoouTest={s,api,acceptUser,getExpansionContext};global.SengokuSocial={open'),c);const t=c.__hoouTest;t.s.identity={id:ID,token:'x'.repeat(64)};t.s.connected=true;return{c,t,roles,invalidations,respond:value=>{response=value;}};
}
const player=active=>({id:ID,name:'試験の院',clan:'天皇家',isSento:true,isCloisteredEmperor:active,isAdmin:false,isStaff:false,isDeputy:false,isSecondaryOperator:false});
test('private social role changes invalidate privilege epochs while public-looking records cannot overwrite them',async()=>{
 const h=social();h.t.acceptUser(player(false));const before=h.t.getExpansionContext().privilegeEpoch;h.t.acceptUser(player(true));assert.equal(h.c.SengokuSocial.getUser().isCloisteredEmperor,true);assert(h.t.getExpansionContext().privilegeEpoch>before);assert.equal(h.roles.at(-1).source,'social');assert.equal(h.roles.at(-1).isCloisteredEmperor,true);assert.equal(h.invalidations.length,1);
 const gate=deferred();h.respond(()=>gate.promise);const old=h.t.api('/me');await Promise.resolve();h.t.acceptUser(player(false));gate.resolve({ok:true,user:player(true)});const reply=await old;assert.equal(reply.user.isCloisteredEmperor,false);assert.equal(h.c.SengokuSocial.getUser().isCloisteredEmperor,false);assert.equal(h.invalidations.length,2);
 h.respond({ok:true,players:[player(true)],total:1});await h.t.api('/online',{auth:false,background:true});assert.equal(h.c.SengokuSocial.getUser().isCloisteredEmperor,false);
});
(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' hoou role authority scenarios passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
