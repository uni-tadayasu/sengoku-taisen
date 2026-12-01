'use strict';
// Exercise the shipped ninja controller, app mutation bridge, social identity
// facade, cloud coordinator and game engine together. No live service is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {harness:cloudHarness}=require('./test-court-protection-sync.cjs');
const {SengokuEngine:E}=require('../engine.js');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8'),social=fs.readFileSync(require.resolve('../social.js'),'utf8'),ui=fs.readFileSync(require.resolve('../muromachi.js'),'utf8');
const facade=social.slice(social.indexOf('async function muromachiRequest('),social.indexOf('function getPromotionContext('));
const copy=value=>JSON.parse(JSON.stringify(value)),NOW=2000000000000,OWNER='court-player-a',TARGET='ninja-target',ROUTE='/muromachi/action';
const AMOUNTS={gold:120,rice:230,wood:340,stone:450};
const body=(requestId='ninja-request-one')=>({action:'ninja',requestId,termId:'secondary-term',targetPlayerId:TARGET,amounts:copy(AMOUNTS),confirmed:true});
function method(name){let start=app.indexOf('  function '+name+'(');if(start<0)start=app.indexOf('  async function '+name+'(');assert(start>=0,name);const line=app.indexOf('\n',start);if(app.slice(start,line).endsWith('}'))return app.slice(start,line);const end=app.indexOf('\n  }',start);assert(end>start,name);return app.slice(start,end+4);}
const view=()=>({ok:true,muromachi:{version:1,available:true,termId:'secondary-term',revision:1,holder:{id:OWNER,name:'上皇'},serverNow:NOW,base:{id:'muromachi_dono',name:'室町殿'},rank:'正一位',title:'上皇',ritual:{active:false,multiplier:1.5,startedAt:null,expiresAt:null,nextAvailableAt:null},suppression:{active:false,multiplier:.5,startedAt:null,expiresAt:null,nextAvailableAt:null},targets:[{id:TARGET,name:'対象の領主',warrior:true}],subjects:[],facilities:Array.from({length:8},(_,i)=>({id:'facility-'+i,name:'施設'+i,level:1})),history:[]}});
async function harness(){
 const h=cloudHarness({writer:true}),c=h.c,keys=new Set(),events=[],actions=[],receipts=new Map(),epochs={epoch:1,accountEpoch:1,privilegeEpoch:1};
 let transport=null,syncHook=null,blocked=false,appointed=true,nextId=0;
 const game=new E({officers:c.roster,isSecondaryOperator:true,clan:'織田家',seed:31});
 h.server.save=JSON.parse(game.exportSave());h.server.save.state.worldClock={id:'court-protection-clock',elapsedMs:0};h.server.save.state.resources={gold:20000,rice:30000,wood:40000,stone:50000};
 const decorate=result=>result?.user?{...result,user:{...result.user,isSecondaryOperator:appointed},entitlements:{...result.entitlements,muromachiDono:appointed}}:result;
 const snapshot=()=>decorate(h.snapshot(c.SengokuSocial.getUser().id,h.sync.getDevice().id));
 h.server.hook=(call,result)=>syncHook?syncHook(call,decorate(result)):decorate(result);
 const getUser=c.SengokuSocial.getUser;c.SengokuSocial.getUser=()=>{const user=getUser();return user?{...user,isSecondaryOperator:appointed}:null;};
 const roleAccess=h.bridge.getRoleAccess;h.bridge.getRoleAccess=()=>({...roleAccess(),isSecondaryOperator:c.game.isSecondaryOperator});
 const set=h.storage.setItem.bind(h.storage),remove=h.storage.removeItem.bind(h.storage);
 h.storage.setItem=(key,value)=>{keys.add(key);set(key,value);};h.storage.removeItem=key=>{keys.delete(key);remove(key);};h.storage.key=index=>[...keys][index]??null;Object.defineProperty(h.storage,'length',{get:()=>keys.size});
 c.Date=class extends Date{static now(){return NOW;}};c.processWorldClock=()=>{};c.lastLocalSaveRaw=null;c.lastLocalSaveGame=null;c.localCampaignRefreshPending=false;
 c.dispatchEvent=event=>{if(event.type==='sengoku:game-saved'){events.push('save');h.sync.notifySave();}};
 c.SengokuWorldClock.ensureFresh=async()=>{events.push('clock');return c.SengokuWorldClock.snapshot();};
 const context=()=>({...epochs,playerId:c.SengokuSocial.getUser()?.id||'',user:blocked?null:c.SengokuSocial.getUser(),pending:blocked,banned:false});
 function seed(request){
  for(const key of Object.keys(AMOUNTS))h.server.save.state.resources[key]+=request.amounts[key];h.server.revision++;
  const receipt={id:request.requestId,requestId:request.requestId,action:'ninja',termId:request.termId,at:NOW,target:{id:TARGET,name:'対象の領主'},amounts:copy(request.amounts)};
  receipts.set(request.requestId,{receipt,signature:JSON.stringify([request.termId,request.targetPlayerId,Object.keys(AMOUNTS).map(key=>request.amounts[key])])});return receipt;
 }
 const room=()=>{const result=view();if(!appointed)Object.assign(result.muromachi,{available:false,termId:null,holder:null,targets:[],subjects:[],facilities:[]});return result;};
 async function service(route,options={}){
  if(options.method!=='POST')return room();
  assert.equal(route,ROUTE);assert.equal(c.fieldActionPending,true,'The app owns the operation lock while sending');assert.equal(c.canMutate(),false,'Local gameplay cannot race a transfer');
  const request=options.data,prior=receipts.get(request.requestId),signature=JSON.stringify([request.termId,request.targetPlayerId,Object.keys(AMOUNTS).map(key=>request.amounts[key])]);
  if(prior){assert.equal(signature,prior.signature);return{...snapshot(),...room(),receipt:copy(prior.receipt),idempotent:true};}
  if(!appointed)throw Object.assign(Error('現在の上皇だけが命令できます。'),{status:403,code:'MUROMACHI_REQUIRED'});
  if(request.expectedRevision===undefined)throw Object.assign(Error('未受理の命令を確認し直してください。'),{status:409,code:'MUROMACHI_NINJA_REVIEW_REQUIRED'});
  if(request.expectedRevision!==h.server.revision)throw Object.assign(Error('保存が変わりました。内容を確認し直してください。'),{status:409,code:'REVISION_CONFLICT'});
  assert.equal(request.deviceId,h.sync.getDevice().id);assert.equal(request.confirmed,true);
  const receipt=seed(request);return{...snapshot(),...room(),receipt:copy(receipt),idempotent:false};
 }
 const scope={URLSearchParams,getExpansionContext:context,staleIdentity:()=>Object.assign(Error('stale connection'),{code:'STALE_IDENTITY'}),api:async(route,options)=>{actions.push({route,options:copy(options)});if(options.method==='POST')events.push('send');return transport?transport(route,options,service):service(route,options);}};
 vm.createContext(scope);vm.runInContext(facade+'\nthis.request=muromachiRequest;',scope);c.SengokuSocial.muromachiRequest=scope.request;c.SengokuSocial.getExpansionContext=context;
 vm.runInContext(['changedLocalCampaign','requireWritable','save','requestField','requestExpansion'].map(method).join('\n'),c);h.bridge.requestExpansion=c.requestExpansion;
 vm.runInContext(ui,c);
 assert((await h.start()).ok);assert(h.sync.getStatus().writable);assert.equal(c.game.isSecondaryOperator,true);assert.equal(c.game.state.home,'muromachi_dono');
 const flush=h.sync.flush.bind(h.sync),refresh=h.sync.refresh.bind(h.sync),accept=h.sync.acceptSnapshot.bind(h.sync);
 h.sync.flush=async(...args)=>{events.push('flush');return flush(...args);};h.sync.refresh=async(...args)=>{events.push('refresh');return refresh(...args);};h.sync.acceptSnapshot=async(...args)=>{events.push('accept');return accept(...args);};
 const makeController=()=>c.SengokuMuromachi.createController({storage:h.storage,uuid:()=>`ninja-ui-${++nextId}`,now:()=>NOW});
 const controller=makeController();await controller.refresh();events.length=actions.length=0;
 const prepare=()=>{controller.setNinjaTarget(TARGET);for(const[key,value]of Object.entries(AMOUNTS))controller.setAmount(key,String(value));assert(controller.prepare('ninja'));};
 return{...h,c,controller,makeController,api:c.requestExpansion,events,actions,receipts,epochs,context,seed,prepare,snapshot,balance:()=>copy(c.game.state.resources),pending:()=>[...keys].filter(key=>key.startsWith('sengoku-muromachi-ninja-pending-v1:')).map(key=>({key,record:JSON.parse(h.storage.getItem(key))})),setTransport:fn=>transport=fn,setSyncHook:fn=>syncHook=fn,setBlocked:value=>blocked=value,setAppointed:value=>{appointed=value;epochs.privilegeEpoch++;},close(){controller.dispose();h.sync.stop();}};
}
const tests=[],test=(name,run)=>tests.push([name,run]);
async function runWith(fn){const h=await harness();try{await fn(h);}finally{h.close();}}
test('the actual ninja UI uses the locked onmyoji bridge and adopts all four assets once',()=>runWith(async h=>{
 const before=h.balance(),revision=h.sync.getStatus().revision;h.prepare();assert(await h.controller.confirm());
 for(const key of Object.keys(AMOUNTS))assert.equal(h.balance()[key],before[key]+AMOUNTS[key]);
 assert.equal(h.actions.filter(row=>row.options.method==='POST').length,1);assert.equal(h.actions[0].options.data.expectedRevision,revision);assert.equal(h.events.filter(event=>event==='flush').length,1);
 assert.deepEqual(h.events,['clock','save','flush','send','accept','accept']);assert.equal(h.c.game.state.home,'muromachi_dono');assert.equal(h.c.fieldActionPending,false);assert.equal(h.pending().length,0);assert.equal(h.controller.snapshot().pending,null);
}));
test('lost committed responses recover without a new revision, flush or rollback of later local play',()=>runWith(async h=>{
 let lost=true;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(options.method==='POST'&&lost){lost=false;throw Error('lost committed response');}return result;});
 h.prepare();assert.equal(await h.controller.confirm(),false);assert.equal(h.receipts.size,1);const first=copy(h.actions.find(row=>row.options.method==='POST').options.data);assert.equal(h.pending()[0].record.ninjaRevision,first.expectedRevision);
 h.c.game.state.resources.gold-=17;h.c.game.state.army=['later-selection'];h.sync.notifySave();const later=copy(h.c.game.state);h.events.length=0;
 assert(await h.controller.retry());assert.equal(h.events.includes('flush'),false);assert.deepEqual(copy(h.c.game.state),later);assert.equal(h.receipts.size,1);assert.deepEqual(h.actions.filter(row=>row.options.method==='POST').map(row=>row.options.data.expectedRevision),[first.expectedRevision,undefined]);assert.equal(h.pending().length,0);
}));
test('an uncommitted retry keeps the original revision after another saved operation',()=>runWith(async h=>{
 let lost=true;h.setTransport(async(route,options,service)=>{if(options.method==='POST'&&lost){lost=false;throw Error('network failed before receipt');}return service(route,options);});h.prepare();assert.equal(await h.controller.confirm(),false);
 const first=h.actions.find(row=>row.options.method==='POST').options.data;h.c.game.state.resources.gold-=29;h.sync.notifySave();assert((await h.sync.flush()).ok);const before=h.balance();assert(h.server.revision>first.expectedRevision);h.events.length=0;
 assert.equal(await h.controller.retry(),false);assert.equal(h.events.includes('flush'),false);assert.equal(h.actions.at(-1).options.data.expectedRevision,first.expectedRevision);assert.equal(h.receipts.size,0);assert.deepEqual(h.balance(),before);assert.equal(h.pending().length,0);assert.equal(h.controller.snapshot().pending,null);
}));
test('unacknowledged local progress turns an uncertain retry into receipt lookup only',()=>runWith(async h=>{
 let lost=true;h.setTransport(async(route,options,service)=>{if(options.method==='POST'&&lost){lost=false;throw Error('network failed before receipt');}return service(route,options);});h.prepare();assert.equal(await h.controller.confirm(),false);
 h.c.game.state.resources.gold-=31;h.sync.notifySave();const before=h.balance();assert.equal(h.sync.isSaveConfirmed(),false);h.events.length=0;
 assert.equal(await h.controller.retry(),false);assert.equal(h.events.includes('flush'),false);assert.equal(h.actions.at(-1).options.data.expectedRevision,undefined);assert.equal(h.receipts.size,0);assert.deepEqual(h.balance(),before);assert.equal(h.pending().length,0);assert.equal(h.controller.snapshot().pending,null);
}));
test('old client pending records recover an existing receipt without manufacturing a new revision',()=>runWith(async h=>{
 const request=body('legacy-committed'),before=h.balance();h.seed(request);h.storage.setItem('sengoku-muromachi-pending-v1:'+OWNER,JSON.stringify({ownerId:OWNER,target:{id:TARGET,name:'対象'},body:request}));const restored=h.makeController();h.events.length=0;
 assert(await restored.retry());assert.equal(h.events.includes('flush'),false);assert.equal(h.actions.at(-1).options.data.expectedRevision,undefined);assert.equal(h.receipts.size,1);for(const key of Object.keys(AMOUNTS))assert.equal(h.balance()[key],before[key]+AMOUNTS[key]);assert.equal(restored.snapshot().pending,null);restored.dispose();
}));
test('an uncommitted old client pending record requests review and never transfers assets',()=>runWith(async h=>{
 const request=body('legacy-uncommitted'),before=h.balance();h.storage.setItem('sengoku-muromachi-pending-v1:'+OWNER,JSON.stringify({ownerId:OWNER,body:request}));const restored=h.makeController();h.events.length=0;
 assert.equal(await restored.retry(),false);assert.equal(h.events.includes('flush'),false);assert.equal(h.actions.at(-1).options.data.expectedRevision,undefined);assert.equal(h.receipts.size,0);assert.deepEqual(h.balance(),before);assert.equal(restored.snapshot().pending,null);assert.match(restored.snapshot().error,/確認し直/);restored.dispose();
}));
test('failure before the first send leaves an old receipt lookup rather than an automatic new command',()=>runWith(async h=>{
 h.server.writer='another-device';await h.sync.refresh();h.prepare();h.events.length=0;assert.equal(await h.controller.confirm(),false);assert.equal(h.actions.length,0);assert(h.controller.snapshot().pending);
 assert.equal(await h.controller.retry(),false);assert.equal(h.actions.length,1);assert.equal(h.actions[0].options.data.expectedRevision,undefined);assert.equal(h.receipts.size,0);assert.equal(h.controller.snapshot().pending,null);assert.equal(h.events.includes('flush'),false);
}));
test('a postcommit reconciliation error preserves both pending records even with a definitive-looking code',()=>runWith(async h=>{
 const accept=h.sync.acceptSnapshot;let failed=true;h.sync.acceptSnapshot=async(...args)=>{if(failed)throw Object.assign(Error('postcommit snapshot unavailable'),{status:409,code:'MUROMACHI_CHANGED'});return accept(...args);};
 h.prepare();assert.equal(await h.controller.confirm(),false);assert.equal(h.receipts.size,1);assert.equal(h.pending()[0].record.committed,true);assert(h.controller.snapshot().pending);failed=false;h.events.length=0;
 assert(await h.controller.retry());assert.equal(h.events.includes('flush'),false);assert.equal(h.receipts.size,1);assert.equal(h.pending().length,0);assert.equal(h.controller.snapshot().pending,null);
}));
test('malformed accepted receipts never clear the command and recover with the same request',()=>runWith(async h=>{
 let malformed=true;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(options.method==='POST'&&malformed)result.receipt.amounts.gold++;return result;});h.prepare();assert.equal(await h.controller.confirm(),false);assert(h.controller.snapshot().pending);assert.equal(h.pending().length,1);assert.equal(h.receipts.size,1);
 malformed=false;assert(await h.controller.retry());assert.equal(h.receipts.size,1);assert.equal(h.pending().length,0);
}));
test('retryable rejections retain pending while definite precommit failures permit fresh review',async()=>{
 for(const retryable of [false,true])await runWith(async h=>{h.setTransport(async()=>{throw Object.assign(Error('shortage'),{status:409,code:'MUROMACHI_RESOURCE_SHORTAGE',retryable});});h.prepare();assert.equal(await h.controller.confirm(),false);assert.equal(h.pending().length,retryable?1:0);assert.equal(!!h.controller.snapshot().pending,retryable);assert.equal(h.receipts.size,0);});
});
test('different request IDs distinguish a new equal-amount command from an unresolved old command',()=>runWith(async h=>{
 const old=body('old-equal-command'),next=body('new-equal-command');let lost=true;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(lost){lost=false;throw Error('lost response');}return result;});await assert.rejects(h.api(ROUTE,{method:'POST',data:old}));assert.equal(h.pending().length,1);
 assert.equal((await h.api(ROUTE,{method:'POST',data:next})).effectiveRequestId,next.requestId);assert.equal(h.receipts.size,2);assert.equal(h.pending().length,1);h.events.length=0;
 assert.equal((await h.api(ROUTE,{method:'POST',data:old,muromachiRecovery:true})).effectiveRequestId,old.requestId);assert.equal(h.receipts.size,2);assert.equal(h.pending().length,0);assert.equal(h.events.includes('flush'),false);
}));
test('account, privilege and campaign changes prevent late ninja snapshots from crossing identity',async()=>{
 for(const change of ['account','privilege','campaign'])await runWith(async h=>{const before=h.balance();h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(change==='account'){h.setIdentity('different-player');h.sync.stop({pending:true});}else if(change==='privilege')h.epochs.privilegeEpoch++;else h.c.game.state.walking.campaignId='another-campaign';return result;});h.prepare();assert.equal(await h.controller.confirm(),false);assert.equal(h.receipts.size,1);assert.equal(h.pending().length,1);assert.equal(h.c.fieldActionPending,false);if(change==='account')assert.deepEqual(h.balance(),before);});
});
test('a dismissed sovereign can reach and resolve their own saved receipt without new authority',()=>runWith(async h=>{
 let lost=true;h.setTransport(async(route,options,service)=>{const result=await service(route,options);if(options.method==='POST'&&lost){lost=false;throw Error('response lost');}return result;});h.prepare();assert.equal(await h.controller.confirm(),false);assert.equal(h.receipts.size,1);
 h.setAppointed(false);await h.sync.refresh();assert.equal(h.c.game.isSecondaryOperator,false);assert.equal(h.controller.snapshot().authorized,false);assert(h.controller.snapshot().pending);assert.equal(h.controller.prepare('ninja'),false);assert.equal(await h.controller.confirm(),false);
 h.c.formalCourtMember=()=>false;vm.runInContext(method('townCourtShortcut'),h.c);assert.match(h.c.townCourtShortcut(),/忍者の結果を確認/);await h.controller.refresh();const markup=h.c.SengokuMuromachi.markup(h.controller.snapshot());assert.match(markup,/同じ操作の結果を確認/);assert.doesNotMatch(markup,/muromachi-ninja-target|data-muromachi="ninja"/);
 h.events.length=0;assert(await h.controller.retry());const request=h.actions.at(-1).options.data;assert.equal(request.expectedRevision,undefined);assert.equal(request.deviceId,undefined);assert.equal(h.events.includes('flush'),false);assert.equal(h.receipts.size,1);assert.equal(h.controller.snapshot().pending,null);assert.equal(h.pending().length,0);
}));
test('dismissed players cannot issue new ninja commands or recover another player identity',()=>runWith(async h=>{
 const request=body('unaccepted-before-dismissal');h.storage.setItem('sengoku-muromachi-pending-v1:'+OWNER,JSON.stringify({ownerId:OWNER,body:request}));h.setAppointed(false);await h.sync.refresh();const restored=h.makeController(),before=h.balance();
 const count=h.actions.length;for(const data of [{...request,expectedRevision:h.server.revision},{action:'ritual',requestId:'forged-ritual',termId:'secondary-term',confirmed:true}])await assert.rejects(h.c.SengokuSocial.muromachiRequest(ROUTE,{method:'POST',data}),error=>error.code==='MUROMACHI_ROLE_REQUIRED');assert.equal(h.actions.length,count);
 assert.equal(await restored.retry(),false);assert.equal(h.receipts.size,0);assert.deepEqual(h.balance(),before);assert.equal(restored.snapshot().pending,null);
 h.setIdentity('different-player');assert.equal(restored.snapshot().pending,null);assert.equal(await restored.retry(),false);restored.dispose();
}));
test('durable bridge storage failure prevents sending any transfer',()=>runWith(async h=>{
 const set=h.storage.setItem;h.storage.setItem=(key,value)=>{if(!key.startsWith('sengoku-muromachi-ninja-pending-v1:'))set(key,value);};h.prepare();assert.equal(await h.controller.confirm(),false);assert.equal(h.actions.filter(row=>row.options.method==='POST').length,0);assert.equal(h.receipts.size,0);assert.equal(h.c.fieldActionPending,false);
}));
(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' Muromachi ninja app/social/cloud/controller groups passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
