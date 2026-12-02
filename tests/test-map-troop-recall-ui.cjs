'use strict';
// Real recall quotes, the actual dialog controller, and mounted field controls.
// All transports are isolated fixtures; no live player data is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8'),scope={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),scope);
const officers=JSON.parse(JSON.stringify(scope.window.SENGOKU_OFFICERS)),copy=value=>JSON.parse(JSON.stringify(value));
const tests=[],test=(name,run)=>tests.push([name,run]);
function fixture(){
 const game=new E({officers,seed:29,isAdmin:true});game.state.resources={gold:900000,rice:900000,wood:900000,stone:900000};game.state.troops=9000;
 game.state.castles.edo.troops=1200;game.state.castles.nijo.owner=game.state.clan;game.state.castles.nijo.troops=700;
 game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false,stationedTroops:350}];
 const options=()=>({requestId:'covert_'+game.state.covert.sequence,campaignId:game.state.walking.campaignId,sequence:game.state.covert.sequence});
 game.state.command=3;assert(game.hireCovert('edo',80,options()).ok);
 game.state.command=3;assert(game.dispatchCovert('edo',{kind:'castle',castleId:'uchijo'},30,'station',options()).ok);
 game.state.command=3;assert(game.departCovertDispatch('edo',{kind:'castle',castleId:'uchijo'},20,'scout',options()).ok);
 game.state.command=3;const result=game.departAttack('odawara','balanced',1000);assert(result.ok,result.message);game.state.command=3;
 return game;
}
const external=[{id:'vacant:empty_castle',kind:'vacant',name:'空城の部隊',troops:130,revision:2},{id:'alliance:my_reinforcements',kind:'alliance',name:'同盟の集結',troops:170,revision:3}];
const quote=game=>game.mapTroopRecallQuote({authoritative:true,externalSources:external});
function fn(name){const start=app.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));assert(start>=0,name);const eol=app.indexOf('\n',start);if(app.slice(start,eol).endsWith('}'))return app.slice(start,eol);const end=app.indexOf('\n  }',start);return app.slice(start,end+4);}
function interaction({linked=false}={}){
 const game=fixture(),posts=[],reads=[],dialogs=[],toasts=[],control={writable:true,user:{id:'map-recall-player'},closed:0,stops:0,refreshes:0,saves:0,flushes:0};
 let c;
 control.onRead=async()=>({ok:true,mapTroopRecall:linked?quote(c.game):c.game.mapTroopRecallQuote()});
 control.onPost=async()=>({ok:true,result:{message:'全軍の帰還を確定しました。'}});
 const clockSync={flush:async()=>{control.flushes++;return control.onFlush?control.onFlush():{ok:true};}};
 c={game,branchBookingPending:false,mapRecallLoading:false,mapRecallLoadSequence:0,saveEnabled:true,roleEpoch:1,startPending:false,currentView:'map',activeModal:'',activeModalContext:null,syncAccess:{linked},fieldController:null,
  window:{SengokuBranches:B,SengokuSocial:{getUser:()=>control.user},SengokuCloudSync:clockSync},state:()=>c.game.state,
  canMutate:()=>control.writable,requireWritable:()=>control.writable&&c.saveEnabled,syncMessage:()=>control.writable?'':'別の端末で操作中です。',save:()=>{control.saves++;return true;},
  modal:(title,subtitle,body,footer,key,review)=>{dialogs.push({title,subtitle,body,footer,key,review});c.activeModal=key;c.activeModalContext=review;},
  toast:(message,error)=>toasts.push({message,error}),refreshLiveControls:()=>control.refreshes++,closeModal:()=>{control.closed++;c.activeModal='';c.activeModalContext=null;},stopStrategy:()=>control.stops++,
  requestBranches:async(route,options)=>{const call={route,options:copy(options)};if(options.method==='GET'){reads.push(call);return control.onRead(call);}posts.push(call);return control.onPost(call);},
  $:()=>null,render(){},preserveInteraction(){},refreshActiveModal(){}
 };
 vm.createContext(c);vm.runInContext(['armyPlanScope','mapTroopRecallCurrent','mapTroopRecallReason','openMapTroopRecall','confirmMapTroopRecall'].map(fn).join('\n'),c);
 return{c,control,posts,reads,dialogs,toasts};
}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}

