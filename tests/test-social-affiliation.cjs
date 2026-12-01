'use strict';
// Exercise the actual social transport and current player renderers with fake data.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8');
const lineage=(houseId='kujo')=>({class:'kuge',houseId,houseName:({kujo:'九条家',konoe:'近衛家'})[houseId],imperialHouseName:null,originalClan:'天皇家',needsHouseSelection:false});
const sovereign={id:'u_upper',name:'院の領主',clan:'織田家',guildName:'検証同盟',courtOffice:{title:'上皇',kind:'retired-emperor'},courtLineage:lineage(),isSecondaryOperator:true};
const noble={id:'u_noble',name:'公家の領主',clan:'徳川家',courtOffice:{title:'左大臣',kind:'official',jurisdiction:'kyoto'},courtLineage:lineage('konoe')};
const ordinary={id:'u_ordinary',name:'一般の領主',clan:'武田家',courtOffice:null,courtLineage:null};
function fixture(){
 const {doc,host}=setup(),storage=new Map(),requests=[],state={clan:'織田家',home:'muromachi_dono',gold:12345};
 const refreshes={title:0,affiliation:0};
 const saved=JSON.stringify(state);storage.set('sengoku-tento-save-v2',saved);let response={ok:true};
 const context={console,URL,URLSearchParams,AbortController,Date,Intl,setTimeout:()=>1,clearTimeout(){},document:doc,
  SENGOKU_API_BASE:'https://api.example.invalid',
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  SengokuBridge:{getState:()=>state,hasStarted:()=>true,setRoleAccess(){},setSyncAccess(){},applyCourtAccess(){},refreshAffiliation(){refreshes.affiliation++;}},
  SengokuTitle:{refresh(){refreshes.title++;}},
  SengokuCloudSync:{stop(){},start(){},getStatus:()=>({linked:true,ready:true,writable:true}),getDevice:()=>({id:'test-device',name:'検証端末'})},
  fetch:async(url,options)=>{requests.push({path:new URL(url).pathname,method:options.method||'GET'});const payload=typeof response==='function'?await response(url,options):response;return{ok:true,status:200,json:async()=>structuredClone(payload)};}
 };
 context.window=context;vm.createContext(context);
 for(const name of ['stable-dom.js','public-court.js'])vm.runInContext(read(name),context);
 const injected='global.__affiliationTest={s,api,loadMe,onlineView,friendListRows,recentLoginRows,profileView,acceptUser,refreshProfileLineage,setUI:(d,b)=>{dialog=d;body=b;}};global.SengokuSocial={open';
 vm.runInContext(read('social.js').replace('global.SengokuSocial={open',injected),context);
 const t=context.__affiliationTest;t.s.identity={id:sovereign.id,token:'x'.repeat(64)};t.s.connected=true;
 return{context,t,doc,host,state,saved,storage,requests,refreshes,setResponse:value=>{response=value;},court:context.SengokuPublicCourt};
}
const tests=[];const test=(name,run)=>tests.push({name,run});
test('online response displays the current family for sovereigns, nobles and ordinary players',async()=>{
 const h=fixture();h.setResponse({ok:true,players:[sovereign,noble,ordinary],total:3,nextCursor:null});
 const result=await h.t.api('/online',{auth:false,background:true});h.t.s.onlinePlayers=result.players;h.t.s.onlineTotal=result.total;h.t.s.onlineLoaded=true;
 h.host.innerHTML=h.t.onlineView();const rows=h.host.querySelectorAll('article.social-list-card');assert.equal(rows.length,3);
 assert.match(rows[0].textContent,/天皇家 · 九条家/);assert.match(rows[0].textContent,/検証同盟/);assert.doesNotMatch(rows[0].textContent,/織田家/);
 assert.match(rows[1].textContent,/公家 · 近衛家/);assert.doesNotMatch(rows[1].textContent,/徳川家/);
 assert.match(rows[2].textContent,/武田家/);assert.doesNotMatch(rows[2].textContent,/天皇家|公家/);
 assert.equal(h.t.s.onlinePlayers[0].clan,'織田家','The display fix must not rewrite the faction in transport data');
 assert.equal(JSON.stringify(h.state),h.saved);assert.equal(h.storage.get('sengoku-tento-save-v2'),h.saved);
 assert.deepEqual(h.requests,[{path:'/api/v1/online',method:'GET'}]);
});
test('another public response updates an already visible online row without disturbing a draft',async()=>{
 const h=fixture(),person={...ordinary,id:'u_transfer',clan:'織田家'};
 h.setResponse({ok:true,players:[person],total:1});const online=await h.t.api('/online',{auth:false,background:true});
 h.t.s.onlinePlayers=online.players;h.t.s.onlineTotal=1;h.t.s.onlineLoaded=true;
 h.host.innerHTML=h.t.onlineView()+'<textarea>編集中の書状</textarea>';
 const row=h.host.querySelector('article.social-list-card'),draft=h.host.querySelector('textarea');draft.value='まだ送っていない文章';draft.focus();
 h.setResponse({ok:true,player:{...person,courtOffice:sovereign.courtOffice,courtLineage:lineage()}});
 await h.t.api('/players/'+person.id+'/profile',{auth:false,background:true});
 assert.equal(h.host.querySelector('article.social-list-card'),row);assert.match(row.textContent,/天皇家 · 九条家/);assert.doesNotMatch(row.textContent,/織田家/);
 assert.equal(h.host.querySelector('textarea'),draft);assert.equal(draft.value,'まだ送っていない文章');assert.equal(h.doc.activeElement,draft);
});
test('friend and recent-login lists share affiliation labels even if only the id survived normalization',()=>{
 const h=fixture();h.court.update({players:[sovereign,noble]});
 const basic=person=>({id:person.id,name:person.name,clan:person.clan,online:true,lastLoginAt:'2026-12-01T01:00:00.000Z'});
 h.t.s.friends=[basic(sovereign),basic(noble)];h.host.innerHTML=h.t.friendListRows();
 assert.match(h.host.textContent,/天皇家 · 九条家/);assert.match(h.host.textContent,/公家 · 近衛家/);assert.doesNotMatch(h.host.textContent,/織田家|徳川家/);
 h.t.s.recentLogins.players=[basic(sovereign),basic(noble)];h.t.s.recentLogins.loaded=true;h.host.innerHTML=h.t.recentLoginRows();
 assert.match(h.host.textContent,/天皇家 · 九条家/);assert.match(h.host.textContent,/公家 · 近衛家/);assert.doesNotMatch(h.host.textContent,/織田家|徳川家/);
});
test('the current profile uses Imperial affiliation while keeping 九条家 and original history separate',()=>{
 const h=fixture();h.t.s.tab='profile';h.t.acceptUser({...sovereign});h.host.innerHTML=h.t.profileView();h.t.setUI(null,h.host);
 const current=h.host.querySelector('[data-social-lineage]');assert(current,'The profile has a current affiliation row');assert.match(current.textContent,/天皇家/);assert.match(current.textContent,/九条家/);assert.doesNotMatch(current.textContent,/織田家/);
 const ordinarySelf={...sovereign,isSecondaryOperator:false,courtOffice:null,courtLineage:null};h.t.acceptUser(ordinarySelf);h.t.refreshProfileLineage();
 assert.match(h.host.querySelector('[data-social-lineage]').textContent,/織田家/);assert.doesNotMatch(h.host.querySelector('[data-social-lineage]').textContent,/天皇家|九条家/);
 assert.equal(h.storage.get('sengoku-tento-save-v2'),h.saved);assert.equal(JSON.stringify(h.state),h.saved);
});
test('family-only changes refresh title and gameplay labels once while unchanged polls remain quiet',()=>{
 const h=fixture(),person={...ordinary,id:sovereign.id,clan:'織田家'};
 h.t.acceptUser(person);const initial={...h.refreshes};assert.deepEqual(initial,{title:1,affiliation:1});
 h.t.acceptUser({...person});assert.deepEqual(h.refreshes,initial,'An unchanged /me response does not repaint affiliation');
 const nobleSelf={...person,courtLineage:lineage()};h.t.acceptUser(nobleSelf);
 assert.deepEqual(h.refreshes,{title:initial.title+1,affiliation:initial.affiliation+1});
 h.t.acceptUser({...nobleSelf,courtLineage:{...nobleSelf.courtLineage}});assert.deepEqual(h.refreshes,{title:initial.title+1,affiliation:initial.affiliation+1},'An equivalent copied lineage remains unchanged');
 h.t.acceptUser({...nobleSelf,courtOffice:sovereign.courtOffice});assert.deepEqual(h.refreshes,{title:initial.title+2,affiliation:initial.affiliation+2},'A royal office updates the affiliation without requiring an operator role change');
 assert.equal(h.storage.get('sengoku-tento-save-v2'),h.saved);assert.equal(JSON.stringify(h.state),h.saved);
});
for(const shared of [false,true])for(const dismissed of [false,true])test(`a delayed ${shared?'shared':'single'} /me reply cannot revive ${dismissed?'dismissed royal metadata':'an older noble family'} after a newer online response`,async()=>{
 const h=fixture(),old={...sovereign,isSecondaryOperator:false,courtOffice:dismissed?sovereign.courtOffice:noble.courtOffice};
 const current={...old,courtOffice:dismissed?null:noble.courtOffice,courtLineage:dismissed?null:lineage('konoe')};
 h.t.s.tab='profile';h.t.acceptUser(old);h.t.s.onlinePlayers=[old];h.t.s.onlineLoaded=true;h.t.s.onlineTotal=1;h.host.innerHTML=h.t.onlineView();
 const card=h.host.querySelector('article.social-list-card');let releaseMe;
 h.setResponse((url)=>{
  const path=new URL(url).pathname;
  if(path==='/api/v1/me')return new Promise(resolve=>{releaseMe=resolve;});
  if(path==='/api/v1/online')return{ok:true,players:[current],total:1};
  throw Error('Unexpected synthetic request '+path);
 });
 const pending=h.t.loadMe(),joined=shared?h.t.api('/me'):null;
 assert.equal(typeof releaseMe,'function','The older account read is in flight');
 await h.t.api('/online',{auth:false,background:true});
 const expected=dismissed?'織田家':'公家 · 近衛家';
 assert.equal(h.court.affiliationText({id:old.id,clan:old.clan}),expected,'The newer public response is visible before the old account response');
 releaseMe({ok:true,user:old,friends:[],requests:[]});const result=await pending;
 if(joined){const copy=await joined;assert.notEqual(copy.user,result.user,'Shared read callers receive different cloned user objects');h.t.acceptUser(copy.user);}
 assert.equal(h.requests.filter(request=>request.path==='/api/v1/me').length,1,'Concurrent readers share one transport');
 assert.equal(h.t.s.user.clan,'織田家','Accepting display metadata must not rename the campaign faction');
 assert.equal(h.t.s.user.courtLineage?.houseId??null,dismissed?null:'konoe','The accepted current user keeps the newer public family');
 assert.equal(h.t.s.user.courtOffice?.kind??null,dismissed?null:'official','The accepted current user keeps a newer explicit dismissal');
 assert.equal(h.court.affiliationText(h.t.s.user),expected);assert.equal(h.host.querySelector('article.social-list-card'),card);assert.match(card.textContent,new RegExp(expected));
 assert.doesNotMatch(card.textContent,/天皇家|九条家/,'The delayed reply cannot restore the older visible affiliation');
 const profile=h.doc.createElement('section');profile.innerHTML=h.t.profileView();assert.equal(profile.querySelector('[data-social-lineage]').textContent,expected);
 assert.equal(h.storage.get('sengoku-tento-save-v2'),h.saved);assert.equal(JSON.stringify(h.state),h.saved);
});
test('unsafe public family and player names remain plain text in social cards',()=>{
 const h=fixture();const unsafe={id:'u_markup',name:'<script>領主</script>',clan:'<b>武家</b>',courtOffice:null,courtLineage:null};
 h.t.s.onlinePlayers=[unsafe];h.t.s.onlineLoaded=true;const html=h.t.onlineView();
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;b&gt;武家&lt;\/b&gt;/);assert.doesNotMatch(html,/<b>武家<\/b>/);
});
(async()=>{for(const {name,run}of tests){await run();console.log('PASS '+name);}console.log(`${tests.length} social affiliation scenarios passed. Synthetic responses only; player saves unchanged.`);})().catch(error=>{console.error(error);process.exitCode=1;});
