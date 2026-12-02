/* Bulk recall uses real engine quotes and mounted DOMs; no live player state. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const tests=[],test=(name,run)=>tests.push([name,run]);
function fixture(){
 const game=new E({seed:29});game.state.troops=4000;game.state.command=3;
 game.state.castles[game.state.home].troops=1200;
 for(const[id,troops]of [['nijo',1800],['nagoya',700]]){game.state.castles[id].owner=game.state.clan;game.state.castles[id].troops=troops;}
 game.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:350},{id:'nagoya_east',parentCastleId:'nagoya',direction:'east',level:1,fallen:false,stationedTroops:50}];
 return game;
}
function mount(game,helpers={writable:true}){const dom=setup();stable.patch(dom.host,B.renderTroopRecall(game,'army',helpers),{key:'recall'});return dom;}
const appSource=fs.readFileSync(require.resolve('../app.js'),'utf8');
function appFunction(name){
 const start=appSource.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));assert(start>=0,name);
 const lineEnd=appSource.indexOf('\n',start);if(appSource.slice(start,lineEnd).endsWith('}'))return appSource.slice(start,lineEnd);
 const end=appSource.indexOf('\n  }',start);assert(end>start,name);return appSource.slice(start,end+4);
}
function interaction(){
 const game=fixture(),posts=[],dialogs=[],toasts=[],control={writable:true,user:{id:'recall-player'},closed:0,refreshes:0,onRequest:async()=>({ok:true,result:{message:'撤収を確定しました。'}})};
 const context={game,branchBookingPending:false,saveEnabled:true,roleEpoch:1,startPending:false,activeModal:'',activeModalContext:null,
  window:{SengokuBranches:B,SengokuSocial:{getUser:()=>control.user}},state:()=>context.game.state,canMutate:()=>control.writable,
  syncMessage:()=>control.writable?'':'別の端末で操作中です。',requireWritable:()=>control.writable&&context.saveEnabled,
  modal:(title,subtitle,body,footer,key,review)=>{dialogs.push({title,subtitle,body,footer,key,review});context.activeModal=key;context.activeModalContext=review;},
  toast:(message,error)=>toasts.push({message,error}),refreshLiveControls:()=>control.refreshes++,closeModal:()=>{control.closed++;context.activeModal='';context.activeModalContext=null;},
  requestBranches:async(route,options)=>{posts.push({route,options});return control.onRequest(route,options);},
  $:()=>null,render:()=>{},preserveInteraction:()=>{},refreshActiveModal:()=>{}
 };
 vm.createContext(context);vm.runInContext(['armyPlanScope','branchDeploymentHelpers','troopRecallCurrent','openTroopRecall','confirmTroopRecall'].map(appFunction).join('\n'),context);
 return{c:context,control,posts,dialogs,toasts};
}

test('the entry and review show the exact destination and all finite territorial troops without moving any',()=>{
 const game=fixture(),before=JSON.stringify(game.state),quote=game.troopRecallQuote(),dom=mount(game);
 assert(quote.ok,quote.reason);assert.equal(quote.totalTroops,4100);assert.equal(quote.sourceCount,5);assert.equal(quote.destinationAfter,8100);
 assert.match(dom.host.textContent,/4,100/);assert.match(dom.host.textContent,/5か所/);assert(dom.host.textContent.includes(game.castle(game.state.home).name));
 const button=dom.$('[data-action="review-troop-recall"]');assert(button&&!button.disabled);assert.equal(button.getAttribute('aria-haspopup'),'dialog');
 stable.patch(dom.host,B.renderTroopRecallReview(quote),{key:'review'});
 assert.match(dom.host.textContent,/8,100/);assert.match(dom.host.textContent,/対象5拠点/);assert.match(dom.host.textContent,/本拠の守備兵も本隊へ合流/);assert.match(dom.host.textContent,/指令1回/);
 assert.equal(dom.host.querySelectorAll('.troop-recall-sources li').length,5);
 for(const source of quote.sources){assert(dom.host.textContent.includes(source.name));assert(dom.host.textContent.includes(source.troops.toLocaleString('ja-JP')+'人'));}
 assert.match(dom.host.textContent,/進軍中の部隊、空城への配置兵、足軽・公家の派遣は対象外/);
 assert.equal(JSON.stringify(game.state),before,'Opening the quote and review must not spend or move anything');
});
test('territorial recall previews deployed character troops and explains their return and formation release',()=>{
 const game=fixture();assert(game.createHero({name:'供連れ'}).ok);assert(game.setHeroTroops(600).ok);assert(game.deployHero('field','nijo').ok);game.state.command=3;
 const quote=game.troopRecallQuote(),before=JSON.stringify(game.state),dom=mount(game),hero=quote.sources.find(row=>row.kind==='hero');
 assert(quote.ok,quote.reason);assert.equal(hero.troops,600);assert.equal(hero.canSource,false);assert.match(dom.host.textContent,/育成キャラクターの編成兵/);
 stable.patch(dom.host,B.renderTroopRecallReview(quote),{key:'hero-review'});
 assert.match(dom.host.textContent,/供連れの部隊/);assert.match(dom.host.textContent,/出陣中でも帰還.*編成を解除/);
 assert.equal(dom.host.querySelectorAll('.troop-recall-sources li').length,quote.sourceCount);assert.equal(JSON.stringify(game.state),before);
});
test('empty territory, insufficient command and overflow keep visible reasons and disable the entry',()=>{
 for(const kind of ['empty','command','capacity']){
  const game=fixture();
  if(kind==='empty'){for(const castle of game.ownedCastles())game.state.castles[castle.id].troops=0;for(const branch of game.state.branches)branch.stationedTroops=0;}
  if(kind==='command')game.state.command=0;
  if(kind==='capacity')game.state.troops=E.ASSET_CAP-100;
  const before=JSON.stringify(game.state),quote=game.troopRecallQuote(),dom=mount(game),reason=dom.$('.troop-recall-reason');
  assert(!quote.ok);assert(dom.$('[data-action="review-troop-recall"]').disabled);assert.equal(reason.textContent,quote.reason);assert(!reason.hasAttribute('hidden'));assert.equal(reason.getAttribute('role'),'status');
  assert.equal(JSON.stringify(game.state),before);
 }
});
test('read-only access takes precedence over an otherwise valid recall quote',()=>{
 const game=fixture(),reason='別の端末で操作中です。',dom=mount(game,{writable:false,writableReason:reason});
 assert(game.troopRecallQuote().ok);assert(dom.$('[data-action="review-troop-recall"]').disabled);assert.equal(dom.$('.troop-recall-reason').textContent,reason);assert.equal(B.troopRecallReason(game,{writable:false,writableReason:reason}),reason);
});
test('army, map and modal entries have distinct IDs with existing accessible name and description targets',()=>{
 const game=fixture(),dom=setup();stable.patch(dom.host,B.renderTroopRecall(game,'army',{writable:true})+B.renderTroopRecall(game,'nijo',{writable:true,surface:'map'})+B.renderTroopRecall(game,'nijo',{writable:true,surface:'modal'}),{key:'multiple'});
 const ids=dom.host.querySelectorAll('[id]').map(node=>node.id);assert.equal(new Set(ids).size,ids.length);assert.equal(dom.host.querySelectorAll('[data-action="review-troop-recall"]').length,3);
 for(const element of dom.host.querySelectorAll('[aria-labelledby],[aria-describedby]'))for(const attribute of ['aria-labelledby','aria-describedby'])for(const id of (element.getAttribute(attribute)||'').split(/\s+/).filter(Boolean))assert(dom.$('#'+id),'Missing accessible target '+id);
});
test('resource ticks preserve the focused recall button, review disclosure and reading position',()=>{
 const game=fixture(),dom=mount(game),button=dom.$('[data-action="review-troop-recall"]'),panel=dom.$('[data-troop-recall-panel]');
 button.focus();dom.host.scrollTop=240;game.state.resources.rice+=1;stable.patch(dom.host,B.renderTroopRecall(game,'army',{writable:true}),{key:'recall'});
 assert.strictEqual(dom.$('[data-troop-recall-panel]'),panel);assert.strictEqual(dom.$('[data-action="review-troop-recall"]'),button);assert.strictEqual(dom.doc.activeElement,button);assert.equal(dom.host.scrollTop,240);
 stable.patch(dom.host,B.renderTroopRecallReview(game.troopRecallQuote()),{key:'review'});const details=dom.$('.troop-recall-sources');details.open=true;dom.host.scrollTop=180;
 stable.patch(dom.host,B.renderTroopRecallReview(game.troopRecallQuote()),{key:'review'});assert.strictEqual(dom.$('.troop-recall-sources'),details);assert(details.open);assert.equal(dom.host.scrollTop,180);
});
test('the review identity shares the engine confirmation and tracks changed homes, totals, sources and transfer sequence',()=>{
 const game=fixture(),quote=game.troopRecallQuote(),original=B.troopRecallKey(quote);assert.equal(typeof original,'string');assert(original.length>0);assert.equal(original,quote.confirmationKey);game.state.resources.gold+=50;assert.equal(B.troopRecallKey(game.troopRecallQuote()),original);
 game.state.castles.nijo.troops--;game.state.castles.nagoya.troops++;assert.notEqual(B.troopRecallKey(game.troopRecallQuote()),original,'Same total at different sources requires another review');
 game.state.castles.nijo.troops++;game.state.castles.nagoya.troops--;assert.equal(B.troopRecallKey(game.troopRecallQuote()),original);
 game.state.troops++;assert.notEqual(B.troopRecallKey(game.troopRecallQuote()),original);game.state.troops--;
 game.state.troopTransferSequence++;assert.notEqual(B.troopRecallKey(game.troopRecallQuote()),original);game.state.troopTransferSequence--;
 game.state.home='nagoya';assert.notEqual(B.troopRecallKey(game.troopRecallQuote()),original);
});
test('review labels escape destination and source text before inserting markup',()=>{
 const game=fixture(),quote=game.troopRecallQuote(),dom=setup();quote.homeName='<img src=x onerror=run()>本拠';quote.sources[0].name='<script>run()</script>城';
 stable.patch(dom.host,B.renderTroopRecallReview(quote),{key:'escaped'});assert.equal(dom.host.querySelectorAll('script,img').length,0);assert(dom.host.textContent.includes(quote.homeName));assert(dom.host.textContent.includes(quote.sources[0].name));
});
test('opening the real review requires an explicit confirmation and a pending confirmation blocks repeated clicks',async()=>{
 const h=interaction(),before=JSON.stringify(h.c.game.state);h.c.openTroopRecall();assert.equal(h.dialogs.length,1);assert.equal(h.posts.length,0);assert.equal(JSON.stringify(h.c.game.state),before);
 assert.match(h.dialogs[0].footer,/data-action="confirm-troop-recall"/);assert.match(h.dialogs[0].footer,/data-action="close"/);assert(h.c.troopRecallCurrent(h.c.activeModalContext));
 let resolve;h.control.onRequest=()=>new Promise(done=>{resolve=done;});const task=h.c.confirmTroopRecall();assert.equal(h.posts.length,1);assert.equal(h.c.branchBookingPending,true);assert.equal(h.control.closed,0);
 assert.equal(h.posts[0].route,'/branches/recall-all-troops');assert.equal(h.posts[0].options.method,'POST');assert.deepEqual(JSON.parse(JSON.stringify(h.posts[0].options.data)),{homeCastleId:h.c.game.state.home,confirmationKey:h.dialogs[0].review.key});assert.equal(h.posts[0].options.data.confirmationKey,h.c.game.troopRecallQuote().confirmationKey);
 await h.c.confirmTroopRecall();h.c.openTroopRecall();assert.equal(h.posts.length,1);assert.equal(h.dialogs.length,1);
 resolve({ok:true,result:{message:'全員の撤収を確認しました。'}});await task;assert.equal(h.c.branchBookingPending,false);assert.equal(h.control.closed,1);assert.deepEqual(h.toasts,[{message:'全員の撤収を確認しました。',error:undefined}]);
});
test('changed troops, destination, identity and campaign cannot execute an old review',async()=>{
 for(const change of [h=>{h.c.game.state.castles.nijo.troops--;h.c.game.state.castles.nagoya.troops++;},h=>h.c.game.state.troops++,h=>h.c.game.state.troopTransferSequence++,h=>h.c.game.state.home='nagoya',h=>h.c.game.state.clan='他家',h=>h.c.game.state.walking.campaignId='new-campaign',h=>h.c.roleEpoch++,h=>h.control.user={id:'other-player'},h=>h.c.activeModal='another-dialog',h=>h.c.game.state.command=0]){
  const h=interaction();h.c.openTroopRecall();change(h);await h.c.confirmTroopRecall();assert.equal(h.posts.length,0);assert.equal(h.control.closed,0);assert(h.toasts.some(row=>row.error));
 }
 const h=interaction();h.c.openTroopRecall();h.c.game.state.castles.nijo.troops--;await h.c.confirmTroopRecall();assert.equal(h.posts.length,0);h.c.openTroopRecall();await h.c.confirmTroopRecall();assert.equal(h.posts.length,1,'A newly reviewed current quote may be submitted');
});
test('unavailable access and failed requests retain the review and never display success',async()=>{
 for(const key of ['writable','saveEnabled']){
  const h=interaction();h.c.openTroopRecall();if(key==='writable')h.control.writable=false;else h.c.saveEnabled=false;await h.c.confirmTroopRecall();assert.equal(h.posts.length,0);assert.equal(h.control.closed,0);
 }
 for(const failure of ['transport','rejected']){
  const h=interaction();h.c.openTroopRecall();h.control.onRequest=async()=>{if(failure==='transport')throw Error('通信結果の確認が必要です。');return{ok:false,message:'現在の兵数を確認してください。'};};
  await h.c.confirmTroopRecall();assert.equal(h.posts.length,1);assert.equal(h.c.branchBookingPending,false);assert.equal(h.control.closed,0);assert.equal(h.c.activeModal,'troop-recall');assert.equal(h.toasts.length,1);assert(h.toasts[0].error);
 }
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' bulk recall UI checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
