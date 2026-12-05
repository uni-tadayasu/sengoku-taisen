'use strict';
// Shipped app, social facade, cloud coordinator and game engine. The service is
// an in-memory exactly-once economic fixture; no account or network is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {harness:cloudHarness}=require('./test-court-protection-sync.cjs');
const {SengokuEngine:E}=require('../engine.js');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8'),social=fs.readFileSync(require.resolve('../social.js'),'utf8');
const facade=social.slice(social.indexOf('async function expansionRequest('),social.indexOf('function getCourtContext('));
const copy=v=>JSON.parse(JSON.stringify(v)),ROUTE='/insei/action',RULE_ROUTE='/insei/rules/adopt',TAX_ROUTE='/insei/tax',ONMYOJI_ROUTE='/insei/onmyoji',EVIL_ROUTE='/insei/evil',NOW=2000000000000;
function method(name){let start=app.indexOf('  function '+name+'(');if(start<0)start=app.indexOf('  async function '+name+'(');assert(start>=0,name);const line=app.indexOf('\n',start);if(app.slice(start,line).endsWith('}'))return app.slice(start,line);const end=app.indexOf('\n  }',start);assert(end>start,name);return app.slice(start,end+4);}
async function harness(){
 const h=cloudHarness({sentoGosho:true,protectedOffice:true,writer:true}),c=h.c,actions=[],commits=new Map(),keys=new Set(),events=[],epochs={epoch:1,accountEpoch:1,privilegeEpoch:1},authority={points:1000,revision:0,receipts:new Map()};
 let transport=null,clockHook=null,blocked=false;const evil={troops:101,payments:0};
 h.server.save.state.worldClock={id:'court-protection-clock',elapsedMs:0};h.server.save.state.resources={gold:20000,rice:30000,wood:40000,stone:50000};h.server.save.state.magatama=100;
 const set=h.storage.setItem.bind(h.storage),remove=h.storage.removeItem.bind(h.storage);h.storage.setItem=(k,v)=>{keys.add(k);set(k,v);};h.storage.removeItem=k=>{keys.delete(k);remove(k);};h.storage.key=i=>[...keys][i]??null;Object.defineProperty(h.storage,'length',{get:()=>keys.size});
 c.Date=class extends Date{static now(){return NOW;}};c.processWorldClock=()=>{};c.lastLocalSaveRaw=null;c.lastLocalSaveGame=null;c.localCampaignRefreshPending=false;
 c.dispatchEvent=e=>{if(e.type==='sengoku:game-saved'){events.push('save');h.sync.notifySave();}};
 c.SengokuWorldClock.ensureFresh=async()=>{events.push('clock');if(clockHook)await clockHook();return c.SengokuWorldClock.snapshot();};
 const getContext=()=>({...epochs,playerId:c.SengokuSocial.getUser()?.id||'',user:blocked?null:c.SengokuSocial.getUser(),pending:blocked,banned:false});
 async function service(route,options){
  if(route==='/insei/rules/interpret'){
   const body=options.data;assert.deepEqual(Object.keys(body).sort(),['confirmed','contractVersion','governanceRevision','requestId','successionId','text'].sort());const previous=authority.receipts.get(body.requestId);if(previous)return{...copy(previous),insei:{revision:authority.revision,authority:{points:authority.points}},idempotent:true};
   assert.equal(body.governanceRevision,authority.revision);assert.equal(body.contractVersion,1);assert.equal(body.confirmed,true);const cost=Array.from(body.text.replace(/\r\n?/g,'\n').trim()).length,before=authority.points;authority.points-=cost;authority.revision++;
   const paid={ok:true,interpretation:{text:body.text,interpretationRequestId:body.requestId},interpretationReceipt:{id:body.requestId,kind:'world-rule-interpretation',textLength:cost,authorityCost:cost,authorityBefore:before,authorityAfter:authority.points,governanceRevision:authority.revision,at:NOW,successionId:body.successionId}};authority.receipts.set(body.requestId,copy(paid));return{...paid,insei:{revision:authority.revision,authority:{points:authority.points}},idempotent:false};
  }
  if((options.method||'GET')!=='POST')return{ok:true,insei:{available:true}};
  if(route===EVIL_ROUTE){
   const b=options.data,digest=JSON.stringify([b.action,b.targetPlayerId,b.taxId,b.successionId]),previous=commits.get(b.requestId);
   if(previous){assert.equal(previous.digest,digest);return{...h.snapshot(c.SengokuSocial.getUser().id,h.sync.getDevice().id),evil:{available:true},receipt:copy(previous.receipt),idempotent:true};}
   assert.equal(b.deviceId,h.sync.getDevice().id);assert.equal(b.expectedRevision,h.server.revision);assert.equal(b.confirmed,true);
   const receipt={id:b.requestId,action:b.action,name:'法皇の命令',at:NOW,target:{id:b.action==='pay'?'prior-hoou':b.targetPlayerId,name:'対象の領主'}};
   if(b.action==='pay'){
    assert.deepEqual(Object.keys(b).sort(),['action','taxId','requestId','deviceId','expectedRevision','confirmed'].sort());
    const amounts={gold:100,rice:100,wood:100,stone:100},game=E.fromSave(h.server.save,c.roster,{isSento:true,isCourtProtected:true});assert(game._canPay(amounts));game._pay(amounts);h.server.save=JSON.parse(game.exportSave());evil.payments++;
    Object.assign(receipt,{taxId:b.taxId,amounts,paidAmounts:copy(amounts)});
   }else{
    assert.equal(b.successionId,'retirement-term-one');assert.equal(b.targetPlayerId,'target-lord');
    if(b.action==='curse')Object.assign(receipt,{startElapsedMs:0,endElapsedMs:600000});
    if(b.action==='halve'){receipt.troopsBefore=evil.troops;receipt.removedTroops=Math.floor(evil.troops/2);evil.troops-=receipt.removedTroops;receipt.troopsAfter=evil.troops;}
    if(b.action==='tax')receipt.tax={id:'ct_'+b.requestId,actorId:c.SengokuSocial.getUser().id,actorName:'試験法皇',targetId:b.targetPlayerId,targetName:'対象の領主',amounts:{gold:100,rice:100,wood:100,stone:100},createdAt:NOW,dueAt:NOW+600000,status:'pending',castleId:null,castleName:null};
   }
   h.server.revision++;commits.set(b.requestId,{digest,receipt});return{...h.snapshot(c.SengokuSocial.getUser().id,h.sync.getDevice().id),evil:{available:true},receipt,idempotent:false};
  }
  assert([ROUTE,RULE_ROUTE,TAX_ROUTE,ONMYOJI_ROUTE].includes(route));const body=options.data,digest=JSON.stringify([body.contractVersion,body.kind,body.targetId,body.day,body.successionId,body.confirmed,body.quantity,body.enabled,body.quoteToken,body.planId,body.expectedRulesRevision,body.ratePercent,body.resource,body.text,body.interpretationRequestId,body.targetPlayerId,body.targetCastleId,['gold','rice','wood','stone'].map(key=>body.amounts?.[key])]);
  const previous=commits.get(body.requestId);if(previous){assert.equal(previous.digest,digest);return{...h.snapshot(c.SengokuSocial.getUser().id,h.sync.getDevice().id),receipt:copy(previous.receipt),insei:{available:true},idempotent:true};}
  assert.equal(body.deviceId,h.sync.getDevice().id);assert.equal(body.expectedRevision,h.server.revision);assert.equal(body.confirmed,true);assert.equal(body.successionId,'retirement-term-one');
  const game=E.fromSave(h.server.save,c.roster,{isSento:true,isCourtProtected:true}),cost=body.targetId==='relief'?{rice:2000}:body.targetId==='temples'?{wood:1000,stone:1000}:{},reward=route===ONMYOJI_ROUTE?body.amounts:route===TAX_ROUTE?{gold:500,magatama:20}:body.targetId==='audience'?{gold:600,rice:600,wood:300,stone:300,magatama:20}:{};
  if(body.contractVersion===2){const n=body.quantity||1;for(const key of Object.keys(cost))cost[key]*=n;for(const key of Object.keys(reward))reward[key]*=n;if(body.kind==='project')cost.gold=100*n;if(body.kind==='policy'&&body.enabled)cost.gold=500;}
  assert(game._canPay(cost));game._pay(cost);game._gain(reward);h.server.save=JSON.parse(game.exportSave());if(route!==RULE_ROUTE)h.server.revision++;
  const receipt={id:body.requestId,kind:route===ONMYOJI_ROUTE?'onmyoji':route===RULE_ROUTE?'world-rule':route===TAX_ROUTE?'tax':body.kind,targetId:body.targetId,day:body.day,successionId:body.successionId,cost,reward,quantity:body.quantity,enabled:body.enabled,planId:body.planId,ratePercent:body.ratePercent,resource:body.resource,text:body.text,interpretationRequestId:body.interpretationRequestId,...(route===ONMYOJI_ROUTE?{contractVersion:1,at:NOW,name:'陰陽師の資源奪取',target:{playerId:body.targetPlayerId,playerName:'対象の領主',castleId:body.targetCastleId,castleName:'対象の城'},amounts:copy(body.amounts)}:{})};commits.set(body.requestId,{digest,receipt});return{...h.snapshot(c.SengokuSocial.getUser().id,h.sync.getDevice().id),receipt,insei:{available:true},idempotent:false};
 }
 const socialScope={getExpansionContext:getContext,staleIdentity:()=>Object.assign(Error('stale connection'),{code:'STALE_IDENTITY'}),api:async(route,options)=>{actions.push({route,options:copy(options)});events.push('send');return transport?transport(route,options,service):service(route,options);}};
 vm.createContext(socialScope);vm.runInContext(facade+'\nthis.request=expansionRequest;',socialScope);c.SengokuSocial.expansionRequest=socialScope.request;
 vm.runInContext(['changedLocalCampaign','requireWritable','save','requestField','requestExpansion'].map(method).join('\n'),c);
 assert((await h.start()).ok);assert.equal(h.sync.getStatus().writable,true);assert.equal(c.game.isSento,true);assert.equal(c.canMutate(),true);
 const flush=h.sync.flush.bind(h.sync),refresh=h.sync.refresh.bind(h.sync);h.sync.flush=async(...args)=>{events.push('flush');return flush(...args);};h.sync.refresh=async(...args)=>{events.push('refresh');return refresh(...args);};
 events.length=0;
 return{...h,api:c.requestExpansion,actions,events,commits,authority,evil,epochs,context:getContext,pending:()=>[...keys].filter(k=>k.startsWith('sengoku-expansion-pending-v1:')).map(key=>({key,record:JSON.parse(h.storage.getItem(key))})),balance:()=>({...copy(c.game.state.resources),magatama:c.game.state.magatama}),setTransport:fn=>transport=fn,setClock:fn=>clockHook=fn,setBlocked:value=>blocked=value};
}
const body=()=>({kind:'duty',targetId:'audience',day:'2026-11-28',governanceRevision:0,requestId:'insei-request-one',confirmed:true,successionId:'retirement-term-one'});
const tests=[],test=(name,run)=>tests.push([name,run]);
async function withHarness(fn){const h=await harness();try{await fn(h);}finally{h.sync.stop();}}
test('read-only Insei uses the authenticated facade without a save or write lease',()=>withHarness(async h=>{await h.api('/insei');assert.deepEqual(h.events,['send']);assert.equal(h.actions[0].route,'/insei');assert.equal(h.commits.size,0);}));
test('daily reward flushes first and adopts only the authoritative resource snapshot',()=>withHarness(async h=>{
 const before=h.balance(),revision=h.sync.getStatus().revision;h.setTransport(async(route,options,service)=>{const result=await service(route,options);result.save.state.resources.gold=99999999;return result;});
 const result=await h.api(ROUTE,{method:'POST',data:body()});assert.equal(result.effectiveRequestId,body().requestId);assert.deepEqual(h.events,['clock','save','flush','send','refresh']);assert.deepEqual(h.actions[0].options.data,{...body(),deviceId:h.sync.getDevice().id,expectedRevision:revision});
 assert.equal(h.balance().gold,before.gold+600);assert.equal(h.balance().rice,before.rice+600);assert.equal(h.balance().magatama,before.magatama+20);assert.equal(h.c.game.state.home,'sento_gosho');assert.equal(h.pending().length,0);assert.equal(h.c.fieldActionPending,false);
}));
test('writer, role, world-clock and save guards prevent an economic send',async()=>{
 for(const blocker of ['follower','role','clock','save','lease'])await withHarness(async h=>{
  if(blocker==='follower'){h.server.writer='another-device';await h.sync.refresh();}
  if(blocker==='role')h.c.syncAccess.rolePending=true;
  if(blocker==='clock')h.setClock(()=>h.c.SengokuWorldClock.accept({...h.c.SengokuWorldClock.snapshot().clock,id:'another-world'}));
  if(blocker==='save')h.c.saveEnabled=false;
  if(blocker==='lease')h.c.syncAccess.leaseExpiresAt=new Date(NOW-1).toISOString();
  const before=h.balance();await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}));assert.equal(h.actions.length,0,blocker);assert.equal(h.commits.size,0);assert.deepEqual(h.balance(),before);assert.equal(h.c.fieldActionPending,false);
 });
});
test('a lost committed response restores the old request key and does not credit twice',()=>withHarness(async h=>{
 let lost=false;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(!lost){lost=true;throw Error('response lost after commit');}return result;});const before=h.balance();
 await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}));assert.equal(h.pending().length,1);const preserved=h.pending()[0].record;assert.equal(preserved.requestId,body().requestId);
 const result=await h.api(ROUTE,{method:'POST',data:{...body(),requestId:'new-ui-request-id'}});assert.equal(result.effectiveRequestId,body().requestId);assert.equal(result.idempotent,true);assert.equal(h.actions[1].options.data.requestId,h.actions[0].options.data.requestId);assert.equal(h.actions[1].options.data.expectedRevision,h.server.revision);assert.equal(h.commits.size,1);assert.equal(h.balance().gold,before.gold+600);assert.equal(h.balance().magatama,before.magatama+20);assert.equal(h.pending().length,0);
}));
test('failed authoritative reconciliation holds the receipt until the same key is verified',()=>withHarness(async h=>{
 h.setTransport(async(route,options,service)=>{const result=await service(route,options);h.server.beforeRequest=call=>{if(call.route.startsWith('/sync'))throw Error('fixture network gap');};return result;});const before=h.balance();
 await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}),e=>e.code==='GOVERNANCE_RECONCILE_PENDING');assert.deepEqual(h.balance(),before);assert.equal(h.commits.size,1);assert.equal(h.pending().length,1);assert.equal(h.pending()[0].record.committed,true);
 h.server.beforeRequest=null;h.setTransport(null);assert((await h.sync.refresh()).ok);const result=await h.api(ROUTE,{method:'POST',data:body()});assert(result.idempotent);assert.equal(h.commits.size,1);assert.equal(h.balance().gold,before.gold+600);assert.equal(h.pending().length,0);
}));
test('foreign-account sync snapshots cannot overwrite the current campaign after a receipt',()=>withHarness(async h=>{
 const before=h.balance();h.setTransport(async(route,options,service)=>{const result=await service(route,options);h.server.hook=(call,snapshot)=>call.route.startsWith('/sync')?{...snapshot,user:{...snapshot.user,id:'foreign-player'}}:snapshot;return result;});
 await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}),e=>e.code==='GOVERNANCE_RECONCILE_PENDING');assert.deepEqual(h.balance(),before);assert.equal(h.pending().length,1);assert.equal(h.commits.size,1);
 h.server.hook=null;h.setTransport(null);await h.sync.refresh();await h.api(ROUTE,{method:'POST',data:body()});assert.equal(h.balance().gold,before.gold+600);assert.equal(h.commits.size,1);
}));
test('the actual social facade rejects response-time account, authentication and privilege epochs',async()=>{
 for(const key of ['epoch','accountEpoch','privilegeEpoch'])await withHarness(async h=>{h.setTransport(async(route,options,service)=>{const result=await service(route,options);h.epochs[key]++;return result;});await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}),e=>e.code==='STALE_IDENTITY');assert.equal(h.pending().length,1);assert.equal(h.c.fieldActionPending,false);});
});
test('app identity guards reject changed player, role or campaign before completion',async()=>{
 for(const invalidation of ['role','campaign','player'])await withHarness(async h=>{h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(invalidation==='role')h.c.roleEpoch++;else if(invalidation==='campaign')h.c.game.state.walking.campaignId='new-campaign';else{h.setIdentity('other-player');h.sync.stop({pending:true});}return result;});await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}),e=>e.code==='STALE_IDENTITY');assert.equal(h.pending().length,1);assert.equal(h.c.fieldActionPending,false);});
});
test('definitive stale day clears an uncommitted request while transient failures retain it',async()=>{
 for(const [status,code,retain] of [[409,'INSEI_REFRESH_REQUIRED',false],[409,'INSEI_QUOTE_CHANGED',false],[409,'INSEI_RULES_CHANGED',false],[409,'INSEI_RULES_QUOTE_CHANGED',false],[409,'INSEI_RULES_SELECTED',false],[409,'INSEI_DAY_CHANGED',false],[409,'INSEI_CHANGED',false],[429,'RATE_LIMITED',true],[503,'SERVICE_UNAVAILABLE',true]])await withHarness(async h=>{h.setTransport(async()=>{throw Object.assign(Error(code),{status,code});});const before=h.balance();await assert.rejects(h.api(ROUTE,{method:'POST',data:body()}));assert.equal(h.pending().length,retain?1:0);assert.equal(h.commits.size,0);assert.deepEqual(h.balance(),before);});
});
test('facade accepts only exact Insei mutation routes and rejects late reads on blocked identity',()=>withHarness(async h=>{
 for(const route of ['/insei/action?x=1','/insei/action#x','/insei/action/other','/insei'])await assert.rejects(h.api(route,{method:'POST',data:body()}));assert.equal(h.actions.length,0);
 h.setTransport(async()=>{h.setBlocked(true);return{ok:true,insei:{available:true}};});await assert.rejects(h.api('/insei'),e=>e.code==='STALE_IDENTITY');assert.equal(h.commits.size,0);
}));
test('v2 batch quantity and reviewed quote survive lost responses without a second payment',()=>withHarness(async h=>{
 const request={contractVersion:2,kind:'project',targetId:'academy',quantity:7,quoteToken:'f'.repeat(64),governanceRevision:3,requestId:'project-batch-seven',confirmed:true,successionId:'retirement-term-one'},before=h.balance();let lost=false;
 h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(!lost){lost=true;throw Error('lost bulk receipt');}return result;});
 await assert.rejects(h.api(ROUTE,{method:'POST',data:request}));assert.equal(h.pending()[0].record.payload.quantity,7);assert.equal(h.pending()[0].record.payload.quoteToken,request.quoteToken);
 const replay=await h.api(ROUTE,{method:'POST',data:{...request,requestId:'new-id-from-ui'}});assert.equal(replay.effectiveRequestId,request.requestId);assert(replay.idempotent);assert.equal(h.balance().gold,before.gold-700);assert.equal(h.commits.size,1);assert.equal(h.pending().length,0);
}));
test('independent policy on and off confirmations preserve the semantic enabled field',()=>withHarness(async h=>{
 const request={contractVersion:2,kind:'policy',targetId:'balanced',quantity:1,enabled:true,quoteToken:'e'.repeat(64),governanceRevision:1,requestId:'policy-enable',confirmed:true,successionId:'retirement-term-one'},before=h.balance();
 await h.api(ROUTE,{method:'POST',data:request});await h.api(ROUTE,{method:'POST',data:{...request,enabled:false,quoteToken:'d'.repeat(64),governanceRevision:2,requestId:'policy-disable'}});assert.equal(h.commits.size,2);assert.equal(h.balance().gold,before.gold-500);assert.deepEqual(h.actions.map(action=>action.options.data.enabled),[true,false]);
}));
test('AI world-rule adoption reconciles through the same save bridge even without a player revision increment',()=>withHarness(async h=>{
 const request={contractVersion:1,planId:'harvest_rebuild_regular',quoteToken:'c'.repeat(64),expectedRulesRevision:2,requestId:'world-rule-adopt',confirmed:true,successionId:'retirement-term-one'},before=h.balance(),revision=h.server.revision;
 const result=await h.api(RULE_ROUTE,{method:'POST',data:request});assert.equal(result.effectiveRequestId,request.requestId);assert.equal(h.server.revision,revision);assert.equal(h.actions[0].options.data.expectedRevision,revision);assert.deepEqual(h.balance(),before);assert.equal(h.pending().length,0);assert.deepEqual(h.events,['clock','save','flush','send','refresh']);
 for(const route of [RULE_ROUTE+'?x=1',RULE_ROUTE+'/other',RULE_ROUTE+'#x'])await assert.rejects(h.api(route,{method:'POST',data:request}));
}));
test('tax preview reads without saving and tax execution reconciles through the writer bridge',()=>withHarness(async h=>{
 await h.api(TAX_ROUTE+'?ratePercent=10&resource=all');assert.deepEqual(h.events,['send']);h.events.length=0;
 const request={contractVersion:1,ratePercent:10,resource:'all',quoteToken:'b'.repeat(64),requestId:'tax-first',confirmed:true,successionId:'retirement-term-one'},before=h.balance(),revision=h.server.revision;
 const result=await h.api(TAX_ROUTE,{method:'POST',data:request});assert.equal(result.effectiveRequestId,request.requestId);assert.equal(h.server.revision,revision+1);assert.equal(h.actions[1].options.data.expectedRevision,revision);assert.equal(h.actions[1].options.data.deviceId,h.sync.getDevice().id);assert.equal(h.balance().gold,before.gold+500);assert.equal(h.balance().magatama,before.magatama+20);assert.equal(h.pending().length,0);assert.deepEqual(h.events,['clock','save','flush','send','refresh']);
 for(const route of [TAX_ROUTE+'?ratePercent=100',TAX_ROUTE+'/other',TAX_ROUTE+'#x'])await assert.rejects(h.api(route,{method:'POST',data:request}));
}));
test('lost tax responses preserve the confirmed percent and retained request ID across reconciliation',()=>withHarness(async h=>{
 const request={contractVersion:1,ratePercent:25,resource:'gold',quoteToken:'a'.repeat(64),requestId:'tax-lost',confirmed:true,successionId:'retirement-term-one'},before=h.balance();let lost=false;
 h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(!lost){lost=true;throw Error('lost tax response');}return result;});
 await assert.rejects(h.api(TAX_ROUTE,{method:'POST',data:request}));assert.equal(h.pending().length,1);assert.equal(h.pending()[0].record.payload.ratePercent,25);assert.equal(h.pending()[0].record.payload.resource,'gold');
 const result=await h.api(TAX_ROUTE,{method:'POST',data:{...request,requestId:'recovered-ui-id'}});assert.equal(result.effectiveRequestId,request.requestId);assert(result.idempotent);assert.equal(h.commits.size,1);assert.equal(h.balance().gold,before.gold+500);assert.equal(h.pending().length,0);
}));
test('definitive tax rejections clear bridge pending records while transient failures retain them',async()=>{
 for(const [status,code,retain] of [[403,'INSEI_TAX_HOLDER_REQUIRED',false],[409,'INSEI_TAX_CHANGED',false],[409,'INSEI_TAX_QUOTE_CHANGED',false],[409,'INSEI_TAX_CAP',false],[409,'INSEI_TAX_EMPTY',false],[503,'SERVICE_UNAVAILABLE',true]])await withHarness(async h=>{
  h.setTransport(async()=>{throw Object.assign(Error(code),{status,code});});const request={contractVersion:1,ratePercent:10,resource:'all',quoteToken:'b'.repeat(64),requestId:'tax-rejected',confirmed:true,successionId:'retirement-term-one'};
  const before=h.balance();await assert.rejects(h.api(TAX_ROUTE,{method:'POST',data:request}));assert.equal(h.pending().length,retain?1:0,code);assert.equal(h.commits.size,0);assert.deepEqual(h.balance(),before);
 });
});
test('paid interpretation sends its own durable request to the authority ledger without touching save or writer',()=>withHarness(async h=>{
 const before=h.balance(),revision=h.server.revision,text='兵糧生産を50%増やす。\n研究費を無料にする。',request={contractVersion:1,text,requestId:'paid-summary-one',governanceRevision:0,successionId:'retirement-term-one',confirmed:true};
 const result=await h.api('/insei/rules/interpret',{method:'POST',data:request});assert.equal(result.interpretation.text,text);assert.equal(result.interpretationReceipt.authorityCost,Array.from(text).length);assert.deepEqual(h.events,['send']);assert.equal(h.server.revision,revision);assert.deepEqual(h.balance(),before);assert.equal(h.pending().length,0);assert.equal(h.commits.size,0);assert.deepEqual(h.actions[0].options.data,request);assert.equal(h.authority.points,1000-Array.from(text).length);
 const retry=await h.api('/insei/rules/interpret',{method:'POST',data:request});assert(retry.idempotent);assert.equal(h.authority.points,1000-Array.from(text).length);assert.equal(h.authority.receipts.size,1);assert.equal(h.pending().length,0);
 for(const route of ['/insei/rules/interpret?x=1','/insei/rules/interpret/other','/insei/rules/interpret#x'])await assert.rejects(h.api(route,{method:'POST',data:request}));
}));
test('free-text adoption preserves exact canonical prose and resumes the same committed receipt',()=>withHarness(async h=>{
 const request={contractVersion:2,text:'兵糧生産を50%増やす。\n研究費を無料にする。',interpretationRequestId:'paid-summary-one',quoteToken:'c'.repeat(64),expectedRulesRevision:0,requestId:'free-rule-lost',confirmed:true,successionId:'retirement-term-one'},before=h.balance();let lost=false;
 h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(!lost){lost=true;throw Error('lost free-rule response');}return result;});
 await assert.rejects(h.api(RULE_ROUTE,{method:'POST',data:request}));assert.equal(h.pending().length,1);assert.equal(h.pending()[0].record.payload.text,request.text);
 const result=await h.api(RULE_ROUTE,{method:'POST',data:{...request,requestId:'new-draft-id'}});assert.equal(result.effectiveRequestId,request.requestId);assert(result.idempotent);assert.equal(result.receipt.text,request.text);assert.equal(result.receipt.interpretationRequestId,request.interpretationRequestId);assert.equal(h.commits.size,1);assert.equal(h.pending().length,0);assert.deepEqual(h.balance(),before);
}));

