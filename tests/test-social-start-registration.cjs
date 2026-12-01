'use strict';
// Exercise the real registration form/transport with synthetic identities only.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8');
const SAVE='sengoku-tento-save-v2',IDENTITY='sengoku-online-identity-v1';
function fixture({started=false,clan='織田家',home='kiyosu',secondary=false}={}){
 const state={clan,home,army:['nobunaga']},before=JSON.stringify(state),storage=new Map(started?[[SAVE,before]]:[]),requests=[],notices=[],roles=[];
 const form={id:'social-register-form',values:{name:'名前だけの領主',clan:'織田家'},querySelector:()=>button},button={disabled:false,isConnected:true};
 let fail=false,stateReads=0,user=null;
 const context={console,URL,URLSearchParams,AbortController,crypto:crypto.webcrypto,setTimeout:()=>1,clearTimeout(){},
  document:{readyState:'loading',hidden:false,addEventListener(){},removeEventListener(){}},
  FormData:class{constructor(node){this.values=node.values;}get(key){return this.values[key]??null;}},
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  SENGOKU_API_BASE:'https://api.example.invalid',SENGOKU_OFFICERS:[{id:'nobunaga',name:'織田信長',clan:'織田家'}],
  SengokuBridge:{hasStarted:()=>started,getState:()=>{stateReads++;return state;},getLocalCommander:()=>({officerId:'nobunaga',rank:'A'}),setRoleAccess:value=>roles.push({...value}),setSyncAccess(){},toast:(message,error)=>notices.push({message,error})},
  SengokuCloudSync:{start(){},stop(){},getDevice:()=>({id:'device',name:'検証端末'}),getStatus:()=>({linked:Boolean(user),ready:true,writable:true})},
  fetch:async(url,options)=>{
   const payload=options.body?JSON.parse(options.body):null;requests.push({path:new URL(url).pathname,method:options.method,payload});let result;
   if(url.endsWith('/session')){
    if(fail)result={ok:false,__status:409,error:{code:'NAME_TAKEN',message:'その領主名は使われています。'}};
    else{user={id:'u_'+'1'.repeat(32),name:payload.name,clan:payload.clan,isSecondaryOperator:secondary,commander:null};result={ok:true,user,token:'a'.repeat(64)};}
   }else if(url.endsWith('/me'))result={ok:true,user,friends:[],requests:[]};
   else throw Error('Unexpected synthetic request '+new URL(url).pathname);
   return{ok:!result.__status,status:result.__status||200,json:async()=>result};
  }
 };
 context.window=context;vm.createContext(context);vm.runInContext(read('public-profile.js'),context);
 vm.runInContext(read('social.js').replace('global.SengokuSocial={open','global.__registrationTest={s,registerView,profileView,submit};global.SengokuSocial={open'),context);
 const t=context.__registrationTest;t.s.tab='profile';
 return{context,t,state,before,storage,requests,notices,roles,form,button,stateReads:()=>stateReads,fail:()=>{fail=true;},submit:()=>t.submit({target:form,submitter:button,preventDefault(){}})};
}
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('a fresh registration form does not derive a house or commander from the provisional game',()=>{
  const f=fixture(),html=f.t.registerView();assert.match(html,/name="clan" type="hidden" value="浪人"/);assert.doesNotMatch(html,/織田家|織田信長|清洲城/);assert.equal(f.stateReads(),0);assert.equal(f.storage.has(SAVE),false);
 });
 await test('name-only registration ignores a stale hidden house and leaves the campaign unstarted',async()=>{
  const f=fixture();await f.submit();assert.deepEqual(f.requests[0].payload,{name:'名前だけの領主',clan:'浪人',newcomerProtection:true});assert.equal(f.context.SengokuBridge.hasStarted(),false);assert.equal(f.stateReads(),0);assert.equal(f.storage.has(SAVE),false);assert(f.storage.has(IDENTITY));assert.equal(JSON.stringify(f.state),f.before);assert.equal(f.t.s.user.clan,'浪人');assert.equal(f.button.disabled,false);
  const profile=f.t.profileView();assert.match(profile,/浪人/);assert.match(profile,/未編成/);assert.doesNotMatch(profile,/織田家|織田信長|清洲城/);
 });
 await test('registration of an existing local campaign keeps its confirmed house and save',async()=>{
  const f=fixture({started:true,clan:'武田家',home:'himeji'});assert.match(f.t.registerView(),/name="clan" type="hidden" value="武田家"/);await f.submit();assert.equal(f.requests[0].payload.clan,'武田家');assert.equal(f.t.s.user.clan,'武田家');assert.equal(f.storage.get(SAVE),f.before);assert.equal(JSON.stringify(f.state),f.before);
 });
 await test('failed name registration preserves the draft and does not start or save a campaign',async()=>{
  const f=fixture();f.fail();await f.submit();assert.equal(f.form.values.name,'名前だけの領主');assert.equal(f.t.s.identity,null);assert.equal(f.storage.has(IDENTITY),false);assert.equal(f.storage.has(SAVE),false);assert.equal(f.context.SengokuBridge.hasStarted(),false);assert.equal(JSON.stringify(f.state),f.before);assert.equal(f.button.disabled,false);assert(f.notices.some(row=>row.error));
 });
 await test('a confirmed upper-emperor campaign retains its dedicated home and verified role',async()=>{
  const f=fixture({started:true,clan:'上杉家',home:'muromachi_dono',secondary:true});await f.submit();assert.equal(f.requests[0].payload.clan,'上杉家');assert.equal(f.state.home,'muromachi_dono');assert.equal(f.storage.get(SAVE),f.before);assert.equal(f.t.s.user.isSecondaryOperator,true);assert.equal(f.roles.at(-1).isSecondaryOperator,true);
 });
 console.log(`${count} first-registration checks passed. Synthetic data only; no external requests.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
