const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

const OWNER='u_operator_fixture',TARGET='u_cloistered_fixture',TOKEN='o'.repeat(64),CODE='ABCD2345EFGH';
const target={id:TARGET,name:'検証用の法皇',title:'法皇',homeCastleName:'仙洞御所',hasCloudSave:true};
const serverNow='2000-01-01T00:00:00.000Z',expiresAt='2000-01-01T00:10:00.000Z';
const route='/admin/cloistered-recovery';
let passed=0;
const response=(body,status=200)=>({ok:status>=200&&status<300,status,json:async()=>body});
function fixture(){
 const calls=[],feedback=[],copied=[],blobs=[],timers=new Map(),storage=new Map([['sengoku-online-identity-v1',JSON.stringify({id:OWNER,token:TOKEN})]]);
 let handler=null,now=1000,timerId=0;
 const node=()=>({innerHTML:'',textContent:'',inert:false,isConnected:true,dataset:{},classList:{toggle(){}},focus(){},querySelector(){return null;},querySelectorAll(){return[];}});
 const body=node(),tabs=node(),confirm=node(),secretHost=node();confirm.querySelector=()=>node();
 const dialog={open:true,querySelector:s=>s==='#social-tabs'?tabs:s==='#social-confirm-host'?confirm:s==='[data-cloistered-recovery]'?secretHost:null,querySelectorAll:()=>[],showModal(){this.open=true;},close(){this.open=false;},remove(){}};
 const doc={readyState:'loading',hidden:false,activeElement:null,addEventListener(){},removeEventListener(){},createElement:()=>({click(){}})};
 class TestURL extends URL{}TestURL.createObjectURL=blob=>{blobs.push(blob);return'blob:synthetic';};TestURL.revokeObjectURL=()=>{};
 const user=()=>({id:OWNER,name:'検証用の江戸城運営',isAdmin:true,isStaff:false,isDeputy:false,isSecondaryOperator:false,isSento:false});
 const context={console,URL:TestURL,URLSearchParams,AbortController,Blob,TypeError,crypto:crypto.webcrypto,document:doc,performance:{now:()=>now},location:{origin:'https://fixture.invalid'},
  setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  navigator:{clipboard:{writeText:async value=>copied.push(value)}},SENGOKU_API_BASE:'https://fixture.invalid',
  SengokuCloudSync:{getStatus:()=>({ready:true,linked:true,writable:true}),stop(){},flush:async()=>({ok:true}),start(){throw Error('Recovery issue must not connect the operator to another identity');}},
  SengokuBridge:{setRoleAccess(){},setSyncAccess(){},toast:(message,error)=>feedback.push({message,error})},
  fetch:async(url,options)=>{const name=new URL(url).pathname.replace('/api/v1',''),call={route:name,method:options.method,headers:options.headers,body:options.body?JSON.parse(options.body):null,url};calls.push(call);if(handler)return handler(call);if(name===route)return response(options.method==='GET'?{ok:true,target,available:true,serverNow}:{ok:true,target,code:CODE,expiresAt,serverNow,idempotent:false});if(name==='/me')return response({ok:true,user:user(),friends:[],requests:[]});if(name.startsWith('/chat'))return response({ok:true,messages:[]});return response({ok:true});}
 };
 context.window=context;vm.createContext(context);
 let source=fs.readFileSync(path.join(__dirname,'../social.js'),'utf8');
 source=source.replace('global.SengokuSocial={open','global.__cloisteredTest={s,click,adminView,cloisteredRecoveryView,canManageCloisteredRecovery,loadCloisteredRecovery,cloisteredRecoveryConfirmation,copyCloisteredRecoveryCode,clearCloisteredRecovery,expireCloisteredRecovery,acceptUser,installIdentity,selectTab,close,socialDialogClosed,visibility,dispose,render,markAccountBanned,markAccountAccessChanged,setUI:(d,b)=>{dialog=d;body=b;},stage:()=>cloisteredRecovery,setEpoch:()=>{authEpoch++;}};global.SengokuSocial={open');
 vm.runInContext(source,context);const t=context.__cloisteredTest;
 Object.assign(t.s,{identity:{id:OWNER,token:TOKEN},user:user(),open:true,connected:true,tab:'admin',adminSection:'cloistered-recovery',configLoaded:true});t.setUI(dialog,body);
 const click=async(command,id)=>{const button={dataset:{social:command,id},disabled:false,isConnected:true};await t.click({target:{closest:selector=>selector==='[data-social]'?button:null}});};
 return{t,context,dialog,body,tabs,confirm,secretHost,calls,feedback,copied,blobs,timers,storage,click,user,handler:fn=>{handler=fn;},advance:ms=>{now+=ms;},clear:()=>t.clearCloisteredRecovery()};
}
async function scope(name,run){const f=fixture();try{await run(f);passed++;console.log('PASS '+name);}finally{f.clear();}}

