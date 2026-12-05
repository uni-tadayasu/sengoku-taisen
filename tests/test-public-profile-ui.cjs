'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {setup,Node}=require('./helpers/dom-model.cjs');
const read=name=>fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const {doc,host}=setup(),listeners=new Map(),timers=new Map();
let tick=0,clipboard='',blockClipboard=false;
doc.addEventListener=(type,handler)=>{if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(handler);};
doc.removeEventListener=(type,handler)=>listeners.get(type)?.delete(handler);
doc.getElementById=id=>doc.querySelector('#'+id);
const emit=async(type,target)=>Promise.all([...listeners.get(type)||[]].map(handler=>handler({target,preventDefault(){}})));
const create=doc.createElement.bind(doc);
doc.createElement=tag=>{
 const node=create(tag);
 if(tag==='dialog'){
   node.showModal=()=>{node.open=true;node.querySelector('[autofocus]')?.focus();};
   node.close=()=>{node.open=false;node.dispatchEvent({type:'close'});};
 }
 return node;
};
Object.defineProperty(Node.prototype,'hidden',{configurable:true,get(){return this.hasAttribute('hidden');},set(v){if(v)this.setAttribute('hidden','');else this.removeAttribute('hidden');}});
Node.prototype.select=function(){this.setSelectionRange(0,this.value.length);};
const context={document:doc,URL,URLSearchParams,AbortController,queueMicrotask,location:{origin:'https://game.example',pathname:'/',search:'?token=private&test=other'},navigator:{clipboard:{writeText:async url=>{if(blockClipboard)throw Error('denied');clipboard=url;}}},setTimeout:fn=>{timers.set(++tick,fn);return tick;},clearTimeout:id=>timers.delete(id)};
context.window=context;vm.createContext(context);
for(const file of ['officers-data.js','artwork.js','stable-dom.js','public-court.js'])vm.runInContext(read(file),context);
const existingStartHandlers=new Set(listeners.get('DOMContentLoaded'));
vm.runInContext(read('public-profile.js'),context);
const profileStart=[...listeners.get('DOMContentLoaded')].find(handler=>!existingStartHandlers.has(handler));
let artUpdates=0;context.SengokuArt.schedule=()=>{artUpdates++;};
const ui=context.SengokuLordProfile,officer=context.SENGOKU_OFFICERS[0],other=context.SENGOKU_OFFICERS[1];
const commander=(record,rank)=>({officerId:record.id,name:'サーバー名の代入不可',rank});
const player=(id,name,selected)=>({id,name,clan:'上杉家',commander:selected,isAdmin:true,isStaff:true,token:'secret-token',accountAccess:'private-field'});
let request,search,queries=[];
context.SengokuSocial={getPublicProfile:id=>request(id),searchPublicPlayers:q=>{queries.push(q);return search(q);}};
async function sharedEntryTiming(){
 for(const phase of ['loading','interactive','complete']){
  const {doc:entryDoc,host:entryHost}=setup(),events=new Map(),reads=[];
  let opens=0;
  entryDoc.readyState=phase;
  entryDoc.getElementById=id=>entryDoc.querySelector('#'+id);
  entryDoc.addEventListener=(type,handler,options)=>{if(!events.has(type))events.set(type,new Map());events.get(type).set(handler,options);};
  entryDoc.removeEventListener=(type,handler)=>events.get(type)?.delete(handler);
  const fire=type=>{for(const [handler,options]of [...events.get(type)||[]]){if(options?.once)events.get(type).delete(handler);handler({type});}};
  const createEntry=entryDoc.createElement.bind(entryDoc);
  entryDoc.createElement=tag=>{
   const node=createEntry(tag);
   if(tag==='dialog'){
    node.showModal=()=>{node.open=true;opens++;};
    node.close=()=>{node.open=false;node.dispatchEvent({type:'close'});};
   }
   return node;
  };
  entryHost.innerHTML='<button id="launch-enter">城を選んで始める</button><main id="main"></main>';
  const entry={document:entryDoc,URL,URLSearchParams,queueMicrotask,location:{origin:'https://game.example',pathname:'/',search:'?lord=u_shared_timing'},SENGOKU_AT_TITLE:true,
   SengokuSocial:{getPublicProfile:async id=>{reads.push(id);return{player:{id,name:'共有リンクの領主',clan:'上杉家',commander:null}};}},
   SengokuBridge:{renderGameplay:()=>assert.fail('shared entry must remain at the title')},setTimeout:()=>1,clearTimeout(){}};
  entry.window=entry;
  vm.runInNewContext(read('public-profile.js'),entry);
  assert.equal(reads.length,0,phase+' waits for DOM readiness or the current bundle to finish');
  await settle();
  if(phase==='loading'){
   assert.equal(opens,0,'a parser-time script waits for DOMContentLoaded');
   entryDoc.readyState='interactive';fire('DOMContentLoaded');await settle();
  }
  assert.equal(opens,1,phase+' opens its shared profile once');
  assert.deepEqual(reads,['u_shared_timing'],phase+' requests the intended profile once');
  assert.equal(entryDoc.getElementById('public-lord-profile').open,true);
  assert.equal(entryDoc.getElementById('main').innerHTML,'');assert.equal(entry.SENGOKU_AT_TITLE,true);
  // Later lifecycle notifications must not replay the initial destination.
  entryDoc.readyState='complete';fire('DOMContentLoaded');fire('load');await settle();
  assert.equal(opens,1);assert.deepEqual(reads,['u_shared_timing']);
  entry.SengokuLordProfile.dispose();
 }
 console.log('PASS shared profile entry opens once at loading, interactive and complete document states without entering gameplay');
}
async function main(){
 await sharedEntryTiming();
 for(const [id,asset]of [['of_45e0f4cb36ad','deputy-shimazu-yoshihisa-u-relief'],['of_b0616adde162','ieyasu-u']]){
  const specialOfficer=context.SENGOKU_OFFICERS.find(person=>person.id===id);assert(specialOfficer);
  const specialCommander={...commander(specialOfficer,'U'),deputyExclusive:true,isAdmin:true,isDeputy:true,canOperate:true};
  const card=ui.commanderCard(specialCommander);
  assert(card.includes(asset),'public profiles retain the verified special commander artwork');
  assert.doesNotMatch(card,/運営/,'visible and accessible public commander labels omit operator roles');
  const mounted=doc.createElement('div');ui.paintCommander(mounted,specialCommander,'u_special');
  assert(mounted.innerHTML.includes(asset));assert.doesNotMatch(mounted.innerHTML,/運営/);
 }
 host.innerHTML='<button id="launch-enter">城を選んで始める</button><main id="main"></main>';
 context.SENGOKU_AT_TITLE=true;context.location.search='?lord=u_shared';
 context.SengokuBridge={renderGameplay:()=>assert.fail('a public profile should not enter gameplay')};
 request=id=>({player:player(id,'共有リンクの領主',commander(officer,'A'))});
 profileStart();await settle();
 const shared=doc.getElementById('public-lord-profile');assert(shared.open);assert.match(shared.textContent,/共有リンクの領主/);
 assert.match(shared.innerHTML,/officers-A-/);assert.equal(doc.getElementById('main').innerHTML,'');assert.equal(context.SENGOKU_AT_TITLE,true);
 shared.close();context.SENGOKU_AT_TITLE=false;context.location.search='?token=private&test=other';
 host.innerHTML='<button id="return">領主を選ぶ</button>';const opener=doc.getElementById('return');opener.focus();
 let resolveA;const profileReads=[];
 request=id=>{profileReads.push(id);return id==='u_a'?new Promise(resolve=>resolveA=resolve):Promise.resolve({player:player(id,'鬼<王>',commander(officer,'SS'))});};
 const a=ui.open('u_a',opener),repeatOpen=ui.open('u_a',opener);
 await emit('visibilitychange',doc);await emit('visibilitychange',doc);
 assert.deepEqual(profileReads,['u_a']);await ui.open('u_b',opener);
 resolveA({player:player('u_a','古い領主',null)});await Promise.all([a,repeatOpen]);
 const dialog=doc.getElementById('public-lord-profile'),body=dialog.querySelector('[data-profile-body]');
 assert.equal(dialog.open,true);assert.match(body.textContent,/鬼<王>/);assert.match(body.textContent,new RegExp(officer.name));
 assert.match(body.innerHTML,/data-officer-rank="SS"/);assert.match(body.innerHTML,/officers-SS-/);
 for(const privateValue of ['古い領主','運営','スタッフ','token','private-field','サーバー名'])assert(!body.textContent.includes(privateValue));
 const art=body.querySelector('[data-art-url]'),close=dialog.querySelector('[data-profile-close]');
 close.focus();body.scrollTop=13;
 const refresh=()=>{const [id,run]=[...timers.entries()].at(-1);timers.delete(id);return run();};
 const artBaseline=artUpdates;
 for(let i=0;i<12;i++)await refresh();
 assert.equal(artUpdates,artBaseline);
 assert.equal(body.querySelector('[data-art-url]'),art);assert.equal(doc.activeElement,close);assert.equal(body.scrollTop,13);
 request=id=>({player:player(id,'鬼<王>',commander(other,'A'))});await refresh();
 assert(artUpdates>artBaseline,'a changed portrait must be scheduled even if its image node was retained');
 assert.equal(body.querySelector('[data-officer-id]').dataset.officerId,other.id);assert.match(body.innerHTML,/officers-A-/);
 request=id=>({player:{...player(id,'鬼<王>',null),courtLineage:{class:'kuge',houseId:'konoe',houseName:'偽の家柄',imperialHouseName:null,originalClan:'島津家'}}});await refresh();
 assert.match(body.textContent,/公家 · 近衛家/);assert.match(body.textContent,/出身家：島津家/);assert(!body.textContent.includes('偽の家柄'));
 request=id=>({player:{...player(id,'鬼<王>',null),courtLineage:{class:'imperial',houseId:'kujo',imperialHouseName:'<花霞宮>',originalClan:'島津家'}}});await refresh();
 assert.match(body.textContent,/皇族 · <花霞宮>/);assert.match(body.textContent,/出身家：島津家/);assert.equal(body.querySelector('花霞宮'),null);assert.match(context.SengokuPublicCourt.lineageMarkup({courtLineage:{class:'imperial',houseId:'kujo',imperialHouseName:'<花霞宮>'}}),/皇族 · &lt;花霞宮&gt;/);
 request=id=>({player:{...player(id,'武家の領主',null),courtRelations:{suzerain:{id:'u_kuge',name:'近衛の公家',houseName:'近衛家',imperialHouseName:null},vassals:[],vassalCount:0}}});await refresh();
 assert.match(body.textContent,/主従関係/);assert.match(body.textContent,/主君：近衛の公家 · 近衛家/);assert.equal(body.querySelector('[data-public-profile="u_kuge"]').textContent,'近衛の公家');assert(!body.textContent.includes('支払'));
 const relationNode=body.querySelector('.lord-public-relations');close.focus();body.scrollTop=27;await refresh();assert.equal(body.querySelector('.lord-public-relations'),relationNode);assert.equal(body.scrollTop,27);assert.equal(doc.activeElement,close);
 const inji={title:'院司',kind:'inji'},appointed={title:'右大臣',kind:'official',jurisdiction:'external'};
 request=id=>({player:{...player(id,'院司の領主',null),courtOffice:{...appointed,vassalOffice:inji},courtRelations:{suzerain:{id:'u_retired_lord',name:'上皇の領主'},vassals:[],vassalCount:0}}});await refresh();
 assert.match(body.querySelector('.lord-public-badges').textContent,/右大臣.*院司/);
 assert.match(body.querySelector('[data-court-seal="inji"]').getAttribute('aria-label'),/役職：院司/);
 assert.match(body.querySelector('.lord-public-relations').textContent,/主君：上皇の領主/);
 assert.doesNotMatch(body.querySelector('.lord-public-relations').textContent,/院司/,'The profile role belongs to its subject, not the named suzerain');
 request=id=>({player:{...player(id,'院司の領主',null),courtOffice:appointed,courtRelations:{suzerain:null,vassals:[],vassalCount:0}}});await refresh();
 assert.equal(body.querySelector('[data-court-seal="inji"]'),null);assert.match(body.querySelector('.lord-public-badges').textContent,/右大臣/);assert.equal(body.querySelector('.lord-public-relations'),null);
 request=id=>({player:{...player(id,'公家の領主',null),courtRelations:{suzerain:null,vassals:[{id:'u_samurai',name:'武家<甲>',clan:'島津家'}],vassalCount:1}}});await refresh();
 assert.match(body.textContent,/支配下の領主：1人/);assert.match(body.textContent,/武家<甲> · 島津家/);assert.equal(body.querySelector('甲'),null);assert.equal(body.querySelector('[data-public-profile="u_samurai"]').textContent,'武家<甲>');
 request=id=>({player:player(id,'鬼<王>',null)});await refresh();
 assert.match(body.textContent,/未編成/);assert.equal(body.querySelector('[data-art-url]'),null);assert.equal(body.querySelector('.lord-public-relations'),null);
 await emit('click',dialog.querySelector('[data-profile-copy]'));await settle();
 assert.equal(clipboard,'https://game.example/?lord=u_b');
 blockClipboard=true;await emit('click',dialog.querySelector('[data-profile-copy]'));await settle();
 const field=dialog.querySelector('[data-profile-url]');assert.equal(field.value,clipboard);assert.equal(doc.activeElement,field);assert.equal(field.selectionEnd,field.value.length);
 request=()=>Promise.reject(Object.assign(Error('not found'),{status:404}));await refresh();
 assert.equal(body.textContent,'');assert(dialog.querySelector('.lord-profile-share').hidden);assert.match(dialog.querySelector('[data-profile-status]').textContent,/閲覧できません/);
 await emit('click',close);assert.equal(dialog.open,false);assert.equal(doc.activeElement,opener);

 // A public profile selects only an opponent. The court checks eligibility
 // and requires a separate offer review before any negotiation is sent.
 const noRelations=()=>({suzerain:null,vassals:[],vassalCount:0});
 const noble=()=>({id:'u_negotiator',name:'近衛の公家',courtLineage:{class:'kuge',houseId:'konoe'},courtRelations:noRelations()});
 const warrior=()=>({...player('u_warrior','島津<武家>',null),isAdmin:false,isStaff:false,isDeputy:false,courtLineage:null,courtRelations:noRelations(),homeCastleId:'kiyosu',homeCastleOwnerId:'u_warrior'});
 let viewer=noble(),opponent=warrior(),auth={},negotiationReads=0;const openedNegotiations=[];
 context.SengokuSocial.getUser=()=>viewer;
 context.SengokuSocial.getCourtContext=()=>({playerId:viewer?.id||'',user:viewer?{id:viewer.id,isSento:viewer.isSento===true}:null,pending:false,banned:false,...auth});
 context.SengokuBridge.openCourtNegotiations=id=>{assert.equal(dialog.open,false,'public profile closes before the court navigation');openedNegotiations.push(id);return true;};
 request=()=>{negotiationReads++;return{player:opponent};};
 await ui.open(opponent.id,opener);let negotiate=body.querySelector('[data-profile-negotiation]');assert(negotiate);assert.equal(negotiate.textContent,'支配下入りを交渉');assert.equal(negotiate.dataset.profileNegotiation,'u_warrior');assert.equal(negotiate.getAttribute('aria-label'),'島津<武家>への主従交渉を開く');assert.equal(body.querySelector('武家'),null);assert.equal(openedNegotiations.length,0);
 viewer.courtLineage={class:'imperial',houseId:'konoe',imperialHouseName:'桜宮'};await ui.open(opponent.id,opener);assert(body.querySelector('[data-profile-negotiation]'),'a registered imperial family can select a warrior too');

 // Both current Sento titles can start negotiations without a noble lineage.
 for(const [kind,title] of [['retired-emperor','上皇'],['cloistered-emperor','法皇']]){
   viewer={id:'u_retired',name:'試験'+title,isSento:true,courtLineage:null,courtRelations:noRelations(),courtOffice:{kind,title}};opponent=warrior();auth={};
   await ui.open(opponent.id,opener);let entry=body.querySelector('[data-profile-negotiation]');assert(entry,title+' has a no-lineage entry');assert.equal(entry.dataset.profileNegotiator,viewer.id);
   const before=openedNegotiations.length;await emit('click',entry);assert.equal(openedNegotiations.length,before+1);assert.equal(openedNegotiations.at(-1),opponent.id);assert.equal(dialog.open,false);
   await ui.open(opponent.id,opener);entry=body.querySelector('[data-profile-negotiation]');viewer.isSento=false;await emit('click',entry);assert.equal(openedNegotiations.length,before+1,'loss of current Sento authority invalidates the existing entry');assert(dialog.open);
   await ui.open(opponent.id,opener);assert.equal(body.querySelector('[data-profile-negotiation]'),null,'the public title alone cannot display an actionable entry');
   viewer.isSento=true;auth={user:{id:viewer.id,isSento:false}};await ui.open(opponent.id,opener);assert.equal(body.querySelector('[data-profile-negotiation]'),null,'authenticated current context must agree with self Sento status');
 }
 const openedTaxes=[];
 context.SengokuBridge.openInsei=options=>{assert.equal(dialog.open,false);openedTaxes.push(options);return true;};
 viewer={id:'u_tax_sovereign',name:'法皇',isSento:true,courtLineage:null,courtRelations:noRelations(),courtOffice:{kind:'cloistered-emperor',title:'法皇'}};opponent=warrior();auth={};
 await ui.open(opponent.id,opener);
 let taxEntry=body.querySelector('[data-profile-taxation]');assert(taxEntry);assert.equal(body.querySelector('[data-profile-negotiation]'),null);
 await emit('click',taxEntry);assert.equal(openedTaxes.length,1);assert.equal(openedTaxes[0].tab,'tithes');assert.equal(openedTaxes[0].targetPlayerId,opponent.id);
 await ui.open(opponent.id,opener);taxEntry=body.querySelector('[data-profile-taxation]');viewer.isSento=false;await emit('click',taxEntry);assert.equal(openedTaxes.length,1);assert(dialog.open,'revoked authority cannot reuse the taxation entry');
 viewer={...viewer,isSento:true,courtOffice:{kind:'retired-emperor',title:'上皇'}};await ui.open(opponent.id,opener);assert.equal(body.querySelector('[data-profile-taxation]'),null);assert(body.querySelector('[data-profile-negotiation]'));
 delete context.SengokuBridge.openInsei;
 console.log('PASS only the current cloistered Emperor receives the exact-opponent taxation entry with live authority checks');
 openedNegotiations.length=0;
 for(const change of [()=>viewer=null,()=>viewer.courtLineage=null,()=>viewer.courtLineage={class:'kuge',houseId:null},()=>viewer.courtLineage={class:'kuge',houseId:'invalid'},()=>viewer.id=opponent.id,()=>auth.pending=true,()=>auth.banned=true,()=>auth.playerId='u_other',()=>viewer.courtRelations.suzerain={id:'u_other',name:'主君'},()=>viewer.courtRelations.vassals=[{id:opponent.id,name:opponent.name,clan:'島津家'}],()=>opponent.courtLineage={class:'kuge',houseId:'kujo'},()=>opponent.courtLineage={class:'kuge',houseId:null},()=>opponent.courtLineage={class:'imperial',houseId:'kujo',imperialHouseName:'葵宮'},()=>opponent.courtRelations.suzerain={id:'u_other',name:'既存の主君'},()=>opponent.courtRelations.vassalCount=1,()=>opponent.homeCastleOwnerId='u_other',()=>opponent.homeCastleId='kyoto_gosho',()=>opponent.isDeputy=true]){
   viewer=noble();opponent=warrior();auth={};change();await ui.open(opponent.id,opener);assert.equal(body.querySelector('[data-profile-negotiation]'),null,'unqualified, same-player and existing-relation profiles have no proposal entry');
 }
 viewer=noble();opponent=warrior();auth={};await ui.open(opponent.id,opener);negotiate=body.querySelector('[data-profile-negotiation]');assert(negotiate);
 viewer=null;await emit('click',negotiate);assert.equal(openedNegotiations.length,0);assert(dialog.open,'sign-out invalidates an existing button without navigating');
 viewer={...noble(),id:'u_different_account'};await emit('click',negotiate);assert.equal(openedNegotiations.length,0,'an old account button cannot select an opponent for the replacement account');
 viewer=noble();auth.banned=true;await emit('click',negotiate);assert.equal(openedNegotiations.length,0);auth={};
 const originalClose=dialog.close,newCourtFocus=doc.createElement('button');newCourtFocus.textContent='交渉の相手';doc.body.append(newCourtFocus);let delayedClose=0;
 dialog.close=()=>{dialog.open=false;delayedClose++;};context.SengokuBridge.openCourtNegotiations=id=>{assert.equal(dialog.open,false);openedNegotiations.push(id);newCourtFocus.focus();return true;};
 let finishProfile;request=()=>{negotiationReads++;return new Promise(resolve=>finishProfile=resolve);};const lateRead=ui.open(opponent.id,opener),readsBeforeClick=negotiationReads;
 await emit('click',negotiate);assert.deepEqual(openedNegotiations,['u_warrior']);assert.equal(negotiationReads,readsBeforeClick,'navigation does not wait for another profile request');assert.equal(delayedClose,1);assert.equal(doc.activeElement,newCourtFocus);await emit('click',negotiate);assert.equal(openedNegotiations.length,1,'a repeated click cannot navigate twice');
 dialog.dispatchEvent({type:'close'});assert.equal(doc.activeElement,newCourtFocus,'the queued public close event does not restore old focus over the court');finishProfile({player:{...opponent,name:'遅延プロフィール'}});await lateRead;assert.equal(dialog.open,false);assert(!body.textContent.includes('遅延プロフィール'));assert.equal(doc.activeElement,newCourtFocus);await emit('visibilitychange',doc);assert.equal(negotiationReads,readsBeforeClick,'closed profile polls stay dormant after navigation');
 dialog.close=originalClose;newCourtFocus.remove();delete context.SengokuSocial.getUser;delete context.SengokuSocial.getCourtContext;delete context.SengokuBridge.openCourtNegotiations;
 console.log('PASS registered noble/imperial profile negotiation entry, exact opponent, eligibility exclusions, live identity checks, close-before-navigation, double clicks and late response/focus guards');

 host.innerHTML=ui.directory();const form=doc.getElementById('public-lord-search'),input=form.querySelector('[name=q]'),list=host.querySelector('[data-search-list]');
 let resolveSearch;search=q=>q==='上杉'?new Promise(resolve=>resolveSearch=resolve):Promise.resolve({players:[player('u_az','伊達甲',null)]});
 input.value='上杉';const pending=emit('submit',form);await emit('submit',form);assert.deepEqual(queries,['上杉']);input.value='伊達';await emit('submit',form);
 resolveSearch({players:[player('u_other','古い検索',null)]});await pending;
 assert.deepEqual(queries,['上杉','伊達']);assert.equal(list.querySelector('[data-public-profile]').dataset.publicProfile,'u_az');assert(!list.textContent.includes('古い検索'));
 input.value='一';await emit('submit',form);assert.equal(queries.length,2);assert.equal(list.textContent,'');assert.match(host.querySelector('[data-search-status]').textContent,/2〜24/);
 assert.equal(ui.profileButton({id:'../private',name:'偽'}),'');
 let picker,onlineReads=0;
 context.SengokuInputList={open:options=>{picker=options;}};
 context.SengokuSocial.getOnlineCandidates=async()=>{onlineReads++;return [player('u_one','同名',null),player('u_two','同名',null)];};
 const browse=form.querySelector('[data-profile-candidates]');
 await emit('click',browse);
 assert.equal(browse.textContent,'一覧');assert.equal(picker.trigger,browse);assert(picker.valid());
 const online=await picker.load('');
 assert.equal(onlineReads,1);assert.deepEqual(Array.from(online,row=>[row.value,row.label,row.detail]),[['u_one','同名','上杉家 · u_one'],['u_two','同名','上杉家 · u_two']]);
 const previousQueries=queries.length;
 assert.equal((await picker.load('一')).length,0);assert.equal(queries.length,previousQueries);
 const hits=await picker.load('伊達');assert.equal(hits[0].value,'u_az');assert.equal(hits[0].token,undefined);
 picker.onSelect(online[1]);assert.equal(input.value,'u_two');assert.equal(onlineReads,1);assert.equal(queries.length,previousQueries+1);
 form.remove();assert.equal(picker.valid(),false);picker.onSelect(hits[0]);assert.equal(input.value,'u_two');
 console.log('PASS public profile chooser lists online identities, searches public names, disambiguates same-name lords and fills only the attached field');
 const social=read('social.js').replace('global.SengokuSocial={open','global.__owner={s,ownCommanderSection,registerView,onlineView};global.SengokuSocial={open');
 vm.runInContext(social,context);const owner=context.__owner;
 owner.s.tab='profile';context.SengokuBridge={getState:()=>({clan:'上杉家'}),hasStarted:()=>true,getLocalCommander:()=>commander(other,'C')};
 const local=owner.ownCommanderSection();assert.match(local,/data-own-commander/);assert.match(local,/officers-C-/);assert.match(local,/この端末/);assert(!local.includes('data-public-profile='));
 owner.s.user=player('u_owner','本人',commander(officer,'S'));
 const self=owner.ownCommanderSection();assert.match(self,/officers-S-/);assert.match(self,/data-public-profile="u_owner"/);
 owner.s.identity={id:'u_other'};owner.s.user=null;assert.equal(owner.ownCommanderSection(),'');
 context.SENGOKU_API_BASE='https://api.example.invalid';owner.s.identity={id:'u_owner',token:'private-token'};
 const reads=[];context.fetch=async(url,options)=>{reads.push({url,options});return {ok:true,status:200,json:async()=>({ok:true})};};
 await context.SengokuSocial.getPublicProfile('u_target');await context.SengokuSocial.searchPublicPlayers('伊達');
 assert.equal(new URL(reads[0].url).pathname,'/api/v1/players/u_target/profile');assert.equal(new URL(reads[1].url).searchParams.get('q'),'伊達');
 for(const {options} of reads){assert.equal(options.method,'GET');assert.equal(options.headers.Authorization,undefined);assert.equal(options.credentials,'omit');}
 const {SengokuEngine}=require('../engine.js'),game=new SengokuEngine({officers:context.SENGOKU_OFFICERS,seed:1});
 const localGetter=read('app.js').split('\n').find(line=>line.startsWith('  function getLocalCommander('));
 assert(localGetter);context.game=game;context.state=()=>game.state;context.startPending=true;
 vm.runInContext(localGetter,context);assert.equal(context.getLocalCommander(),null);
 context.startPending=false;const enlisted=game.officer(game.state.army[0]);assert.equal(context.getLocalCommander().officerId,enlisted.id);assert.equal(context.getLocalCommander().rank,enlisted.rank);
 assert(game.assignArmy([]).ok);assert.equal(context.getLocalCommander(),null);
 console.log('PASS commander profile, live rank/removal, 12 identical polls, stale player/search responses, anonymous discovery, private-field exclusion, sharing, focus return and local/self views.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