const onmyojiBody=()=>({contractVersion:1,targetPlayerId:'target-lord',targetCastleId:'target-castle',amounts:{gold:123,rice:456,wood:78,stone:90},successionId:'retirement-term-one',requestId:'onmyoji-command-one',confirmed:true});
test('Onmyoji target reads do not mutate saves; commands flush and reconcile four exact resources',()=>withHarness(async h=>{
 await h.api(ONMYOJI_ROUTE+'?q='+encodeURIComponent('城'.repeat(80))+'&cursor='+encodeURIComponent('cursor-test'));assert.deepEqual(h.events,['send']);h.events.length=0;
 const before=h.balance(),revision=h.sync.getStatus().revision,request=onmyojiBody();
 const result=await h.api(ONMYOJI_ROUTE,{method:'POST',data:request});assert.deepEqual(h.events,['clock','save','flush','send','refresh']);assert.equal(result.effectiveRequestId,request.requestId);
 assert.equal(h.actions.at(-1).options.data.expectedRevision,revision);assert.equal(h.actions.at(-1).options.data.deviceId,h.sync.getDevice().id);
 for(const key of ['gold','rice','wood','stone'])assert.equal(h.balance()[key],before[key]+request.amounts[key]);assert.equal(h.balance().magatama,before.magatama);assert.equal(h.pending().length,0);assert.equal(h.c.game.state.home,'sento_gosho');
 for(const route of [ONMYOJI_ROUTE+'?x=1',ONMYOJI_ROUTE+'/other',ONMYOJI_ROUTE+'#x'])await assert.rejects(h.api(route,{method:'POST',data:request}));assert.equal(h.commits.size,1);
}));
test('Onmyoji lost response reuses the durable semantic request even when amount keys are reordered',()=>withHarness(async h=>{
 const request=onmyojiBody(),before=h.balance();let lost=false;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(!lost){lost=true;throw Error('lost transfer response');}return result;});
 await assert.rejects(h.api(ONMYOJI_ROUTE,{method:'POST',data:request}));assert.equal(h.pending().length,1);
 const result=await h.api(ONMYOJI_ROUTE,{method:'POST',data:{...request,requestId:'new-ui-attempt',amounts:{stone:90,wood:78,rice:456,gold:123}}});
 assert.equal(result.effectiveRequestId,request.requestId);assert(result.idempotent);assert.equal(h.commits.size,1);assert.equal(h.balance().gold,before.gold+123);assert.equal(h.pending().length,0);
}));
test('Onmyoji receipt target and quantities must match before a pending command is cleared',async()=>{
 for(const corruption of ['target','amount','id','kind'])await withHarness(async h=>{
  const request=onmyojiBody();h.setTransport(async(route,options,service)=>{const result=copy(await service(route,options));if(corruption==='target')result.receipt.target.castleId='different-castle';else if(corruption==='amount')result.receipt.amounts.gold++;else result.receipt[corruption]='different';return result;});
  await assert.rejects(h.api(ONMYOJI_ROUTE,{method:'POST',data:request}),e=>e.code==='INSEI_ONMYOJI_RECEIPT_INVALID');assert.equal(h.pending().length,1);assert.equal(h.commits.size,1);
  h.setTransport(null);const result=await h.api(ONMYOJI_ROUTE,{method:'POST',data:request});assert(result.idempotent);assert.equal(h.commits.size,1);assert.equal(h.pending().length,0);
 });
});
test('Onmyoji definitive rejection clears confirmation while transport failures preserve it',async()=>{
 for(const [status,code,retain] of [[403,'INSEI_ONMYOJI_HOLDER_REQUIRED',false],[409,'INSEI_ONMYOJI_CHANGED',false],[409,'INSEI_ONMYOJI_TARGET_CHANGED',false],[409,'INSEI_ONMYOJI_SHORTAGE',false],[409,'INSEI_ONMYOJI_CAP',false],[409,'COURT_ESTATE_REFRESH_REQUIRED',true],[409,'STAFF_ROLE_CHANGED',true],[409,'ACCOUNT_ACCESS_CHANGED',true],[429,'RATE_LIMITED',true],[503,'SERVICE_UNAVAILABLE',true]])await withHarness(async h=>{
  const before=h.balance();h.setTransport(async()=>{throw Object.assign(Error(code),{status,code});});await assert.rejects(h.api(ONMYOJI_ROUTE,{method:'POST',data:onmyojiBody()}));assert.equal(h.pending().length,retain?1:0,code);assert.deepEqual(h.balance(),before);assert.equal(h.commits.size,0);
 });
});
test('Onmyoji requires durable bridge storage and keeps committed commands until resource sync completes',()=>withHarness(async h=>{
 const set=h.storage.setItem.bind(h.storage);h.storage.setItem=(key,value)=>{if(!key.startsWith('sengoku-expansion-pending-v1:'))set(key,value);};await assert.rejects(h.api(ONMYOJI_ROUTE,{method:'POST',data:onmyojiBody()}),/受付番号/);assert.equal(h.actions.length,0);h.storage.setItem=set;
 h.setTransport(async(route,options,service)=>{const result=await service(route,options);h.server.beforeRequest=call=>{if(call.route.startsWith('/sync'))throw Error('resource sync interrupted');};return result;});
 await assert.rejects(h.api(ONMYOJI_ROUTE,{method:'POST',data:onmyojiBody()}),e=>e.code==='GOVERNANCE_RECONCILE_PENDING');assert(h.pending()[0].record.committed);assert.equal(h.commits.size,1);
 h.server.beforeRequest=null;h.setTransport(null);await h.sync.refresh();assert((await h.api(ONMYOJI_ROUTE,{method:'POST',data:onmyojiBody()})).idempotent);assert.equal(h.commits.size,1);assert.equal(h.pending().length,0);
}));


