'use strict';
// Mount the production field and its public character adapters against a paged
// directory. Map methods are observed separately from terrain and castle updates.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs'),StableDOM=require('../stable-dom.js');
const sources=['hero-model.js','hero-map.js','field.js'].map(file=>fs.readFileSync(require.resolve('../'+file),'utf8'));
const copy=value=>JSON.parse(JSON.stringify(value));
const names={kiyosu:'清洲城',odawara:'小田原城',osaka:'大坂城',azuchi:'安土城',sunpu:'駿府城',inuyama:'犬山城',kyoto_gosho:'京都御所'};
const rules={targetCastles:true,specialBaseBattles:true,occupiedTerritoryBattles:true,branchBattles:true};
const home=(playerId,castleId='kiyosu')=>({playerId,name:'領主'+playerId,clan:'織田家',homeCastleId:castleId,homeCastleName:names[castleId],targetCastleId:castleId,targetCastleName:names[castleId],level:3,keepLevel:4,defenseTroops:1200,defensePower:4200,online:true,attackable:true,battleMode:'raid',capturable:false});
const summary=(name='旅人',castleId='osaka',extra={})=>({name,role:'samurai',level:4,palette:'jade',face:1,equipment:{weapon:'weapon_01',head:'head_01',upper:'upper_01',lower:'lower_01',feet:'feet_01'},upgrades:{weapon:0,head:0,upper:0,lower:0,feet:0},deployment:{surface:'field',castleId},...extra});
const row=(playerId,hero=summary('分身'+playerId))=>({playerId,name:'領主'+playerId,hero});
const pagedHeroes=()=>Array.from({length:60},(_,i)=>row('p'+String(i+1).padStart(3,'0')));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await Promise.resolve();}assert.fail('Expected asynchronous page request did not start');}

function fixture({targets=[],heroes=[],identity={id:'me'},localHero=false}={}){
 const {doc,host}=setup();doc.hidden=false;
 const listeners=new Map(),add=host.addEventListener.bind(host);host.addEventListener=(type,handler)=>{listeners.set(type,handler);add(type,handler);};
 let publicTargets=copy(targets),publicHeroes=copy(heroes),failedCursor=null,controller,mapMounts=0,mapUpdates=0,mapDestroys=0,currentHeroes=[],onHeroSelect=null;
 const maps=[],heroPaints=[],requests=[],posts=[],selectedHeroes=[],gates=new Map();
 const castleIds=Object.keys(names),local={home:'kiyosu',clan:'織田家',turn:0,realtime:{elapsed:0},castles:Object.fromEntries(castleIds.map(id=>[id,{owner:'織田家',troops:1000}])),troops:5000,command:3,resources:{rice:9000,gold:1000},army:[],tech:{},morale:80};
 const game={state:local},geography={castles:Object.fromEntries(castleIds.map((id,i)=>[id,{lon:130+i,lat:34}]))};
 const paintHeroes=(next,callback)=>{currentHeroes=copy(next||[]);heroPaints.push(copy(currentHeroes));onHeroSelect=callback;};
 const scope={document:doc,setTimeout:()=>1,clearTimeout(){},SengokuStableDOM:StableDOM,SENGOKU_DATA:{staffBaseId:'kyoto_gosho',castles:castleIds.map(id=>({id,name:names[id]}))},SengokuWorldMap:{mount(_host,options){mapMounts++;maps.push(options);paintHeroes(options.heroes,options.onHeroSelect);return{update(next){mapUpdates++;maps.push(next);paintHeroes(next.heroes,next.onHeroSelect);},updateHeroes(next,callback){paintHeroes(next,callback);},destroy(){mapDestroys++;}};}}};
 scope.window=scope;vm.createContext(scope);for(const source of sources)vm.runInContext(source,scope);
 if(localHero){const created=scope.SengokuHero.create({name:'あなたの分身',palette:'ivory',face:2});assert(created.ok);local.hero=created.hero;local.hero.deployment={surface:'field',castleId:'odawara',startedElapsedMs:0};}
 const options={stateKey:'hero-field-fixture',identity,geography,getGame:()=>game,getState:()=>local,getSyncStatus:()=>({writable:true}),onHeroSelect:hero=>selectedHeroes.push(copy(hero)),request:async(route,requestOptions)=>{
   if(requestOptions.method==='POST'){posts.push({route,data:copy(requestOptions.data)});return{ok:false,error:{message:'Unexpected test mutation'}};}
   if(route.startsWith('/field/me'))return{rules,relationships:[],battles:[],self:{homeCastleId:local.home},attack:{ready:true,availableTroops:5000,minTroops:300,maxTroops:100000,command:3,rice:9000}};
   requests.push(route);const params=new URLSearchParams(route.split('?')[1]),cursor=params.get('cursor')||'',limit=Number(params.get('limit'))||25;
   if(gates.has(cursor))await gates.get(cursor);
   if(cursor===failedCursor)throw Error('続きのキャラクターを取得できませんでした。');
   const owners=[...new Set([...publicTargets.map(p=>p.playerId),...publicHeroes.map(h=>h.playerId)])].sort(),remaining=owners.filter(id=>id>cursor),page=new Set(remaining.slice(0,limit));
   return{targets:copy(publicTargets.filter(p=>page.has(p.playerId))),players:[],heroes:copy(publicHeroes.filter(h=>page.has(h.playerId))),total:owners.length,nextCursor:remaining.length>limit?remaining[limit-1]:null,rules};
 }};
 controller=scope.SengokuField.mount(host,options);
 async function click(action,data={}){let node=host.querySelectorAll('[data-field-action="'+action+'"]').find(candidate=>Object.entries(data).every(([key,value])=>candidate.dataset[key]===String(value)));assert(node,'Missing '+action);return listeners.get('click')({target:node,stopPropagation(){},preventDefault(){}});}
 return{host,local,game,scope,controller,requests,posts,maps,heroPaints,selectedHeroes,click,
  heroes:()=>copy(currentHeroes),latest:()=>maps.at(-1),terrain:()=>({mounts:mapMounts,updates:mapUpdates,destroys:mapDestroys}),
  replace(nextHeroes,nextTargets=publicTargets){publicHeroes=copy(nextHeroes);publicTargets=copy(nextTargets);},
  failPage(cursor){failedCursor=cursor;},
  deferPage(cursor){let release;gates.set(cursor,new Promise(resolve=>{release=resolve;}));return()=>{gates.delete(cursor);release();};},
  selectHero(playerId){const hero=currentHeroes.find(h=>h.playerId===playerId);assert(hero);onHeroSelect?.(hero);},
  input(value){const node=host.querySelector('[data-field-input="search"]');node.value=value;listeners.get('input')({target:node});},
  update:next=>controller.update(next||{}),destroy:()=>controller.destroy()};
}