(async()=>{
 await scope('only a verified primary operator sees or can load the recovery section',async f=>{
  assert.match(f.t.adminView(),/法皇アカウントの復帰/);
  const original={...f.t.s.user};
  for(const change of [{isAdmin:false},{isAdmin:false,isDeputy:true},{isAdmin:false,isSecondaryOperator:true,canAdminAll:true},{isAdmin:false,isStaff:true},{id:'u_different'},{canOperate:false},{isBanned:true}]){
   f.t.s.user={...original,...change};f.t.s.adminSection='cloistered-recovery';
   assert.equal(f.t.canManageCloisteredRecovery(),false);assert.doesNotMatch(f.t.adminView(),/法皇アカウントの復帰/);
   await assert.rejects(f.t.loadCloisteredRecovery());assert.equal(f.calls.length,0);
  }
  f.t.s.user=original;f.t.s.identity=null;assert.equal(f.t.canManageCloisteredRecovery(),false);await assert.rejects(f.t.loadCloisteredRecovery());assert.equal(f.calls.length,0);
 });

 await scope('preview and explicit confirmation preserve the operator and do not redeem the code',async f=>{
  const before=[...f.storage];f.t.s.adminSection='chat';await f.click('admin-section','cloistered-recovery');
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].method,'GET');assert.match(f.body.innerHTML,/検証用の法皇/);assert.match(f.body.innerHTML,new RegExp(TARGET));
  await f.click('cloistered-recovery-issue');assert.equal(f.calls.length,1);assert.match(f.confirm.innerHTML,/この法皇の復帰コードを発行しますか/);
  assert.match(f.confirm.innerHTML,new RegExp(TARGET));assert.doesNotMatch(f.confirm.innerHTML,new RegExp(CODE+'|'+TOKEN));
  await f.click('confirm-yes');assert.equal(f.calls.length,2);const sent=f.calls[1];assert.equal(sent.method,'POST');
  assert.deepEqual(Object.keys(sent.body).sort(),['confirmed','confirmedPlayerId','requestId']);assert.equal(sent.body.confirmedPlayerId,TARGET);assert.equal(sent.body.confirmed,true);assert.match(sent.body.requestId,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.equal(sent.headers.Authorization,'Bearer '+TOKEN);assert.deepEqual([...f.storage],before);assert.equal(f.t.s.identity.id,OWNER);assert.equal(f.t.s.user.isAdmin,true);
  assert(f.calls.every(c=>c.route===route));assert.match(f.body.innerHTML,/ABCD-2345-EFGH/);assert.match(f.body.innerHTML,/接続したまま/);assert.match(f.body.innerHTML,/同じブラウザーの通常の別タブは使わない/);assert.match(f.body.innerHTML,/サーバーの進行で接続/);
  assert.equal(f.copied.length,0);assert.equal(f.blobs.length,0);assert(!JSON.stringify(f.t.s).includes(CODE));assert(!JSON.stringify(f.feedback).includes(CODE));assert(!JSON.stringify(f.calls).includes(CODE));
  await f.click('cloistered-recovery-copy');assert.deepEqual(f.copied,[CODE]);assert(!JSON.stringify(f.feedback).includes(CODE));
 });

 await scope('lost response retries the same receipt only after the operator requests it',async f=>{
  const before=[...f.storage];let posts=0;
  f.handler(call=>call.method==='GET'?response({ok:true,target,available:true,serverNow}):++posts===1?Promise.reject(new TypeError('synthetic lost response')):response({ok:true,target,code:CODE,expiresAt,serverNow,idempotent:true}));
  await f.t.loadCloisteredRecovery();const first=f.t.cloisteredRecoveryConfirmation();await assert.rejects(first.onConfirm(),/同じ発行を再確認/);
  assert.equal(posts,1);assert.equal(f.t.stage().code,'');assert.match(f.body.innerHTML,/同じ発行を再確認/);
  const id=f.t.stage().pending.requestId;assert(!JSON.stringify([...f.storage]).includes(id));
  await f.t.cloisteredRecoveryConfirmation().onConfirm();assert.equal(posts,2);assert.equal(f.calls[1].body.requestId,f.calls[2].body.requestId);assert.equal(f.t.stage().code,CODE);assert.deepEqual([...f.storage],before);
 });

 for(const change of ['close','native close','section','tab','hidden','role','identity','ban','pending','dispose'])await scope('an in-flight issue cannot survive '+change,async f=>{
  await f.t.loadCloisteredRecovery();let release;
  f.handler(call=>call.route===route?new Promise(resolve=>{release=resolve;}):response({ok:true,user:f.user(),friends:[],requests:[]}));
  const pending=f.t.cloisteredRecoveryConfirmation().onConfirm();assert(release);const stage=f.t.stage();
  if(change==='close')f.t.close();
  else if(change==='native close'){f.dialog.open=false;f.t.socialDialogClosed();}
  else if(change==='section')await f.click('admin-section','announcement');
  else if(change==='tab')await f.t.selectTab('recovery');
  else if(change==='hidden'){f.context.document.hidden=true;f.t.visibility();}
  else if(change==='role')f.t.acceptUser({...f.user(),isAdmin:false,isSecondaryOperator:true},{fromSync:true});
  else if(change==='identity'){f.t.setEpoch();f.t.s.identity={id:'u_next',token:'x'.repeat(64)};f.t.render();}
  else if(change==='ban')f.t.markAccountBanned({id:OWNER});
  else if(change==='pending')f.t.markAccountAccessChanged();
  else await f.t.dispose();
  release(response({ok:true,target,code:CODE,expiresAt,serverNow,idempotent:false}));await assert.rejects(pending,error=>error.code==='STALE_IDENTITY');
  assert.equal(f.t.stage(),null);assert.equal(stage.code,'');assert.equal(stage.pending,null);assert.doesNotMatch(f.body.innerHTML,/ABCD-2345-EFGH/);assert.equal(f.copied.length,0);
 });

 await scope('already visible codes are removed on dialog close and role loss',async f=>{
  await f.t.loadCloisteredRecovery();await f.t.cloisteredRecoveryConfirmation().onConfirm();const stage=f.t.stage();f.secretHost.textContent=CODE;
  f.dialog.open=false;f.t.socialDialogClosed();assert.equal(stage.code,'');assert.equal(f.t.stage(),null);assert.equal(f.secretHost.textContent,'');assert.equal(f.timers.size,0);
 });

 await scope('returning from another browser restores a visible preview action without reissuing',async f=>{
  await f.t.loadCloisteredRecovery();await f.t.cloisteredRecoveryConfirmation().onConfirm();const posts=f.calls.filter(c=>c.method==='POST').length;
  f.context.document.hidden=true;f.t.visibility();assert.equal(f.t.stage(),null);
  f.body.innerHTML='';f.context.document.hidden=false;f.t.visibility();
  assert.match(f.body.innerHTML,/法皇の登録を再確認/);assert.doesNotMatch(f.body.innerHTML,/ABCD-2345-EFGH/);assert.equal(f.calls.filter(c=>c.method==='POST').length,posts);
  await Promise.resolve();await Promise.resolve();
 });

 await scope('server expiry is measured relative to serverNow despite a skewed local calendar',async f=>{
  await f.t.loadCloisteredRecovery();await f.t.cloisteredRecoveryConfirmation().onConfirm();assert.equal(f.t.stage().code,CODE);assert.match(f.body.innerHTML,/ABCD-2345-EFGH/);
  const stage=f.t.stage();f.advance(600001);f.t.expireCloisteredRecovery(stage);assert.equal(stage.code,'');assert.equal(stage.ended,true);assert.doesNotMatch(f.body.innerHTML,/ABCD-2345-EFGH/);assert.match(f.body.innerHTML,/対象を再確認して新しいコードを準備/);
  await assert.rejects(f.t.copyCloisteredRecoveryCode());assert.equal(f.copied.length,0);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
 });

 await scope('consumed or expired receipt requires an explicit target refresh and fresh confirmation',async f=>{
  let posts=0;f.handler(call=>call.method==='GET'?response({ok:true,target,available:true,serverNow}):++posts===1?response({ok:false,error:{code:'CLOISTERED_RECOVERY_EXPIRED',message:'expired'}},410):response({ok:true,target,code:CODE,expiresAt,serverNow,idempotent:false}));
  await f.t.loadCloisteredRecovery();await assert.rejects(f.t.cloisteredRecoveryConfirmation().onConfirm(),/使用済み/);assert.equal(posts,1);assert.equal(f.t.stage().pending,null);assert.throws(()=>f.t.cloisteredRecoveryConfirmation());
  await f.click('cloistered-recovery-refresh');assert.equal(posts,1);await f.t.cloisteredRecoveryConfirmation().onConfirm();assert.equal(posts,2);
  const sent=f.calls.filter(c=>c.method==='POST');assert.notEqual(sent[0].body.requestId,sent[1].body.requestId);
 });

 await scope('a mismatched target never exposes its code or changes the operator identity',async f=>{
  await f.t.loadCloisteredRecovery();f.handler(()=>response({ok:true,target:{...target,id:'u_wrong'},code:CODE,expiresAt,serverNow}));
  await assert.rejects(f.t.cloisteredRecoveryConfirmation().onConfirm());assert.equal(f.t.stage().code,'');assert.equal(f.t.stage().available,false);assert.doesNotMatch(f.body.innerHTML,/ABCD-2345-EFGH/);assert.equal(f.t.s.identity.id,OWNER);assert.equal(f.copied.length,0);
 });

 for(const scenario of ['absent','no save','unavailable'])await scope('a target '+scenario+' cannot be issued a code',async f=>{
  f.handler(()=>response({ok:true,target:scenario==='absent'?null:{...target,hasCloudSave:scenario!=='no save'},available:scenario!=='unavailable',serverNow}));
  await f.t.loadCloisteredRecovery();assert.throws(()=>f.t.cloisteredRecoveryConfirmation());assert.equal(f.calls.length,1);
  if(scenario==='no save')assert.match(f.body.innerHTML,/法皇の登録は残っています/);
 });

 await scope('target names are escaped and secrets never enter links or data attributes',async f=>{
  const htmlTarget={...target,name:'<img src=x onerror=alert(1)>'};f.handler(call=>response(call.method==='GET'?{ok:true,target:htmlTarget,available:true,serverNow}:{ok:true,target:htmlTarget,code:CODE,expiresAt,serverNow}));
  await f.t.loadCloisteredRecovery();assert.doesNotMatch(f.body.innerHTML,/<img src=x/);assert.match(f.body.innerHTML,/&lt;img/);
  await f.t.cloisteredRecoveryConfirmation().onConfirm();assert.doesNotMatch(f.body.innerHTML,/(?:href|data-[^= ]+)="[^"]*(?:ABCD|2345|EFGH)/);assert.doesNotMatch(f.body.innerHTML,new RegExp(TOKEN));
 });

 await scope('disconnect warns about losing all identity copies and exports without logging out',async f=>{
  const before=f.storage.get('sengoku-online-identity-v1');await f.click('logout');
  assert.match(f.confirm.innerHTML,/全端末で解除/);assert.match(f.confirm.innerHTML,/ゲームセーブだけでは/);assert.match(f.confirm.innerHTML,/解除前に領主データを書き出す/);
  await f.click('identity-export');assert.equal(f.t.s.identity.id,OWNER);assert.equal(f.storage.get('sengoku-online-identity-v1'),before);assert.equal(f.blobs.length,1);
  const exported=JSON.parse(await f.blobs[0].text());assert.equal(exported.id,OWNER);assert.equal(exported.token,TOKEN);
  await f.click('confirm-yes');assert.equal(f.storage.has('sengoku-online-identity-v1'),false);assert.equal(f.t.s.identity,null);assert(!JSON.stringify([...f.storage]).includes(TOKEN));
 });

 console.log(JSON.stringify({passed,network:'mock only',productionMutations:0}));
})().catch(error=>{console.error(error);process.exitCode=1;});