test('the review accounts for every source category and displays actual special return destinations once',()=>{
 const game=fixture(),q=quote(game),before=JSON.stringify(game.state),dom=setup();assert(q.ok,q.reason);
 stable.patch(dom.host,B.renderMapTroopRecallReview(q),{key:'map-recall'});
 assert.equal(dom.host.querySelectorAll('.map-troop-recall-sources li').length,q.sources.length);
 for(const text of ['城・支拠点の駐留兵','進軍・帰還中の部隊','空城への配置兵','同盟への援軍・集結','忍者・足軽・公家の派遣','対象の集結は中止される場合があります','自動進軍も停止します','出陣時に使用した兵糧などは戻りません'])assert(dom.host.textContent.includes(text),text);
 for(const row of q.sources)assert(dom.host.textContent.includes(row.returnName));
 assert.doesNotMatch(dom.host.textContent,/の本隊の本隊|の待機部隊の待機部隊/);
 assert(dom.host.textContent.includes(q.totalReturnedTroops.toLocaleString('ja-JP')));assert(dom.host.textContent.includes(q.destinationAfter.toLocaleString('ja-JP')));
 assert.equal(JSON.stringify(game.state),before);
});
test('map recall groups character troops and explains return even when the deployed character has no soldiers',()=>{
 for(const troops of [0,600]){
  const game=fixture();assert(game.createHero({name:'巡察隊長'}).ok);assert(game.setHeroTroops(troops).ok);game.state.command=3;assert(game.deployHero('field','nijo').ok);game.state.command=3;
  const q=quote(game),before=JSON.stringify(game.state),dom=setup(),source=q.sources.find(row=>row.kind==='hero');assert(q.ok,q.reason);assert.equal(source.troops,troops);assert.equal(source.canSource,false);
  stable.patch(dom.host,B.renderMapTroopRecallReview(q),{key:'hero-map-recall'});
  const group=dom.host.querySelectorAll('.map-troop-recall-groups > div').find(node=>node.textContent.includes('育成キャラクターの部隊'));
  assert(group);assert.match(group.textContent,new RegExp(troops+'人.*1件'));assert.match(dom.host.textContent,/巡察隊長の部隊/);assert.match(dom.host.textContent,/出陣中でも帰還.*編成を解除/);
  assert.equal(dom.host.querySelectorAll('.map-troop-recall-sources li').length,q.sources.length);assert.equal(JSON.stringify(game.state),before);
 }
});
test('review text is escaped and repaint preserves the reader disclosure, focus and scroll',()=>{
 const q=quote(fixture()),dom=setup();q.homeName='<img src=x onerror=run()>城';q.sources[0].name='<script>run()</script>';q.sources[0].returnName='<svg onload=run()>行先';
 stable.patch(dom.host,B.renderMapTroopRecallReview(q),{key:'review'});const details=dom.$('.map-troop-recall-sources'),summary=dom.$('summary');details.open=true;summary.focus();dom.host.scrollTop=170;
 stable.patch(dom.host,B.renderMapTroopRecallReview(q),{key:'review'});assert.equal(dom.host.querySelectorAll('img,script,svg').length,0);assert(dom.host.textContent.includes(q.sources[0].returnName));assert.strictEqual(dom.$('summary'),summary);assert.equal(dom.doc.activeElement,summary);assert(details.open);assert.equal(dom.host.scrollTop,170);
 const entry=setup();stable.patch(entry.host,B.renderMapTroopRecall({writable:false,writableReason:'読み取り専用'}),{key:'entry'});assert(entry.$('[data-action="review-map-troop-recall"]').disabled);
});
test('a linked preview flushes progress, reads all server sources, and posts only after explicit confirmation',async()=>{
 const h=interaction({linked:true}),before=JSON.stringify(h.c.game.state);await h.c.openMapTroopRecall();
 assert.equal(h.control.flushes,1);assert.equal(h.control.saves,1);assert.equal(h.reads.length,1);assert.equal(h.posts.length,0);assert.equal(h.dialogs.length,1);assert.equal(h.control.stops,0);assert.equal(JSON.stringify(h.c.game.state),before);
 assert.match(h.dialogs[0].body,/空城の部隊/);assert.match(h.dialogs[0].footer,/confirm-map-troop-recall/);
 const serverKey=h.dialogs[0].review.key;assert.equal(serverKey,quote(h.c.game).confirmationKey);assert.notEqual(serverKey,h.c.game.mapTroopRecallQuote().confirmationKey);
 const gate=deferred();h.control.onPost=()=>gate.promise;const task=h.c.confirmMapTroopRecall();assert.equal(h.posts.length,1);assert.equal(h.c.branchBookingPending,true);assert.equal(h.control.stops,1);
 await h.c.confirmMapTroopRecall();await h.c.openMapTroopRecall();assert.equal(h.posts.length,1);assert.equal(h.dialogs.length,1);
 assert.deepEqual(h.posts[0],{route:'/branches/recall-all-map-troops',options:{method:'POST',data:{homeCastleId:'edo',confirmationKey:serverKey}}});
 gate.resolve({ok:true,result:{message:'帰還が完了しました。'}});await task;assert.equal(h.control.closed,1);assert.equal(h.c.branchBookingPending,false);assert.deepEqual(h.toasts,[{message:'帰還が完了しました。',error:undefined}]);
});
test('the confirmed review forwards its own authoritative branch sequence',async()=>{
 const h=interaction({linked:true}),campaignId=h.c.game.state.walking.campaignId;
 h.control.onRead=async()=>({ok:true,campaignId,sequence:12,mapTroopRecall:quote(h.c.game)});
 await h.c.openMapTroopRecall();await h.c.confirmMapTroopRecall();
 assert.equal(h.posts.length,1);assert.equal(h.posts[0].options.data.campaignId,campaignId);assert.equal(h.posts[0].options.data.sequence,12);assert.equal(h.posts[0].options.data.confirmationKey,h.dialogs[0].review.key);
});
test('confirmed recall reports success without waiting for public field pages and requests a fresh read',async()=>{
 for(const fail of [false,true]){
  const h=interaction({linked:true}),gate=deferred(),refreshes=[];h.c.currentView='field';
  h.c.fieldController={refresh:options=>{refreshes.push(copy(options));return gate.promise;}};
  await h.c.openMapTroopRecall();let done=false;const task=h.c.confirmMapTroopRecall().then(()=>{done=true;});
  for(let i=0;i<20&&!done;i++)await Promise.resolve();
  assert(done,'A public map refresh must not hold the committed recall result');assert.equal(h.c.branchBookingPending,false);assert.equal(h.control.closed,1);assert.equal(h.toasts.length,1);assert.equal(h.toasts[0].error,undefined);assert.deepEqual(refreshes,[{background:true,force:true}]);
  if(fail)gate.reject(Error('Public map unavailable'));else gate.resolve();await task;await Promise.resolve();assert.equal(h.toasts.length,1,'An unrelated map read cannot turn a confirmed recall into a failed command');
 }
});
test('late preview responses cannot open under another player, campaign, screen or modal',async()=>{
 for(const change of [h=>h.control.user={id:'other'},h=>h.c.roleEpoch++,h=>h.c.game.state.walking.campaignId='another',h=>h.c.currentView='town',h=>h.c.activeModal='settings']){
  const h=interaction({linked:true}),gate=deferred();h.control.onRead=()=>gate.promise;const task=h.c.openMapTroopRecall();for(let i=0;i<5&&!h.reads.length;i++)await Promise.resolve();assert.equal(h.reads.length,1);change(h);gate.resolve({ok:true,mapTroopRecall:quote(h.c.game)});await task;assert.equal(h.dialogs.length,0);assert.equal(h.posts.length,0);assert.equal(h.c.mapRecallLoading,false);
 }
});
test('stale local army, identity and campaign cannot confirm an old review',async()=>{
 for(const change of [h=>h.c.game.state.castles.nijo.troops++,h=>h.c.game.state.troops++,h=>h.c.game.state.troopTransferSequence++,h=>h.control.user={id:'other'},h=>h.c.game.state.walking.campaignId='another',h=>h.c.roleEpoch++,h=>h.c.activeModal='settings']){
  const h=interaction();await h.c.openMapTroopRecall();change(h);await h.c.confirmMapTroopRecall();assert.equal(h.posts.length,0);assert.equal(h.control.stops,0);
 }
 const h=interaction();await h.c.openMapTroopRecall();h.c.game.state.castles.nijo.troops++;await h.c.confirmMapTroopRecall();await h.c.openMapTroopRecall();await h.c.confirmMapTroopRecall();assert.equal(h.posts.length,1);
});
test('a lost response can recover the original receipt even after troops have already moved locally',async()=>{
 const h=interaction({linked:true});await h.c.openMapTroopRecall();const confirmed=h.c.activeModalContext.key;
 h.control.onPost=async()=>{const result=h.c.game.recallAllMapTroops({authoritative:true,externalSources:external,homeCastleId:'edo',confirmationKey:confirmed});assert(result.ok,result.reason);throw Error('通信結果を確認してください。');};
 await h.c.confirmMapTroopRecall();assert.equal(h.control.closed,0);assert(h.c.activeModalContext.attempted);assert.equal(h.c.mapTroopRecallReason(h.c.activeModalContext),'');
 h.control.onPost=async()=>({ok:true,idempotent:true,result:{message:'前の帰還を確認しました。'}});await h.c.confirmMapTroopRecall();assert.equal(h.posts.length,2);assert.equal(h.posts[1].options.data.confirmationKey,confirmed);assert.equal(h.control.closed,1);
});
test('authoritative rejection requires a fresh review while overflow or no troops never posts',async()=>{
 const h=interaction({linked:true});await h.c.openMapTroopRecall();h.control.onPost=async()=>{throw Object.assign(Error('部隊が変わりました。'),{status:409,code:'MAP_TROOP_RECALL_CHANGED'});};await h.c.confirmMapTroopRecall();assert.match(h.c.mapTroopRecallReason(h.c.activeModalContext),/内容を更新/);await h.c.confirmMapTroopRecall();assert.equal(h.posts.length,1);
 await h.c.openMapTroopRecall();h.control.onPost=async()=>({ok:true});await h.c.confirmMapTroopRecall();assert.equal(h.posts.length,2);
 for(const mutate of [g=>g.state.troops=E.ASSET_CAP,g=>{const q=g.mapTroopRecallQuote();assert(g.recallAllMapTroops({confirmationKey:q.confirmationKey}).ok);}]){
  const blocked=interaction();mutate(blocked.c.game);await blocked.c.openMapTroopRecall();assert.equal(blocked.dialogs.length,1);assert(blocked.c.mapTroopRecallReason(blocked.c.activeModalContext));await blocked.c.confirmMapTroopRecall();assert.equal(blocked.posts.length,0);
 }
});
test('the mounted shared-map button opens the same review once and never sends an attack',async()=>{
 const dom=setup(),listeners=new Map(),calls={preview:0,posts:0,stopped:0};dom.doc.hidden=false;
 const add=dom.host.addEventListener.bind(dom.host);dom.host.addEventListener=(type,fn)=>{listeners.set(type,fn);add(type,fn);};
 const game=fixture(),global={document:dom.doc,SENGOKU_DATA:E.data,URLSearchParams,SengokuStableDOM:stable,setTimeout:()=>1,clearTimeout(){},SengokuWorldMap:{mount(){return{update(){},destroy(){}};}}};global.window=global;
 vm.runInNewContext(fs.readFileSync(require.resolve('../field.js'),'utf8'),global);
 const controller=global.SengokuField.mount(dom.host,{identity:{id:'player'},geography:{castles:{}},getState:()=>game.state,getGame:()=>game,getSyncStatus:()=>({writable:true}),onRecallAll:()=>calls.preview++,request:async(route,options)=>{if(options.method==='POST')calls.posts++;return{ok:true,players:[],total:0,rules:{},relationships:[],battles:[]};}});
 try{await controller.refresh();const button=dom.$('[data-field-action="recall-all"]');assert(button);assert.equal(button.getAttribute('aria-haspopup'),'dialog');assert(!button.disabled);await listeners.get('click')({target:button,stopPropagation(){calls.stopped++;},preventDefault(){}});assert.equal(calls.preview,1);assert.equal(calls.posts,0);assert.equal(calls.stopped,1);controller.update({getSyncStatus:()=>({writable:false})});assert(button.disabled);await listeners.get('click')({target:button,stopPropagation(){},preventDefault(){}});assert.equal(calls.preview,1);}finally{controller.destroy();}
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' map-wide recall interface checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
