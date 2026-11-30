/* Real mounted views and the production interaction guard, with isolated data.
 * BACKGROUND_TEST_HEAD=1 runs the same scenarios against the pre-fix Git HEAD. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{execFileSync}=require('node:child_process');
const {setup}=require('./helpers/dom-model.cjs'),{attach}=require('./helpers/interaction-clock.cjs'),stable=require('../stable-dom.js');
const {SengokuEngine:E,SENGOKU_DATA}=require('../engine.js'),root=path.join(__dirname,'..');
const source=name=>process.env.BACKGROUND_TEST_HEAD==='1'?execFileSync('git',['show','HEAD:'+name+'.js'],{cwd:root,encoding:'utf8',maxBuffer:2000000}):fs.readFileSync(path.join(root,name+'.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value)),same=(a,b)=>assert(a===b,'native control must remain mounted'),tests=[],test=(name,run)=>tests.push([name,run]);
async function settle(){for(let i=0;i<80;i++)await Promise.resolve();}
function dom(){
 const {doc,host,$}=setup();let paints=0;
 const win={document:doc,SengokuStableDOM:{...stable,patch(node,...args){if(node===host)paints++;return stable.patch(node,...args);}}};doc.defaultView=win;
 const clock=attach(doc,win);
 const event=(type,node,extra={})=>clock.event(type,{target:node,stopPropagation(){},...extra},e=>node.dispatchEvent(e));
 return{doc,host,$,win,clock,event,get paints(){return paints;},hold(node=host){event('pointerdown',node,{pointerId:1});clock.advance(0);},release(node=host){event('pointerup',node,{pointerId:1});clock.advance(220);}};
}
function runModule(name,win){vm.runInNewContext(source(name),{window:win,document:win.document,console},{filename:name+'.js'});}
async function courtFixture(){
 const f=dom(),storage=new Map();let context={playerId:'reader',user:{id:'reader',name:'参内した領主'},epoch:1,accountEpoch:1,privilegeEpoch:1};
 const info={ok:true,eligible:true,requirement:{rankId:'court-7',rankName:'従五位',minScore:35000},evaluation:{score:35000,rankName:'従五位'},accessStamp:'court-access',self:{id:'reader',name:'参内した領主',title:'従五位',merit:0,canRespond:false,canAppoint:false},palace:{id:'kyoto_gosho',name:'京都御所',level:100,maxLevel:128,buildings:{keep:32},jobCount:2},features:{conversation:true,audience:true,roster:false},thresholds:[{title:'参議',minMerit:0}],contentRevision:1};
 const message=(seq,text)=>({id:'cc_'+String(seq).padStart(32,'0'),seq,text,createdAt:'2026-12-01T00:00:00Z',author:{kind:'visitor',id:'other',name:'別の領主'},own:false});let messages=[message(1,'最初の談話')];
 runModule('court',f.win);const mounted=f.win.SengokuCourt.mount(f.host,{initialSection:'chat',getContext:()=>context,now:()=>1000,storage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},request:async route=>{if(route==='/court')return clone(info);if(route.startsWith('/court/chat'))return{ok:true,messages:clone(messages),contentRevision:1,reset:false};throw Error('Unexpected fixture route '+route);}});
 await settle();assert(mounted.controller.snapshot().chatLoaded,'court fixture loaded');
 return{...f,mounted,info,message,set messages(value){messages=value;},get context(){return context;},set context(value){context=value;},get paints(){return f.paints;},dispose(){mounted.dispose();f.clock.guard.dispose();}};
}
async function covertFixture(){
 const f=dom(),game=new E({isAdmin:true,seed:25});game.state.covert.reserves.edo=80;
 let status={ownerId:'lord-a',linked:false,writable:true,readable:true,online:true,stamp:'same-campaign'};
 f.win.SENGOKU_DATA=SENGOKU_DATA;f.win.matchMedia=()=>({matches:true});runModule('covert',f.win);
 const mounted=f.win.SengokuCovert.mount(f.host,{getGame:()=>game,getStatus:()=>status,now:()=>1000,storage:{getItem:()=>null}});await settle();
 return{...f,mounted,game,get status(){return status;},set status(value){status=value;},get paints(){return f.paints;},dispose(){mounted.dispose();f.clock.guard.dispose();}};
}
async function fieldFixture(){
 const f=dom(),maps=[],requests=[];let mapUpdates=0,detailUpdates=0,marchListener=null,gate={writable:true},identity={id:'me'};
 const player=(id,castle)=>({playerId:id,name:'領主'+id,clan:'織田家',homeCastleId:castle,homeCastleName:castle,targetCastleId:castle,targetCastleName:castle,level:3,keepLevel:4,defenseTroops:1200,defensePower:4200,online:true,attackable:true,battleMode:'raid',capturable:false});let players=[player('me','kiyosu'),player('other','odawara')];
 const local={home:'kiyosu',troops:5000,command:3,resources:{rice:9000,gold:1000},army:[],tech:{},morale:80},geography={castles:{kiyosu:{lon:136.84,lat:35.21},odawara:{lon:139.15,lat:35.25}}},rules={targetCastles:true,specialBaseBattles:true,occupiedTerritoryBattles:true};
 Object.assign(f.win,{setTimeout:()=>1,clearTimeout(){},SENGOKU_DATA:{castles:[{id:'kiyosu',name:'清洲城'},{id:'odawara',name:'小田原城'}]},SengokuWorldMap:{mount(_host,opts){maps.push(opts);return{update(next){mapUpdates++;maps.push(next);},updateMarches(){},destroy(){}};}},SengokuTravelUI:{subscribe(fn){marchListener=fn;return()=>{marchListener=null;};}},SengokuOfficerHealthUI:{refresh(){detailUpdates++;},armyMarkup:()=>''}});
 runModule('field',f.win);
 const mounted=f.win.SengokuField.mount(f.host,{stateKey:'background-field',identity,geography,getSyncStatus:()=>gate,getState:()=>local,onRecallAll(){},request:async route=>{requests.push(route);return route.startsWith('/field/me')?{rules,relationships:[],battles:[],self:{homeCastleId:'kiyosu'},attack:{ready:true,availableTroops:5000,minTroops:300,maxTroops:100000,command:3,rice:9000}}:{targets:clone(players),players:[],total:2,rules};}});
 await mounted.refresh();await settle();assert(f.$('[data-field-players]').textContent.includes('領主other'),'field fixture loaded');
 return{...f,mounted,maps,requests,local,get mapUpdates(){return mapUpdates;},get detailUpdates(){return detailUpdates;},get gate(){return gate;},set gate(value){gate=value;},set players(value){players=value;},get players(){return players;},march(){marchListener?.({active:[{id:'march-one',kind:'field',status:'marching',actorPlayerId:'me',targetPlayerId:'other',targetCastleId:'odawara',arrivesAtMs:20000,timeBasis:'real'}]},{realNowMs:1000});},dispose(){mounted.destroy();f.clock.guard.dispose();}};
}

test('court folds twenty background notifications and an arriving chat read into one latest paint',async()=>{
 const f=await courtFixture(),input=f.$('#court-chat-input');assert(input);input.focus();input.value='書きかけ';f.event('input',input);f.clock.advance(220);
 const before=f.paints;f.event('compositionstart',input);f.clock.advance(0);f.messages=[f.message(1,'最初の談話'),f.message(2,'最新の談話')];await f.mounted.controller.load({background:true});
 for(let i=0;i<20;i++)f.mounted.refresh();assert.equal(f.paints,before,'no markup is patched while composition owns the controls');assert.doesNotMatch(f.host.textContent,/最新の談話/);assert.equal(f.mounted.controller.snapshot().chat.length,2,'data reads continue while paint is deferred');
 f.event('compositionend',input);f.clock.advance(220);assert.equal(f.paints,before+1);assert.match(f.host.textContent,/最新の談話/);same(f.$('#court-chat-input'),input);assert.equal(input.value,'書きかけ');same(f.doc.activeElement,input);f.dispose();
});
test('court removes revoked access immediately and cancels queued paints on disposal',async()=>{
 const f=await courtFixture(),input=f.$('#court-chat-input');f.hold(input);f.mounted.refresh();const before=f.paints;
 f.context={...f.context,privilegeEpoch:2,pending:true,user:null};f.mounted.refresh();assert.equal(f.paints,before+1);assert.equal(f.$('#court-chat-input'),null);assert.equal(input.isConnected,false);f.clock.advance(4000);assert.equal(f.$('#court-chat-input'),null);
 f.mounted.refresh();const stopped=f.paints;f.mounted.dispose();f.release(input);assert.equal(f.paints,stopped);f.clock.guard.dispose();
});
test('covert keeps native choices and batches twenty resource updates into one paint',async()=>{
 const f=await covertFixture(),select=f.$('#covert-source'),before=f.paints;select.focus();f.hold(select);
 for(let i=0;i<20;i++){f.game.state.resources.gold++;f.mounted.refresh();}
 assert.equal(f.paints,before);same(f.$('#covert-source'),select);f.clock.advance(500);assert.equal(f.paints,before);
 f.event('change',select);f.clock.advance(220);assert.equal(f.paints,before+1);same(f.$('#covert-source'),select);same(f.doc.activeElement,select);assert.equal(select.value,'edo');f.dispose();
});
test('covert applies access changes immediately but stable read-only updates still wait',async()=>{
 const f=await covertFixture(),select=f.$('#covert-source');f.hold(select);f.game.state.resources.gold++;f.mounted.refresh();const before=f.paints;
 f.status={...f.status,writable:false};f.mounted.refresh();assert.equal(f.paints,before+1);assert.equal(f.$('[data-covert-action="prepare-hire"]').disabled,true);
 for(let i=0;i<20;i++){f.game.state.resources.gold++;f.mounted.refresh();}assert.equal(f.paints,before+1);
 f.mounted.dispose();f.clock.advance(3000);assert.equal(f.paints,before+1);f.clock.guard.dispose();
});
test('field coalesces updates and preserves a pending map repaint after a narrower march update',async()=>{
 const f=await fieldFixture(),select=f.$('[data-field-input="filter"]'),before=f.mapUpdates,details=f.detailUpdates;select.focus();f.hold(select);
 for(let i=0;i<20;i++)f.mounted.update({});f.march();assert.equal(f.mapUpdates,before);assert.equal(f.detailUpdates,details);
 f.players=f.players.map(p=>p.playerId==='other'?{...p,name:'更新後の領主'}:p);await f.mounted.refresh({background:true});assert.equal(f.mapUpdates,before);assert.doesNotMatch(f.$('[data-field-players]').textContent,/更新後の領主/);
 f.event('change',select);f.clock.advance(220);assert.equal(f.mapUpdates,before+1,'the queued full map repaint must survive list-only notifications');assert.equal(f.detailUpdates,details+1);assert.match(f.$('[data-field-players]').textContent,/更新後の領主/);same(f.$('[data-field-input="filter"]'),select);same(f.doc.activeElement,select);f.dispose();
});
test('field reflects lost operation authority immediately and cancels work on destroy',async()=>{
 const f=await fieldFixture(),select=f.$('[data-field-input="filter"]');assert.equal(f.$('[data-field-action="recall-all"]').disabled,false);f.hold(select);f.mounted.update({});const before=f.mapUpdates;
 f.gate={writable:false};f.march();assert.equal(f.mapUpdates,before+1,'an access transition upgrades a narrow update to a complete paint');assert.equal(f.$('[data-field-action="recall-all"]').disabled,true);
 for(let i=0;i<20;i++)f.mounted.update({});assert.equal(f.mapUpdates,before+1);f.mounted.destroy();f.clock.advance(3000);assert.equal(f.mapUpdates,before+1);f.clock.guard.dispose();
});

function socialFixture(){
 const f=dom(),code=source('social'),start=code.includes('const socialPaintAccess=')?code.indexOf('const socialPaintAccess='):code.indexOf('function deferSocialRefresh('),end=code.indexOf('function patchSocial(',start);assert(start>=0&&end>start);
 let scope='account-one:world',draws=0,time=1000;const s={open:true,confirm:null,openedMail:null,syncStatus:{linked:true,ready:true,writable:true,leaseExpiresAt:new Date(100000).toISOString()}};
 const context=vm.createContext({global:f.win,body:f.host,dialog:{open:true},s,disposed:false,privilegeEpoch:1,refreshViewScope:()=>scope,Date:class extends Date{static now(){return time;}}});
 vm.runInContext(code.slice(start,end)+';this.defer=deferSocialRefresh;',context);const paint=()=>{if(!context.defer(f.host,paint))draws++;};paint();
 return{...f,s,context,paint,get draws(){return draws;},set scope(value){scope=value;},set time(value){time=value;},dispose(){f.clock.guard.dispose();}};
}
test('social read-only polling becomes one queued paint after its first access transition',()=>{
 const f=socialFixture();f.hold();f.s.syncStatus.writable=false;f.paint();assert.equal(f.draws,2,'loss of write access paints immediately');
 for(let i=0;i<20;i++)f.paint();assert.equal(f.draws,2,'unchanged read-only state must not force every paint');f.release();assert.equal(f.draws,3);f.dispose();
});
test('social role, account and lease-expiry changes remain immediate without repeated force',()=>{
 const f=socialFixture();f.hold();f.context.privilegeEpoch++;f.paint();assert.equal(f.draws,2);f.scope='account-two:world';f.paint();assert.equal(f.draws,3);
 f.time=100001;f.paint();assert.equal(f.draws,4,'lease expiry must invalidate controls immediately');for(let i=0;i<20;i++)f.paint();assert.equal(f.draws,4);f.release();assert.equal(f.draws,5);f.dispose();
});

(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} background view continuity scenarios passed; no live writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
