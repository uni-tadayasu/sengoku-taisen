'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const copy=value=>JSON.parse(JSON.stringify(value));
const tests=[],test=(name,run)=>tests.push([name,run]);
const house={class:'kuge',houseId:'kujo',houseName:'九条家',imperialHouseName:null,originalClan:'天皇家',needsHouseSelection:false};
const sovereign={id:'u_sovereign',playerId:'u_sovereign',name:'御院',clan:'織田家',courtOffice:{title:'上皇',kind:'retired-emperor'},courtLineage:house};
function fixture(){
 const {doc,host}=setup(),context={document:doc,URL,URLSearchParams,location:{origin:'https://game.invalid',pathname:'/',search:''},setTimeout:()=>1,clearTimeout(){},queueMicrotask(){},SengokuStableDOM:require('../stable-dom.js')};
 context.window=context;vm.createContext(context);
 const load=(file,transform=source=>source)=>vm.runInContext(transform(read(file)),context,{filename:file});
 load('public-court.js');
 return{doc,host,context,load,court:context.SengokuPublicCourt};
}
test('public profile shows imperial affiliation while retaining the distinct family pedigree',()=>{
 const h=fixture();h.load('public-profile.js',source=>source.replace('global.SengokuLordProfile={open,','global.SengokuLordProfile={detail,open,'));
 h.host.innerHTML=h.context.SengokuLordProfile.detail(copy(sovereign));
 assert.equal(h.host.querySelector('.lord-public-identity p').textContent,'天皇家 · 九条家');
 assert.match(h.host.querySelector('.lord-public-origin').textContent,/出身家：天皇家/);
 assert.doesNotMatch(h.host.textContent,/織田家/);
 const noble={...copy(sovereign),courtOffice:{title:'参議',kind:'official',jurisdiction:'kyoto'},courtLineage:{...house,houseId:'konoe',houseName:'近衛家',originalClan:'武田家'}};
 h.host.innerHTML=h.context.SengokuLordProfile.detail(noble);
 assert.equal(h.host.querySelector('.lord-public-identity p').textContent,'公家 · 近衛家');
 assert.match(h.host.querySelector('.lord-public-origin').textContent,/出身家：武田家/);
});
test('field rows use current family text and crest without changing saved combat clan or ownership',()=>{
 const h=fixture(),crests=[];h.context.SengokuKamon={url:clan=>{crests.push(clan);return 'assets/kamon/unaffiliated.svg';}};h.load('field.js');
 const player={...copy(sovereign),homeCastleId:'muromachi_dono',homeCastleName:'室町殿',targetCastleId:'muromachi_dono',level:1,defenseTroops:100,defensePower:100,attackable:false};
 const before=JSON.stringify(player);h.host.innerHTML=h.context.SengokuField.publicRow(player,{identity:{id:'u_other',clan:'織田家'}});
 assert.match(h.host.textContent,/天皇家 · 九条家/);assert.doesNotMatch(h.host.textContent,/織田家/);assert.equal(crests.at(-1),'天皇家');
 assert.equal(h.host.querySelector('.field-player-row').classList.contains('is-self'),false);assert.equal(JSON.stringify(player),before);
 const slot=h.host.querySelector('[data-affiliation-player]'),row=h.host.querySelector('.field-player-row');assert(slot);
 h.court.update({player:{...player,courtOffice:null,courtLineage:{...house,houseId:'konoe',houseName:'近衛家'}}});
 assert.match(h.host.textContent,/公家 · 近衛家/);assert.doesNotMatch(h.host.textContent,/天皇家 · 九条家/);
 assert(slot.isConnected,'family changes preserve the mounted affiliation slot');assert.equal(h.host.querySelector('.field-player-row'),row);
});
test('trade and management normalization retain public court metadata and explicit demotions only',()=>{
 const h=fixture();
 h.load('trade.js',source=>source.replace('const api={createController,','const api={person,createController,'));
 h.load('moderation.js',source=>source.replace('const api={createController,','const api={player,who,createController,'));
 for(const normalize of [h.context.SengokuTrade.person,h.context.SengokuModeration.player]){
  const value=normalize({...copy(sovereign),secretToken:'not-public'});
  assert.deepEqual(copy(value.courtOffice),sovereign.courtOffice);assert.deepEqual(copy(value.courtLineage),house);
  assert.equal(value.clan,'織田家');assert.equal(value.secretToken,undefined);
  const removed=normalize({...copy(sovereign),courtOffice:null,courtLineage:null});assert.equal(removed.courtOffice,null);assert.equal(removed.courtLineage,null);
 }
 h.host.innerHTML=h.context.SengokuModeration.who(h.context.SengokuModeration.player(copy(sovereign)));
 assert.match(h.host.textContent,/天皇家 · 九条家/);assert.doesNotMatch(h.host.textContent,/織田家/);
});
test('operator candidate lists display public families while leaving appointment restrictions intact',()=>{
 const h=fixture();h.load('deputy-operator.js');h.load('secondary-operator.js');
 for(const [api,key,flag] of [[h.context.SengokuDeputyOperator,'deputy','isDeputy'],[h.context.SengokuSecondaryOperator,'secondaryOperator','isSecondaryOperator']]){
  const dto=api.clean({ok:true,revision:1,[key]:{...copy(sovereign),[flag]:true}}),value=dto[key==='secondaryOperator'?'secondary':'deputy'];
  assert.deepEqual(copy(value.courtOffice),sovereign.courtOffice);assert.deepEqual(copy(value.courtLineage),house);
  h.host.innerHTML=api.markup({authorized:true,loaded:true,ownerId:'u_operator',results:[copy(sovereign)],revision:1});
  assert.match(h.host.querySelector('.deputy-candidate-note,.secondary-candidate-note').textContent,/天皇家 · 九条家/);
  h.host.innerHTML=api.markup({authorized:true,loaded:true,ownerId:'u_operator',results:[{...copy(sovereign),isStaff:true}],revision:1});
  assert.match(h.host.querySelector('.deputy-candidate-note,.secondary-candidate-note').textContent,/京都御所の役職を先に解任/);
  assert.equal(h.host.querySelector('[data-player-id]').disabled,true);
 }
});
test('letter composition shows the recipient family without changing the recipient or sending a message',()=>{
 const h=fixture();let writes=0;
 h.load('letters.js',source=>source.replace('const api={createController,','const api={createView,createController,'));
 const controller=h.context.SengokuLetters.createController({getUser:()=>({id:'u_self'}),request:()=>{writes++;throw Error('This test cannot send requests');},storage:{getItem:()=>null,setItem(){},removeItem(){}}});
 const ui=h.context.SengokuLetters.createView(h.doc,controller),state={...controller.getState(),ownerId:'u_self',open:true,view:'compose',target:copy(sovereign),targetPlayerId:sovereign.id};
 ui.render(state);
 assert.match(h.doc.querySelector('.letters-recipient').textContent,/天皇家 · 九条家/);assert.doesNotMatch(h.doc.querySelector('.letters-recipient').textContent,/織田家/);
 assert.equal(state.targetPlayerId,sovereign.id);assert.equal(writes,0);controller.dispose();
});
test('shared family markup escapes custom house names in auxiliary profile and field renderers',()=>{
 const h=fixture();h.load('field.js');h.load('public-profile.js',source=>source.replace('global.SengokuLordProfile={open,','global.SengokuLordProfile={detail,open,'));
 const player={...copy(sovereign),courtOffice:null,courtLineage:{...house,class:'imperial',imperialHouseName:'<花霞宮>'},homeCastleId:'kiyosu',homeCastleName:'清洲城',level:1};
 for(const html of [h.context.SengokuLordProfile.detail(player),h.context.SengokuField.publicRow(player)]){
  h.host.innerHTML=html;assert.match(h.host.textContent,/皇族 · <花霞宮>/);assert.equal(h.host.querySelector('花霞宮'),null);assert.doesNotMatch(html,/<花霞宮>/);
 }
});
for(const [name,run] of tests){run();console.log('PASS '+name);}
console.log(tests.length+' auxiliary family display scenarios passed; no live requests or writes.');
