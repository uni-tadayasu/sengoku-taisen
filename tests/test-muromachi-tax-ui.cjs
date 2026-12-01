/* Upper-emperor levy UI contracts. Every account, save, request and receipt is
 * an in-memory fixture. This test cannot contact the game or charge a player. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), crypto = require('node:crypto');
const stableDOM = require('../stable-dom.js'), {setup:domSetup} = require('./helpers/dom-model.cjs');
const source = fs.readFileSync(require.resolve('../muromachi-tax.js'), 'utf8');
const OWNER='upper-emperor', OTHER='other-lord', TERM='secondary-term-one', CAP=100000000, NOW=1800000000000;
const KEYS=['gold','rice','wood','stone','magatama'], copy=value=>JSON.parse(JSON.stringify(value));
const values=(n=0)=>Object.fromEntries(KEYS.map(key=>[key,n]));
const token=(rate,resource)=>crypto.createHash('sha256').update([OWNER,TERM,rate,resource].join(':')).digest('hex');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const settle=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const storageFixture=()=>{const entries=new Map();return{entries,getItem:key=>entries.get(key)||null,setItem:(key,value)=>entries.set(key,String(value)),removeItem:key=>entries.delete(key)};};
const contextFixture=()=>({playerId:OWNER,user:{id:OWNER,name:'試験上皇',isSecondaryOperator:true},epoch:1,accountEpoch:1,privilegeEpoch:1,connected:true,pending:false,banned:false,writable:true,gameWritable:true});
function fixture({storage=storageFixture(),server=null,context=contextFixture()}={}) {
  const {doc}=domSetup(), entry=doc.createElement('button'); entry.id='tax-fixture-launcher';doc.body.appendChild(entry);entry.focus();
  let contextValue=copy(context), campaign='campaign-one', serial=0, handler=null, flushHandler=null, acceptHandler=null, refreshHandler=null, takeOverHandler=null, prepareAccessHandler=null;
  server ||= {resources:values(10000),targets:[values(10000),values(1000),values()],receipts:new Map(),commits:0,revision:17,available:true};
  const calls=[],events=[],adopted=[],sounds=[],status={linked:true,ready:true,writable:true,reason:'writer',revision:server.revision};
  function taxView(ratePercent=10,resource='all') {
    const totals=values(),selected=resource==='all'?KEYS:[resource];let chargedCount=0;
    for(const target of server.targets){let charged=false;for(const key of selected){const amount=Math.floor(target[key]*ratePercent/100);totals[key]+=amount;charged ||= amount>0;}if(charged)chargedCount++;}
    const resources=copy(server.resources),capacity=Object.fromEntries(KEYS.map(key=>[key,CAP-resources[key]]));
    const reason=!server.available?'現在の上皇本人だけが利用できます。':!chargedCount?'現在の税率で徴収できる資産がありません。':KEYS.some(key=>totals[key]>capacity[key])?'徴税額が資産上限（各1億）を超えます。':null;
    return{version:1,available:server.available,canCollect:!reason,reason,holder:{id:OWNER,name:'試験上皇',title:'上皇',kind:'retired-emperor',successionId:TERM},serverNow:NOW,ratePercent,resource,targetCount:server.available?server.targets.length:0,chargedCount:server.available?chargedCount:0,totals:server.available?totals:values(),resources:server.available?resources:values(),capacity:server.available?capacity:values(),quoteToken:server.available?token(ratePercent,resource):null,history:server.available?[...server.receipts.values()].map(row=>copy(row.receipt)).reverse().slice(0,30):[]};
  }
  function response(receipt,idempotent){return{ok:true,user:copy(contextValue.user),save:{state:{walking:{campaignId:campaign},resources:Object.fromEntries(KEYS.slice(0,4).map(key=>[key,server.resources[key]])),magatama:server.resources.magatama}},revision:server.revision,tax:taxView(receipt.ratePercent,receipt.resource),receipt:copy(receipt),idempotent};}
  async function service(route,options) {
    if(options.method==='GET'){const url=new URL(route,'https://fixture.invalid');assert.equal(url.pathname,'/insei/tax');return{ok:true,tax:taxView(Number(url.searchParams.get('ratePercent')),url.searchParams.get('resource'))};}
    assert.equal(route,'/insei/tax');assert.equal(options.method,'POST');const body=options.data;
    assert.deepEqual(Object.keys(body).sort(),['contractVersion','ratePercent','resource','quoteToken','successionId','requestId','deviceId','expectedRevision','confirmed'].sort());
    assert.equal(body.contractVersion,1);assert.equal(body.confirmed,true);assert.equal(body.deviceId,'device-one');
    const prior=server.receipts.get(body.requestId);
    if(prior){for(const key of ['ratePercent','resource','quoteToken','successionId'])assert.equal(body[key],prior.body[key]);return response(prior.receipt,true);}
    if(body.expectedRevision!==server.revision)throw Object.assign(Error('保存番号が変わりました。'),{status:409,code:'REVISION_CONFLICT'});
    const quote=taxView(body.ratePercent,body.resource);assert(quote.canCollect);assert.equal(body.quoteToken,quote.quoteToken);assert.equal(body.successionId,TERM);
    const receipt={contractVersion:1,id:body.requestId,kind:'tax',name:'全国徴税',ratePercent:body.ratePercent,resource:body.resource,targetCount:quote.targetCount,chargedCount:quote.chargedCount,totals:copy(quote.totals),at:NOW,successionId:TERM};
    for(const key of KEYS){server.resources[key]+=receipt.totals[key];for(const target of server.targets)if(body.resource==='all'||body.resource===key)target[key]-=Math.floor(target[key]*body.ratePercent/100);}
    server.revision++;server.commits++;server.receipts.set(body.requestId,{receipt:copy(receipt),body:copy(body)});return response(receipt,false);
  }
  const cloud={getStatus:()=>copy(status),getDevice:()=>({id:'device-one'}),
    flush:async()=>{events.push('flush');return flushHandler?flushHandler():{ok:true};},
    pausePolling:()=>{events.push('pause');return()=>events.push('resume');},
    acceptSnapshot:async(result,settings)=>{events.push('accept');adopted.push({result:copy(result),settings:copy(settings)});if(acceptHandler)return acceptHandler(result,settings);status.revision=result.revision;return{ok:true};},
    refresh:async()=>{events.push('refresh');if(refreshHandler)return refreshHandler();status.revision=server.revision;return{ok:true};},
    takeOver:async()=>{events.push('takeover');if(takeOverHandler)return takeOverHandler();status.writable=true;status.reason='writer';status.message='';return{ok:true};}};
  const window={document:doc,SengokuStableDOM:stableDOM,localStorage:storage,crypto:{randomUUID:()=>`tax-request-${++serial}`},SengokuCloudSync:cloud,
    SengokuBridge:{getExpansionAccess:()=>contextValue,prepareExpansionAccess:()=>{events.push('prepare-access');return prepareAccessHandler?prepareAccessHandler():contextValue;},getState:()=>({walking:{campaignId:campaign}}),playInterfaceSound:sound=>sounds.push(sound)},
    SengokuSocial:{expansionRequest:async(route,options)=>{calls.push({route,options:copy(options)});events.push(options.method);return handler?handler(route,options,service):service(route,options);}}};
  doc.defaultView=window;const moduleFixture={exports:{}};vm.runInNewContext(source,{window,module:moduleFixture,console},{filename:'muromachi-tax.js'});
  const exports=moduleFixture.exports,api=exports.createUI(),control=api.controller,$=selector=>doc.querySelector(selector);
  const event=(type,node,extra={})=>node.dispatchEvent({type,target:node,stopPropagation(){},...extra});
  return{doc,$,entry,api,control,exports,window,storage,server,cloud,status,calls,events,adopted,sounds,taxView,service,response,
    posts:()=>calls.filter(call=>call.options.method==='POST'),reads:()=>calls.filter(call=>call.options.method==='GET'),
    get context(){return contextValue;},set context(value){contextValue=value;},get campaign(){return campaign;},set campaign(value){campaign=value;},
    set handler(value){handler=value;},set flushHandler(value){flushHandler=value;},set acceptHandler(value){acceptHandler=value;},set refreshHandler(value){refreshHandler=value;},set takeOverHandler(value){takeOverHandler=value;},set prepareAccessHandler(value){prepareAccessHandler=value;},
    click:selector=>{const node=$(selector);assert(node,'missing '+selector);return event('click',node);},
    edit:(selector,value,type='input')=>{const node=$(selector);assert(node);node.value=value;event(type,node);return node;},
    submit:()=>event('submit',$('[data-muromachi-tax-form]')),dispose:()=>api.dispose()};
}

const tests=[],test=(name,run)=>tests.push([name,run]);
test('loading the module is inert, and only the current appointed upper emperor can open it',async()=>{
  const f=fixture();assert.equal(f.calls.length,0);assert.equal(f.doc.querySelector('dialog'),null);assert.equal(f.events.length,0);
  for(const change of [ctx=>ctx.user.isSecondaryOperator=false,ctx=>ctx.user.isSecondaryOperator='true',ctx=>ctx.user.isAdmin=true,ctx=>ctx.playerId=OTHER,ctx=>ctx.pending=true,ctx=>ctx.banned=true,ctx=>ctx.user.isBanned=true]){
    const t=fixture();if(String(change).includes('isAdmin'))t.context.user.isSecondaryOperator=false;change(t.context);assert.equal(await t.api.open(),false);assert.equal(t.calls.length,0);assert.equal(t.$('dialog'),null);t.dispose();
  }
  assert(await f.api.open());assert(f.api.isOpen());assert.equal(f.reads().length,1);assert.equal(f.posts().length,0);assert.match(f.$('dialog').textContent,/上皇の全国徴税/);assert.doesNotMatch(f.$('dialog').textContent,/政策|院宣|大事業|天下令/);f.dispose();
});
test('the preview shows all five assets and requires an explicit, reviewed confirmation',async()=>{
  const f=fixture();assert(await f.api.open());assert.equal(f.$('.muromachi-tax-quote tbody').childNodes.length,5);assert.match(f.$('.muromachi-tax-quote').textContent,/対象 3人 · 徴収見込み 2人/);assert.match(f.$('.muromachi-tax-quote').textContent,/11,100/);
  f.click('[data-muromachi-tax="prepare"]');assert(f.$('.muromachi-tax-confirm'));assert.equal(f.posts().length,0);assert.equal(f.doc.activeElement.id,'muromachi-tax-confirm-title');assert(f.$('#muromachi-tax-rate').disabled);assert.equal(f.control.update('resource','gold'),false);
  f.click('[data-muromachi-tax="cancel"]');assert.equal(f.$('.muromachi-tax-confirm'),null);assert.equal(f.posts().length,0);f.click('[data-muromachi-tax="prepare"]');assert(await f.control.confirm());
  assert.equal(f.posts().length,1);assert.equal(f.server.commits,1);assert.equal(f.adopted.length,1);assert.deepEqual(f.adopted[0].settings,{reason:'muromachi-tax'});assert.equal(f.api.getState().pending,null);assert.match(f.$('.muromachi-tax-result').textContent,/徴収 2人/);assert.equal(f.$('.muromachi-tax-result tbody').childNodes.length,5);assert.equal(f.events.filter(e=>e==='pause').length,f.events.filter(e=>e==='resume').length);f.dispose();
});
test('selection and percentage edits invalidate estimates, keep mounted controls, and enforce integer 1–100%',async()=>{
  const f=fixture();await f.api.open();const rate=f.$('#muromachi-tax-rate'),select=f.$('#muromachi-tax-resource'),body=f.$('.muromachi-tax-content');body.scrollTop=240;rate.focus();
  for(const invalid of ['','0','101','2.5','1e2','-1','NaN']){f.edit('#muromachi-tax-rate',invalid);assert.equal(await f.control.refresh(),false);assert.equal(f.control.prepare(),false);assert.equal(rate.getAttribute('aria-invalid'),'true');assert(f.$('[type="submit"]').disabled);assert.equal(f.$('#muromachi-tax-rate'),rate);}
  f.edit('#muromachi-tax-rate','35');f.edit('#muromachi-tax-resource','gold','change');assert.equal(f.api.getState().quote,null);assert.equal(f.control.prepare(),false);f.submit();await settle();assert.equal(f.$('#muromachi-tax-rate'),rate);assert.equal(f.$('#muromachi-tax-resource'),select);assert.equal(f.doc.activeElement,rate);assert.equal(body.scrollTop,240);assert.equal(f.$('.muromachi-tax-quote tbody').childNodes.length,1);assert.match(f.reads().at(-1).route,/ratePercent=35&resource=gold$/);assert(f.control.prepare());assert(await f.control.confirm());assert.equal(f.posts()[0].options.data.resource,'gold');assert.equal(f.posts()[0].options.data.ratePercent,35);assert.deepEqual(copy(f.api.getState().receipt.totals),{gold:3850,rice:0,wood:0,stone:0,magatama:0});f.dispose();
});
test('over-cap, empty, unavailable and read-only estimates never authorize a levy',async()=>{
  for(const mode of ['cap','empty','unavailable','readonly']){const f=fixture();if(mode==='cap')f.server.resources.gold=CAP;if(mode==='empty')f.server.targets=[values()];if(mode==='unavailable')f.server.available=false;if(mode==='readonly')f.status.writable=false;await f.api.open();assert.equal(f.control.prepare(),false,mode);assert.equal(await f.control.confirm(),false,mode);assert.equal(f.posts().length,0);assert(f.$('[data-muromachi-tax="prepare"]').disabled);f.dispose();}
});
test('concurrent confirmation shares one durable command and storage failure prevents every write',async()=>{
  const f=fixture(),waiting=deferred();await f.api.open();f.handler=(route,settings,service)=>settings.method==='POST'?waiting.promise:service(route,settings);f.control.prepare();const first=f.control.confirm();assert.equal(await f.control.confirm(),false);await settle();assert.equal(f.posts().length,1);assert.equal(f.control.prepare(),false);assert.equal(await f.control.retry(),false);assert(f.storage.entries.size);waiting.resolve(await f.service('/insei/tax',f.posts()[0].options));assert(await first);assert.equal(f.server.commits,1);assert.equal(f.storage.entries.size,0);f.dispose();
  for(const silent of [true,false]){const t=fixture();t.storage.setItem=()=>{if(!silent)throw Error('storage blocked');};await t.api.open();t.control.prepare();assert.equal(await t.control.confirm(),false);assert.equal(t.posts().length,0);assert.match(t.api.getState().error,/受付番号を保存できません/);t.dispose();}
});
test('a lost committed response survives reload and reuses its original receipt without another charge or flush',async()=>{
  const f=fixture();await f.api.open();f.handler=async(route,settings,service)=>{const result=await service(route,settings);if(settings.method==='POST')throw Error('response lost');return result;};f.control.prepare();assert.equal(await f.control.confirm(),false);assert.equal(f.server.commits,1);assert(f.api.getState().pending);const original=f.posts()[0].options.data;f.dispose();
  const restored=fixture({storage:f.storage,server:f.server});assert(await restored.api.open());assert.equal(restored.calls.length,0);assert.equal(restored.events.length,0);assert.equal(restored.control.prepare(),false);assert.equal(restored.control.update('rate','20'),false);assert(await restored.control.retry());assert.equal(restored.server.commits,1);const retried=restored.posts()[0].options.data;for(const key of Object.keys(original).filter(key=>key!=='expectedRevision'))assert.equal(retried[key],original[key]);assert(!restored.events.includes('flush'));assert.equal(restored.api.getState().pending,null);assert.match(restored.api.getState().message,/実行済み/);restored.dispose();
});
test('failed snapshot adoption keeps an accepted receipt pending and a later retry can finish safely',async()=>{
  const f=fixture();await f.api.open();f.acceptHandler=()=>({ok:false});f.refreshHandler=()=>({ok:false});f.control.prepare();assert.equal(await f.control.confirm(),false);assert.equal(f.server.commits,1);assert.equal(f.api.getState().pending.committed,true);assert.match(f.api.getState().error,/資産の反映が未確認/);const original=f.posts()[0].options.data.requestId;f.acceptHandler=null;f.refreshHandler=null;const flushes=f.events.filter(e=>e==='flush').length;assert(await f.control.retry());assert.equal(f.posts()[1].options.data.requestId,original);assert.equal(f.events.filter(e=>e==='flush').length,flushes);assert.equal(f.server.commits,1);assert.equal(f.api.getState().pending,null);f.dispose();
});
test('postcommit response-guard failures retain the original receipt until an idempotent retry succeeds',async()=>{
  const f=fixture();await f.api.open();f.handler=async(route,settings,service)=>{const result=await service(route,settings);if(settings.method==='POST')throw Object.assign(Error('受付後の結果を確認してください。'),{status:503,code:'INSEI_TAX_RESULT_PENDING',retryable:true});return result;};f.control.prepare();assert.equal(await f.control.confirm(),false);assert.equal(f.server.commits,1);assert(f.api.getState().pending);const original=f.posts()[0].options.data.requestId;assert.equal(f.control.update('rate','20'),false);f.handler=null;assert(await f.control.retry());assert.equal(f.posts()[1].options.data.requestId,original);assert.equal(f.server.commits,1);assert.equal(f.api.getState().pending,null);f.dispose();
});
test('wrong IDs, terms, percentages, asset types and malformed amounts never reach snapshot adoption',async()=>{
  const mutations=[v=>v.receipt.id='another-request',v=>v.receipt.successionId='other-term',v=>v.receipt.ratePercent++,v=>v.receipt.resource='gold',v=>v.receipt.totals.gold=CAP+1,v=>v.receipt.chargedCount=v.receipt.targetCount+1,v=>v.idempotent='false',v=>v.tax.resources.gold=-1];
  for(const mutate of mutations){const f=fixture();await f.api.open();f.handler=async(route,settings,service)=>{const result=await service(route,settings);if(settings.method==='POST')mutate(result);return result;};f.control.prepare();assert.equal(await f.control.confirm(),false,String(mutate));assert(f.api.getState().pending);assert.equal(f.adopted.length,0);assert.equal(f.api.getState().message,'');assert.equal(f.server.commits,1);f.dispose();}
});
test('definite uncommitted errors clear the request, while uncertain and accepted results stay recoverable',async()=>{
  for(const [code,retryable,clears] of [['INSEI_TAX_CHANGED',false,true],['INSEI_TAX_CAP',false,true],['REVISION_CONFLICT',false,false],['NETWORK_ERROR',true,false],['INSEI_TAX_CHANGED',true,false]]){const f=fixture();await f.api.open();f.handler=()=>{throw Object.assign(Error('fixture refusal'),{status:409,code,retryable});};f.control.prepare();assert.equal(await f.control.confirm(),false);assert.equal(!f.api.getState().pending,clears,code);assert.equal(f.server.commits,0);f.dispose();}
  const f=fixture();await f.api.open();f.acceptHandler=()=>({ok:false});f.refreshHandler=()=>({ok:false});f.control.prepare();await f.control.confirm();f.handler=()=>{throw Object.assign(Error('malformed later refusal'),{status:400,code:'INVALID_INPUT'});};assert.equal(await f.control.retry(),false);assert(f.api.getState().pending.committed);f.dispose();
});
test('old-campaign retries use the reviewed revision: committed receipts recover and uncommitted levies cannot run',async()=>{
  for(const committed of [true,false]){const f=fixture();await f.api.open();f.handler=async(route,settings,service)=>{if(settings.method==='GET')return service(route,settings);if(committed)await service(route,settings);throw Error('lost connection');};f.control.prepare();assert.equal(await f.control.confirm(),false);const reviewed=f.api.getState().pending.expectedRevision;f.campaign='campaign-two';f.server.revision+=10;f.status.revision=f.server.revision;f.api.refreshAccess();assert(await f.api.open());f.handler=null;assert.equal(await f.control.retry(),committed);assert.equal(f.posts().at(-1).options.data.expectedRevision,reviewed);assert.equal(f.server.commits,committed?1:0);assert.equal(f.api.getState().pending,null);if(!committed)assert.match(f.api.getState().error,/前の戦役での徴税は実行されていません/);assert.equal(f.events.filter(e=>e==='flush').length,2);f.dispose();}
});
test('account, appointment, ban and campaign changes immediately remove private UI and discard late responses',async()=>{
  for(const phase of ['read','write'])for(const change of ['account','role','ban','campaign']){
    const f=fixture(),waiting=deferred();await f.api.open();let pending,reply;
    if(phase==='read'){f.handler=()=>waiting.promise;pending=f.control.refresh();await settle();reply={ok:true,tax:f.taxView()};}
    else{f.handler=()=>waiting.promise;f.control.prepare();pending=f.control.confirm();await settle();reply=await f.service('/insei/tax',f.posts()[0].options);}
    if(change==='account')f.context={...f.context,playerId:OTHER,accountEpoch:2,user:{id:OTHER,isSecondaryOperator:true}};
    if(change==='role')f.context={...f.context,privilegeEpoch:2,user:{...f.context.user,isSecondaryOperator:false}};
    if(change==='ban')f.context={...f.context,banned:true};
    if(change==='campaign')f.campaign='campaign-two';
    f.api.refreshAccess();assert.equal(f.$('dialog'),null,phase+' '+change);waiting.resolve(reply);assert.equal(await pending,false);assert.equal(f.adopted.length,0);assert.equal(f.api.getState().quote,null);assert.equal(f.api.getState().message,'');assert.equal(f.$('dialog'),null);if(phase==='write')assert(f.storage.entries.size);f.dispose();
  }
});
test('closing cancels stale reads, restores launcher focus, and does not reopen after a submitted receipt resolves',async()=>{
  const f=fixture(),waiting=deferred();await f.api.open();f.handler=()=>waiting.promise;const read=f.control.refresh();await settle();f.click('[data-muromachi-tax="close"]');assert.equal(f.doc.activeElement,f.entry);waiting.resolve({ok:true,tax:f.taxView()});assert.equal(await read,false);assert.equal(f.$('dialog'),null);f.handler=null;await f.api.open();
  const submitted=deferred();f.handler=()=>submitted.promise;f.control.prepare();const write=f.control.confirm();await settle();f.api.close();submitted.resolve(await f.service('/insei/tax',f.posts()[0].options));assert(await write);assert.equal(f.$('dialog'),null);assert.equal(f.server.commits,1);assert.equal(f.api.getState().pending,null);f.dispose();
});
test('in-room synchronization coalesces repeated clicks and keeps the draft without taking over or taxing',async()=>{
  const f=fixture(),opened=[],waiting=deferred();f.status.writable=false;f.status.reason='applying';f.window.SengokuSocial.open=destination=>opened.push(destination);await f.api.open();
  const rate=f.edit('#muromachi-tax-rate','35'),resource=f.edit('#muromachi-tax-resource','rice','change');await f.control.refresh();
  const dialog=f.$('dialog'),body=f.$('.muromachi-tax-content');body.scrollTop=215;rate.focus();assert.equal(f.control.prepare(),false);assert.equal(f.$('[data-muromachi-tax="takeover"]'),null);
  f.refreshHandler=()=>waiting.promise;const events=f.events.length,reads=f.reads().length;
  f.click('[data-muromachi-tax="sync"]');const recovery=f.control.recover();assert.equal(f.control.recover(),recovery,'repeated calls share the in-flight synchronization');f.click('[data-muromachi-tax="sync"]');
  assert.equal(f.events.slice(events).filter(e=>e==='refresh').length,1);assert(f.$('[data-muromachi-tax="sync"]').disabled);assert.equal(f.control.update('rate','99'),false);assert.equal(f.control.prepare(),false);assert.equal(await f.control.confirm(),false);
  f.status.writable=true;f.status.reason='writer';waiting.resolve({ok:true});assert(await recovery);
  assert.deepEqual(opened,[]);assert.equal(f.$('dialog'),dialog);assert.equal(f.api.isOpen(),true);assert.equal(f.$('#muromachi-tax-rate'),rate);assert.equal(rate.value,'35');assert.equal(f.$('#muromachi-tax-resource'),resource);assert.equal(resource.value,'rice');assert.equal(body.scrollTop,215);assert.equal(f.doc.activeElement,rate);
  assert.equal(f.events.slice(events).filter(e=>e==='flush').length,1);assert.equal(f.reads().length,reads+1);assert.match(f.reads().at(-1).route,/ratePercent=35&resource=rice$/);assert(!f.events.includes('takeover'));assert.equal(f.posts().length,0);assert.equal(f.api.getState().confirmation,null);assert.equal(f.$('[data-muromachi-tax="prepare"]').disabled,false);
  assert.equal(await f.control.confirm(),false,'successful synchronization still requires reviewing the levy');f.dispose();
});
test('a follower only takes control through its explicit button and retains the reviewed levy for a separate confirmation',async()=>{
  const f=fixture();await f.api.open();f.edit('#muromachi-tax-rate','27');f.edit('#muromachi-tax-resource','wood','change');await f.control.refresh();assert(f.control.prepare());
  const reviewed=copy(f.api.getState().confirmation),dialog=f.$('dialog'),rate=f.$('#muromachi-tax-rate');f.status.writable=false;f.status.reason='follower';f.status.message='別の端末で進行中です。';f.api.refreshAccess();
  assert(f.$('[data-muromachi-tax="takeover"]'));const events=f.events.length,reads=f.reads().length;
  f.click('[data-muromachi-tax="sync"]');await settle();assert.equal(f.api.getState().recovering,false);assert.equal(f.status.writable,false);assert.equal(f.events.slice(events).filter(e=>e==='refresh').length,1);assert.equal(f.events.slice(events).filter(e=>e==='flush').length,0);assert(!f.events.includes('takeover'));assert.match(f.api.getState().error,/別の端末/);assert.deepEqual(copy(f.api.getState().confirmation),reviewed);
  f.click('[data-muromachi-tax="takeover"]');await settle();
  assert.equal(f.events.filter(e=>e==='takeover').length,1);assert.equal(f.events.slice(events).filter(e=>e==='flush').length,1);assert.equal(f.reads().length,reads,'recovery must not replace the quote that was already reviewed');assert.equal(f.$('dialog'),dialog);assert.equal(f.$('#muromachi-tax-rate'),rate);assert.deepEqual(copy(f.api.getState().confirmation),reviewed);assert.equal(f.posts().length,0);assert.equal(f.$('[data-muromachi-tax="confirm"]').disabled,false);assert.equal(f.$('[data-muromachi-tax="takeover"]'),null);
  assert.equal(await f.control.recover({takeOver:true}),false,'an active writer cannot trigger another takeover');assert.equal(f.events.filter(e=>e==='takeover').length,1);
  f.click('[data-muromachi-tax="confirm"]');await settle();assert.equal(f.posts().length,1);assert.equal(f.posts()[0].options.data.quoteToken,reviewed.quoteToken);assert.equal(f.posts()[0].options.data.ratePercent,27);assert.equal(f.posts()[0].options.data.resource,'wood');assert.equal(f.server.commits,1);f.dispose();
});
test('failed recovery keeps the actual blocker visible and never flushes or takes over',async()=>{
  for(const failure of ['refresh','game']){
    const f=fixture();f.status.writable=false;f.status.reason='applying';await f.api.open();
    const reason=failure==='refresh'?'最新の保存の確認に失敗しました。':'共通時刻までの進行を反映しています。';
    f.refreshHandler=()=>{if(failure==='refresh')return{ok:false,message:reason};f.status.writable=true;f.status.reason='writer';f.context.gameWritable=false;f.context.reason=reason;return{ok:true};};
    const events=f.events.length;assert.equal(await f.control.recover(),false);assert.equal(f.api.getState().error,reason);assert.match(f.$('[role="alert"]').textContent,new RegExp(reason));assert.equal(f.events.slice(events).filter(e=>e==='flush').length,0);assert(!f.events.includes('takeover'));assert.equal(f.posts().length,0);assert(f.$('[data-muromachi-tax="prepare"]').disabled);assert.equal(f.api.getState().recovering,false);f.dispose();
  }
});
test('identity, appointment and campaign changes during synchronization cancel every later tax step',async()=>{
  for(const phase of ['recovery','confirmation'])for(const change of ['account','role','campaign']){
    const f=fixture(),waiting=deferred();await f.api.open();assert(f.control.prepare());let task;
    if(phase==='recovery'){f.status.writable=false;f.status.reason='applying';f.api.refreshAccess();f.refreshHandler=()=>waiting.promise;task=f.control.recover();}
    else{f.flushHandler=()=>waiting.promise;task=f.control.confirm();}
    await settle();const events=f.events.length,requests=f.calls.length;
    if(change==='account')f.context={...f.context,playerId:OTHER,accountEpoch:2,user:{id:OTHER,isSecondaryOperator:true}};
    if(change==='role')f.context={...f.context,privilegeEpoch:2,user:{...f.context.user,isSecondaryOperator:false}};
    if(change==='campaign')f.campaign='campaign-two';
    f.api.refreshAccess();assert.equal(f.$('dialog'),null,phase+' '+change);waiting.resolve({ok:true});assert.equal(await task,false,phase+' '+change);
    assert.equal(f.calls.length,requests,'stale synchronization must not read or submit another player\'s levy');assert.equal(f.events.length,events,'stale synchronization must not prepare access, flush or take over');assert.equal(f.posts().length,0);assert.equal(f.storage.entries.size,0);assert.equal(f.api.getState().confirmation,null);assert.equal(f.api.getState().pending,null);assert.equal(f.$('dialog'),null);f.dispose();
  }
});
test('authority notifications survive snapshot reads and retain the reviewed inputs and confirmation',async()=>{
  const f=fixture();await f.api.open();const rate=f.edit('#muromachi-tax-rate','27'),resource=f.edit('#muromachi-tax-resource','wood','change');await f.control.refresh();f.control.prepare();const review=copy(f.api.getState().confirmation),body=f.$('.muromachi-tax-content');body.scrollTop=190;
  f.status.writable=false;assert.equal(f.api.getState().writable,false);f.api.refreshAccess();assert(f.$('[data-muromachi-tax="confirm"]').disabled);assert.equal(await f.control.confirm(),false);
  f.status.writable=true;assert.equal(f.api.getState().writable,true);f.api.refreshAccess();
  assert.equal(f.$('[data-muromachi-tax="confirm"]').disabled,false,'observing state must not consume the pending DOM access update');assert.deepEqual(copy(f.api.getState().confirmation),review);assert.equal(f.$('#muromachi-tax-rate'),rate);assert.equal(rate.value,'27');assert.equal(f.$('#muromachi-tax-resource'),resource);assert.equal(resource.value,'wood');assert.equal(body.scrollTop,190);assert.equal(f.posts().length,0);f.dispose();
});
test('access recovery keeps uncertain receipts intact and never offers synchronization before their resolution',async()=>{
  const f=fixture();await f.api.open();f.handler=async(route,settings,service)=>{const result=await service(route,settings);if(settings.method==='POST')throw Error('lost committed reply');return result;};f.control.prepare();assert.equal(await f.control.confirm(),false);const pending=copy(f.api.getState().pending),posts=f.posts().length;
  f.status.writable=false;f.status.reason='follower';f.api.getState();f.api.refreshAccess();assert.equal(f.$('[data-muromachi-tax="sync"]'),null);assert.equal(f.$('[data-muromachi-tax="takeover"]'),null);assert(f.$('[data-muromachi-tax="retry"]'));assert.deepEqual(copy(f.api.getState().pending),pending);
  const events=f.events.length,requests=f.calls.length;assert.equal(await f.control.recover(),false);assert.equal(await f.control.recover({takeOver:true}),false);assert.equal(await f.control.refresh(),false);assert.equal(f.control.prepare(),false);assert(await f.api.open());assert.equal(f.events.length,events,'an unresolved receipt must prohibit prepare-access, flush, refresh and takeover');assert.equal(f.calls.length,requests);assert.deepEqual(copy(f.api.getState().pending),pending);
  f.status.writable=true;f.api.getState();f.api.refreshAccess();assert.deepEqual(copy(f.api.getState().pending),pending);assert.equal(f.posts().length,posts);assert.equal(f.server.commits,1);
  f.handler=null;assert(await f.control.retry());assert.equal(f.posts().at(-1).options.data.requestId,pending.body.requestId);assert.equal(f.server.commits,1);assert.equal(f.api.getState().pending,null);f.dispose();
});
test('unchanged access notifications do not repeat DOM reconciliation or recreate a closed room',async()=>{
  const f=fixture();let paints=0;f.window.SengokuStableDOM={...stableDOM,patch(...args){paints++;return stableDOM.patch(...args);}};await f.api.open();const mounted=f.$('dialog'),initialPaints=paints,requests=f.calls.length;
  for(let i=0;i<100;i++)f.api.refreshAccess();assert.equal(paints,initialPaints);assert.equal(f.$('dialog'),mounted);assert.equal(f.calls.length,requests);
  f.api.close();for(let i=0;i<20;i++){f.status.writable=i%2===0;f.api.refreshAccess();}assert.equal(f.$('dialog'),null);assert.equal(paints,initialPaints);assert.equal(f.calls.length,requests);f.dispose();
});
test('validators strip unrelated private fields and reject malformed or privacy-leaking summaries and receipts',async()=>{
  const f=fixture(),good=f.taxView();good.privatePlayers=[{id:OTHER,resources:values(123)}];good.holder.isAdmin=true;const clean=f.exports.cleanTax(good);assert(clean);assert(!('privatePlayers'in clean));assert(!('isAdmin'in clean.holder));
  for(const mutate of [v=>v.ratePercent=0,v=>v.resource='coins',v=>v.totals.gold=-1,v=>v.totals.rice=Infinity,v=>v.resources.gold=CAP+1,v=>v.capacity.gold--,v=>v.chargedCount=v.targetCount+1,v=>v.canCollect='yes',v=>v.holder.kind='cloistered-emperor',v=>v.quoteToken='bad',v=>v.available=false]){const bad=f.taxView();mutate(bad);assert.equal(f.exports.cleanTax(bad),null,String(mutate));}
  await f.api.open();f.control.prepare();await f.control.confirm();const receipt=f.api.getState().receipt;assert(f.exports.cleanReceipt(receipt));for(const mutate of [v=>v.totals=values(),v=>v.totals.gold=-1,v=>v.totals.gold=CAP+1,v=>v.resource='gold',v=>v.at=NaN,v=>v.kind='ninja']){const bad=copy(receipt);mutate(bad);assert.equal(f.exports.cleanReceipt(bad),null,String(mutate));}f.dispose();
});

async function main(){let failures=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failures++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failures}/${tests.length} upper-emperor tax UI scenarios passed. No live requests.`);if(failures)process.exitCode=1;}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={fixture,copy,values,storageFixture,NOW,OWNER,TERM,CAP};
