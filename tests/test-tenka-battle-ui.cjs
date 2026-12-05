/* Local fixtures only: no real tournament or player is modified. */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const {documentFixture,storageFixture} = require('./test-events-ui.cjs');
const source = fs.readFileSync(require.resolve('../tenka-battle.js'),'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const NOW = Date.parse('2026-12-05T05:00:00Z'), TERM = 15*86400000;
const OWNER = 'operator', RIGHT = 'sg_' + 'a'.repeat(32), EVENT = 'tb_' + 'b'.repeat(32), TOKEN = 'c'.repeat(64);
const deferred = () => {let resolve,reject;const promise = new Promise((yes,no) => {resolve=yes;reject=no;});return {promise,resolve,reject};};
const drain = async () => {for(let i=0;i<30;i++) await Promise.resolve();};
const access = (playerId=OWNER,manage=true) => ({playerId,user:{id:playerId,name:'試験領主',canOperate:manage,isAdmin:manage},canOperate:manage,epoch:1,accountEpoch:1,privilegeEpoch:1,pending:false,banned:false,connected:true});
const rankings = (length=10) => Array.from({length},(_,index) => ({rank:index+1,playerId:'player_'+(index+1),name:['東の領主','西の領主','南の領主','北の領主'][index] || '領主'+(index+1),militaryPower:100000-index*5000,totalTroops:100000-index*5000,baseId:['edo','saga','osaka','kiyosu'][index%4],baseName:['江戸城','佐賀城','大阪城','清洲城'][index%4]}));
function eventFixture(extra={}) {
  const participants = rankings(4).map(({rank,...row}) => ({...row,seed:rank,combatPower:row.totalTroops*2}));
  const matches = [
    {id:'semi_1',round:'semifinal',aId:'player_1',bId:'player_4',winnerId:'player_1',aPower:200000,bPower:170000},
    {id:'semi_2',round:'semifinal',aId:'player_2',bId:'player_3',winnerId:'player_3',aPower:180000,bPower:190000},
    {id:'final',round:'final',aId:'player_1',bId:'player_3',winnerId:'player_1',aPower:210000,bPower:180000},
    {id:'third',round:'third',aId:'player_4',bId:'player_2',winnerId:'player_2',aPower:170000,bPower:200000}
  ];
  const order = ['player_1','player_3','player_2','player_4'];
  return {id:EVENT,name:'天下分け目の合戦',createdAt:NOW,expiresAt:NOW+TERM,governmentId:RIGHT,governmentName:'天下分け目幕府',winnerId:'player_1',participants,matches,standings:order.map((id,index) => ({rank:index+1,...Object.fromEntries(Object.entries(participants.find(p=>p.playerId===id)).filter(([key])=>['playerId','name','baseId','baseName'].includes(key)))})),...extra};
}
function view({manage=true,complete=false,length=10}={}) {
  const event = complete ? eventFixture() : null;
  return {version:1,serverNow:NOW,canManage:manage,rankingToken:manage?TOKEN:null,ranking:manage?rankings(length):[],latest:event,history:event?[copy(event)]:[]};
}
function durabilityRankings(length=10) {
  return rankings(length).map((row,index) => ({...row,totalTroops:index ? row.totalTroops : 0,totalDurability:index ? 40000 : row.totalTroops+40000,militaryPower:row.totalTroops+40000}));
}
function durabilityEvent(extra={}) {
  return eventFixture({scoringVersion:2,participants:durabilityRankings(4).map(({rank,...row}) => ({...row,seed:rank,combatPower:row.militaryPower*2})),...extra});
}
function durabilityView({manage=true,complete=false,length=10}={}) {
  const event = complete ? durabilityEvent() : null;
  return {version:2,serverNow:NOW,canManage:manage,rankingToken:manage?TOKEN:null,ranking:manage?durabilityRankings(length):[],latest:event,history:event?[copy(event)]:[]};
}
function setup({context=access(),snapshot=view(),storage=storageFixture(),server=null}={}) {
  let who=copy(context),handler=null,sequence=0,elapsed=0,tick=null;
  const {doc,entry}=documentFixture(),calls=[],toasts=[],opened=[]; doc.body.appendChild=node=>doc.body.append(node);
  server ||= {snapshot:copy(snapshot),receipts:new Map(),commits:0};
  const response = () => ({...copy(server.snapshot),serverNow:NOW+elapsed});
  const base = async (route,opts={}) => {
    if (opts.method !== 'POST') {assert.equal(route,'/tenka-battle');return {ok:true,tenkaBattle:response()};}
    assert.equal(route,'/tenka-battle/start'); assert.deepEqual(Object.keys(opts.data).sort(),['rankingToken','requestId']);
    const record=opts.data,prior=server.receipts.get(record.requestId);
    if (prior) return {...copy(prior),idempotent:true,tenkaBattle:response()};
    if(record.rankingToken!==server.snapshot.rankingToken)throw Object.assign(Error('軍事力の順位が更新されました。'),{status:409,code:'TENKA_RANKING_CHANGED'});
    const event=eventFixture({createdAt:NOW+elapsed,expiresAt:NOW+elapsed+TERM});
    server.snapshot.latest=event;server.snapshot.history=[copy(event)];server.snapshot.rankingToken='d'.repeat(64);server.commits++;
    const result={ok:true,idempotent:false,event:copy(event),receipt:{eventId:event.id,requestId:record.requestId,winnerId:event.winnerId,governmentId:event.governmentId},tenkaBattle:response()};
    server.receipts.set(record.requestId,copy(result));return result;
  };
  const scope={console,Date,Intl,JSON,Math,Promise,Object,Set,Map,document:doc,localStorage:storage,performance:{now:()=>elapsed},crypto:{randomUUID:()=>'tenka_request_'+ ++sequence},setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{tick=null;},
    SengokuBridge:{getExpansionAccess:()=>copy(who),toast:(...args)=>toasts.push(args),playInterfaceSound(){}},
    SengokuSocial:{getExpansionContext:()=>copy(who),expansionRequest:(route,opts={})=>{calls.push({route,opts:copy(opts),owner:who.playerId});return handler?handler(route,opts,base):base(route,opts);}},
    SengokuGosanke:{open:options=>{opened.push(copy(options));return true;},refreshAccess(){}},SengokuShogunate:{open(){},refreshAccess(){}}};
  scope.window=scope;vm.createContext(scope);vm.runInContext(source,scope);
  const api=scope.SengokuTenkaBattle,get=selector=>doc.querySelector(selector);
  const click=action=>{const node=get('[data-tenka="'+action+'"]');assert(node,'Missing '+action);get('.tenka-dialog').dispatch('click',node);};
  return {api,scope,doc,entry,get,click,calls,server,storage,toasts,opened,base,response,posts:()=>calls.filter(call=>call.opts.method==='POST'),setHandler:fn=>{handler=fn;},setContext:value=>{who=copy(value);},advance:ms=>{elapsed+=ms;tick?.();},hasTimer:()=>Boolean(tick)};
}
const tests=[],test=(name,run)=>tests.push([name,run]);
test('bounded public DTO excludes role metadata and verifies the complete bracket',()=>{
  const s=setup(),raw=view({complete:true});raw.latest.secret='PRIVATE';raw.latest.participants[0].isAdmin=true;raw.history[0]=copy(raw.latest);
  const clean=s.api.cleanData(raw);assert(clean);assert(!JSON.stringify(clean).includes('PRIVATE'));assert(!('isAdmin' in clean.latest.participants[0]));
  for(const change of [v=>v.ranking[1].playerId=v.ranking[0].playerId,v=>v.ranking[1].totalTroops++,v=>v.ranking[0].rank=2,v=>v.rankingToken='wrong',v=>v.canManage=false,v=>v.history.push(copy(v.history[0])),v=>v.latest.expiresAt++]){const bad=copy(raw);change(bad);assert.equal(s.api.cleanData(bad),null);}
  for(const change of [v=>v.matches[2].aId='player_2',v=>v.matches[3].winnerId='player_1',v=>v.matches[0].bId='player_2',v=>v.standings[1].playerId='player_2',v=>v.participants[0].combatPower=Infinity,v=>v.winnerId='player_2']){const bad=eventFixture();change(bad);assert.equal(s.api.cleanEvent(bad),null);}
});
test('durability scoring accepts a zero-troop owner and retains old APIs and tournament history',()=>{
  const s=setup(),raw=durabilityView({complete:true});
  const old=eventFixture({id:'tb_'+'e'.repeat(32),createdAt:NOW-1000,expiresAt:NOW-1000+TERM});raw.history.push(old);
  const clean=s.api.cleanData(raw);assert(clean);assert.equal(clean.version,2);
  assert.equal(clean.ranking[0].totalTroops,0);assert.equal(clean.ranking[0].totalDurability,140000);assert.equal(clean.ranking[0].militaryPower,140000);
  assert.equal(clean.latest.scoringVersion,2);assert.equal(clean.latest.participants[0].totalTroops,0);assert.equal(clean.latest.participants[0].totalDurability,140000);
  assert(!('scoringVersion' in clean.history[1]));assert(!('totalDurability' in clean.history[1].participants[0]));
  assert(s.api.cleanData(view({complete:true})),'The new client can precede the version 2 backend');
  assert(s.api.cleanEvent(eventFixture({scoringVersion:1})));assert(s.api.cleanData(clean),'A sanitized mixed history remains valid');
  const unqualified=copy(raw);Object.assign(unqualified.ranking[0],{totalTroops:0,totalDurability:0,militaryPower:0});assert.equal(s.api.cleanData(unqualified),null);
});
test('durability scoring verifies the complete sum, safe integers and ordering by military power',()=>{
  const s=setup(),raw=durabilityView();
  for(const change of [
    v=>v.version=3,v=>v.version=1,v=>delete v.ranking[0].totalDurability,
    v=>v.ranking[0].totalDurability=-1,v=>v.ranking[0].totalDurability=.5,v=>v.ranking[0].totalDurability='140000',v=>v.ranking[0].totalDurability=Infinity,
    v=>v.ranking[0].totalTroops=-1,v=>v.ranking[0].totalTroops=NaN,v=>v.ranking[0].militaryPower++,
    v=>Object.assign(v.ranking[0],{totalTroops:Number.MAX_SAFE_INTEGER,totalDurability:1,militaryPower:Number.MAX_SAFE_INTEGER+1}),
    v=>Object.assign(v.ranking[1],{totalDurability:45001,militaryPower:140001}),
    v=>{v.ranking[0].playerId='player_z';Object.assign(v.ranking[1],{playerId:'player_a',totalDurability:45000,militaryPower:140000});}
  ]) {const bad=copy(raw);change(bad);assert.equal(s.api.cleanData(bad),null);}
  const tied=copy(raw);tied.ranking[0].playerId='player_a';Object.assign(tied.ranking[1],{playerId:'player_z',totalDurability:45000,militaryPower:140000});assert(s.api.cleanData(tied),'Tied scores use player ID even when troop counts differ');
  const noFort=copy(raw);Object.assign(noFort.ranking[0],{totalTroops:140000,totalDurability:0,militaryPower:140000});assert(s.api.cleanData(noFort));
});
test('new event records require their durability component and reject silent legacy reinterpretation',()=>{
  const s=setup(),raw=durabilityEvent();assert(s.api.cleanEvent(raw));
  for(const change of [v=>delete v.scoringVersion,v=>v.scoringVersion=1,v=>v.scoringVersion=null,v=>v.scoringVersion=3,v=>delete v.participants[0].totalDurability,v=>v.participants[0].totalDurability=-1,v=>v.participants[0].militaryPower++,v=>v.participants[0].combatPower=0]){const bad=copy(raw);change(bad);assert.equal(s.api.cleanEvent(bad),null);}
  const missing=eventFixture({scoringVersion:2});assert.equal(s.api.cleanEvent(missing),null);
  const old=eventFixture();old.participants[0].totalDurability=1;assert.equal(s.api.cleanEvent(old),null);
});
test('the ranking and review display military points with troop and remaining durability components',async()=>{
  const s=setup({snapshot:durabilityView()});assert(await s.api.open());
  const ranking=s.get('.tenka-ranking'),first=ranking.querySelector('tbody').querySelectorAll('tr')[0];
  assert(ranking.textContent.includes('全保有兵数と領有拠点の現在耐久値の合計'));assert(ranking.textContent.includes('兵士1人・耐久値1を各1点'));
  assert(first.querySelector('.tenka-number').textContent.includes('140,000点'));assert.equal(first.querySelector('.tenka-force-breakdown').textContent,'兵士 0人・拠点耐久 140,000');
  assert(!s.get('[data-tenka="prepare"]').disabled);assert(s.api.prepare());
  const entrant=s.get('.tenka-entrants').querySelectorAll('li')[0];assert(entrant.textContent.includes('軍事力 140,000点'));assert.equal(entrant.querySelector('.tenka-force-breakdown').textContent,'兵士 0人・拠点耐久 140,000');
  assert.equal(s.posts().length,0);s.api.close();
  const legacy=setup();assert(await legacy.api.open());assert(!legacy.get('.tenka-ranking').textContent.includes('領有拠点の現在耐久値'));assert(!legacy.get('.tenka-force-breakdown').textContent.includes('拠点耐久'));legacy.api.close();
});
test('anonymized players remain in past brackets without reviving their names',()=>{
  const s=setup(),event=eventFixture(),anonymous='system:deleted-player:12345678-abcd-1234-abcd-123456789012';
  event.winnerId=anonymous;
  for(const p of [...event.participants,...event.standings])if(p.playerId==='player_1'){p.playerId=anonymous;p.name='削除済みの領主';}
  for(const m of event.matches)for(const key of ['aId','bId','winnerId'])if(m[key]==='player_1')m[key]=anonymous;
  assert(s.api.cleanEvent(event));
});
test('guests, banned, pending and mismatched identities cannot load a tournament',async()=>{
  for(const change of [{user:null},{pending:true},{banned:true},{user:{id:'somebody-else'}}]){const s=setup({context:{...access(),...change}});assert.equal(await s.api.open(),false);assert.equal(s.calls.length,0);assert.equal(s.get('.tenka-dialog'),null);}
});
test('ordinary players can read results but cannot see top ten or start controls',async()=>{
  const s=setup({context:access('player_4',false),snapshot:view({manage:false,complete:true})});assert(await s.api.open());assert(s.get('.tenka-result'));assert.equal(s.get('.tenka-ranking'),null);assert.equal(s.api.prepare(),false);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);assert.equal(s.get('[data-tenka="gosanke"]'),null);s.api.close();
});
test('fewer than four qualified players leaves no actionable start button',async()=>{
  const s=setup({snapshot:view({length:3})});assert(await s.api.open());assert(s.get('[data-tenka="prepare"]').disabled);assert.equal(s.api.prepare(),false);assert.equal(await s.api.confirm(),false);assert(s.get('.tenka-content').textContent.includes('4名必要'));assert.equal(s.posts().length,0);s.api.close();
});
test('operator previews all four entrants and actual home title rule before a write',async()=>{
  const s=setup();assert(await s.api.open());assert.equal(s.get('.tenka-table').querySelector('tbody').querySelectorAll('tr').length,10);assert(s.get('.tenka-ranking').textContent.includes('運営・サブ運営・サブサブ運営・スタッフを除く領主'));s.click('prepare');assert(s.api.getState().confirmation);
  const description=s.get('.tenka-confirm').textContent;for(const p of rankings(4))assert(description.includes(p.name));assert(description.includes('運営陣を除いた軍事力上位4名'));assert(description.includes('準決勝'));assert(description.includes('御三家・佐賀城'));assert(!description.includes('尾張'));assert(description.includes('本領の兵・城・資源を消費しません'));assert.equal(s.posts().length,0);
  s.click('confirm');await drain();assert.equal(s.server.commits,1);assert.equal(s.posts().length,1);assert.equal(s.api.getState().pending,null);assert.equal(s.get('.tenka-matches').querySelectorAll('.tenka-match').length,4);assert.equal(s.get('.tenka-standings').querySelectorAll('li').length,4);assert(s.api.getState().message.includes('征夷大将軍'));s.api.close();
});
test('latest winner opens exactly their government roster and expiry disables the action',async()=>{
  const s=setup({context:access('player_1',false),snapshot:view({manage:false,complete:true})});assert(await s.api.open());assert(s.get('[data-tenka="gosanke"]'));assert(s.api.openGosanke());assert.deepEqual(s.opened,[{governmentId:RIGHT}]);assert.equal(s.get('.tenka-dialog'),null);
  const t=setup({context:access('player_1',false),snapshot:view({manage:false,complete:true})});await t.api.open();t.advance(TERM);assert(t.get('[data-tenka="gosanke"]').disabled);assert.equal(t.api.openGosanke(),false);assert.equal(t.opened.length,0);t.api.close();
});
test('lost response survives reload with the same request and never re-runs matches',async()=>{
  const s=setup();await s.api.open();let lost=false;s.setHandler(async(route,opts,base)=>{const result=await base(route,opts);if(opts.method==='POST'&&!lost){lost=true;throw Error('Response lost');}return result;});s.api.prepare();assert.equal(await s.api.confirm(),false);assert.equal(s.server.commits,1);assert(s.api.getState().pending);const original=copy(s.posts()[0].opts.data);s.api.close();
  const restored=setup({server:s.server,storage:s.storage});assert(await restored.api.open());assert(restored.api.getState().pending);assert(await restored.api.retry());assert.deepEqual(restored.posts()[0].opts.data,original);assert.equal(s.server.commits,1);assert.equal(restored.api.getState().pending,null);assert(restored.api.getState().message.includes('同じ合戦結果'));restored.api.close();
});
test('a replay outside the newest ten events displays its own recovered result',async()=>{
  const s=setup();await s.api.open();s.setHandler(async(route,opts,base)=>{const result=await base(route,opts);if(opts.method==='POST')throw Error('Response lost');return result;});s.api.prepare();await s.api.confirm();s.api.close();
  const newer=eventFixture({id:'tb_'+'e'.repeat(32),createdAt:NOW+1000,expiresAt:NOW+1000+TERM});s.server.snapshot.latest=newer;s.server.snapshot.history=[copy(newer)];
  const restored=setup({server:s.server,storage:s.storage});await restored.api.open();assert(await restored.api.retry());assert.equal(restored.api.getState().recoveredEvent.id,EVENT);assert.equal(restored.api.getState().data.latest.id,newer.id);assert(restored.get('.tenka-result').textContent.includes('確認した開催結果'));restored.api.close();
});
test('double confirmation and a pending result cannot create another request',async()=>{
  const s=setup(),wait=deferred();await s.api.open();s.setHandler((route,opts,base)=>opts.method==='POST'?wait.promise:base(route,opts));s.api.prepare();const first=s.api.confirm();assert.equal(await s.api.confirm(),false);assert.equal(s.api.prepare(),false);assert.equal(await s.api.retry(),false);assert.equal(s.posts().length,1);wait.resolve(await s.base(s.posts()[0].route,s.posts()[0].opts));assert(await first);assert.equal(s.server.commits,1);s.api.close();
});
test('storage failure or a silently dropped write prevents tournament creation',async()=>{
  for(const silent of [false,true]){const storage=storageFixture();storage.setItem=()=>{if(!silent)throw Error('Storage blocked');};const s=setup({storage});await s.api.open();s.api.prepare();assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);assert(s.api.getState().error);s.api.close();}
});
test('a changed ranking cancels an already reviewed set of entrants',async()=>{
  const s=setup();await s.api.open();s.api.prepare();s.server.snapshot.rankingToken='e'.repeat(64);assert(await s.api.refresh());assert.equal(s.api.getState().confirmation,null);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);s.api.close();
});
test('server ranking rejection clears only a definitive pending action and reloads entrants',async()=>{
  const s=setup();await s.api.open();s.api.prepare();s.server.snapshot.rankingToken='e'.repeat(64);assert.equal(await s.api.confirm(),false);assert.equal(s.server.commits,0);assert.equal(s.api.getState().pending,null);assert.equal(s.api.getState().data.rankingToken,'e'.repeat(64));assert(s.api.getState().error.includes('順位'));assert.equal(s.calls.filter(c=>c.opts.method==='GET').length,2);s.api.close();
});
test('malformed receipts and retryable failures retain their operation for recovery',async()=>{
  for(const kind of ['mismatch','invalid-bracket','retryable']){const s=setup();await s.api.open();s.api.prepare();s.setHandler(async(route,opts,base)=>{if(opts.method!=='POST')return base(route,opts);if(kind==='retryable')throw Object.assign(Error('結果の再確認が必要です。'),{status:409,code:'TENKA_RANKING_CHANGED',retryable:true});const result=await base(route,opts);if(kind==='mismatch')result.receipt.winnerId='player_4';else result.event.matches[2].aId='player_2';return result;});assert.equal(await s.api.confirm(),false);assert(s.api.getState().pending);assert(s.api.getState().error);assert.equal(s.api.prepare(),false);s.api.close();}
});
test('identity change during a read or write cannot expose the previous operator data',async()=>{
  const s=setup(),read=deferred();s.setHandler(()=>read.promise);const opening=s.api.open();s.setContext(access('player_3',false));read.resolve({ok:true,tenkaBattle:view()});assert.equal(await opening,false);assert.equal(s.api.getState().data,null);assert.equal(s.get('.tenka-dialog'),null);
  const t=setup(),post=deferred();await t.api.open();t.api.prepare();t.setHandler((route,opts,base)=>opts.method==='POST'?post.promise:base(route,opts));const writing=t.api.confirm(),record=copy(t.posts()[0]);t.setContext(access('player_3',false));post.resolve(await t.base(record.route,record.opts));assert.equal(await writing,false);assert.equal(t.api.getState().data,null);assert.equal(t.api.getState().message,'');assert(t.storage.getItem('sengoku-tenka-battle-pending-v1:'+OWNER));
});
test('lost operator authority closes the view and cancels its unsubmitted confirmation',async()=>{
  const s=setup();await s.api.open();s.api.prepare();s.setContext({...access(OWNER,false),privilegeEpoch:2});s.api.refreshAccess();assert.equal(s.get('.tenka-dialog'),null);assert.equal(s.api.getState().confirmation,null);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);
});
test('close and reopen discards an old outstanding read without losing a newer snapshot',async()=>{
  const s=setup(),old=deferred();s.setHandler(()=>old.promise);const first=s.api.open();s.api.close();s.setHandler(null);s.server.snapshot.rankingToken='d'.repeat(64);assert(await s.api.open());old.resolve({ok:true,tenkaBattle:view()});assert.equal(await first,false);assert.equal(s.api.getState().data.rankingToken,'d'.repeat(64));s.api.close();
});
test('manual refresh joins a pending read and the countdown performs no ranking polls',async()=>{
  const s=setup(),read=deferred();s.setHandler(()=>read.promise);const first=s.api.open(),again=s.api.refresh();assert.equal(s.calls.length,1);read.resolve({ok:true,tenkaBattle:view({complete:true})});assert(await first);assert(await again);for(let i=0;i<30;i++)s.advance(1000);assert.equal(s.calls.length,1);s.api.close();
});
test('names and home titles are escaped across the ranking, confirmation and results',async()=>{
  const snapshot=view({complete:true});snapshot.ranking[0].name='<img src=x onerror=evil()>';
  for(const item of [snapshot.latest,...snapshot.history]){for(const p of [...item.participants,...item.standings])if(p.playerId==='player_1')p.name='<script>evil()</script>';}
  const s=setup({snapshot});assert(await s.api.open());s.api.prepare();assert.equal(s.get('img'),null);assert.equal(s.get('script'),null);assert(s.get('.tenka-confirm').textContent.includes('<img'));assert(s.get('.tenka-result').textContent.includes('<script>'));s.api.close();
});
test('Escape restores focus and retains an unresolved action for the next visit',async()=>{
  const s=setup();await s.api.open();s.api.prepare();s.setHandler(()=>{throw Error('Network disconnected');});await s.api.confirm();assert(s.api.getState().pending);s.get('.tenka-dialog').dispatch('cancel');assert.equal(s.get('.tenka-dialog'),null);assert.equal(s.doc.activeElement,s.entry);assert.equal(s.hasTimer(),false);assert(s.api.getState().pending);
});
if(require.main===module)(async()=>{for(const [name,run] of tests){await run();console.log('PASS '+name);}console.log(tests.length+' tenka battle UI scenarios passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={eventFixture,view,access,rankings,setup};
