/* Private fixture only: never sends requests to real players. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { documentFixture, storageFixture } = require('./test-events-ui.cjs');
const source = fs.readFileSync(require.resolve('../shogunate-gosanke.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const OWNER = 'u_' + '1'.repeat(32), MEMBER = 'u_' + '2'.repeat(32), OTHER = 'u_' + '3'.repeat(32), RIGHT = 'sg_' + 'a'.repeat(32);
const NOW = Date.parse('2026-12-04T03:00:00Z'), TERM = 15 * 86400000;
const access = (playerId = OWNER) => ({ playerId, user:{id:playerId,name:'試験領主'},epoch:1,accountEpoch:1,privilegeEpoch:1,pending:false,banned:false,connected:true,writable:true });
function view(role = 'shogun') {
  const government = {id:RIGHT,name:'試験幕府',ownerId:OWNER,ownerName:'試験将軍',openedAt:NOW-1000,expiresAt:NOW-1000+TERM};
  return {version:1,available:true,reason:null,serverNow:NOW,government,governments:[copy(government)],role,house:role==='gosanke'?'owari':null,revision:0,members:role==='gosanke'?[{house:'owari',title:'尾張家',playerId:MEMBER,name:'候補一',appointedAt:NOW-500}]:[],candidates:role==='shogun'?[{id:MEMBER,name:'候補一'},{id:OTHER,name:'候補二'}]:[],nextCursor:null};
}
function unavailable() { return {version:1,available:false,reason:'この幕府の任命は終了しました。',serverNow:NOW,government:null,governments:[],role:null,house:null,revision:0,members:[],candidates:[],nextCursor:null}; }
const deferred = () => { let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject}; };
const drain = async () => {for(let i=0;i<30;i++)await Promise.resolve();};
function setup({context=access(),snapshot=view(),storage=storageFixture(),server=null}={}) {
  let who=copy(context),handler=null,sequence=0,elapsed=0,tick=null;
  const {doc,entry}=documentFixture(),calls=[],toasts=[],opened=[];doc.body.appendChild=node=>doc.body.append(node);
  server ||= {snapshot:copy(snapshot),receipts:new Map(),commits:0};
  function response(query='') {
    const result=copy(server.snapshot);result.serverNow=NOW+elapsed;
    if(result.government&&result.government.expiresAt<=result.serverNow)return {...unavailable(),serverNow:result.serverNow};
    if(result.role==='shogun')result.candidates=result.candidates.filter(person=>(!query||person.name.includes(query))&&!result.members.some(member=>member.playerId===person.id));
    return result;
  }
  const base=async(route,opts={})=>{
    const url=new URL(route,'https://local.invalid');
    if(opts.method!=='POST')return {ok:true,gosanke:response(url.searchParams.get('q')||'')};
    assert(['/shogunate/gosanke/appoint','/shogunate/gosanke/dismiss'].includes(url.pathname));
    assert.deepEqual(Object.keys(opts.data).sort(),['expectedRevision','governmentId','house','requestId','targetPlayerId']);
    const record=opts.data,old=server.receipts.get(record.requestId);if(old)return {ok:true,idempotent:true,receipt:copy(old),gosanke:response()};
    if(record.expectedRevision!==server.snapshot.revision)throw Object.assign(Error('名簿が変わりました。'),{status:409,code:'GOSANKE_CHANGED'});
    const action=url.pathname.endsWith('/appoint')?'appoint':'dismiss',person=server.snapshot.candidates.find(p=>p.id===record.targetPlayerId)||{name:'候補一'};
    if(action==='appoint')server.snapshot.members.push({house:record.house,title:{owari:'尾張家',kii:'紀伊家',mito:'水戸家'}[record.house],playerId:record.targetPlayerId,name:person.name,appointedAt:NOW+elapsed});
    else server.snapshot.members=server.snapshot.members.filter(member=>member.house!==record.house);
    server.snapshot.revision++;server.commits++;
    const receipt={id:record.requestId,action,governmentId:record.governmentId,house:record.house,targetPlayerId:record.targetPlayerId,name:person.name,at:NOW+elapsed};
    server.receipts.set(record.requestId,copy(receipt));return {ok:true,idempotent:false,receipt,gosanke:response()};
  };
  const scope={console,Date,Intl,JSON,Math,Promise,Object,Set,Map,document:doc,localStorage:storage,performance:{now:()=>elapsed},crypto:{randomUUID:()=>'gosanke_request_'+ ++sequence},setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{tick=null;},
    SengokuBridge:{getExpansionAccess:()=>copy(who),toast:(...args)=>toasts.push(args),playInterfaceSound(){}},SengokuSocial:{expansionRequest:(route,opts={})=>{calls.push({route,opts:copy(opts),owner:who.playerId});return handler?handler(route,opts,base):base(route,opts);}},SengokuGovernment:{open:(...args)=>{opened.push(copy(args));return true;}},SengokuShogunate:{open(){}}};
  scope.window=scope;vm.createContext(scope);vm.runInContext(source,scope);
  const api=scope.SengokuGosanke,get=selector=>doc.querySelector(selector);
  const click=(action,player)=>{const node=doc.querySelectorAll('[data-gosanke="'+action+'"]').find(node=>!player||node.getAttribute('data-player')===player);assert(node,'Missing '+action);get('.gosanke-dialog').dispatch('click',node);};
  return {api,scope,doc,entry,get,click,calls,server,storage,toasts,opened,base,posts:()=>calls.filter(call=>call.opts.method==='POST'),setHandler:fn=>{handler=fn;},setContext:value=>{who=copy(value);},advance:ms=>{elapsed+=ms;tick?.();},hasTimer:()=>Boolean(tick)};
}
const tests=[],test=(name,run)=>tests.push([name,run]);
test('verified roster strips private fields and rejects invalid roles, duplicate seats and duplicate people',()=>{
  const s=setup(),raw=view();raw.secret='PRIVATE';raw.government.isAdmin=true;raw.members=[{house:'owari',title:'尾張家',playerId:MEMBER,name:'候補一',appointedAt:NOW,secret:'PRIVATE'}];
  assert(s.api.cleanData(raw));assert(!JSON.stringify(s.api.cleanData(raw)).includes('PRIVATE'));assert(!('isAdmin' in s.api.cleanData(raw).government));
  for(const change of [v=>v.members.push({...v.members[0]}),v=>v.members.push({...v.members[0],house:'kii'}),v=>v.role='admin',v=>v.government.expiresAt++,v=>v.members[0].house='unknown',v=>v.revision=-1,v=>v.role='gosanke']){const bad=copy(raw);change(bad);assert.equal(s.api.cleanData(bad),null);}
});
test('guests, banned, pending and mismatched identities cannot read a private roster',async()=>{
  for(const extra of [{user:null},{pending:true},{banned:true},{user:{id:OTHER}}]){const s=setup({context:{...access(),...extra}});assert.equal(await s.api.open(),false);assert.equal(s.calls.length,0);assert.equal(s.get('.gosanke-dialog'),null);}
});
test('ordinary players without their own government can open the entry but receive no appointment controls',async()=>{
  const s=setup({context:access(OTHER),snapshot:unavailable()});assert(await s.api.open());assert(s.get('.gosanke-empty'));assert.equal(s.get('[data-gosanke="appoint"]'),null);assert.equal(s.api.prepare('appoint','owari',MEMBER),false);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);s.api.close();
});
test('appointed members can open their delegated government without receiving nomination or dismissal controls',async()=>{
  const s=setup({context:access(MEMBER),snapshot:view('gosanke')});assert(await s.api.open());assert.equal(s.get('[data-gosanke-search]'),null);assert.equal(await s.api.search('候補'),false);assert.equal(s.api.prepare('dismiss','owari',MEMBER),false);assert(s.get('.gosanke-delegation').textContent.includes('費用は実行者本人の資源'));assert(s.api.openGovernance());assert.deepEqual(s.opened,[['shogunate',{governmentId:RIGHT}]]);assert.equal(s.get('.gosanke-dialog'),null);assert.equal(s.posts().length,0);
});
test('search, candidate selection and confirmation name the household before any appointment request',async()=>{
  const s=setup();assert(await s.api.open());assert.equal(s.posts().length,0);assert(await s.api.search('候補一'));assert(s.calls.at(-1).route.includes('q='+encodeURIComponent('候補一')));assert(s.api.prepare('appoint','owari',MEMBER));
  const copyText=s.get('.gosanke-confirm').textContent;assert(copyText.includes('候補一'));assert(copyText.includes('尾張家'));assert(copyText.includes('費用は実行した領主本人'));assert.equal(s.posts().length,0);
  assert(await s.api.confirm());assert.equal(s.posts().length,1);assert.equal(s.server.commits,1);assert.equal(s.api.getState().pending,null);assert.equal(s.api.getState().data.members[0].playerId,MEMBER);assert(s.api.getState().message.includes('尾張家に任命'));assert.equal(s.api.prepare('appoint','kii',MEMBER),false);
  assert(s.api.prepare('dismiss','owari',MEMBER));assert(await s.api.confirm());assert.equal(s.server.commits,2);assert.equal(s.api.getState().data.members.length,0);s.api.close();
});
test('occupied households and one person in two houses cannot be silently replaced',async()=>{
  const snapshot=view();snapshot.members=[{house:'owari',title:'尾張家',playerId:MEMBER,name:'候補一',appointedAt:NOW}];const s=setup({snapshot});await s.api.open();assert(await s.api.search('候補'));assert.equal(s.api.prepare('appoint','owari',OTHER),false);assert.equal(s.api.prepare('appoint','kii',MEMBER),false);assert.equal(s.api.prepare('dismiss','owari',OTHER),false);assert.equal(s.posts().length,0);s.api.close();
});
test('response loss survives reload and reuses the same operation without appointing twice',async()=>{
  const s=setup();await s.api.open();await s.api.search('候補一');let lost=false;s.setHandler(async(route,opts,base)=>{const result=await base(route,opts);if(opts.method==='POST'&&!lost){lost=true;throw Error('Response lost');}return result;});
  s.api.prepare('appoint','owari',MEMBER);assert.equal(await s.api.confirm(),false);assert.equal(s.server.commits,1);const original=copy(s.posts()[0].opts.data);assert(s.api.getState().pending);s.api.close();
  const restored=setup({server:s.server,storage:s.storage});await restored.api.open();assert(restored.api.getState().pending);assert(await restored.api.retry());assert.deepEqual(restored.posts()[0].opts.data,original);assert.equal(s.server.commits,1);assert.equal(restored.api.getState().pending,null);assert(restored.api.getState().message.includes('実行済み'));restored.api.close();
});
test('double confirmation cannot create a second request',async()=>{
  const s=setup(),wait=deferred();await s.api.open();await s.api.search('候補');s.setHandler((route,opts,base)=>opts.method==='POST'?wait.promise:base(route,opts));s.api.prepare('appoint','owari',MEMBER);const first=s.api.confirm();assert.equal(await s.api.confirm(),false);assert.equal(s.api.prepare('appoint','kii',OTHER),false);assert.equal(s.posts().length,1);wait.resolve(await s.base(s.posts()[0].route,s.posts()[0].opts));assert(await first);assert.equal(s.server.commits,1);s.api.close();
});
test('storage failure prevents appointments, including silent dropped writes',async()=>{
  for(const silent of [false,true]){const storage=storageFixture();storage.setItem=()=>{if(!silent)throw Error('Storage blocked');};const s=setup({storage});await s.api.open();s.api.prepare('appoint','owari',MEMBER);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);assert(s.api.getState().error);s.api.close();}
});
test('revocation or expiry clears the confirmation and prevents a stale request',async()=>{
  const s=setup();await s.api.open();s.api.prepare('appoint','owari',MEMBER);s.server.snapshot=unavailable();await s.api.refresh();assert.equal(s.api.getState().confirmation,null);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);s.api.close();
  const t=setup();await t.api.open();t.api.prepare('appoint','owari',MEMBER);t.advance(TERM);await drain();assert.equal(t.api.getState().confirmation,null);assert.equal(await t.api.confirm(),false);assert.equal(t.posts().length,0);assert.equal(t.api.getState().data.available,false);t.api.close();
});
test('identity change during a read or mutation closes the dialog and cannot expose old results',async()=>{
  const s=setup(),read=deferred();s.setHandler(()=>read.promise);const opening=s.api.open();s.setContext(access(OTHER));read.resolve({ok:true,gosanke:view()});assert.equal(await opening,false);assert.equal(s.api.getState().data,null);assert.equal(s.get('.gosanke-dialog'),null);
  const t=setup(),post=deferred();await t.api.open();t.setHandler((route,opts,base)=>opts.method==='POST'?post.promise:base(route,opts));t.api.prepare('appoint','owari',MEMBER);const writing=t.api.confirm();const request=copy(t.posts()[0]);t.setContext(access(OTHER));post.resolve(await t.base(request.route,request.opts));assert.equal(await writing,false);assert.equal(t.api.getState().data,null);assert.equal(t.api.getState().message,'');assert(t.storage.getItem('sengoku-gosanke-pending-v1:'+OWNER));
});
test('a changed roster cannot retain a previously reviewed appointment',async()=>{
  const s=setup();await s.api.open();s.api.prepare('appoint','owari',MEMBER);s.server.snapshot.revision++;await s.api.refresh();assert.equal(s.api.getState().confirmation,null);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);s.api.close();
});
test('malformed receipts stay pending while definitive rejection clears pending and refreshes',async()=>{
  for(const code of ['malformed','GOSANKE_CHANGED','GOSANKE_OCCUPIED','retryable']){const s=setup();await s.api.open();s.api.prepare('appoint','owari',MEMBER);s.setHandler(async(route,opts,base)=>{if(opts.method!=='POST')return base(route,opts);if(code==='malformed'){const result=await base(route,opts);result.receipt.governmentId='sg_'+'b'.repeat(32);return result;}throw Object.assign(Error('名簿を確認してください。'),{status:409,code:code==='retryable'?'GOSANKE_CHANGED':code,retryable:code==='retryable'});});assert.equal(await s.api.confirm(),false);assert.equal(Boolean(s.api.getState().pending),code==='malformed'||code==='retryable');assert(s.api.getState().error);s.api.close();}
});
test('names are escaped and an invalid owner binding cannot grant another player shogun controls',async()=>{
  const snapshot=view();snapshot.government.name='<img src=x onerror=evil()>';snapshot.candidates[0].name='<script>evil()</script>';const s=setup({snapshot});await s.api.open();await s.api.search('<script>');assert.equal(s.get('img'),null);assert.equal(s.get('script'),null);assert(s.get('.gosanke-content').textContent.includes('<img'));s.api.close();
  const invalid=setup({context:access(OTHER)});assert.equal(await invalid.api.open(),false);assert.equal(invalid.api.getState().data,null);assert.equal(invalid.get('[data-gosanke="appoint"]'),null);invalid.api.close();
});
test('Escape returns focus and releases polling without discarding an uncertain operation',async()=>{
  const s=setup();await s.api.open();s.setHandler(()=>{throw Error('Network disconnected');});s.api.prepare('appoint','owari',MEMBER);await s.api.confirm();assert(s.api.getState().pending);s.get('.gosanke-dialog').dispatch('cancel');assert.equal(s.get('.gosanke-dialog'),null);assert.equal(s.doc.activeElement,s.entry);assert.equal(s.hasTimer(),false);assert(s.api.getState().pending);
});
if(require.main===module)(async()=>{for(const [name,run] of tests){await run();console.log('PASS '+name);}console.log(tests.length+' gosanke UI scenarios passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={view,access,unavailable,setup};
