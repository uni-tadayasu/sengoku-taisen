'use strict';
// Exercise post-command refreshes with responses resolved out of order. Every
// request is an in-memory deferred value; no live game or network is involved.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const StableDOM=require('../stable-dom.js');
const source=fs.readFileSync(require.resolve('../field.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const rules={targetCastles:true,specialBaseBattles:true};
const player=(id,defenseTroops=1000)=>({playerId:id,name:'領主'+id,clan:'織田家',homeCastleId:id==='me'?'kiyosu':'odawara',homeCastleName:id==='me'?'清洲城':'小田原城',level:3,defenseTroops,defensePower:defenseTroops*2,attackable:true,battleMode:'raid',capturable:false});
const pages=[['me','one','two','three','four'],['five','six','seven','eight']];
const publicPage=(index,defenseTroops=1000)=>({ok:true,players:pages[index].map(id=>player(id,defenseTroops)),total:9,nextCursor:index===0?'second':null,rules});
const privatePage=(defenseTroops=1000)=>({ok:true,self:player('me',defenseTroops),rules,relationships:[],battles:[],attack:{ready:true,availableTroops:defenseTroops,minTroops:300,maxTroops:100000,command:3,rice:9000}});
async function settle(){for(let i=0;i<16;i++)await Promise.resolve();}
function fixture(){
 const {doc,host}=setup(),listeners=new Map(),reads=[],maps=[];
 let defer=false,mapMounts=0;
 doc.hidden=false;doc.addEventListener=doc.removeEventListener=()=>{};
 const add=host.addEventListener.bind(host);host.addEventListener=(event,fn)=>{listeners.set(event,fn);add(event,fn);};
 const local={home:'kiyosu',troops:9000,command:3,resources:{rice:9000},army:[],tech:{},morale:80};
 const scope={document:doc,setTimeout:()=>1,clearTimeout(){},SengokuStableDOM:StableDOM,SENGOKU_DATA:{castles:[{id:'kiyosu',name:'清洲城'},{id:'odawara',name:'小田原城'}]},SengokuWorldMap:{mount(_host,options){mapMounts++;maps.push(options);return{update(next){maps.push(next);},destroy(){}};}}};
 scope.window=scope;vm.runInNewContext(source,scope);
 const controller=scope.SengokuField.mount(host,{stateKey:'recall-races',identity:{id:'me'},geography:{castles:{kiyosu:{lon:136.8432,lat:35.2162},odawara:{lon:139.155,lat:35.25}}},getState:()=>local,getSyncStatus:()=>({writable:true}),request:(route,options)=>{
  assert.equal(options.method,'GET');
  if(!defer)return Promise.resolve(route==='/field/me'?privatePage():publicPage(route.includes('cursor=second')?1:0));
  return new Promise((resolve,reject)=>reads.push({route,resolve:value=>resolve(clone(value)),reject}));
 }});
 async function click(action,data={}){
  const button=host.querySelectorAll('[data-field-action="'+action+'"]').find(node=>Object.entries(data).every(([key,value])=>node.dataset[key]===String(value)));
  assert(button,'Missing field control '+action);return listeners.get('click')({target:button,preventDefault(){},stopPropagation(){}});
 }
 return{controller,host,reads,click,local,defer:()=>{defer=true;},mounts:()=>mapMounts,latest:()=>maps.at(-1),rows:()=>maps.at(-1).castles.flatMap(group=>group.players),own:()=>maps.at(-1).castles.flatMap(group=>group.players).find(row=>row.playerId==='me'),detail:()=>host.querySelector('[data-field-detail]'),feedback:()=>host.querySelector('[data-field-feedback]')};
}
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('a forced refresh retires older pages and shows the own base before public pages finish',async()=>{
  const f=fixture();try{
   await f.controller.refresh();await f.click('load-more');
   await f.click('page',{delta:1});await f.click('page',{delta:1});await f.click('select-player',{targetId:'eight:odawara'});
   assert.equal(f.rows().length,9);assert.match(f.detail().textContent,/領主eight/);
   f.detail().scrollTop=180;f.defer();
   const stale=f.controller.refresh({background:true});await settle();
   assert.equal(f.reads.length,2);
   const fresh=f.controller.refresh({background:true,force:true});let finished=false;fresh.then(()=>{finished=true;});await settle();
   assert.equal(f.reads.length,4,'post-command requests must start despite an older read');
   f.reads[0].resolve(publicPage(0,777));f.reads[1].resolve(privatePage(777));await stale;await settle();
   assert.equal(f.reads.length,4,'a superseded read must not continue to its next public page');
   assert.equal(f.own().defenseTroops,1000,'old results do not replace the visible army');
   const joined=f.controller.refresh({background:true});await settle();assert.equal(f.reads.length,4,'an old finally must not clear the newer in-flight promise');
   f.reads[3].resolve(privatePage(4321));await settle();
   assert.equal(f.own().defenseTroops,4321);assert.equal(finished,false,'the own army is visible before the public request completes');
   assert.equal(f.rows().length,9);assert.match(f.detail().textContent,/領主eight/);assert.equal(f.detail().scrollTop,180);
   f.reads[2].resolve(publicPage(0,1001));await settle();assert.equal(f.reads.length,5);assert.match(f.reads[4].route,/cursor=second/);
   f.reads[4].resolve(publicPage(1,1002));await Promise.all([fresh,joined]);
   assert.equal(f.own().defenseTroops,4321,'public home data cannot undo the freshly adopted private state');
   assert.equal(f.rows().length,9);assert.match(f.detail().textContent,/領主eight/);
   assert.equal(f.host.querySelector('[data-field-action="select-player"][data-target-id="eight:odawara"]').getAttribute('aria-pressed'),'true');
   assert.equal(f.mounts(),1,'no map replacement or camera reset');assert.equal(f.detail().scrollTop,180);
  }finally{f.controller.destroy();}
 });
 await test('late failures cannot erase a successful post-command refresh or clear its feedback',async()=>{
  const f=fixture();try{
   await f.controller.refresh();f.defer();const stale=f.controller.refresh({background:true});await settle();
   const fresh=f.controller.refresh({background:true,force:true});await settle();
   f.reads[2].resolve({...publicPage(0,6000),nextCursor:null});f.reads[3].resolve(privatePage(6000));await fresh;
   assert.equal(f.own().defenseTroops,6000);
   f.reads[0].reject(Error('古い一覧が失敗'));f.reads[1].reject(Error('古い兵数が失敗'));await stale;
   assert.equal(f.own().defenseTroops,6000);assert.equal(f.feedback().textContent,'');
  }finally{f.controller.destroy();}
 });
 await test('a later public-page failure retains loaded pages and freshly confirmed own troops',async()=>{
  const f=fixture();try{
   await f.controller.refresh();await f.click('load-more');f.defer();
   const fresh=f.controller.refresh({background:true,force:true});await settle();
   f.reads[1].resolve(privatePage(7654));f.reads[0].resolve(publicPage(0,1500));await settle();
   assert.equal(f.rows().length,9);assert.equal(f.own().defenseTroops,7654);
   f.reads[2].reject(Error('続きの本拠を取得できませんでした。'));await fresh;
   assert.equal(f.rows().length,9);assert.equal(f.own().defenseTroops,7654);assert.match(f.feedback().textContent,/続きの本拠/);
   assert.equal(f.rows().find(row=>row.playerId==='eight').defenseTroops,1000,'failed public refresh must not expose a completed prefix');
  }finally{f.controller.destroy();}
 });
 await test('a retired append cannot change pagination after the command refresh',async()=>{
  const f=fixture();try{
   await f.controller.refresh();f.defer();const append=f.controller.refresh({append:true});await settle();
   const fresh=f.controller.refresh({background:true,force:true});await settle();assert.equal(f.reads.length,3);
   f.reads[1].resolve(publicPage(0,2200));f.reads[2].resolve(privatePage(2200));await fresh;
   f.reads[0].resolve(publicPage(1,111));await append;
   assert.equal(f.rows().length,5);assert(f.host.querySelector('[data-field-action="load-more"]'));
   const next=f.controller.refresh({append:true});await settle();assert.match(f.reads[3].route,/cursor=second/);f.reads[3].resolve(publicPage(1,3300));await next;
   assert.equal(f.rows().length,9);assert.equal(f.rows().find(row=>row.playerId==='eight').defenseTroops,3300);
  }finally{f.controller.destroy();}
 });
 console.log(`${count} forced field refresh race checks passed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