const tests=[],test=(name,run)=>tests.push([name,run]);
test('hero-only retainers remain visible across owner pages without creating attackable castles',async()=>{
 const heroes=pagedHeroes(),targets=[home('p001'),home('p030','odawara')],f=fixture({heroes,targets});
 try{
  await f.controller.refresh();assert.equal(f.heroes().length,25);assert(f.heroes().some(h=>h.playerId==='p025'));assert(!f.heroes().some(h=>h.playerId==='p026'));
  const castlePlayers=()=>copy(f.latest().castles).flatMap(castle=>castle.players);
  assert.deepEqual(castlePlayers().map(p=>p.playerId),['p001']);assert(!f.host.querySelector('[data-field-action="select-player"][data-target-id="p002:osaka"]'));
  await f.click('load-more');assert.equal(f.requests.at(-1),'/field?limit=25&cursor=p025');assert.equal(f.heroes().length,50);
  await f.click('load-more');assert.equal(f.heroes().length,60);assert.equal(new Set(f.heroes().map(h=>h.playerId)).size,60);assert.equal(f.host.querySelector('[data-field-action="load-more"]'),null);
  assert.deepEqual(castlePlayers().map(p=>p.playerId).sort(),['p001','p030']);assert.equal(f.latest().castles.some(castle=>castle.id==='osaka'),false,'Sortie coordinates do not create fake castle ownership or battle targets.');
  f.selectHero('p060');assert.equal(f.selectedHeroes.at(-1).playerId,'p060');assert.equal(f.selectedHeroes.at(-1).deployment.castleId,'osaka');assert.equal(f.posts.length,0);assert.equal(f.terrain().mounts,1);
 }finally{f.destroy();}
});
test('the current local character overrides an own stale remote summary and filters map-only visitors',async()=>{
 const f=fixture({targets:[home('me'),home('other','odawara')],heroes:[row('me',summary('古いあなた','kiyosu')),row('other'),row('map-only',summary('天下地図だけ','azuchi',{deployment:{surface:'map',castleId:'azuchi'}}))],localHero:true});
 try{
  await f.controller.refresh();const heroes=f.heroes();assert.equal(heroes.length,2);const own=heroes.find(h=>h.playerId==='me');assert.equal(own.name,'あなたの分身');assert.equal(own.deployment.castleId,'odawara');assert.equal(own.isSelf,true);assert(!heroes.some(h=>h.name==='古いあなた'||h.playerId==='map-only'));
  f.selectHero('me');assert.equal(f.selectedHeroes.at(-1).isSelf,true);assert.equal(f.selectedHeroes.at(-1).name,'あなたの分身');
  let identity={id:'me',courtMember:true},verified=false;
  f.scope.SengokuSocial={getUser:()=>identity,getPublicCourtIdentity:()=>verified?identity.id:''};
  f.update({identity});assert.equal(f.heroes().find(h=>h.playerId==='me').role,'samurai');
  verified=true;f.update({identity});
  assert.equal(f.heroes().find(h=>h.playerId==='me').role,'court','Verified court membership refreshes a deployed marker without changing its revision');
  identity={id:'me'};f.update({identity});
  assert.equal(f.heroes().find(h=>h.playerId==='me').role,'samurai');
  f.game.isSecondaryOperator=true;f.update();assert.equal(f.heroes().find(h=>h.playerId==='me').role,'joko');assert.equal(f.heroes().find(h=>h.playerId==='me').equipment.weapon,'kusanagi','Verified role changes invalidate the public marker memo independently of hero revision.');
  delete f.local.hero;f.update();assert(!f.heroes().some(h=>h.playerId==='me'),'A stale remote own character cannot replace the current local absence.');assert(f.heroes().some(h=>h.playerId==='other'));
 }finally{f.destroy();}
});
test('changing deployment updates only the character layer and recall removes the local marker',async()=>{
 const f=fixture({targets:[home('me'),home('other','odawara')],heroes:[row('me',summary('古い出陣先','kiyosu')),row('other')],localHero:true});
 try{
  await f.controller.refresh();const before=f.terrain(),host=f.host.querySelector('[data-field-map]'),paintCount=f.heroPaints.length;
  f.local.hero.deployment.castleId='sunpu';f.local.hero.revision++;f.update();assert.equal(f.heroes().find(h=>h.playerId==='me').deployment.castleId,'sunpu');assert(f.heroPaints.length>paintCount);assert.deepEqual(f.terrain(),before,'The unchanged terrain inputs return early after updateHeroes.');assert.equal(f.host.querySelector('[data-field-map]'),host);
  f.local.hero.deployment=null;f.local.hero.revision++;f.update();assert(!f.heroes().some(h=>h.playerId==='me'));assert(f.heroes().some(h=>h.playerId==='other'));assert.deepEqual(f.terrain(),before);
  f.local.hero.deployment={surface:'field',castleId:'azuchi',startedElapsedMs:0};f.local.hero.revision++;f.update();assert.equal(f.heroes().find(h=>h.playerId==='me').deployment.castleId,'azuchi');
  f.local.hero.deployment.surface='map';f.local.hero.revision++;f.update();assert(!f.heroes().some(h=>h.playerId==='me'));assert.deepEqual(f.terrain(),before);
 }finally{f.destroy();}
});
test('character selection callbacks and markers stay live through list-only early renders',async()=>{
 const f=fixture({targets:[home('me'),home('other','odawara')],heroes:[row('other')],localHero:true});
 try{
  await f.controller.refresh();const before=f.terrain();f.local.hero.deployment.castleId='inuyama';f.local.hero.revision++;f.input('領主other');assert.equal(f.heroes().find(h=>h.playerId==='me').deployment.castleId,'inuyama');assert.deepEqual(f.terrain(),before);
  const received=[];f.update({onHeroSelect:hero=>received.push(hero.playerId)});f.selectHero('other');assert.deepEqual(received,['other']);assert.equal(f.selectedHeroes.length,0);assert.deepEqual(f.terrain(),before);
 }finally{f.destroy();}
});
test('formation troop counts remain visible in public details and track the current local deployment',async()=>{
 const other=summary('供連れの旅人','odawara',{troops:1250}),f=fixture({targets:[{...home('other','odawara'),hero:other}],heroes:[row('other',other)],localHero:true});
 try{
  f.local.hero.troops=600;f.local.hero.revision++;await f.controller.refresh();await f.click('select-player',{targetId:'other:odawara'});
  assert.equal(f.heroes().find(h=>h.playerId==='me').troops,600);assert.equal(f.heroes().find(h=>h.playerId==='other').troops,1250);
  assert.match(f.host.querySelector('.field-hero-label').textContent,/供連れの旅人.*兵士 1,250人/);
  assert.match(f.host.querySelector('.field-hero-actions').textContent,/編成兵士 600人/);
  const before=f.terrain(),revision=f.local.hero.revision;f.local.hero.troops=300;f.update();assert.equal(f.heroes().find(h=>h.playerId==='me').troops,300);assert.match(f.host.querySelector('.field-hero-actions').textContent,/編成兵士 300人/);assert.equal(f.local.hero.revision,revision,'Monthly troop losses do not count as character progression actions');assert.deepEqual(f.terrain(),before);
 }finally{f.destroy();}
});
test('a later-page refresh failure retains all prior heroes atomically until the entire loaded range succeeds',async()=>{
 const initial=pagedHeroes(),targets=[home('p001'),home('p029','odawara')],f=fixture({heroes:initial,targets});
 try{
  await f.controller.refresh();await f.click('load-more');assert.equal(f.heroes().length,50);const old=f.heroes(),history=f.heroPaints.length;
  const changed=initial.filter(h=>h.playerId!=='p029').map(h=>h.playerId==='p001'?row(h.playerId,summary('更新された分身','azuchi')):h);f.replace(changed,targets.map(t=>t.playerId==='p001'?{...t,name:'更新された領主'}:t));
  const calls=f.requests.length,release=f.deferPage('p025');f.failPage('p025');const refreshing=f.controller.refresh({background:true});await until(()=>f.requests.length>=calls+2);assert.deepEqual(f.heroes(),old,'The completed first page is not published while page two is pending.');
  f.input('領主');assert.deepEqual(f.heroes(),old,'Unrelated paints cannot expose an uncommitted page prefix.');release();await refreshing;assert.deepEqual(f.heroes(),old);assert(f.heroPaints.slice(history).every(heroes=>JSON.stringify(heroes)===JSON.stringify(old)));assert.match(f.host.querySelector('[data-field-feedback]').textContent,/続きのキャラクター/);
  assert.equal(f.latest().castles.flatMap(c=>c.players).find(p=>p.playerId==='p001').name,'領主p001','Castle and character data remain on the same accepted directory snapshot.');
  f.failPage(null);await f.controller.refresh({background:true});assert.equal(f.heroes().find(h=>h.playerId==='p001').name,'更新された分身');assert.equal(f.heroes().find(h=>h.playerId==='p001').deployment.castleId,'azuchi');assert(!f.heroes().some(h=>h.playerId==='p029'));assert.equal(f.heroes().length,49);assert.equal(f.host.querySelector('[data-field-feedback]').hidden,true);assert.equal(f.terrain().mounts,1);
 }finally{f.destroy();}
});
test('failed appended pages retain the old continuation and retry without duplicate character markers',async()=>{
 const f=fixture({heroes:pagedHeroes()});
 try{
  await f.controller.refresh();const old=f.heroes();f.failPage('p025');await f.click('load-more');assert.deepEqual(f.heroes(),old);assert(f.host.querySelector('[data-field-action="load-more"]'));
  f.failPage(null);await f.click('load-more');assert.equal(f.requests.at(-1),'/field?limit=25&cursor=p025');assert.equal(f.heroes().length,50);assert.equal(new Set(f.heroes().map(h=>h.playerId)).size,50);assert.equal(f.latest().castles.length,0,'All fifty accounts are hero-only retainers, with no fabricated home targets.');
 }finally{f.destroy();}
});
test('public character normalization is bounded, deduplicated and omits malformed or private data',()=>{
 const f=fixture();
 try{
  const valid=row('retainer',summary('表示する分身','osaka',{inventory:{secret:999},xp:999999,resources:{gold:1234}}));
  const result=copy(f.scope.SengokuField.normalizeHeroes({heroes:[valid,valid,row('home',summary('帰還済み','osaka',{deployment:null})),row('bad-role',summary('不正','osaka',{role:'administrator'})),row('bad-level',summary('不正','osaka',{level:Infinity})),{playerId:7,name:'不正',hero:summary()}]}));
  assert.equal(result.length,1);assert.equal(result[0].playerId,'retainer');for(const key of ['inventory','xp','resources'])assert(!Object.hasOwn(result[0],key));
  assert.equal(f.scope.SengokuField.normalizePlayers({targets:[],heroes:[valid]}).length,0);assert.doesNotThrow(()=>f.scope.SengokuField.normalizeHeroes({players:{}}));assert.equal(f.scope.SengokuField.normalizeHeroes({players:[{playerId:'legacy',name:'従来の応答',hero:summary()}]}).length,1);
 }finally{f.destroy();}
});
(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS '+name);}catch(error){failed++;console.error('FAIL '+name+'\n'+error.stack);}}console.log(`${tests.length-failed}/${tests.length} shared-field character integration groups passed; no network or persistent writes.`);if(failed)process.exitCode=1;})().catch(error=>{console.error(error);process.exitCode=1;});
