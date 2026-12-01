'use strict';
// Automatic production sharing is a read-only ledger inside the existing Insei.
// Every account, receipt and network response below is an isolated fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Muromachi=require('../muromachi.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(path.join(__dirname,'../muromachi.js'),'utf8'),NOW=1800000000000,CAP=100000000;
const clone=value=>JSON.parse(JSON.stringify(value)),keys=['gold','rice','wood','stone','magatama'];
const values=number=>Object.fromEntries(keys.map(key=>[key,number]));
const tests=[],test=(name,run)=>tests.push([name,run]);
const sharing=()=>({version:1,cap:CAP,automatic:true,resources:{gold:CAP,rice:CAP-1,wood:CAP,stone:1200,magatama:CAP},monthlyProduction:{gold:12000,rice:2400,wood:-30,stone:0,magatama:30},activeResources:['gold','magatama'],targetCount:12,lastDistribution:{at:NOW-1000,recipientCount:12,perRecipient:{gold:6000,rice:0,wood:0,stone:0,magatama:30}}});
function response(){return{ok:true,muromachi:{version:1,available:true,reason:'',termId:'term-one',revision:0,holder:{id:'joko',name:'上皇'},serverNow:NOW,base:{id:'muromachi_dono',name:'室町殿'},rank:'正一位',title:'上皇',ritual:{active:false,multiplier:1.5,startedAt:null,expiresAt:null,nextAvailableAt:null},suppression:{active:false,multiplier:.5,startedAt:null,expiresAt:null,nextAvailableAt:null},targets:[{id:'warrior',name:'武士',warrior:true}],subjects:[],facilities:Array.from({length:8},(_,index)=>({id:'f'+index,name:'施設'+index,level:1})),history:[],productionSharing:sharing()}};}
const access=()=>({playerId:'joko',user:{id:'joko',isSecondaryOperator:true},epoch:1,accountEpoch:1,privilegeEpoch:1});
const state=view=>({signedIn:true,authorized:true,ownerId:'joko',view,query:'',amounts:{gold:'',rice:'',wood:'',stone:''}});
function fixture(){
 let view=response(),context=access();const calls=[],writes=[];
 const controller=Muromachi.createController({getContext:()=>context,now:()=>NOW,request:async(route,options)=>{calls.push({route,...clone(options)});return clone(view);},storage:{getItem:()=>null,setItem:(...args)=>writes.push(args),removeItem:()=>{}},uuid:()=>{throw Error('No new operation ID should be allocated');}});
 return{controller,calls,writes,get view(){return view;},set view(value){view=value;},get context(){return context;},set context(value){context=value;}};
}
test('five asset states and per-person amounts are rendered without an activation or distribution action',async()=>{
 const f=fixture();assert(await f.controller.refresh());const html=Muromachi.markup(f.controller.snapshot()),{doc}=setup();doc.body.innerHTML=html;
 const panel=doc.querySelector('.muromachi-sharing');assert(panel);assert.equal(panel.querySelectorAll('[data-sharing-resource]').length,5);assert.equal(panel.querySelector('button'),null);
 assert.match(panel.textContent,/生産還元/);assert.match(panel.textContent,/自動配布/);assert.match(panel.textContent,/現在の配布対象：12人/);assert.match(panel.textContent,/それぞれ同じ量ずつ/);assert.match(panel.textContent,/上限を超えた分だけ/);
 const gold=panel.querySelector('[data-sharing-resource="gold"]'),rice=panel.querySelector('[data-sharing-resource="rice"]'),wood=panel.querySelector('[data-sharing-resource="wood"]'),magatama=panel.querySelector('[data-sharing-resource="magatama"]');
 assert.match(gold.textContent,/100,000,000/);assert.equal(gold.querySelector('.muromachi-sharing-rate').textContent,'+12,000');assert.match(gold.textContent,/還元対象/);
 assert.match(rice.textContent,/99,999,999/);assert.match(rice.textContent,/1億到達で還元/);assert.equal(rice.querySelector('.muromachi-sharing-rate').textContent,'—');assert.match(wood.textContent,/増加分なし/);assert.equal(wood.querySelector('.muromachi-sharing-rate').textContent,'—');assert.equal(magatama.querySelector('.muromachi-sharing-rate').textContent,'+30');
 assert.match(panel.querySelector('.muromachi-sharing-history').textContent,/金銭／1人\+6,000/);assert.match(panel.textContent,/購入・報酬・贈与・徴税・奪取/);assert.match(panel.textContent,/上限を超える分は持ち越しません/);assert.equal(f.calls.length,1);assert.equal(f.calls[0].method,'GET');assert.equal(f.writes.length,0);f.controller.dispose();
});
test('untrusted sharing metadata is rejected without disabling existing Insei commands',()=>{
 const valid=response();valid.muromachi.productionSharing.privatePlayer={name:'PRIVATE'};valid.muromachi.productionSharing.resources.hidden='PRIVATE';valid.muromachi.productionSharing.lastDistribution.secret='PRIVATE';
 const cleaned=Muromachi.clean(valid);assert(cleaned.productionSharing);assert(!JSON.stringify(cleaned.productionSharing).includes('PRIVATE'));cleaned.productionSharing.resources.gold=1;assert.equal(valid.muromachi.productionSharing.resources.gold,CAP);
 const changes=[v=>v.cap++,v=>v.automatic=false,v=>v.resources.gold=CAP+1,v=>v.resources.rice=-1,v=>delete v.resources.magatama,v=>v.monthlyProduction.gold=Infinity,v=>v.monthlyProduction.stone=.5,v=>v.targetCount=-1,v=>v.targetCount=Number.MAX_SAFE_INTEGER+1,v=>v.activeResources.push('gold'),v=>v.activeResources.push('rice'),v=>v.activeResources=['<script>'],v=>v.lastDistribution.at='now',v=>v.lastDistribution.recipientCount=-1,v=>v.lastDistribution.perRecipient.gold=-1,v=>v.lastDistribution.perRecipient=values(0)];
 for(const change of changes){const raw=response();change(raw.muromachi.productionSharing);const view=Muromachi.clean(raw);assert(view,change.toString());assert.equal(view.productionSharing,null,change.toString());const html=Muromachi.markup(state(view));assert.match(html,/生産還元の情報を確認できません/);assert.match(html,/data-muromachi="tax"/);assert.match(html,/豊穣の儀式/);}
 for(const absent of [undefined,null]){const raw=response();raw.muromachi.productionSharing=absent;assert.equal(Muromachi.clean(raw).productionSharing,null);}
});
test('an earlier receipt retains its original count and per-person amount when membership changes',()=>{
 const value=sharing();value.targetCount=2;value.lastDistribution.recipientCount=12;value.lastDistribution.perRecipient.gold=CAP*3;assert(Muromachi.cleanProductionSharing(value));
 const raw=response();raw.muromachi.productionSharing=value;const {doc}=setup();doc.body.innerHTML=Muromachi.markup(state(Muromachi.clean(raw)));assert.match(doc.querySelector('.muromachi-sharing-targets').textContent,/2人/);assert.match(doc.querySelector('.muromachi-sharing-history').textContent,/12人が対象/);assert.match(doc.querySelector('.muromachi-sharing-receipt').textContent,/300,000,000/);
});
test('a pending first distribution is distinct from an unavailable ledger',()=>{
 const raw=response();raw.muromachi.productionSharing.lastDistribution=null;const {doc}=setup();doc.body.innerHTML=Muromachi.markup(state(Muromachi.clean(raw)));assert.match(doc.querySelector('.muromachi-sharing-history').textContent,/記録はまだありません/);assert.equal(doc.querySelector('.muromachi-sharing-unavailable'),null);
});
test('ordinary viewers receive neither the private ledger nor controls even with unexpected sharing data',async()=>{
 const raw=response();raw.muromachi.available=false;const view=Muromachi.clean(raw);assert.equal(view.productionSharing,null);const html=Muromachi.markup({...state(view),authorized:false});assert(!html.includes('muromachi-sharing'));assert(!html.includes('data-muromachi="tax"'));
 const f=fixture();f.context={...access(),user:{id:'joko',isSecondaryOperator:false}};assert.equal(await f.controller.refresh(),false);assert.equal(f.controller.snapshot().view,null);assert.equal(f.calls.filter(call=>call.method==='POST').length,0);f.controller.dispose();
});
async function mounted(){
 const {doc}=setup(),calls=[],intervals=new Map(),storage=new Map();let view=response(),context=access(),serial=0,readHook=null;
 const window={document:doc,SengokuStableDOM:stable,crypto:{randomUUID:()=>{throw Error('read-only ledger');}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},setInterval:fn=>{intervals.set(++serial,fn);return serial;},clearInterval:id=>intervals.delete(id),SengokuSocial:{getExpansionContext:()=>context,muromachiRequest:async(route,options)=>{calls.push({route,...clone(options)});assert.equal(options.method,'GET');return readHook?readHook():clone(view);}}};
 doc.defaultView=window;vm.runInContext(source,vm.createContext({window,document:doc,console,Date}),{filename:'muromachi.js'});const api=window.SengokuMuromachi;await api.open();const $=selector=>doc.querySelector(selector);
 return{api,doc,$,calls,intervals,storage,get view(){return view;},get context(){return context;},set context(value){context=value;},set readHook(value){readHook=value;},edit(selector,value,type='input'){const node=$(selector);node.value=value;node.dispatchEvent({type,target:node});return node;},dispose(){api.dispose();}};
}
test('updated sharing receipts preserve the mounted ninja target, input drafts, focus and scroll position',async()=>{
 const f=await mounted(),target=f.edit('#muromachi-ninja-target','warrior','change'),amount=f.edit('#muromachi-gold','1500'),search=f.edit('#muromachi-search','検索途中'),panel=f.$('.muromachi-sharing'),body=f.$('.muromachi-content');search.focus();search.setSelectionRange(1,3);body.scrollTop=360;
 const share=f.view.muromachi.productionSharing;share.resources.rice=CAP;share.activeResources.push('rice');share.lastDistribution={at:NOW,recipientCount:12,perRecipient:{gold:3000,rice:10,wood:0,stone:0,magatama:0}};
 assert(await f.api.refresh());assert.equal(f.$('.muromachi-sharing'),panel);assert.equal(f.$('#muromachi-ninja-target'),target);assert.equal(target.value,'warrior');assert.equal(f.$('#muromachi-gold'),amount);assert.equal(amount.value,'1500');assert.equal(f.$('#muromachi-search'),search);assert.equal(search.value,'検索途中');assert.equal(f.doc.activeElement,search);assert.equal(search.selectionStart,1);assert.equal(search.selectionEnd,3);assert.equal(body.scrollTop,360);assert.match(f.$('[data-sharing-resource="rice"]').textContent,/還元対象/);assert.match(f.$('.muromachi-sharing-history').textContent,/兵糧／1人\+10/);
 const reads=f.calls.length;for(let i=0;i<20;i++)for(const tick of f.intervals.values())tick();assert.equal(f.calls.length,reads,'the ledger adds no background requests');assert.equal(f.storage.size,0);f.dispose();
});
test('revocation removes the ledger immediately and a late status response cannot restore it',async()=>{
 const f=await mounted();let resolve;f.readHook=()=>new Promise(done=>{resolve=done;});const pending=f.api.refresh();f.context={...f.context,privilegeEpoch:2,user:{id:'joko',isSecondaryOperator:false}};f.api.refreshAccess();assert.equal(f.$('.muromachi-sharing'),null);resolve(clone(f.view));await pending;assert.equal(f.$('.muromachi-sharing'),null);assert.equal(f.calls.filter(call=>call.method==='POST').length,0);f.dispose();
});
(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} Muromachi production-sharing UI scenarios passed; no live writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
