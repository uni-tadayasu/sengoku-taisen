/* Attached branch transaction facade: real game state, isolated storage and fake transport. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {SengokuEngine} = require('../engine.js');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const rosterScope = {window:{}};
vm.createContext(rosterScope);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../officers-data.js'), 'utf8'), rosterScope);
const roster = rosterScope.window.SENGOKU_OFFICERS;
const pendingKey = 'sengoku-branch-command-pending-v1';
const branchRecords = h => [...h.stored.entries()].filter(([key])=>key.startsWith(pendingKey+':'));
const branchPending = h => JSON.parse(branchRecords(h)[0]?.[1]||'null');
const clone = value => JSON.parse(JSON.stringify(value));
function fn(name) {
  const start = source.search(new RegExp('^  (?:async )?function '+name+'\\(', 'm'));
  assert(start >= 0, name);
  const firstEnd = source.indexOf('\n', start);
  if(source.slice(start, firstEnd).endsWith('}')) return source.slice(start, firstEnd);
  const end = source.indexOf('\n  }', start);
  assert(end > start, name);
  return source.slice(start, end + 4);
}
function deferred() {
  let resolve,reject;
  const promise = new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {promise,resolve,reject};
}
async function until(predicate) {
  for(let i=0;i<50;i++){if(predicate())return;await Promise.resolve();}
  assert(predicate(), 'Async checkpoint was not reached');
}
function setup(options={}) {
  const stored=options.stored||new Map(),trace=[],posts=[],gets=[],events=[],clockAccepts=[];
  let game=new SengokuEngine({officers:roster,seed:17,isAdmin:true});
  const clock={id:'field-clock',elapsedMs:100000,confirmedElapsedMs:100000,running:true,speed:1,revision:1,calendar:{turn:1,year:1560,month:2,cycle:1,elapsed:40}};
  if(stored.has('save'))game=SengokuEngine.fromSave(stored.get('save'),roster,{isAdmin:true});
  else {game.applyWorldClock(clock);stored.set('save',game.exportSave());}
  const control={user:{id:'player-a',name:'領主A',isAdmin:true,guildId:'guild-a'},deviceId:'tab-a',status:{linked:true,ready:true,writable:true,revision:7,leaseExpiresAt:new Date(Date.now()+30000).toISOString()},clock,clockReady:true,uuidCalls:0,flushes:0,refreshes:0,queued:0};
  let context;
  const social={
    getUser:()=>control.user?{...control.user}:null,
    branchRequest:async(route,opts)=>{
      const call={route,options:clone(opts)};
      if(opts.method==='GET'){gets.push(call);trace.push('get');return control.onGet?control.onGet(call):{ok:true,campaignId:context.game.state.walking.campaignId,sequence:control.branchSequence||0,branchState:{branches:[]}};}
      posts.push(call);trace.push('send');return control.onPost?control.onPost(call):{ok:true,revision:control.status.revision,report:{id:'report-1'}};
    }
  };
  const sync={
    getStatus:()=>({...control.status}),getDevice:()=>({id:control.deviceId}),
    flush:async()=>{control.flushes++;trace.push('flush');return control.onFlush?control.onFlush():{ok:true};},
    refresh:async()=>{control.refreshes++;trace.push('sync-refresh');return control.onRefresh?control.onRefresh():{ok:true};},
  };
  social.guildRequest=async(route,opts)=>{const call={route,options:clone(opts)};posts.push(call);trace.push('send-guild');return control.onPost?control.onPost(call):{ok:true,receipt:{id:'guild-transfer-1'}};};
  context={
    game,roster,SengokuEngine,staffBaseId:'kyoto_gosho',URLSearchParams,Date,JSON,Math,Promise,
    state:()=>context.game.state,
    syncAccess:{...control.status},lastLocalSaveRaw:null,lastLocalSaveGame:null,localCampaignRefreshPending:false,saveKey:'save',backupKey:'backups',saveEnabled:true,saveWarning:'',
    branchBookingPending:false,worldCatchingUp:false,worldSettlementPending:false,worldSettlementRetryAt:0,worldCatchupTimer:null,worldClockStatusKey:'',fieldActionPending:false,walkingActionPending:false,strategyActionPending:false,startPending:false,roleEpoch:1,
    selectedCastle:'',lastRealtime:0,saveCounter:0,importedGame:null,activeModal:'',
    localStorage:{get length(){return stored.size;},key:index=>[...stored.keys()][index]??null,getItem:key=>stored.get(key)||null,setItem:(key,value)=>{if(control.storageError)throw Error('storage unavailable');stored.set(key,value);},removeItem:key=>stored.delete(key)},
    crypto:{randomUUID:()=>{control.uuidCalls++;return 'test-request-'+control.uuidCalls;}},
    window:{SengokuSocial:social,SengokuCloudSync:sync,
      SengokuWorldClock:{snapshot:()=>({ready:control.clockReady,clock:control.clock,message:'clock'}),refresh:async()=>{trace.push('clock-refresh');return control.onClockRefresh?control.onClockRefresh():{ok:true};},accept:value=>{clockAccepts.push(value);trace.push('accept-clock');control.clock=value;}},
      dispatchEvent:event=>{events.push(event.type);trace.push('save');}
    },
    CustomEvent:class{constructor(type){this.type=type;}},
    navigator:{onLine:true},performance:{now:()=>1000},document:{hidden:false},$:()=>null,
    setTimeout:()=>1,clearTimeout:()=>{},toast:()=>{},render:()=>{},renderHeader:()=>{},
    refreshLiveControls:()=>{},refreshJobTimers:()=>{},refreshActiveModal:()=>{},
    queueWorldProgress:()=>control.queued++,preserveInteraction:()=>{},closeModal:()=>{},updateBattlePreview:()=>{},syncMusic:()=>{},
  };
  Object.assign(context,{syncDomesticResidence:()=>context.game.domesticBaseId?.()||context.game.state.home});
  vm.createContext(context);
  vm.runInContext(['confirmedWorldClock','clockIsApplied','canMutate','syncMessage','requireWritable','changedLocalCampaign','save','backupCurrentSave','trustedBranchAuthority','applyBranchAuthority','trustedMaintenanceAuthority','applyMaintenanceAuthority','trustedCourtProtection','trustedSentoAccess','trustedCloisteredAccess','applyCourtProtection','trustedCourtEstateProjection','courtEstateHolding','applyCloudSave','applyDurableGift','restoreAdminAssets','processWorldClock','pendingTroopDismissal','requestField','requestBranches'].map(fn).join('\n'),context);
  return {c:context,control,stored,trace,posts,gets,events,clockAccepts};
}

const tests=[],test=(name,run)=>tests.push([name,run]),build={parentCastleId:'edo',direction:'north'};
test('branch reads and commands route through the private connector with authoritative writer metadata',async()=>{
 const h=setup(),before=clone(h.c.game.state);await h.c.requestBranches('/branches');h.control.onPost=async()=>({ok:true,revision:9});h.control.onRefresh=async()=>{h.control.status.revision=9;return{ok:true};};const r=await h.c.requestBranches('/branches/build',{method:'POST',data:{...build,deviceId:'forged',expectedRevision:999}});assert(r.ok);assert.equal(h.posts.length,1);const body=h.posts[0].options.data;assert.equal(body.deviceId,'tab-a');assert.equal(body.expectedRevision,7);assert.equal(body.campaignId,h.c.game.state.walking.campaignId);assert.equal(body.sequence,0);assert.equal(body.parentCastleId,'edo');assert.equal(body.direction,'north');assert.equal(h.control.flushes,1);assert.equal(branchRecords(h).length,0);assert.deepEqual(clone(h.c.game.state),before,'Cloud actions never optimistically change local branches/resources');
});
test('a lost response keeps the original request UUID, campaign and sequence despite a newer GET',async()=>{
 const h=setup();h.control.onPost=async()=>{throw Error('lost response');};await assert.rejects(h.c.requestBranches('/branches/build',{method:'POST',data:build}),/lost response/);const first=clone(h.posts[0].options.data),pending=branchPending(h);assert.equal(pending.branchSequence,0);assert.equal(pending.branchCampaignId,first.campaignId);
 h.control.branchSequence=1;h.control.status.revision=8;h.control.onPost=async()=>({ok:true,idempotent:true,revision:8});await h.c.requestBranches('/branches/build',{method:'POST',data:{...build,requestId:'new-ui-request'}});const second=h.posts[1].options.data;assert.equal(second.requestId,first.requestId);assert.equal(second.campaignId,first.campaignId);assert.equal(second.sequence,first.sequence);assert.equal(second.expectedRevision,8);assert.equal(branchRecords(h).length,0);
});
test('unconfirmed revisions retain their receipt and cannot report successful construction',async()=>{
 const h=setup();h.control.onPost=async()=>({ok:true,revision:10});await assert.rejects(h.c.requestBranches('/branches/build',{method:'POST',data:build}),error=>error.code==='BRANCH_RECONCILE_PENDING');assert.equal(branchPending(h).committedRevision,10);const id=branchPending(h).requestId;h.control.status.revision=10;await h.c.requestBranches('/branches/build',{method:'POST',data:build});assert.equal(h.posts.at(-1).options.data.requestId,id);assert.equal(branchRecords(h).length,0);
});
test('another branch action first reconciles the unresolved operation without mixing its payload',async()=>{
 const h=setup();h.control.onPost=async()=>{throw Error('lost');};await assert.rejects(h.c.requestBranches('/branches/build',{method:'POST',data:build}));const original=h.posts[0].options.data.requestId;h.control.onPost=async()=>({ok:true,revision:7});await h.c.requestBranches('/branches/upgrade',{method:'POST',data:{branchId:'edo_north'}});assert.equal(h.posts.length,3);assert.equal(h.posts[1].options.data.requestId,original);assert.equal(h.posts[1].route,'/branches/build');assert.equal(h.posts[2].route,'/branches/upgrade');assert.equal(h.posts[2].options.data.branchId,'edo_north');assert.notEqual(h.posts[2].options.data.requestId,original);
});
test('account, role and campaign changes at metadata/flush boundaries prevent the old command',async()=>{
 for(const stage of ['metadata','flush'])for(const kind of ['identity','role','campaign']){const h=setup(),gate=deferred();if(stage==='metadata')h.control.onGet=()=>gate.promise;else h.control.onFlush=()=>gate.promise;const task=h.c.requestBranches('/branches/build',{method:'POST',data:build});await until(()=>stage==='metadata'?h.gets.length>0:h.control.flushes>0);if(kind==='identity')h.control.user={id:'other',name:'other'};else if(kind==='role')h.c.roleEpoch++;else h.c.game.state.walking.campaignId='replacement-campaign';gate.resolve(stage==='metadata'?{ok:true,campaignId:'original',sequence:0}:{ok:true});await assert.rejects(task,error=>error.code==='STALE_IDENTITY');assert.equal(h.posts.length,0);}
});
test('local commands save costs and timers once; storage failure restores the complete state',async()=>{
 const h=setup();h.c.syncAccess.linked=false;const quote=h.c.game.branchQuote('edo','north'),gold=h.c.game.state.resources.gold;assert(quote.ok);const result=await h.c.requestBranches('/branches/build',{method:'POST',data:build});assert(result.ok);assert.equal(h.c.game.state.branches[0].level,0);assert.equal(h.c.game.state.resources.gold,gold-quote.cost.gold);assert(JSON.parse(h.stored.get('save')).state.jobs.some(job=>job.kind==='branch'));assert.equal(h.posts.length,0);
 const failed=setup();failed.c.syncAccess.linked=false;const before=clone(failed.c.game.state);failed.c.localStorage.setItem=()=>{throw Error('full');};await assert.rejects(failed.c.requestBranches('/branches/build',{method:'POST',data:build}),/保存できなかった/);assert.deepEqual(clone(failed.c.game.state),before);
});
test('followers, missing local durability and unrelated routes cannot send a construction command',async()=>{
 for(const kind of ['follower','unsaved','guest']){const h=setup();if(kind==='follower'){h.c.syncAccess.writable=false;h.control.status.writable=false;}if(kind==='unsaved')h.c.saveEnabled=false;if(kind==='guest')h.control.user=null;await assert.rejects(h.c.requestBranches('/branches/build',{method:'POST',data:build}));assert.equal(h.posts.length,0);}
 const h=setup();for(const route of ['/branches?owner=other','/branches/build/extra','/branches/../admin'])await assert.rejects(h.c.requestBranches(route,{method:'POST',data:build}));assert.equal(h.posts.length,0);
});
test('facility orders use the same authoritative branch ledger and never mutate local resources optimistically',async()=>{
 for(const action of ['build-facility','upgrade-facility']){
  const h=setup(),before=clone(h.c.game.state);h.control.branchSequence=4;h.control.onPost=async()=>({ok:true,revision:9});h.control.onRefresh=async()=>{h.control.status.revision=9;return{ok:true};};
  const result=await h.c.requestBranches('/branches/'+action,{method:'POST',data:{branchId:'edo_north',facilityId:'farm',deviceId:'forged',sequence:999,expectedRevision:999}});
  assert(result.ok);assert.equal(h.posts.length,1);const body=h.posts[0].options.data;assert.equal(body.facilityId,'farm');assert.equal(body.branchId,'edo_north');assert.equal(body.deviceId,'tab-a');assert.equal(body.expectedRevision,7);assert.equal(body.sequence,4);assert.equal(body.campaignId,h.c.game.state.walking.campaignId);assert.deepEqual(clone(h.c.game.state),before);assert.equal(branchRecords(h).length,0);
 }
});
test('different facility orders reconcile a lost response with its original target and receipt before sending the next',async()=>{
 const h=setup(),farm={branchId:'edo_north',facilityId:'farm'},market={branchId:'edo_north',facilityId:'market'};h.control.onPost=async()=>{throw Error('lost facility response');};
 await assert.rejects(h.c.requestBranches('/branches/build-facility',{method:'POST',data:farm}),/lost facility response/);const first=clone(h.posts[0].options.data);h.control.onPost=async()=>({ok:true,revision:7});
 await h.c.requestBranches('/branches/build-facility',{method:'POST',data:market});assert.equal(h.posts.length,3);assert.equal(h.posts[1].options.data.requestId,first.requestId);assert.equal(h.posts[1].options.data.facilityId,'farm');assert.equal(h.posts[2].options.data.facilityId,'market');assert.notEqual(h.posts[2].options.data.requestId,first.requestId);assert.equal(branchRecords(h).length,0);
});
test('local facility build and upgrade each save a timed paid order and roll back completely on storage failure',async()=>{
 for(const action of ['build-facility','upgrade-facility']){
  const prepare=()=>{const h=setup();h.c.syncAccess.linked=false;h.c.game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:3,fallen:false,facilities:action==='upgrade-facility'?{farm:1}:{}}];return h;};
  const h=prepare(),q=h.c.game.branchFacilityQuote('edo_north','farm'),gold=h.c.game.state.resources.gold,result=await h.c.requestBranches('/branches/'+action,{method:'POST',data:{branchId:'edo_north',facilityId:'farm'}});
  assert(result.ok,result.message);assert.equal(h.c.game.state.resources.gold,gold-q.cost.gold);assert.equal(h.c.game.state.branches[0].level,3);const saved=JSON.parse(h.stored.get('save'));assert.equal(saved.state.jobs.find(job=>job.facilityId==='farm').targetLevel,action==='upgrade-facility'?2:1);assert.equal(h.posts.length,0);
  const after=clone(h.c.game.state),next=h.c.game.branchFacilityQuote('edo_north','farm');
  const repeated=await h.c.requestBranches('/branches/'+action,{method:'POST',data:{branchId:'edo_north',facilityId:'farm'}});
  if(action==='build-facility'){assert.equal(repeated.ok,false);assert.deepEqual(clone(h.c.game.state),after);}
  else{
   assert(repeated.ok,repeated.message);assert.equal(h.c.game.state.command,after.command-1);
   assert.equal(h.c.game.state.resources.gold,after.resources.gold-next.cost.gold);
   assert.deepEqual(clone(h.c.game.state.jobs.map(job=>job.targetLevel)),[2,3]);
   assert.equal(JSON.parse(h.stored.get('save')).state.jobs.length,2);
  }
  const failed=prepare(),before=clone(failed.c.game.state);failed.c.localStorage.setItem=()=>{throw Error('full');};await assert.rejects(failed.c.requestBranches('/branches/'+action,{method:'POST',data:{branchId:'edo_north',facilityId:'farm'}}),/保存できなかった/);assert.deepEqual(clone(failed.c.game.state),before);
 }
});
test('real delegated click actions carry the chosen facility through the mutation gate and branch transaction bridge',async()=>{
 const start=source.indexOf("  document.addEventListener('click',async event=>"),end=source.indexOf("  document.addEventListener('input'",start),mutations=source.match(/^  const mutationActions=.*$/m)?.[0];assert(start>=0&&end>start&&mutations);
 for(const action of ['build-branch-facility','upgrade-branch-facility']){
  const h=setup();let click;const sounds=[];h.c.playNote=kind=>sounds.push(kind);h.c.document.addEventListener=(type,handler)=>{if(type==='click')click=handler;};vm.runInContext(mutations+'\n'+source.slice(start,end),h.c);
  const node={dataset:{action,id:'edo_north',facility:'watchtower'},disabled:false,closest(selector){return selector.includes('[data-action]')?this:null;}};
  let finishRead;h.control.onGet=()=>new Promise(done=>{finishRead=done;});
  const first=click({target:node});await until(()=>typeof finishRead==='function');
  // A fresh DOM button can replace the first one during an intervening redraw.
  await click({target:{...node,disabled:false}});assert.equal(h.gets.length,1);assert.equal(h.posts.length,0);
  finishRead({ok:true,campaignId:h.c.game.state.walking.campaignId,sequence:0});await first;assert.deepEqual(sounds,['build']);
  assert.equal(h.c.branchBookingPending,false);assert.equal(h.posts.length,1);assert.equal(h.posts[0].route,'/branches/'+action.replace('-branch',''));assert.equal(h.posts[0].options.data.branchId,'edo_north');assert.equal(h.posts[0].options.data.facilityId,'watchtower');
  const blocked=setup();blocked.c.syncAccess.writable=false;blocked.c.document.addEventListener=(type,handler)=>{if(type==='click')click=handler;};vm.runInContext(mutations+'\n'+source.slice(start,end),blocked.c);node.disabled=false;await click({target:node});assert.equal(blocked.posts.length,0);
 }
});
test('all deployment routes use authoritative metadata, stable receipts and no optimistic client mutation',async()=>{
 for(const [action,payload]of [['transfer-troops',{from:'army',to:'castle:edo',troops:120}],['recall-all-troops',{homeCastleId:'edo'}],['recall-all-map-troops',{homeCastleId:'edo'}],['assign-commander',{branchId:'edo_north',officerId:'officer-a'}],['remove-commander',{branchId:'edo_north',officerId:'officer-a'}],['auto-assign-commanders',{branchId:'all'}],['auto-assign-officers',{branchId:'all'}]]){
  const h=setup(),before=clone(h.c.game.state),data=action==='recall-all-troops'?{...payload,confirmationKey:h.c.game.troopRecallQuote().confirmationKey}:action==='recall-all-map-troops'?{...payload,confirmationKey:h.c.game.mapTroopRecallQuote().confirmationKey}:payload;h.control.branchSequence=8;h.control.onPost=async()=>{throw Error('deployment response lost');};
  await assert.rejects(h.c.requestBranches('/branches/'+action,{method:'POST',data}),/deployment response lost/);const first=clone(h.posts[0].options.data);
  assert.equal(first.sequence,8);assert.equal(first.deviceId,'tab-a');assert.equal(first.expectedRevision,7);assert.deepEqual(clone(h.c.game.state),before);
  h.control.branchSequence=9;h.control.status.revision=8;h.control.onPost=async()=>({ok:true,revision:8,idempotent:true});await h.c.requestBranches('/branches/'+action,{method:'POST',data});
  assert.equal(h.posts[1].options.data.requestId,first.requestId);assert.equal(h.posts[1].options.data.sequence,8);assert.equal(branchRecords(h).length,0);
  if(action==='recall-all-troops'||action==='recall-all-map-troops'){assert.equal(first.confirmationKey,data.confirmationKey);assert.equal(h.posts[1].options.data.confirmationKey,first.confirmationKey);}
 }
});
test('local troop transfer conserves finite stock through save and rolls back the complete game object',async()=>{
 const prepare=()=>{const h=setup();h.c.syncAccess.linked=false;h.c.game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false}];return h;};
 const h=prepare(),before=clone(h.c.game.state),original=h.c.game,result=await h.c.requestBranches('/branches/transfer-troops',{method:'POST',data:{from:'army',to:'branch:edo_north',troops:120}});
 assert(result.ok,result.message);assert.notEqual(h.c.game,original);assert.equal(h.c.game.state.troops,before.troops-120);assert.equal(h.c.game.branch('edo_north').stationedTroops,120);assert.equal(h.c.game.state.command,before.command-1);assert.equal(JSON.parse(h.stored.get('save')).state.branches[0].stationedTroops,120);
 const failed=prepare(),oldGame=failed.c.game,oldSave=oldGame.exportSave();failed.c.localStorage.setItem=()=>{throw Error('full');};
 await assert.rejects(failed.c.requestBranches('/branches/transfer-troops',{method:'POST',data:{from:'army',to:'branch:edo_north',troops:120}}),/保存できなかった/);assert.equal(failed.c.game,oldGame);assert.deepEqual(JSON.parse(failed.c.game.exportSave()).state,JSON.parse(oldSave).state);
});
test('local bulk recall commits all territorial sources once and rolls back every source on save failure',async()=>{
 const prepare=()=>{const h=setup();h.c.syncAccess.linked=false;const g=h.c.game;g.state.command=3;g.state.castles[g.state.home].troops=300;g.state.castles.nijo.owner=g.state.clan;g.state.castles.nijo.troops=700;g.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false,stationedTroops:250}];return h;};
 const h=prepare(),original=h.c.game,before=clone(original.state),quote=original.troopRecallQuote(),result=await h.c.requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:before.home,confirmationKey:quote.confirmationKey}});
 assert(quote.ok,quote.reason);assert.equal(quote.totalTroops,1250);assert(result.ok,result.message);assert.notEqual(h.c.game,original);assert.deepEqual(clone(original.state),before,'The old engine is not partially edited');
 const after=h.c.game.state,stored=JSON.parse(h.stored.get('save')).state;assert.equal(after.troops,before.troops+1250);assert.equal(after.castles.edo.troops,0);assert.equal(after.castles.nijo.troops,0);assert.equal(after.branches[0].stationedTroops,0);assert.equal(after.command,before.command-1);assert.equal(after.troopTransferSequence,before.troopTransferSequence+1);assert.equal(stored.troops,after.troops);assert.equal(stored.castles.nijo.troops,0);assert.equal(stored.branches[0].stationedTroops,0);assert.equal(h.posts.length,0);
 const failed=prepare(),previous=failed.c.game,oldSave=previous.exportSave();failed.c.localStorage.setItem=()=>{throw Error('full');};
 await assert.rejects(failed.c.requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:previous.state.home,confirmationKey:previous.troopRecallQuote().confirmationKey}}),/保存できなかった/);assert.equal(failed.c.game,previous);assert.deepEqual(JSON.parse(previous.exportSave()).state,JSON.parse(oldSave).state);
});
test('local map-wide recall cancels marches and restores special units only after the whole save succeeds',async()=>{
 const prepare=()=>{const h=setup();h.c.syncAccess.linked=false;const g=h.c.game;g.state.resources.rice=900000;g.state.resources.gold=900000;g.state.command=3;g.state.troops=9000;
  const params=()=>({requestId:'local-map-'+g.state.covert.sequence,campaignId:g.state.walking.campaignId,sequence:g.state.covert.sequence});
  assert(g.hireCovert('edo',100,params()).ok);g.state.command=3;assert(g.departCovertDispatch('edo',{kind:'castle',castleId:'uchijo'},50,'station',params()).ok);g.state.command=3;assert(g.departAttack('odawara','balanced',1000).ok);g.state.command=3;return h;
 };
 const h=prepare(),original=h.c.game,before=clone(original.state),q=original.mapTroopRecallQuote(),preview=await h.c.requestBranches('/branches');assert.equal(preview.mapTroopRecall.confirmationKey,q.confirmationKey);
 const result=await h.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data:{homeCastleId:q.homeCastleId,confirmationKey:q.confirmationKey}});assert(result.ok,result.reason);assert.notEqual(h.c.game,original);assert.deepEqual(clone(original.state),before);assert.equal(h.c.game.getMarchStatuses().length,0);assert.equal(h.c.game.state.covert.dispatches.length,0);assert.equal(h.c.game.state.covert.reserves.edo,100);assert.equal(h.c.game.state.troops,q.destinationAfter);assert.equal(h.c.game.state.command,before.command-1);assert.equal(h.posts.length,0);
 const persisted=SengokuEngine.fromSave(h.stored.get('save'),roster,{isAdmin:true});assert.equal(persisted.getMarchStatuses().length,0);assert.equal(persisted.state.covert.dispatches.length,0);assert.equal(persisted.state.troops,q.destinationAfter);
 const failed=prepare(),previous=failed.c.game,oldSave=previous.exportSave(),failedQuote=previous.mapTroopRecallQuote();failed.c.localStorage.setItem=()=>{throw Error('full');};
 await assert.rejects(failed.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data:{homeCastleId:failedQuote.homeCastleId,confirmationKey:failedQuote.confirmationKey}}),/保存できなかった/);assert.equal(failed.c.game,previous);assert.deepEqual(JSON.parse(previous.exportSave()).state,JSON.parse(oldSave).state);
});
test('bulk recall with a changed home is rejected before replacing or saving the local engine',async()=>{
 const h=setup();h.c.syncAccess.linked=false;const original=h.c.game,before=clone(original.state),stored=h.stored.get('save');
 const result=await h.c.requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:'nijo',confirmationKey:original.troopRecallQuote().confirmationKey}});assert.equal(result.ok,false);assert.equal(result.code,'TROOP_HOME_CHANGED');assert.equal(h.c.game,original);assert.deepEqual(clone(original.state),before);assert.equal(h.stored.get('save'),stored);assert.equal(h.posts.length,0);
});
test('local bulk recall forwards the reviewed key and refuses changed stock without saving any withdrawal',async()=>{
 const h=setup();h.c.syncAccess.linked=false;const original=h.c.game,quote=original.troopRecallQuote();original.state.castles[original.state.home].troops++;
 const before=clone(original.state),stored=h.stored.get('save'),result=await h.c.requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey}});
 assert.equal(result.ok,false);assert.equal(result.code,'TROOP_RECALL_CHANGED');assert.equal(h.c.game,original);assert.deepEqual(clone(original.state),before);assert.equal(h.stored.get('save'),stored);assert.equal(h.posts.length,0);
});
test('a recall quote changed during metadata fetch still sends the original key and permits a fresh review after rejection',async()=>{
 const h=setup(),quote=h.c.game.troopRecallQuote(),gate=deferred();h.control.onGet=()=>gate.promise;
 h.control.onPost=async()=>{throw Object.assign(Error('撤収内容を確認し直してください。'),{status:409,code:'TROOP_RECALL_CHANGED'});};
 const task=h.c.requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey}});await until(()=>h.gets.length===1);
 h.c.game.state.castles[h.c.game.state.home].troops++;const changed=clone(h.c.game.state);assert.notEqual(h.c.game.troopRecallQuote().confirmationKey,quote.confirmationKey);
 gate.resolve({ok:true,campaignId:h.c.game.state.walking.campaignId,sequence:0});await assert.rejects(task,error=>error.code==='TROOP_RECALL_CHANGED');
 assert.equal(h.posts.length,1);assert.equal(h.posts[0].options.data.confirmationKey,quote.confirmationKey,'Async synchronization cannot silently replace the consented troop distribution');assert.deepEqual(clone(h.c.game.state),changed);assert.equal(branchRecords(h).length,0,'A definitive quote conflict must not trap the user behind an unretryable receipt');
 const fresh=h.c.game.troopRecallQuote();h.control.onGet=null;h.control.onPost=async()=>({ok:true,revision:7});await h.c.requestBranches('/branches/recall-all-troops',{method:'POST',data:{homeCastleId:fresh.homeCastleId,confirmationKey:fresh.confirmationKey}});
 assert.equal(h.posts.length,2);assert.equal(h.posts[1].options.data.confirmationKey,fresh.confirmationKey);assert.notEqual(h.posts[1].options.data.requestId,h.posts[0].options.data.requestId);assert.equal(branchRecords(h).length,0);
});
test('branch commander assignment and removal save at zero command without duplicating an army officer',async()=>{
 const h=setup();h.c.syncAccess.linked=false;h.c.game.state.command=0;h.c.game.state.army=[];h.c.game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false}];const [officerId,second]=h.c.game.state.officers,resources=clone(h.c.game.state.resources);
 const placed=await h.c.requestBranches('/branches/assign-commander',{method:'POST',data:{branchId:'edo_north',officerId}});assert(placed.ok,placed.message);assert.deepEqual(clone(h.c.game.branch('edo_north').commanders),[officerId]);assert.equal(h.c.game.state.command,0);assert.deepEqual(clone(h.c.game.state.resources),resources);assert.equal(h.c.game.assignArmy([officerId]).ok,false);
 const rejected=await h.c.requestBranches('/branches/assign-commander',{method:'POST',data:{branchId:'edo_north',officerId:second}});assert.equal(rejected.ok,false);
 const removed=await h.c.requestBranches('/branches/remove-commander',{method:'POST',data:{branchId:'edo_north',officerId}});assert(removed.ok,removed.message);assert.equal(h.c.game.state.command,0);assert.deepEqual(JSON.parse(h.stored.get('save')).state.branches[0].commanders,[]);assert(h.c.game.assignArmy([officerId]).ok);
});
test('local automatic placement and full replacement persist at zero command and roll back all roles on storage failure',async()=>{
 const prepare=(full=false)=>{const h=setup();h.c.syncAccess.linked=false;h.c.game.state.command=0;h.c.game.state.army=[];
  const ranked=h.c.game.officerViews(h.c.game.state.officers).sort((a,b)=>b.lead-a.lead||b.intellect-a.intellect||b.valor-a.valor);
  h.c.game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false,commanders:full?[ranked.at(-1).id]:[]}];if(full)h.c.game.state.governors={farm:ranked[0].id};return h;};
 for(const full of [false,true]){
  const h=prepare(full),plan=h.c.game.branchCommanderAutoPlan('all'),resources=clone(h.c.game.state.resources),original=h.c.game,before=clone(original.state);assert(plan.ok);assert.equal(plan.replacedCount,full?1:0);
  const result=await h.c.requestBranches('/branches/auto-assign-commanders',{method:'POST',data:{branchId:'all'}});assert(result.ok);assert.notEqual(h.c.game,original);assert.deepEqual(clone(original.state),before);assert.equal(h.c.game.state.command,0);assert.deepEqual(clone(h.c.game.state.resources),resources);assert.deepEqual(JSON.parse(h.stored.get('save')).state.branches[0].commanders,plan.formations[0].commanders);
  if(full)assert(!Object.values(h.c.game.state.governors).includes(h.c.game.state.branches[0].commanders[0]),'Governor transfer and branch replacement commit together');
  const fail=prepare(full),previous=fail.c.game,oldSave=previous.exportSave();fail.c.localStorage.setItem=()=>{throw Error('full');};
  await assert.rejects(fail.c.requestBranches('/branches/auto-assign-commanders',{method:'POST',data:{branchId:'all'}}),/保存できなかった/);assert.equal(fail.c.game,previous);assert.deepEqual(JSON.parse(previous.exportSave()).state,JSON.parse(oldSave).state);
 }
});
test('linked full branch replacement reconciles authoritative state before displaying its nested result',async()=>{
 const h=setup(),results=[],toasts=[],gate=deferred();
 for(const officer of roster.slice(0,24))h.c.game._grantOfficerVariant(officer.id,'S');
 h.c.game.state.command=0;h.c.game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false},{id:'edo_east',parentCastleId:'edo',direction:'east',level:2,fallen:false}];
 const ranked=h.c.game.officerViews(h.c.game.state.officers.filter(id=>!h.c.game.state.army.includes(id))).sort((a,b)=>b.lead-a.lead||b.intellect-a.intellect||b.valor-a.valor);h.c.game.state.branches.forEach((branch,index)=>branch.commanders=[ranked.at(-1-index).id]);
 const first=h.c.game.branchCommanderAutoPlan('all').assignments[0];assert(h.c.game.assignGovernor('farm',first.officerId).ok);
 const original=h.c.game,before=clone(original.state),canonical=SengokuEngine.fromSave(original.exportSave(),roster,{isAdmin:true,branchAuthority:{resolvedElapsedMs:original.branchResolvedElapsedMs},maintenanceAuthority:original.getMaintenanceAuthority()}),result=canonical.autoAssignGovernors();
 assert.equal(result.branchAssignedCount,2);assert.equal(result.branchReplacedCount,2);assert(result.branchAssignments.some(row=>row.officerId===first.officerId&&row.fromBuildingId==='farm'));
 h.c.governorAssignmentResult=value=>results.push(value);h.c.playNote=()=>{};h.c.toast=(message,error)=>toasts.push({message,error});
 vm.runInContext(fn('autoAssignGovernors'),h.c);
 h.control.branchSequence=12;h.control.onPost=()=>gate.promise;h.control.onRefresh=async()=>{h.c.game=canonical;h.stored.set('save',canonical.exportSave());h.control.status.revision=9;return{ok:true};};
 const task=h.c.autoAssignGovernors();await until(()=>h.posts.length===1);
 assert.equal(h.c.branchBookingPending,true);assert.equal(h.c.game,original);assert.deepEqual(clone(h.c.game.state),before);assert.equal(results.length,0);
 await h.c.autoAssignGovernors();assert.equal(h.posts.length,1,'A second click cannot start another transaction');
 const post=h.posts[0],body=post.options.data;assert.equal(post.route,'/branches/auto-assign-officers');assert.equal(body.branchId,'all');assert.equal(body.sequence,12);assert.equal(body.campaignId,before.walking.campaignId);assert.equal(body.deviceId,'tab-a');assert.equal(body.expectedRevision,7);
 gate.resolve({ok:true,revision:9,result});await task;
 assert.equal(h.c.game,canonical);assert.equal(h.c.branchBookingPending,false);assert.equal(results.length,1);assert.equal(results[0],result,'The UI unwraps response.result only after cloud reconciliation');assert.equal(toasts.length,0);assert.equal(branchRecords(h).length,0);
 assert.deepEqual(clone(original.state),before);assert.deepEqual(clone(canonical.state.army),before.army);assert.deepEqual(clone(canonical.state.resources),before.resources);assert.equal(canonical.state.command,0);
 const posted=[...canonical.state.army,...canonical.state.branches.flatMap(row=>row.commanders||[]),...Object.values(canonical.state.governors)];assert.equal(new Set(posted).size,posted.length);assert(!Object.values(canonical.state.governors).includes(first.officerId));
});
test('a reviewed all-map recall reuses its exact branch sequence without a second metadata read',async()=>{
 const h=setup(),quote=h.c.game.mapTroopRecallQuote(),data={homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey,campaignId:h.c.game.state.walking.campaignId,sequence:12};
 h.control.onGet=async()=>{throw Error('The reviewed branch state must not be fetched twice');};
 const result=await h.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data});
 assert(result.ok);assert.equal(h.gets.length,0);assert.equal(h.posts.length,1);assert.equal(h.posts[0].options.data.sequence,12);assert.equal(h.posts[0].options.data.campaignId,data.campaignId);assert.equal(h.posts[0].options.data.confirmationKey,data.confirmationKey);assert.equal(h.control.flushes,1);
 for(const change of [{campaignId:'older-campaign'},{sequence:-1},{sequence:1.5},{sequence:undefined}]){
  const old=setup(),payload={...data,campaignId:old.c.game.state.walking.campaignId,...change};old.control.branchSequence=8;
  await old.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data:payload});assert.equal(old.gets.length,1);assert.equal(old.posts[0].options.data.sequence,8);
 }
});
test('recall applies the confirmed authoritative snapshot before returning without a follow-up sync GET',async()=>{
 const h=setup(),original=h.c.game,before=clone(original.state),canonical=SengokuEngine.fromSave(original.exportSave(),roster,{isAdmin:true}),quote=canonical.mapTroopRecallQuote(),receipt=canonical.recallAllMapTroops({confirmationKey:quote.confirmationKey});assert(receipt.ok,receipt.message);
 const posted=deferred(),adopted=deferred(),calls=[];
 const result={ok:true,user:clone(h.control.user),save:JSON.parse(canonical.exportSave()),revision:8,clock:h.control.clock,result:receipt};
 h.control.onPost=()=>posted.promise;h.control.onRefresh=async()=>{throw Error('A committed full snapshot needs no extra sync GET');};
 h.c.window.SengokuCloudSync.acceptSnapshot=async(snapshot,options)=>{calls.push({snapshot,options});await adopted.promise;h.c.game=canonical;h.stored.set('save',canonical.exportSave());h.control.status.revision=snapshot.revision;return{ok:true};};
 const task=h.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data:{homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey,campaignId:before.walking.campaignId,sequence:4}});
 await until(()=>h.posts.length===1);assert.equal(h.c.game,original);assert.deepEqual(clone(original.state),before,'No troop movement is shown before the server confirms');
 posted.resolve(result);await until(()=>calls.length===1);assert.equal(h.c.fieldActionPending,true);assert.equal(h.c.game,original);assert.equal(branchPending(h).committedRevision,8);
 assert.deepEqual(clone(calls[0].options),{reason:'map-troop-recall'});assert.equal(calls[0].snapshot,result);
 adopted.resolve();assert.equal(await task,result);assert.equal(h.gets.length,0);assert.equal(h.control.refreshes,0);assert.equal(h.c.game.state.troops,quote.destinationAfter);assert.equal(h.c.game.state.castles[before.home].troops,0);assert.equal(h.c.fieldActionPending,false);assert.equal(branchRecords(h).length,0);
});
test('incomplete recall replies retain sync reconciliation and cannot bypass account or campaign validation',async()=>{
 for(const mode of ['missing-save','wrong-user','wrong-campaign','adoption-refused','adoption-behind']){
  const h=setup(),quote=h.c.game.mapTroopRecallQuote(),canonical=SengokuEngine.fromSave(h.c.game.exportSave(),roster,{isAdmin:true}),receipt=canonical.recallAllMapTroops({confirmationKey:quote.confirmationKey});assert(receipt.ok);
  let adoptionCalls=0;const result={ok:true,user:clone(h.control.user),save:JSON.parse(canonical.exportSave()),revision:8,result:receipt};
  if(mode==='missing-save')delete result.save;if(mode==='wrong-user')result.user.id='other-player';if(mode==='wrong-campaign')result.save.state.walking.campaignId='other-campaign';
  h.control.onPost=async()=>result;h.c.window.SengokuCloudSync.acceptSnapshot=async()=>{adoptionCalls++;return{ok:mode!=='adoption-refused'};};
  h.control.onRefresh=async()=>{h.c.game=canonical;h.control.status.revision=8;return{ok:true};};
  assert((await h.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data:{homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey}})).ok);
  assert.equal(adoptionCalls,mode.startsWith('adoption-')?1:0,mode);assert.equal(h.control.refreshes,1,mode);assert.equal(branchRecords(h).length,0);assert.equal(h.c.game.state.troops,quote.destinationAfter);
 }
});
test('review metadata still obeys account, role and campaign guards while the save is flushed',async()=>{
 for(const kind of ['identity','role','campaign']){
  const h=setup(),gate=deferred(),quote=h.c.game.mapTroopRecallQuote();h.control.onFlush=()=>gate.promise;
  const task=h.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data:{homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey,campaignId:h.c.game.state.walking.campaignId,sequence:2}});await until(()=>h.control.flushes===1);
  if(kind==='identity')h.control.user={id:'other'};else if(kind==='role')h.c.roleEpoch++;else h.c.game.state.walking.campaignId='replacement';gate.resolve({ok:true});
  await assert.rejects(task,error=>error.code==='STALE_IDENTITY');assert.equal(h.posts.length,0);assert.equal(h.gets.length,0);
 }
});
async function recallPollingFixture(){
 const h=setup(),api=require('./test-sync-snapshot-reuse.cjs').load(fs.readFileSync(path.join(__dirname,'../cloud-sync.js'),'utf8'));
 const timers=new Map(),calls=[],applied=[];let timerId=0,now=Date.now(),remote=JSON.parse(h.c.game.exportSave()),revision=7,writer=null,roles={pending:false},readGate=null;
 const bridge={getState:()=>h.c.game.state,getSave:()=>JSON.parse(h.c.game.exportSave()),getStoredSave:()=>JSON.parse(h.stored.get('save')),hasStarted:()=>true,getRoleAccess:()=>roles,setRoleAccess:value=>{roles=value;},setSyncAccess:value=>{h.control.status=value;h.c.syncAccess=value;},
  applyCloudSave:(save,meta)=>{h.c.game=SengokuEngine.fromSave(JSON.stringify(save),roster,{isAdmin:true});h.stored.set('save',h.c.game.exportSave());applied.push(meta.reason);return{ok:true};}};
 const sync=api.create({device:{id:'recall-poll-test',name:'test'},bridge:()=>bridge,storage:h.c.localStorage,now:()=>now,hidden:()=>false,online:()=>true,setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});
 const snapshot=()=>({ok:true,user:clone(h.control.user),save:clone(remote),revision,campaignId:remote.state.walking.campaignId,writerDeviceId:writer,writable:writer===sync.getDevice().id,serverTime:new Date(now).toISOString(),leaseExpiresAt:new Date(now+30000).toISOString(),entitlements:{}});
 await sync.start({id:h.control.user.id,onUser(){},request:async(route,options={})=>{
  calls.push({route,method:options.method||'GET'});
  if(route==='/presence')return{ok:true};
  if(route.startsWith('/sync?')){const response=snapshot(),gate=readGate;readGate=null;if(gate)await gate.promise;return response;}
  if(route==='/sync/lease'){writer=options.data.deviceId;return snapshot();}
  if(route==='/sync/release'){writer=null;return{ok:true};}
  if(route==='/sync'&&options.method==='PUT'){assert.equal(options.data.revision,revision);remote=clone(options.data.save);revision++;return snapshot();}
  throw Error('Unexpected polling fixture request '+route);
 }});
 h.c.window.SengokuCloudSync=sync;calls.length=applied.length=0;
 const quote=h.c.game.mapTroopRecallQuote(),data={homeCastleId:quote.homeCastleId,confirmationKey:quote.confirmationKey,campaignId:h.c.game.state.walking.campaignId,sequence:0};
 const run=()=>h.c.requestBranches('/branches/recall-all-map-troops',{method:'POST',data});
 const commit=()=>{const canonical=SengokuEngine.fromSave(JSON.stringify(remote),roster,{isAdmin:true}),result=canonical.recallAllMapTroops({confirmationKey:data.confirmationKey});assert(result.ok,result.message);remote=JSON.parse(canonical.exportSave());revision++;return{...snapshot(),result};};
 return{h,sync,calls,applied,timers,quote,run,commit,readGate:gate=>{readGate=gate;},advance:ms=>{now+=ms;},poll:()=>[...timers.values()].find(timer=>timer.ms===5000)};
}
test('a periodic sync cannot start during the actual recall POST and delay its committed result',async()=>{
 const f=await recallPollingFixture(),posted=deferred(),unrelatedRead=deferred(),stalePoll=f.poll();assert(stalePoll);
 f.h.control.onPost=()=>posted.promise;f.readGate(unrelatedRead);let completed=false;
 const task=f.run();task.then(()=>{completed=true;},()=>{});
 try{
  await until(()=>f.h.posts.length===1);f.advance(5000);stalePoll.fn();await Promise.resolve();
  const response=f.commit();posted.resolve(response);
  await until(()=>completed);
  assert.equal(await task,response);assert.equal(f.calls.filter(call=>call.route.startsWith('/sync?')).length,0);
  assert.equal(f.h.c.game.state.troops,f.quote.destinationAfter);assert.equal(f.h.c.fieldActionPending,false);assert.deepEqual(f.applied,['map-troop-recall']);
  assert.equal(branchRecords(f.h).length,0);assert(f.poll(),'periodic synchronization resumes after successful recall');
  const resumed=f.poll();f.readGate(null);resumed.fn();await until(()=>f.calls.some(call=>call.route.startsWith('/sync?')));
 }finally{unrelatedRead.resolve();posted.resolve();await task.catch(()=>{});f.sync.stop();}
});
test('recall resumes periodic synchronization after preflight, network or identity failure',async()=>{
 for(const failure of ['flush','network','identity']){
  const f=await recallPollingFixture(),posted=deferred();f.h.control.onPost=()=>posted.promise;
  if(failure==='flush')f.sync.flush=async()=>({ok:false});
  const task=f.run();const rejected=assert.rejects(task);
  if(failure!=='flush'){
   await until(()=>f.h.posts.length===1);
   if(failure==='identity')f.h.control.user={id:'other-player'};
   if(failure==='network')posted.reject(Error('fixture network failure'));else posted.resolve(f.commit());
  }
  await rejected;assert.equal(f.h.c.fieldActionPending,false);assert(f.poll(),failure+' must restore periodic synchronization');
  if(failure==='flush')assert.equal(f.h.posts.length,0);
  if(failure==='network')assert(f.calls.some(call=>call.route.startsWith('/sync?')),'explicit error recovery remains available while paused');
  f.sync.stop();
 }
});
test('an incomplete recall reply can explicitly reconcile while periodic synchronization is paused',async()=>{
 const f=await recallPollingFixture();f.h.control.onPost=async()=>{const response=f.commit();delete response.save;return response;};
 try{assert((await f.run()).ok);assert.equal(f.h.c.game.state.troops,f.quote.destinationAfter);assert.equal(f.calls.filter(call=>call.route.startsWith('/sync?')).length,1);assert(f.poll());assert.equal(branchRecords(f.h).length,0);}finally{f.sync.stop();}
});
test('linked placement with an unconfirmed save revision retains the receipt and never displays success',async()=>{
 const h=setup(),results=[],toasts=[],before=clone(h.c.game.state),result={ok:true,assignments:[],branchAssignments:[],branchAssignedCount:0};
 h.c.governorAssignmentResult=value=>results.push(value);h.c.playNote=()=>{};h.c.toast=(message,error)=>toasts.push({message,error});vm.runInContext(fn('autoAssignGovernors'),h.c);
 h.control.onPost=async()=>({ok:true,revision:10,result});await h.c.autoAssignGovernors();
 assert.equal(h.posts.length,1);assert.equal(h.posts[0].route,'/branches/auto-assign-officers');assert.equal(branchPending(h).committedRevision,10);assert.equal(results.length,0);assert(toasts.some(row=>row.error));assert.equal(h.c.branchBookingPending,false);assert.deepEqual(clone(h.c.game.state),before);
});

test('local dismissal saves exact refunds once and rolls back troops, resources and command on failed storage',async()=>{
 const h=setup();h.c.syncAccess.linked=false;h.c.game.state.troops=4000;h.c.game.state.command=3;h.c.game.state.resources.gold=1000;h.c.game.state.resources.rice=1000;
 const before=clone(h.c.game.state),q=h.c.game.troopDismissalQuote(1000);assert(q.ok,q.message);
 const result=await h.c.requestBranches('/branches/dismiss-troops',{method:'POST',data:{troops:q.troops,confirmationKey:q.confirmationKey}});
 assert(result.ok,result.message);assert.equal(h.c.game.state.troops,3000);assert.equal(h.c.game.state.resources.gold,before.resources.gold+q.refund.gold);assert.equal(h.c.game.state.resources.rice,before.resources.rice+q.refund.rice);assert.equal(h.c.game.state.command,before.command-1);assert.equal(h.posts.length,0);
 const failed=setup();failed.c.syncAccess.linked=false;failed.c.game.state.troops=4000;failed.c.game.state.command=3;failed.c.game.state.resources.gold=1000;failed.c.game.state.resources.rice=1000;const old=failed.c.game,oldSave=old.exportSave(),quote=old.troopDismissalQuote(1000);failed.control.storageError=true;
 await assert.rejects(failed.c.requestBranches('/branches/dismiss-troops',{method:'POST',data:{troops:1000,confirmationKey:quote.confirmationKey}}),/解雇を取り消し/);assert.equal(failed.c.game,old);assert.deepEqual(JSON.parse(failed.c.game.exportSave()).state,JSON.parse(oldSave).state);
});
test('lost dismissal receipts recover before saving stale progress, even after losing the writer lease',async()=>{
 const h=setup();h.c.game.state.troops=4000;h.c.game.state.command=3;h.c.game.state.resources.gold=1000;h.c.game.state.resources.rice=1000;const q=h.c.game.troopDismissalQuote(1000),payload={troops:1000,confirmationKey:q.confirmationKey};
 h.control.onPost=async()=>{throw Error('dismissal reply lost');};await assert.rejects(h.c.requestBranches('/branches/dismiss-troops',{method:'POST',data:payload}),/reply lost/);
 const first=clone(h.posts[0].options.data),flushes=h.control.flushes,gets=h.gets.length;assert(h.c.pendingTroopDismissal());h.control.status.writable=false;h.c.syncAccess.writable=false;
 h.control.onPost=async()=>({ok:true,idempotent:true,revision:h.control.status.revision,result:{ok:true,troops:1000,refund:q.refund}});
 const r=await h.c.requestBranches('/branches/dismiss-troops',{method:'POST',data:payload});assert(r.ok);assert.equal(h.control.flushes,flushes,'receipt recovery must not upload the old troop balance');assert.equal(h.gets.length,gets,'recover the reviewed sequence without a fresh metadata GET');assert.equal(h.posts[1].options.recovery,true);assert.equal(h.posts[1].options.data.requestId,first.requestId);assert.equal(h.posts[1].options.data.confirmationKey,first.confirmationKey);assert.equal(h.c.pendingTroopDismissal(),null);
});
test('a changed dismissal amount cannot replace an unresolved receipt',async()=>{
 const h=setup();h.c.game.state.troops=4000;h.c.game.state.command=3;h.c.game.state.resources.gold=1000;h.c.game.state.resources.rice=1000;const q=h.c.game.troopDismissalQuote(1000);h.control.onPost=async()=>{throw Error('lost');};await assert.rejects(h.c.requestBranches('/branches/dismiss-troops',{method:'POST',data:{troops:1000,confirmationKey:q.confirmationKey}}));
 const other=h.c.game.troopDismissalQuote(2000);await assert.rejects(h.c.requestBranches('/branches/dismiss-troops',{method:'POST',data:{troops:2000,confirmationKey:other.confirmationKey}}),/前回の解雇結果/);assert.equal(h.posts.length,1);assert.equal(h.c.pendingTroopDismissal().payload.troops,1000);
});
(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' branch transaction bridge checks passed. No live writes.');})().catch(error=>{console.error(error);process.exitCode=1;});

