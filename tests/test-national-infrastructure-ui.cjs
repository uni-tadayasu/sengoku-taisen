/* Currency-changing UI exercised against private in-memory receipts and clocks. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const model=require('../national-infrastructure-model.js'),stable=require('../stable-dom.js');
const {setup:domFixture}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs');
const source=fs.readFileSync(require.resolve('../national-infrastructure.js'),'utf8');
const copy=v=>JSON.parse(JSON.stringify(v)),NOW=Date.parse('2026-12-03T06:00:00Z'),DAY=86400000;
const OWNER='u_'+'1'.repeat(32),OTHER='u_'+'2'.repeat(32);
const access=(id=OWNER,isAdmin=true)=>({playerId:id,user:{id,name:'普請の試験領主',isAdmin},epoch:1,accountEpoch:1,privilegeEpoch:1,writable:true,gameWritable:true,connected:true});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
async function settle(){for(let i=0;i<40;i++)await Promise.resolve();}
function baseView(canManage=true){return{version:1,revision:0,serverNow:NOW,elapsedMs:1000,speed:1,canManage,resources:canManage?{gold:100000000,rice:100000000,wood:100000000,stone:100000000,magatama:100000000}:null,projects:[],summary:{},history:[]};}
function fixture({ctx=access(),snapshot=baseView(),storage=new Map(),server=null}={}){
 const {doc}=domFixture(),calls=[],intervals=new Map(),patches=[],projections=[],notices=[];let elapsed=0,serial=0,handler=null,flushHandler=null,who=copy(ctx);
 server ||= {view:copy(snapshot),receipts:new Map(),commits:0};
 const response=()=>({ok:true,infrastructure:{...copy(server.view),serverNow:NOW+elapsed,elapsedMs:1000+elapsed}});
 const base=async(route,options={})=>{
  if(options.method!=='POST'){assert.equal(route,'/infrastructure');return response();}
  assert.equal(route,'/infrastructure/action');const p=options.data,old=server.receipts.get(p.requestId);
  if(old)return{...response(),receipt:copy(old),idempotent:true};
  assert.equal(p.infrastructureRevision,server.view.revision);assert(p.facilityIds.length<=3);
  const at=NOW+elapsed,cost={};
  for(const id of p.facilityIds){
   let project=server.view.projects.find(row=>row.region===p.region && row.facilityId===id);
   const level=project?model.projectView(project,at).effectiveLevel:0;
   const quote=p.action==='build'?model.buildQuote(id,level,model.regionalEffects(server.view.projects,p.region,at)):model.maintenanceQuote(id,level,p.days);assert(quote.ok);
   if(!project){project={region:p.region,facilityId:id,level:0,targetLevel:0,startedAt:0,completesAt:0,maintenanceUntil:0,investment:{},renown:0};server.view.projects.push(project);}
   if(p.action==='build')Object.assign(project,{level,targetLevel:level+1,startedAt:at,completesAt:at+quote.durationMs,maintenanceUntil:at+quote.durationMs+DAY,renown:project.renown+(quote.renown || 0)});
   else project.maintenanceUntil=Math.max(at,project.maintenanceUntil)+p.days*DAY;
   for(const [key,value]of Object.entries(quote.cost)){cost[key]=(cost[key] || 0)+value;project.investment[key]=(project.investment[key] || 0)+value;}
  }
  for(const [key,value]of Object.entries(cost)){assert(server.view.resources[key]>=value);server.view.resources[key]-=value;}
  const receipt={id:p.requestId,action:p.action,region:p.region,facilityIds:[...p.facilityIds],cost,at,...(p.action==='renew'?{days:p.days}:{})};
  server.view.revision++;server.view.history.unshift(receipt);server.receipts.set(receipt.id,copy(receipt));server.commits++;
  return{...response(),receipt,idempotent:false};
 };
 const request=(route,options)=>{calls.push({route,...copy(options)});return handler?handler(route,options,base):base(route,options);};
 const localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const window={document:doc,SengokuInfrastructure:model,SENGOKU_DATA:{castles:[{id:'edo',region:'関東'}]},performance:{now:()=>elapsed},crypto:{randomUUID:()=>`infra_request_${++serial}`},localStorage,
  setInterval:fn=>{intervals.set(++serial,fn);return serial;},clearInterval:id=>intervals.delete(id),SengokuCloudSync:{flush:async()=>flushHandler?flushHandler():{ok:true}},
  SengokuStableDOM:{patch(host,html,options){const result=stable.patch(host,html,options);patches.push(result);return result;}},
  SengokuBridge:{getExpansionAccess:()=>who,getState:()=>({home:'edo'}),requestExpansion:request,applyNationalInfrastructure:view=>projections.push(copy(view)),toast:(...args)=>notices.push(args),playInterfaceSound(){}}};
 doc.defaultView=window;const interaction=attach(doc,window);vm.runInNewContext(source,{window,console,Date,Intl},{filename:'national-infrastructure.js'});
 const api=window.SengokuNationalInfrastructure,$=selector=>doc.querySelector(selector);
 const event=(type,node,props={})=>interaction.event(type,{target:node,...props},e=>node.dispatchEvent(e));
 return{api,doc,$,calls,storage,localStorage,server,window,patches,projections,notices,interaction,base,response,
  get context(){return who;},set context(value){who=value;},set handler(value){handler=value;},set flush(value){flushHandler=value;},
  event,click(action,target){const nodes=doc.querySelectorAll(`[data-infra="${action}"]`),node=target?nodes.find(item=>['data-target','data-plan','data-tab','data-region'].some(key=>item.getAttribute(key)===target)):nodes[0];assert(node,'Missing '+action+' '+(target || ''));event('click',node);},
  posts:()=>calls.filter(call=>call.method==='POST'),advance(ms){elapsed+=ms;interaction.advance(ms);for(const tick of intervals.values())tick();},
  dispose(){api.close();interaction.guard.dispose();},hasTimer:()=>Boolean(intervals.size)};
}
const tests=[],test=(name,run)=>tests.push([name,run]);

test('all64 catalogue and public effect DTO remain bounded and strip private fields',()=>{
 const f=fixture(),raw=baseView(false);raw.resources={gold:99};raw.privateRoles=['secret'];const result=f.api.cleanData(raw);assert(result);assert.equal(result.resources,null);assert(!JSON.stringify(result).includes('secret'));
 for(const mutate of [v=>v.revision=-1,v=>v.serverNow=Infinity,v=>v.projects=[{region:'fake',facilityId:'fake'}],v=>v.history=Array(51).fill({}),v=>v.resources.gold=-1]){const bad=baseView();mutate(bad);assert.equal(f.api.cleanData(bad),null);}
 assert.equal(model.FACILITIES.length,64);assert.equal(model.CATEGORIES.length,8);f.dispose();
});

test('DTO validation preserves bounded public clock history and rejects malformed events',()=>{
 const f=fixture(),raw={...baseView(),running:false,clockCoverageFrom:NOW-5000,clockEvents:[{realMs:NOW-5000,elapsedMs:0,running:true,speed:2},{realMs:NOW,elapsedMs:10000,running:false,speed:2}]};
 const clean=f.api.cleanData(raw);assert.equal(clean.running,false);assert.equal(clean.clockCoverageFrom,raw.clockCoverageFrom);assert.deepEqual(copy(clean.clockEvents),raw.clockEvents);
 for(const events of [[null],[{...raw.clockEvents[0],speed:3}],[raw.clockEvents[1],raw.clockEvents[0]],Array(1025).fill(raw.clockEvents[0])])assert.equal(f.api.cleanData({...raw,clockEvents:events}),null);
 f.dispose();
});

test('region defaults to current home; starter review shows exact costs and does not spend before confirmation',async()=>{
 const f=fixture();assert(await f.api.open());assert.equal(f.api.getState().region,'関東');assert.equal(f.posts().length,0);assert.equal(f.$('#infra-region').value,'関東');
 const plan=model.STARTER_PLANS[0],ids=plan.facilityIds || plan.facilities;assert(f.api.prepare('build',ids));const preview=f.api.quote('build',ids);
 assert(f.$('.infra-confirm').textContent.includes('支払い後の残高'));for(const value of Object.values(preview.cost))assert(f.$('.infra-confirm').textContent.includes(value.toLocaleString('ja-JP')));
 assert.equal(f.posts().length,0);assert(await f.api.confirm());assert.equal(f.server.commits,1);assert.equal(f.posts()[0].data.facilityIds.length,3);assert.equal(f.api.getState().tab,'built');assert.equal(f.server.view.projects.length,3);assert(f.api.getState().message.includes('消費'));assert.equal(f.api.getState().hasPending,false);assert.equal(f.projections.at(-1).revision,1);f.dispose();assert(!f.hasTimer());
});

test('ordinary players can read every region but cannot see budget or issue writes',async()=>{
 const f=fixture({ctx:access(OTHER,false),snapshot:baseView(false)});assert(await f.api.open({region:'九州'}));assert.equal(f.api.getState().region,'九州');assert.equal(f.$('.infra-balance'),null);assert.equal(f.api.prepare('build',[model.FACILITIES[0].id]),false);assert.equal(await f.api.confirm(),false);
 f.api.setTab('catalog');assert.equal(f.doc.querySelectorAll('[data-infra-facility]').length,64);assert.equal(f.doc.querySelectorAll('[data-infra="select"]').length,0);assert.equal(f.posts().length,0);f.dispose();
});

test('guest, banned, mismatched and pending accounts do not open or read',async()=>{
 for(const change of [{user:null},{pending:true},{banned:true},{user:{id:OTHER,isAdmin:true}}]){const f=fixture({ctx:{...access(),...change}});assert.equal(await f.api.open(),false);assert.equal(f.calls.length,0);assert.equal(f.$('dialog'),null);f.dispose();}
});

test('catalogue selection is limited to3 and search focus, text and scroll survive refresh',async()=>{
 const f=fixture();await f.api.open();f.api.setTab('catalog');const body=f.$('.infra-content'),search=f.$('#infra-search');body.scrollTop=415;search.value='街道';search.focus();search.setSelectionRange(2,2);f.event('input',search);f.advance(300);
 assert.equal(f.api.getState().query,'街道');assert(f.doc.querySelectorAll('[data-infra-facility]').length<64);await f.api.refresh({background:true});f.advance(300);assert.equal(f.$('#infra-search'),search);assert.equal(search.value,'街道');assert.equal(f.doc.activeElement,search);assert.equal(body.scrollTop,415);
 search.value='';f.event('input',search);f.advance(300);const rows=model.FACILITIES.slice(0,4);for(const item of rows.slice(0,3))f.click('select',item.id);assert.equal(f.api.getState().selected.length,3);f.click('select',rows[3].id);assert.equal(f.api.getState().selected.length,3);assert.equal(f.posts().length,0);f.dispose();
});

test('insufficient resources show a review but cannot submit or create pending storage',async()=>{
 const view=baseView();view.resources={gold:1,rice:1,wood:1,stone:1,magatama:1};const f=fixture({snapshot:view});await f.api.open();assert(f.api.prepare('build',[model.FACILITIES[0].id]));assert(f.$('.infra-warn'));assert(f.$('[data-infra="confirm"]').disabled);assert.equal(await f.api.confirm(),false);assert.equal(f.posts().length,0);assert.equal(f.storage.size,0);f.dispose();
});

test('response loss survives close/reopen and retries the same durable operation once',async()=>{
 const f=fixture();await f.api.open();let lost=false;f.handler=async(route,options,base)=>{const result=await base(route,options);if(options.method==='POST'&&!lost){lost=true;throw Error('応答が届きませんでした。');}return result;};f.api.prepare('build',[model.FACILITIES[0].id]);assert.equal(await f.api.confirm(),false);assert.equal(f.server.commits,1);assert(f.api.getState().hasPending);const original=copy(f.posts()[0].data);f.api.close();
 const restored=fixture({storage:f.storage,server:f.server});await restored.api.open();assert(restored.api.getState().hasPending);assert(await restored.api.retry());assert.deepEqual(restored.posts()[0].data,original);assert.equal(restored.server.commits,1);assert.equal(restored.api.getState().hasPending,false);assert(restored.api.getState().message.includes('実行済み記録'));f.dispose();restored.dispose();
});

test('rapid double confirmation sends one request and stale background data cannot replace the committed revision',async()=>{
 const f=fixture(),read=deferred(),post=deferred();await f.api.open();const stale=f.response();f.handler=(route,options)=>options.method==='POST'?post.promise:read.promise;const reading=f.api.refresh({background:true});await settle();f.api.prepare('build',[model.FACILITIES[0].id]);const writing=f.api.confirm();assert.equal(await f.api.confirm(),false);assert.equal(f.posts().length,1);post.resolve(await f.base('/infrastructure/action',{method:'POST',data:f.posts()[0].data}));assert(await writing);read.resolve(stale);await reading;assert.equal(f.api.getState().data.revision,1);assert.equal(f.server.commits,1);f.dispose();
});

test('storage that throws or silently drops writes prevents all spending',async()=>{
 for(const silent of [false,true]){const f=fixture();f.localStorage.setItem=()=>{if(!silent)throw Error('storage disabled');};await f.api.open();f.api.prepare('build',[model.FACILITIES[0].id]);assert.equal(await f.api.confirm(),false);assert.equal(f.posts().length,0);assert(f.api.getState().error);f.dispose();}
});

test('maintenance is a separate reviewed expense; expired equipment remains and restarts after payment',async()=>{
 const view=baseView(),id=model.FACILITIES[0].id;view.projects=[{region:'関東',facilityId:id,level:1,targetLevel:0,startedAt:NOW-2*DAY,completesAt:NOW-DAY,maintenanceUntil:NOW-1,investment:{gold:10000000,wood:10000000,stone:10000000},renown:10}];
 const f=fixture({snapshot:view});await f.api.open();f.api.setTab('built');assert(f.$('.infra-content').textContent.includes('維持待ち'));assert(f.api.prepare('renew',[id],{days:3}));assert(f.$('.infra-confirm').textContent.includes('3日分'));assert(await f.api.confirm());assert.equal(f.server.view.projects[0].level,1);assert.equal(f.server.view.projects[0].maintenanceUntil,NOW+3*DAY);assert(f.$('.infra-content').textContent.includes('稼働中'));assert.equal(f.posts()[0].data.days,3);f.dispose();
});

test('upkeep during an upgrade is quoted at the paid target level and retains the authoritative past intervals',async()=>{
 const view=baseView(),id=model.FACILITIES[0].id;view.projects=[{region:'関東',facilityId:id,level:1,targetLevel:2,createdAt:NOW-2*DAY,activeFrom:NOW-1000,previousMaintenanceUntil:NOW+DAY,startedAt:NOW-1000,completesAt:NOW+30000,maintenanceUntil:NOW+2*DAY,history:[{level:1,from:NOW-DAY,until:NOW-1000}],investment:{gold:10000000,wood:10000000,stone:10000000},renown:60}];
 const f=fixture({snapshot:view});await f.api.open();const quote=f.api.quote('renew',[id],{days:3});assert.deepEqual(copy(quote.cost),copy(model.maintenanceQuote(id,2,3).cost));assert.equal(f.api.getState().data.projects[0].history.length,1);assert.equal(f.projections.at(-1).projects[0].activeFrom,NOW-1000);assert(f.api.prepare('renew',[id],{days:3}));assert.match(f.$('.infra-confirm').textContent,/完成予定のレベル/);assert.equal(f.posts().length,0);f.dispose();
});

test('one64-card render computes regional effects once instead of repeating the world scan per card',async()=>{
 const f=fixture();let evaluations=0;f.window.SengokuInfrastructure={...model,regionalEffects(...args){evaluations++;return model.regionalEffects(...args);}};await f.api.open();evaluations=0;f.api.setTab('catalog');assert.equal(f.doc.querySelectorAll('[data-infra-facility]').length,64);assert.equal(evaluations,1);f.dispose();
});

test('malformed receipts retain pending; definitive shortages clear it without success copy',async()=>{
 for(const mode of ['bad','shortage']){const f=fixture();await f.api.open();f.handler=async(route,options,base)=>{if(options.method!=='POST')return base(route,options);if(mode==='shortage')throw Object.assign(Error('資源が不足しました。'),{code:'INFRA_SHORTAGE',status:409});const result=await base(route,options);result.receipt.region='九州';return result;};f.api.prepare('build',[model.FACILITIES[0].id]);assert.equal(await f.api.confirm(),false);assert.equal(f.api.getState().hasPending,mode==='bad');assert.equal(f.api.getState().message,'');assert(f.api.getState().error);f.dispose();}
});

test('account change while read or write is in flight closes dialog and ignores prior account results',async()=>{
 for(const write of [false,true]){const f=fixture(),wait=deferred();if(write)await f.api.open();f.handler=()=>wait.promise;let running;if(write){f.api.prepare('build',[model.FACILITIES[0].id]);running=f.api.confirm();}else running=f.api.open();await settle();f.context=access(OTHER,false);f.api.refreshAccess();wait.resolve(write?await f.base('/infrastructure/action',{method:'POST',data:f.posts()[0].data}):f.response());assert.equal(await running,false);assert.equal(f.$('dialog'),null);assert.equal(f.api.getState().data,null);f.dispose();}
});

test('unchanged background snapshots do not replace controls and writability loss disables confirmation immediately',async()=>{
 const f=fixture();await f.api.open();f.patches.length=0;for(let i=0;i<5;i++)assert(await f.api.refresh({background:true}));assert.equal(f.patches.length,0);f.api.prepare('build',[model.FACILITIES[0].id]);const button=f.$('[data-infra="confirm"]');f.context={...f.context,writable:false};f.api.refreshAccess();assert.equal(f.$('[data-infra="confirm"]'),button);assert(button.disabled);assert.equal(await f.api.confirm(),false);assert.equal(f.posts().length,0);f.dispose();
});

test('query text is escaped; read failures retain verified data and a timed retry is bounded',async()=>{
 const f=fixture();await f.api.open();f.api.setTab('catalog');const input=f.$('#infra-search');input.value='<img src=x onerror=evil()>';f.event('input',input);f.advance(300);assert.equal(f.$('img'),null);f.handler=()=>Promise.reject(Error('一時的な通信障害'));const initial=f.calls.length;f.advance(10001);await settle();assert.equal(f.calls.length,initial+1);assert(f.api.getState().loaded);for(let i=0;i<9;i++){f.advance(1000);await settle();}assert.equal(f.calls.length,initial+1);f.advance(1000);await settle();assert.equal(f.calls.length,initial+2);f.dispose();
});

(async()=>{let failed=0;for(const [name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} infrastructure UI scenarios passed; no live writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
