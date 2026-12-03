/* Real engine, picker, stable DOM, and extracted application boundary. No HTTP. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),UI=require('../edo-salvo-ui.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8'),rosterScope={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),rosterScope);
const officers=JSON.parse(JSON.stringify(rosterScope.window.SENGOKU_OFFICERS)),copy=value=>JSON.parse(JSON.stringify(value));
const tests=[],test=(name,run)=>tests.push([name,run]);
function fn(name){const start=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));assert(start>=0,name);const first=source.indexOf('\n',start);if(source.slice(start,first).endsWith('}'))return source.slice(start,first);const end=source.indexOf('\n  }',start);assert(end>start,name);return source.slice(start,end+4);}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
async function until(check){for(let i=0;i<40&&!check();i++)await Promise.resolve();assert(check(),'Expected async boundary was not reached');}
function fixture(){
 const game=new E({isAdmin:true,officers,seed:211});game.state.command=8;game.state.troops=50003;game.state.resources={gold:1000000,rice:10000000,wood:1000000,stone:1000000};
 const dom=setup();dom.host.innerHTML='<div id="main"></div><dialog id="modal"><div id="modal-content"></div></dialog>';
 const storage=new Map(),receipts=new Map(),posts=[],events=[],toasts=[],records=[],adoptions=[];
 const status={linked:true,ready:true,writable:true,revision:7},control={user:{id:'salvo-player',isAdmin:true},closed:0,saves:0,flushes:0,refreshes:0,freshens:0,pauses:0,resumes:0,commits:0,onPost:null,onAccept:null,onRefresh:null,onFlush:null,onFresh:null,onStore:null};
 const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 const c={game,document:dom.doc,window:{SengokuEdoSalvoUI:UI},roleEpoch:1,startPending:false,saveEnabled:true,edoSalvoBusy:false,fieldActionPending:false,activeModal:'',activeModalContext:null,syncAccess:status,
  state:()=>c.game.state,$:selector=>dom.$(selector),esc,icon:()=>'',num:value=>Number(value).toLocaleString('ja-JP'),crypto:{randomUUID:()=>require('node:crypto').randomUUID()},
  canMutate:()=>status.linked&&status.ready&&status.writable&&!c.fieldActionPending,requireWritable:()=>c.canMutate(),syncMessage:()=>status.writable?'':'別の端末で操作中です。',
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>{control.onStore?.(key,value);storage.set(key,String(value));},removeItem:key=>storage.delete(key)},
  save:()=>{control.saves++;events.push('save');return c.saveEnabled;},processWorldClock:()=>events.push('clock-applied'),queueWorldProgress:()=>events.push('queued'),
  toast:(message,error)=>toasts.push({message,error:!!error}),closeModal:()=>{control.closed++;c.activeModal='';c.activeModalContext=null;dom.$('#modal').close();},
  preserveInteraction:(_node,callback)=>callback(),render:()=>events.push('render'),
  refreshLiveControls:()=>{const confirm=dom.$('[data-action="confirm-edo-salvo"]');if(confirm)confirm.disabled=Boolean(c.edoSalvoReviewReason(c.activeModalContext));},
  modal:(title,subtitle,body,footer,kind,context)=>{c.activeModal=kind;c.activeModalContext=context;stable.patch(dom.$('#modal-content'),'<header><h2>'+esc(title)+'</h2><p>'+esc(subtitle)+'</p></header><div class="modal-body">'+body+'</div><footer>'+footer+'</footer>',{key:kind});dom.$('#modal').showModal();c.refreshLiveControls();}
 };
 function adopt(response){status.revision=response.revision;c.game=E.fromSave(response.save,officers,{isAdmin:control.user?.isAdmin===true});return{ok:true};}
 function serverResponse(options){
  const payload=options.data,existing=receipts.get(payload.requestId);if(existing)return{...copy(existing),idempotent:true};
  const candidate=E.fromSave(c.game.exportSave(),officers,{isAdmin:true}),result=candidate.departEdoSalvo(payload.targets,{troops:payload.troops,tactic:payload.tactic,confirmationKey:payload.confirmationKey});assert(result.ok,result.message);control.commits++;
  const marchIds=result.marches.map(row=>row.id),salvo={requestId:payload.requestId,campaignId:payload.campaignId,targets:copy(payload.targets),troops:result.troops,foodCost:result.foodCost,commandCost:result.commandCost,marchIds,allocations:result.allocations.map((row,index)=>({kind:row.kind,targetId:row.targetId,name:row.name,troops:row.troops,foodCost:row.foodCost,army:row.army,marchId:marchIds[index]})),message:'江戸城から'+marchIds.length+'拠点へ一斉に出陣しました。'};
  const packet={ok:true,user:copy(control.user),revision:status.revision+1,save:JSON.parse(candidate.exportSave()),salvo,result:salvo,marches:result.marches.map(row=>({...copy(row),status:'marching'})),accepted:true,marching:true,idempotent:false};receipts.set(payload.requestId,copy(packet));return packet;
 }
 c.window.SengokuSocial={getUser:()=>control.user,edoSalvoRequest:async(route,options)=>{posts.push({route,options:copy(options)});events.push('post');return control.onPost?control.onPost(route,options):serverResponse(options);}};
 c.window.SengokuWorldClock={ensureFresh:async()=>{control.freshens++;events.push('clock');return control.onFresh?control.onFresh():{ok:true};},accept:()=>events.push('accept-clock')};
 c.window.SengokuCloudSync={getStatus:()=>({...status}),getDevice:()=>({id:'salvo-device'}),pausePolling:()=>{control.pauses++;events.push('pause');return()=>{control.resumes++;events.push('resume');};},
  flushConfirmed:async()=>{control.flushes++;events.push('flush');return control.onFlush?control.onFlush():{ok:true};},
  acceptSnapshot:async(response,options)=>{adoptions.push({response:copy(response),options:copy(options)});events.push('adopt');return control.onAccept?control.onAccept(response):adopt(response);},
  refresh:async()=>{control.refreshes++;events.push('refresh');return control.onRefresh?control.onRefresh():{ok:true};}};
 c.window.SengokuTravelUI={record:march=>records.push(copy(march)),refresh:()=>events.push('travel-refresh')};
 vm.createContext(c);vm.runInContext(['armyPlanScope','edoSalvoPendingKey','pendingEdoSalvo','edoSalvoEntry','edoSalvoHelpers','edoSalvoReviewReason','drawEdoSalvo','openEdoSalvo','updateEdoSalvoInput','reviewEdoSalvo','requestEdoSalvo','confirmEdoSalvo','refreshEdoSalvo'].map(fn).join('\n'),c);
 function prepare(count=5,troops=10003){c.openEdoSalvo();const targets=c.game.edoSalvoTargets().filter(row=>row.ok&&row.kind==='castle').slice(0,count);assert.equal(targets.length,count);for(const target of targets){const node=dom.$('[data-edo-salvo-target="'+target.targetId+'"]');node.checked=true;assert(c.updateEdoSalvoInput(node));}const amount=dom.$('[data-edo-salvo-field="troops"]');amount.value=String(troops);c.updateEdoSalvoInput(amount);c.reviewEdoSalvo();assert(c.activeModalContext.review?.ok);return copy(c.activeModalContext.review);}
 return{c,dom,storage,receipts,posts,events,toasts,records,adoptions,control,status,prepare,serverResponse,adopt};
}

test('selection and the explicit review are read-only and show every allocation beyond three targets',()=>{
 const h=fixture(),before=JSON.stringify(h.c.game.state),review=h.prepare();
 assert.equal(h.posts.length,0);assert.equal(h.control.saves,0);assert.equal(h.control.flushes,0);assert.equal(JSON.stringify(h.c.game.state),before);
 assert.equal(h.dom.$('.edo-salvo-allocations').querySelectorAll('li').length,5);assert.match(h.dom.$('#modal-content').textContent,/5拠点へ同時に出陣/);
 assert.equal(h.dom.$('[data-action="confirm-edo-salvo"]').disabled,false);assert.equal(review.commandCost,5);assert.equal(review.troops,10003);assert.deepEqual(review.allocations.map(row=>row.troops),[2001,2001,2001,2000,2000]);
 assert.equal(new Set(review.allocations.flatMap(row=>row.army)).size,5);assert.match(h.c.edoSalvoEntry(),/open-edo-salvo/);
});

test('fresh confirmation blocks unavailable connection, writer, save, commands, troops and changed identity',async()=>{
 const blockers=[h=>{h.status.linked=false;},h=>{h.status.writable=false;},h=>{h.c.saveEnabled=false;},h=>{h.c.game.state.command=0;},h=>{h.c.game.state.troops--;},h=>{h.c.game.state.resources.rice=0;},h=>{h.c.game.setAdminAccess(false);},h=>{h.c.roleEpoch++;},h=>{h.c.game.state.walking.campaignId='another-campaign';},h=>{h.control.user={id:'other-player'};}];
 for(const block of blockers){const h=fixture();h.prepare();block(h);await h.c.confirmEdoSalvo();assert.equal(h.posts.length,0);assert.equal(h.control.saves,0);assert.equal(h.control.closed,0);assert(h.toasts.some(row=>row.error));}
});

test('one final confirmation locks repeated clicks before clock refresh and sends the exact reviewed body',async()=>{
 const h=fixture(),review=h.prepare(),before=copy(h.c.game.state),clock=deferred(),reply=deferred();h.control.onFresh=()=>clock.promise;h.control.onPost=()=>reply.promise;
 h.control.onFlush=async()=>{h.status.revision=9;return{ok:true};};
 const first=h.c.confirmEdoSalvo();assert(h.c.edoSalvoBusy);await h.c.confirmEdoSalvo();assert.equal(h.control.freshens,1);assert.equal(h.posts.length,0);clock.resolve({ok:true});await until(()=>h.posts.length===1);
 assert(h.c.fieldActionPending);assert.equal(JSON.stringify(h.c.game.state),JSON.stringify(before));await h.c.confirmEdoSalvo();assert.equal(h.posts.length,1);
 const sent=h.posts[0];assert.equal(sent.route,'/edo/salvo');assert.equal(sent.options.method,'POST');assert.equal(sent.options.recovery,false);
 assert.deepEqual(sent.options.data,{campaignId:before.walking.campaignId,targets:review.targets,troops:review.troops,tactic:review.tactic,confirmationKey:review.confirmationKey,requestId:h.c.pendingEdoSalvo().requestId,deviceId:'salvo-device',expectedRevision:9});
 assert(h.events.indexOf('save')<h.events.indexOf('flush'));assert(h.events.indexOf('flush')<h.events.indexOf('post'));
 reply.resolve(h.serverResponse(sent.options));await first;
 assert.equal(h.control.commits,1);assert.equal(h.control.closed,1);assert.equal(h.control.flushes,1);assert.equal(h.c.edoSalvoBusy,false);assert.equal(h.c.fieldActionPending,false);assert.equal(h.control.pauses,h.control.resumes);
 assert.equal(h.c.game.state.troops,before.troops-review.troops);assert.equal(h.c.game.state.command,before.command-review.commandCost);assert.equal(h.c.game.state.resources.rice,before.resources.rice-review.foodCost);assert.equal(h.c.game.getMarchStatuses().length,5);assert.equal(h.records.length,5);assert.equal(h.c.pendingEdoSalvo(),null);assert.equal(h.adoptions.length,1);assert.equal(h.adoptions[0].options.reason,'edo-salvo');assert(h.toasts.some(row=>!row.error&&row.message.includes('5拠点')));
});

test('a changed plan after flushing is rejected before any departure is sent',async()=>{
 const h=fixture();h.prepare();h.control.onFlush=async()=>{h.c.game.state.troops--;return{ok:true};};await h.c.confirmEdoSalvo();assert.equal(h.posts.length,0);assert.equal(h.c.pendingEdoSalvo(),null);assert.equal(h.control.closed,0);assert(h.toasts.some(row=>row.error));assert.equal(h.control.pauses,h.control.resumes);
});

test('a lost response replays the same receipt before any stale save or flush even after writer loss',async()=>{
 const h=fixture(),review=h.prepare(),before=copy(h.c.game.state);let packet;
 h.control.onPost=async(_route,options)=>{packet=h.serverResponse(options);throw Error('返信を受信できませんでした。');};
 h.control.onRefresh=async()=>h.adopt(packet);await h.c.confirmEdoSalvo();assert(h.c.pendingEdoSalvo());assert.equal(h.control.commits,1);assert.equal(h.status.revision,8);assert.equal(h.control.closed,0);assert.equal(h.toasts.filter(row=>!row.error).length,0);
 const first=copy(h.posts[0].options.data),counts={save:h.control.saves,flush:h.control.flushes,fresh:h.control.freshens};h.status.writable=false;h.c.saveEnabled=false;
 h.control.onFresh=()=>assert.fail('Receipt recovery must not fetch time before resending');h.c.save=()=>assert.fail('Receipt recovery must not overwrite the committed save');h.control.onFlush=()=>assert.fail('Receipt recovery must not upload stale progress');
 h.control.onPost=async(_route,options)=>h.serverResponse(options);h.c.openEdoSalvo();assert.equal(h.c.edoSalvoReviewReason(h.c.activeModalContext),'');await h.c.confirmEdoSalvo();
 assert.equal(h.posts.length,2);assert.equal(h.posts[1].options.recovery,true);assert.deepEqual(h.posts[1].options.data,first);assert.deepEqual({save:h.control.saves,flush:h.control.flushes,fresh:h.control.freshens},counts);assert.equal(h.control.commits,1);assert.equal(h.c.pendingEdoSalvo(),null);assert.equal(h.c.game.state.troops,before.troops-review.troops);assert.equal(h.c.game.state.resources.rice,before.resources.rice-review.foodCost);assert.equal(h.c.game.getMarchStatuses().length,5);
});

test('an accepted receipt stays pending until its complete snapshot can be adopted',async()=>{
 const h=fixture();h.prepare();h.control.onAccept=async()=>({ok:false});await h.c.confirmEdoSalvo();
 assert.equal(h.control.closed,0);assert.equal(h.c.pendingEdoSalvo().committed,true);assert.equal(h.c.game.getMarchStatuses().length,0);assert.equal(h.toasts.filter(row=>!row.error).length,0);
 h.control.onPost=async()=>{throw Object.assign(Error('資格を確認しています。'),{status:403});};await h.c.confirmEdoSalvo();assert.equal(h.c.pendingEdoSalvo().committed,true);assert.equal(h.control.closed,0);assert.equal(h.toasts.filter(row=>!row.error).length,0);
 h.control.onPost=async(_route,options)=>h.serverResponse(options);h.control.onAccept=null;await h.c.confirmEdoSalvo();assert.equal(h.c.pendingEdoSalvo(),null);assert.equal(h.control.commits,1);assert.equal(h.control.closed,1);
});

test('snapshot fallback must reach the committed revision before showing success',async()=>{
 const h=fixture();h.prepare();let packet;h.control.onPost=async(_route,options)=>(packet=h.serverResponse(options));h.control.onAccept=async()=>({ok:false});h.control.onRefresh=async()=>h.adopt(packet);await h.c.confirmEdoSalvo();assert.equal(h.control.refreshes,1);assert.equal(h.c.game.getMarchStatuses().length,5);assert.equal(h.c.pendingEdoSalvo(),null);assert.equal(h.control.closed,1);
});

test('partial or inconsistent receipts never adopt progress or discard the pending request',async()=>{
 const corruptions=[
  ['missing snapshot',packet=>{delete packet.save;}],['wrong owner',packet=>{packet.user.id='another-player';}],['wrong campaign',packet=>{packet.save.state.walking.campaignId='another-campaign';}],
  ['wrong request',packet=>{packet.salvo.requestId='wrong-request';}],['wrong target count',packet=>{packet.salvo.commandCost--;}],['wrong target',packet=>{packet.salvo.targets[0].targetId='edo';}],
  ['duplicate march',packet=>{packet.salvo.marchIds[1]=packet.salvo.marchIds[0];}],['missing allocation',packet=>{packet.salvo.allocations.pop();}],['wrong allocation target',packet=>{packet.salvo.allocations[0].targetId='edo';}],
  ['wrong troop total',packet=>{packet.salvo.allocations[0].troops++;}],['wrong food total',packet=>{packet.salvo.allocations[0].foodCost++;}],['wrong reviewed cost',packet=>{packet.salvo.foodCost++;packet.salvo.allocations[0].foodCost++;}],['missing replay flag',packet=>{delete packet.idempotent;}]
 ];
 for(const[name,change]of corruptions){const h=fixture();h.prepare();h.control.onPost=async(_route,options)=>{const packet=h.serverResponse(options);change(packet);return packet;};await h.c.confirmEdoSalvo();assert(h.c.pendingEdoSalvo(),name);assert.equal(h.adoptions.length,0,name);assert.equal(h.control.closed,0,name);assert.equal(h.toasts.filter(row=>!row.error).length,0,name);}
});

test('receipt allocations must match the reviewed troops, per-target cost and commanders',async()=>{
 const corruptions=[
  ['reallocated soldiers',packet=>{packet.salvo.allocations[0].troops++;packet.salvo.allocations[1].troops--;}],
  ['reallocated food',packet=>{packet.salvo.allocations[0].foodCost++;packet.salvo.allocations[1].foodCost--;}],
  ['different commander',packet=>{packet.salvo.allocations[0].army=packet.salvo.allocations[1].army;}]
 ];
 for(const[name,change]of corruptions){const h=fixture();h.prepare();h.control.onPost=async(_route,options)=>{const packet=h.serverResponse(options);change(packet);return packet;};await h.c.confirmEdoSalvo();assert(h.c.pendingEdoSalvo(),name);assert.equal(h.adoptions.length,0,name);assert.equal(h.control.closed,0,name);assert.equal(h.toasts.filter(row=>!row.error).length,0,name);}
});

test('stale identities, roles and campaigns discard in-flight replies without a success message',async()=>{
 for(const change of [h=>{h.control.user={id:'other-player',isAdmin:true};},h=>{h.c.roleEpoch++;},h=>{h.c.game.state.walking.campaignId='another-campaign';}]){
  const h=fixture();h.prepare();const reply=deferred();let packet;h.control.onPost=(_route,options)=>{packet=h.serverResponse(options);return reply.promise;};const task=h.c.confirmEdoSalvo();await until(()=>h.posts.length===1);change(h);reply.resolve(packet);await task;assert.equal(h.adoptions.length,0);assert.equal(h.records.length,0);assert.equal(h.control.closed,0);assert.equal(h.toasts.filter(row=>!row.error).length,0);assert.equal(h.storage.size,1);
 }
});

test('transient failures keep the request while a definite uncommitted rejection permits a new review',async()=>{
 for(const status of [401,408,429,500,403]){const h=fixture();h.prepare();h.control.onPost=async()=>{throw Object.assign(Error('受付を確認してください。'),{status,code:'SERVER_REJECTED'});};await h.c.confirmEdoSalvo();assert.equal(Boolean(h.c.pendingEdoSalvo()),status!==403,String(status));assert.equal(h.control.closed,0);assert.equal(h.toasts.filter(row=>!row.error).length,0);}
});

test('receipt storage failure prevents transmission and unlocks the review for correction',async()=>{
 const h=fixture();h.prepare();h.control.onStore=()=>{throw Error('保存領域がありません。');};await h.c.confirmEdoSalvo();assert.equal(h.posts.length,0);assert.equal(h.control.closed,0);assert.equal(h.c.edoSalvoBusy,false);assert.equal(h.c.fieldActionPending,false);assert.equal(h.control.pauses,h.control.resumes);assert(h.c.activeModalContext.error);
});

test('malformed persisted reviews cannot masquerade as a recoverable confirmed order',async()=>{
 const h=fixture();h.prepare();h.control.onPost=async()=>{throw Error('返信待ち');};await h.c.confirmEdoSalvo();const original=copy(h.c.pendingEdoSalvo()),key=h.c.edoSalvoPendingKey(original.playerId,original.campaignId);assert(original.review.ok);
 const corruptions=[row=>{delete row.review;},row=>{row.review=null;},row=>{row.review.confirmationKey='different-review';},row=>{row.review.targets[0].targetId='edo';},row=>{row.review.troops++;},row=>{row.review.tactic='ambush';},row=>{delete row.review.foodCost;},row=>{row.review.foodCost=-1;},row=>{row.review.ok=false;}];
 for(const change of corruptions){const row=copy(original);change(row);h.storage.set(key,JSON.stringify(row));assert.equal(h.c.pendingEdoSalvo(),null);}
 h.storage.set(key,JSON.stringify(original));assert.equal(h.c.pendingEdoSalvo().requestId,original.requestId);assert.equal(h.posts.length,1);
});

test('programmatic clear resets preserved DOM checkbox state and input refresh retains focus',()=>{
 const h=fixture();h.c.openEdoSalvo();const target=h.c.game.edoSalvoTargets().find(row=>row.ok),node=h.dom.$('[data-edo-salvo-target="'+target.targetId+'"]');node.checked=true;h.c.updateEdoSalvoInput(node);assert(node.checked);
 const start=source.indexOf("    case 'edo-salvo-max':case 'edo-salvo-clear':"),end=source.indexOf('\n    case ',start+1);assert(start>=0&&end>start);vm.runInContext("(()=>{const a='edo-salvo-clear';switch(a){"+source.slice(start,end)+'}})()',h.c);
 assert.equal(h.c.activeModalContext.draft.targets.length,0);assert.strictEqual(h.dom.$('[data-edo-salvo-target="'+target.targetId+'"]'),node);assert.equal(node.checked,false);
 const input=h.dom.$('[data-edo-salvo-field="troops"]');input.value='12345';input.focus();h.dom.$('#modal-content').scrollTop=180;h.c.updateEdoSalvoInput(input);h.c.game.state.resources.rice++;h.c.drawEdoSalvo();assert.strictEqual(h.dom.$('[data-edo-salvo-field="troops"]'),input);assert.equal(input.value,'12345');assert.strictEqual(h.dom.doc.activeElement,input);assert.equal(h.dom.$('#modal-content').scrollTop,180);assert.equal(h.posts.length,0);
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' Edo salvo application checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