const evilBody=(action='halve')=>({action,...(action==='pay'?{taxId:'ct_fixture'}:{targetPlayerId:'target-lord',successionId:'retirement-term-one'}),requestId:'evil-'+action,confirmed:true});
test('hoou reads are read-only and commands reconcile confirmed effects and payment through the real bridge',()=>withHarness(async h=>{
 await h.api(EVIL_ROUTE+'?q='+encodeURIComponent('領主'.repeat(40)));assert.deepEqual(h.events,['send']);assert.equal(h.pending().length,0);
 const before=h.balance();
 for(const action of ['curse','halve','tax','pay']){h.events.length=0;const request=evilBody(action),revision=h.server.revision,result=await h.api(EVIL_ROUTE,{method:'POST',data:request});assert.equal(result.effectiveRequestId,request.requestId);assert.equal(h.actions.at(-1).options.data.expectedRevision,revision);assert.deepEqual(h.events,['clock','save','flush','send','refresh']);assert.equal(h.pending().length,0);}
 assert.equal(h.evil.troops,51);assert.equal(h.evil.payments,1);for(const key of ['gold','rice','wood','stone'])assert.equal(h.balance()[key],before[key]-100);
 for(const route of [EVIL_ROUTE+'?x=1',EVIL_ROUTE+'/other',EVIL_ROUTE+'#x'])await assert.rejects(h.api(route,{method:'POST',data:evilBody()}));assert.equal(h.commits.size,4);
}));
test('a committed hoou result pending response preserves the same ID and cannot halve troops or pay twice',async()=>{
 for(const action of ['halve','pay'])await withHarness(async h=>{
  const request=evilBody(action);let lost=false;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(!lost){lost=true;throw Object.assign(Error('committed result pending'),{status:503,code:'CLOISTERED_RESULT_PENDING'});}return result;});
  await assert.rejects(h.api(EVIL_ROUTE,{method:'POST',data:request}),e=>e.code==='CLOISTERED_RESULT_PENDING');assert.equal(h.pending().length,1);
  const result=await h.api(EVIL_ROUTE,{method:'POST',data:{...request,requestId:'new-UI-id'}});assert.equal(result.effectiveRequestId,request.requestId);assert(result.idempotent);assert.equal(h.commits.size,1);assert.equal(h.pending().length,0);assert.equal(h.evil.troops,action==='halve'?51:101);assert.equal(h.evil.payments,action==='pay'?1:0);
 });
});
test('hoou receipt identity, action, victim, troop counts and snapshot ownership must match before reconciliation',async()=>{
 for(const corruption of ['id','action','target','troops','owner','campaign','overpay'])await withHarness(async h=>{
  const request=evilBody(corruption==='overpay'?'pay':'halve');h.setTransport(async(route,options,service)=>{const result=copy(await service(route,options));if(corruption==='target')result.receipt.target.id='different-lord';else if(corruption==='troops')result.receipt.troopsAfter++;else if(corruption==='owner')result.user.id='different-owner';else if(corruption==='campaign')result.save.state.walking.campaignId='different-campaign';else if(corruption==='overpay')result.receipt.paidAmounts.gold++;else result.receipt[corruption]='different';return result;});
  await assert.rejects(h.api(EVIL_ROUTE,{method:'POST',data:request}),e=>e.code==='INSEI_EVIL_RECEIPT_INVALID');assert.equal(h.pending().length,1,corruption);assert.equal(h.commits.size,1);
  h.setTransport(null);assert((await h.api(EVIL_ROUTE,{method:'POST',data:request})).idempotent);assert.equal(h.pending().length,0);assert.equal(h.commits.size,1);
 });
});
test('hoou definitive refusal clears review while transport failures and committed sync failures remain recoverable',async()=>{
 for(const [status,code,retain] of [[403,'CLOISTERED_REQUIRED',false],[409,'CLOISTERED_CHANGED',false],[409,'CLOISTERED_TAX_PENDING',false],[409,'INSUFFICIENT_ASSETS',false],[429,'RATE_LIMITED',true],[503,'CLOISTERED_RESULT_PENDING',true]])await withHarness(async h=>{h.setTransport(async()=>{throw Object.assign(Error(code),{status,code});});await assert.rejects(h.api(EVIL_ROUTE,{method:'POST',data:evilBody()}));assert.equal(h.pending().length,retain?1:0,code);assert.equal(h.commits.size,0);});
 await withHarness(async h=>{h.setTransport(async(route,options,service)=>{const result=await service(route,options);h.server.beforeRequest=call=>{if(call.route.startsWith('/sync'))throw Error('resource sync interrupted');};return result;});await assert.rejects(h.api(EVIL_ROUTE,{method:'POST',data:evilBody('pay')}),e=>e.code==='GOVERNANCE_RECONCILE_PENDING'&&e.retryable);assert(h.pending()[0].record.committed);h.server.beforeRequest=null;h.setTransport(null);await h.sync.refresh();assert((await h.api(EVIL_ROUTE,{method:'POST',data:evilBody('pay')})).idempotent);assert.equal(h.evil.payments,1);assert.equal(h.pending().length,0);});
});
test('hoou commands require durable storage before any destructive send',()=>withHarness(async h=>{
 const set=h.storage.setItem.bind(h.storage);h.storage.setItem=(key,value)=>{if(!key.startsWith('sengoku-expansion-pending-v1:'))set(key,value);};await assert.rejects(h.api(EVIL_ROUTE,{method:'POST',data:evilBody()}),/受付番号/);assert.equal(h.actions.length,0);assert.equal(h.evil.troops,101);
}));

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' Insei real app/social/cloud/engine bridge groups passed. No external requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
