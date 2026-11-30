'use strict';
// Regional selection reuses the real field confirmation and guarded attack path.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const StableDOM=require('../stable-dom.js'),Travel=require('../travel.js'),TravelUI=require('../travel-ui.js'),F=require('../field.js');
const {SENGOKU_DATA:D}=require('../engine.js');
const source=fs.readFileSync(require.resolve('../field.js'),'utf8'),copy=value=>JSON.parse(JSON.stringify(value));
const rules={targetCastles:true,specialBaseBattles:true,occupiedTerritoryBattles:true,branchBattles:true};
function target(playerId,castleId,extra={}){
 const castle=D.castles.find(c=>c.id===castleId);
 return{playerId,name:'領主'+playerId,clan:'織田家',homeCastleId:castleId,homeCastleName:castle.name,targetCastleId:castleId,targetCastleName:castle.name,attackable:true,battleMode:'raid',capturable:false,level:3,keepLevel:2,defenseTroops:1200,defensePower:3000,...extra};
}
const branch={id:'nagoya_east',parentCastleId:'nagoya',direction:'east',name:'東支拠点',level:2,attackable:true,defenseTroops:500,defensePower:1500};
function fixture({pages,relationships=[]}={}){
 const {doc,host}=setup(),listeners=new Map(),posts=[],messages=[],calls={mapUpdates:0,armyChanges:0};
 doc.hidden=false;const add=host.addEventListener.bind(host);host.addEventListener=(type,fn)=>{listeners.set(type,fn);add(type,fn);};
 const state={home:'kiyosu',clan:'織田家',castles:{kiyosu:{owner:'織田家'},okazaki:{owner:'織田家'},kochi:{owner:'長宗我部家'}},troops:9000,command:3,resources:{rice:50000},army:['ready_general'],tech:{},morale:90};
 let marchListener=null,elapsedMs=100000,activeMarches=[];
 let data=pages||[[target('me','kiyosu',{self:true}),target('rival','sunpu',{homeCastleId:'odawara',homeCastleName:'小田原城',holdingKind:'territory',battleMode:'capture',capturable:true}),target('second','sunpu'),target('shikoku','kochi'),target('city','nagoya',{battleMode:'capture',capturable:true,branches:[branch]})]];
 const scope={document:doc,URLSearchParams,SENGOKU_DATA:D,SengokuStableDOM:StableDOM,SengokuTravel:Travel,
  setTimeout:()=>1,clearTimeout(){},SengokuWorldClock:{snapshot:()=>({ready:true,clock:{elapsedMs,running:true,speed:1}})},
  SengokuTravelUI:{targetStatus:TravelUI.targetStatus,preview:TravelUI.preview,commandMarch:()=>null,record(){},subscribe(fn){marchListener=fn;fn({active:activeMarches},{elapsedMs});return()=>{marchListener=null;};}},
  SengokuWorldMap:{mount(){return{update(){calls.mapUpdates++;},destroy(){}};}},
  SengokuAttackArmy:{markup:()=>'<section class="attack-army" aria-label="出陣部隊を選ぶ"><button type="button" data-field-action="army-preset" data-army-preset="1">待機部隊を選ぶ</button></section>'}
 };
 scope.window=scope;vm.runInNewContext(source,scope);
 const controller=scope.SengokuField.mount(host,{identity:{id:'me'},geography:{castles:Travel.coordinates},getState:()=>state,getGame:()=>({state,ownedCastles:()=>D.castles.filter(c=>state.castles[c.id]?.owner===state.clan)}),getSyncStatus:()=>({writable:true}),
  onArmySelect(){calls.armyChanges++;state.army=['selected_general'];return{ok:true,changed:true,message:'編成を選択しました。'};},onMessage:(text,error)=>messages.push({text,error}),
  request:async(route,options)=>{
   if(options.method==='POST'){posts.push({route,data:copy(options.data)});return{ok:true,battle:{id:'regional_receipt',won:false,attackerPlayerId:'me',defenderPlayerId:options.data.targetPlayerId}};}
   if(route.startsWith('/field/me'))return{rules,relationships,battles:[],self:{homeCastleId:state.home},attack:{ready:true,availableTroops:state.troops,minTroops:300,maxTroops:100000,command:state.command,rice:state.resources.rice}};
   const page=route.includes('cursor=')?Number(new URLSearchParams(route.split('?')[1]).get('cursor').slice(5)):0;
   return{rules,targets:data[page]||[],total:new Set(data.flat().map(row=>row.playerId)).size,nextCursor:page+1<data.length?'page_'+(page+1):null};
  }});
 const node=selector=>host.querySelector(selector),click=async(action,targetId,branchId='')=>{
  const selector='[data-field-action="'+action+'"]',button=targetId?host.querySelectorAll(selector).find(item=>item.dataset.targetId===targetId&&(item.dataset.branchId||'')===branchId):node(selector);assert(button,selector+' '+(targetId||''));await listeners.get('click')({target:button,stopPropagation(){},preventDefault(){}});
 };
 return{controller,host,doc,state,posts,messages,calls,node,click,replacePages:next=>{data=next;},rows:()=>host.querySelectorAll('[data-field-action="regional-target"]'),
  emitMarches(rows,time=elapsedMs){activeMarches=rows;elapsedMs=time;marchListener?.({active:activeMarches},{elapsedMs});},
  input(kind,value){const input=node('[data-field-input="'+kind+'"]');assert(input);input.value=value;listeners.get('input')({type:'input',target:input});}};
}
const tests=[],test=(name,run)=>tests.push([name,run]);
test('regions follow the target castle catalogue including occupied holdings and support bases',()=>{
 const holding=target('rival','sunpu',{homeCastleId:'odawara'}),coLocated=target('second','sunpu'),city=target('city','nagoya',{branches:[branch]}),before=JSON.stringify([holding,coLocated,city]);
 const rows=F.regionalAttackTargets([holding,coLocated,city],D.castles);
 assert.deepEqual(F.regionalAttackRegions(D.castles),['東北','関東','甲信越','北陸','東海','近畿','中国','四国','九州']);
 assert(rows.every(row=>row.region==='東海'));assert.equal(rows.filter(row=>row.castleName==='駿府城').length,2);
 assert.deepEqual(rows.filter(row=>row.castleName==='駿府城').map(row=>row.targetId).sort(),['rival:sunpu','second:sunpu']);
 assert.equal(rows.find(row=>row.branchId==='nagoya_east').target.targetBranchId,'nagoya_east');
 assert.equal(JSON.stringify([holding,coLocated,city]),before);
});
test('opening a region before loading and changing its search never changes the army or map',async()=>{
 const f=fixture();try{
  const before=JSON.stringify(f.state);assert.equal(f.controller.openRegionalAttacks('四国'),true);
  assert.equal(f.node('[data-field-input="attack-region"]').value,'四国');await f.controller.refresh();
  assert.deepEqual(f.rows().map(row=>row.dataset.targetId),['shikoku:kochi']);
  const mapUpdates=f.calls.mapUpdates,selected=f.node('.field-player-row.is-selected')?.dataset.targetId;
  f.input('attack-region','東海');f.input('attack-search','second');assert.deepEqual(f.rows().map(row=>row.dataset.targetId),['second:sunpu']);
  assert.equal(f.calls.mapUpdates,mapUpdates);assert.equal(f.node('.field-player-row.is-selected')?.dataset.targetId,selected);assert.equal(JSON.stringify(f.state),before);assert.equal(f.calls.armyChanges,0);assert.equal(f.posts.length,0);
  await f.click('close-regional-attacks');assert.equal(f.node('[data-field-regional-attacks]').hidden,true);assert.equal(f.doc.activeElement,f.node('[data-field-action="regional-attacks"]'));
 }finally{f.controller.destroy();}
});
test('the chosen co-located lord reaches the existing army selector and posts only after confirmation',async()=>{
 const f=fixture();try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');const before=JSON.stringify(f.state);await f.click('regional-target','second:sunpu');
  assert.equal(f.node('[data-field-regional-attacks]').hidden,true);assert.equal(JSON.stringify(f.state),before);assert.equal(f.posts.length,0);assert.equal(f.calls.armyChanges,0);
  const attack=f.node('.field-attack-box');assert(attack.querySelector('.attack-army'));assert.equal(f.doc.activeElement,attack);assert.equal(attack.scrollIntoViewCalls,1);
  await f.click('army-preset');assert.equal(f.calls.armyChanges,1);assert.equal(f.posts.length,0);
  await f.click('confirm-attack');assert.equal(f.posts.length,0);await f.click('attack');
  assert.deepEqual(f.posts,[{route:'/field/attack',data:{targetPlayerId:'second',targetCastleId:'sunpu',troops:1000,tactic:'balanced'}}]);
 }finally{f.controller.destroy();}
});
test('a listed support base preserves its exact parent and branch in the existing guarded attack',async()=>{
 const f=fixture();try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');await f.click('regional-target','city:nagoya','nagoya_east');
  assert.match(f.node('[data-field-detail]').textContent,/東支拠点/);assert.equal(f.posts.length,0);await f.click('confirm-attack');await f.click('attack');
  assert.deepEqual(f.posts,[{route:'/field/attack',data:{targetPlayerId:'city',targetCastleId:'nagoya',targetBranchId:'nagoya_east',troops:1000,tactic:'balanced'}}]);
 }finally{f.controller.destroy();}
});
test('unavailable targets show existing reasons and never gain an attack through the regional list',async()=>{
 const protectedTarget=target('protected','kochi',{attackable:false,attackReason:'初心者保護中です。'}),ally=target('ally','sunpu');
 const f=fixture({pages:[[target('me','kiyosu',{self:true}),protectedTarget,ally]],relationships:[{targetPlayerId:'ally',status:'allied'}]});try{
  await f.controller.refresh();f.controller.openRegionalAttacks();
  assert.match(f.rows().find(row=>row.dataset.targetId==='protected:kochi').textContent,/初心者保護中/);assert.match(f.rows().find(row=>row.dataset.targetId==='ally:sunpu').textContent,/同盟中/);assert.match(f.rows().find(row=>row.dataset.targetId==='me:kiyosu').textContent,/自分の領地/);
  await f.click('regional-target','protected:kochi');assert.equal(f.node('[data-field-action="confirm-attack"]').disabled,true);await f.click('confirm-attack');assert.equal(f.posts.length,0);
 }finally{f.controller.destroy();}
});
test('loading more regional targets keeps the chosen region and search while stale accounts are cleared',async()=>{
 const malicious=target('later','kochi',{name:'<img src=x onerror=alert(1)>'});
 const f=fixture({pages:[[target('me','kiyosu',{self:true})],[malicious]]});try{
  await f.controller.refresh();f.controller.openRegionalAttacks('四国');assert.equal(f.rows().length,0);assert.match(f.node('[data-field-regional-summary]').textContent,/読み込み済み/);
  f.input('attack-search','img');await f.click('load-more');assert.equal(f.node('[data-field-input="attack-region"]').value,'四国');assert.equal(f.node('[data-field-input="attack-search"]').value,'img');assert.equal(f.rows().length,1);assert.equal(f.rows()[0].querySelector('img'),null);assert.match(f.rows()[0].textContent,/<img src=x/);
  f.controller.update({identity:{id:'new_account'}});assert.equal(f.node('[data-field-regional-attacks]').hidden,true);assert.equal(f.posts.length,0);assert.equal(f.calls.armyChanges,0);
 }finally{f.controller.destroy();}
});
test('regional result pagination stays bounded and invalid or destroyed entry points are harmless',async()=>{
 const many=Array.from({length:18},(_,index)=>target('rival_'+index,'kochi')),f=fixture({pages:[many]});try{
  await f.controller.refresh();f.controller.openRegionalAttacks('invalid');assert.equal(f.node('[data-field-input="attack-region"]').value,'all');assert.equal(f.rows().length,12);
  const next=f.host.querySelectorAll('[data-field-action="regional-page"]').find(node=>node.dataset.delta==='1');next.dispatchEvent({type:'click',stopPropagation(){}});assert.equal(f.rows().length,6);assert.equal(f.posts.length,0);
 }finally{f.controller.destroy();}assert.equal(f.controller.openRegionalAttacks('東海'),false);
});

test('pending targets are labelled and disabled without blocking another lord at the same castle',async()=>{
 const f=fixture();try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');
  const march={id:'my_attack',kind:'field',status:'marching',targetPlayerId:'rival',targetCastleId:'sunpu',actorPlayerId:'me',arrivesAtMs:150000,timeBasis:'world'};
  f.emitMarches([march]);
  const rival=f.rows().find(row=>row.dataset.targetId==='rival:sunpu'),second=f.rows().find(row=>row.dataset.targetId==='second:sunpu');
  assert.equal(rival.disabled,true);assert.match(rival.textContent,/進軍中/);assert.equal(second.disabled,false);
  const mapUpdates=f.calls.mapUpdates;f.emitMarches([march],120000);assert.equal(f.calls.mapUpdates,mapUpdates);assert.equal(f.rows().find(row=>row.dataset.targetId==='rival:sunpu'),rival,'a clock tick preserves the existing list DOM');
  await f.click('regional-target','rival:sunpu');assert.equal(f.node('[data-field-regional-attacks]').hidden,false);assert.equal(f.posts.length,0);
  f.emitMarches([march],150001);assert.match(f.rows().find(row=>row.dataset.targetId==='rival:sunpu').textContent,/到着確認中/);assert.equal(f.rows().find(row=>row.dataset.targetId==='rival:sunpu').disabled,true);
  f.emitMarches([],150001);assert.equal(f.rows().find(row=>row.dataset.targetId==='rival:sunpu').disabled,false);assert.doesNotMatch(f.rows().find(row=>row.dataset.targetId==='rival:sunpu').textContent,/到着確認中/);
 }finally{f.controller.destroy();}
});
test('pending branch attacks distinguish the branch and ignore another actors march',async()=>{
 const east={...branch},north={...branch,id:'nagoya_north',direction:'north',name:'北支拠点'},f=fixture({pages:[[target('me','kiyosu',{self:true}),target('city','nagoya',{battleMode:'capture',capturable:true,branches:[east,north]})]]});try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');f.emitMarches([{id:'east_attack',kind:'field',status:'marching',actorPlayerId:'me',targetPlayerId:'city',targetCastleId:'nagoya',targetBranchId:'nagoya_east',arrivesAtMs:150000},{id:'foreign_attack',kind:'field',status:'marching',actorPlayerId:'someone_else',targetPlayerId:'city',targetCastleId:'nagoya',targetBranchId:'nagoya_north',arrivesAtMs:150000}]);
  assert.equal(f.rows().find(row=>row.dataset.branchId==='nagoya_east').disabled,true);assert.equal(f.rows().find(row=>row.dataset.branchId==='nagoya_north').disabled,false);assert.equal(f.rows().find(row=>row.dataset.targetId==='city:nagoya'&&!row.dataset.branchId).disabled,false);
 }finally{f.controller.destroy();}
});
test('occupied origin is shared by regional selection, travel preview and confirmed request',async()=>{
 const f=fixture();try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');const selector=f.node('[data-field-input="source"]');assert(selector.querySelectorAll('option').some(option=>option.value==='okazaki'));assert(!selector.querySelectorAll('option').some(option=>option.value==='kochi'));
  f.input('source','okazaki');await f.click('regional-target','second:sunpu');assert.equal(f.node('#field-source').value,'okazaki');assert.match(f.node('[data-field-detail]').textContent,/岡崎城/);
  await f.click('confirm-attack');assert.match(f.node('.field-confirm').textContent,/出発：岡崎城/);await f.click('attack');assert.equal(f.posts[0].data.sourceCastleId,'okazaki');assert.equal(f.posts[0].data.targetPlayerId,'second');assert.equal(f.posts[0].data.targetCastleId,'sunpu');
 }finally{f.controller.destroy();}
});
test('changing or losing the chosen origin invalidates confirmation before any troop dispatch',async()=>{
 const f=fixture();try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');await f.click('regional-target','second:sunpu');await f.click('confirm-attack');assert(f.node('.field-confirm'));
  f.input('source','okazaki');assert.equal(f.node('.field-confirm'),null);assert.equal(f.posts.length,0);await f.click('confirm-attack');f.state.castles.okazaki.owner='徳川家';await f.click('attack');assert.equal(f.posts.length,0);assert.match(f.messages.at(-1).text,/現在所有していません/);
  f.controller.update();assert.equal(f.node('[data-field-action="attack"]').disabled,true);assert.equal(f.node('#field-source').value,'okazaki');
 }finally{f.controller.destroy();}
});
test('a march that starts after confirmation is rechecked before the attack request',async()=>{
 const f=fixture();try{
  await f.controller.refresh();f.controller.openRegionalAttacks('東海');await f.click('regional-target','second:sunpu');await f.click('confirm-attack');
  f.state.march={id:'late_attack',kind:'field',authority:'server',targetPlayerId:'second',targetCastleId:'sunpu',arrivesElapsedMs:150000,army:['different_general']};
  await f.click('attack');assert.equal(f.posts.length,0);assert.match(f.messages.at(-1).text,/進軍中/);
 }finally{f.controller.destroy();}
});


test('origin permissions follow the chosen castle without bypassing diplomacy or branch restrictions',()=>{
 const context={identity:{id:'me'},access:{writable:true},state:{home:'kyoto_gosho',clan:'織田家',castles:{kyoto_gosho:{owner:'織田家'},okazaki:{owner:'織田家'},kochi:{owner:'長宗我部家'}},troops:9000,command:3,resources:{rice:50000},army:[]},me:{self:{homeCastleId:'kyoto_gosho'},attack:{ready:true,availableTroops:9000,minTroops:300,maxTroops:100000,canAttackEdoFromKyoto:false},relationships:[]},troops:1000,tactic:'balanced',rules,player:target('edo_lord','edo',{battleMode:'reward',capturable:false,attackable:false,attackReason:'京都御所から江戸城へ出陣できるのは、在任中の天皇または摂政です。',sourceIndependentAttackable:true,sourceIndependentAttackReason:''})};
 assert.equal(F.attackValidation(context).ok,false);assert.match(F.attackValidation(context).message,/天皇または摂政/);
 assert.equal(F.attackValidation({...context,sourceCastleId:'okazaki'}).ok,true);assert.equal(F.attackValidation({...context,sourceCastleId:'okazaki'}).payload.sourceCastleId,'okazaki');
 assert.equal(F.attackValidation({...context,sourceCastleId:'kochi'}).code,'MARCH_SOURCE_CHANGED');assert.equal(F.attackValidation({...context,sourceCastleId:'missing_castle'}).ok,false);
 assert.equal(F.attackValidation({...context,sourceCastleId:'okazaki',me:{...context.me,relationships:[{targetPlayerId:'edo_lord',status:'allied'}]}}).ok,false);
 assert.equal(F.attackValidation({...context,sourceCastleId:'okazaki',player:{...context.player,branches:[{...branch,level:2,fallen:false}]}}).ok,false);
 const [city]=F.normalizePlayers([target('city','nagoya',{battleMode:'capture',capturable:true,attackable:false,sourceIndependentAttackable:false,branches:[{...branch,attackable:false,sourceIndependentAttackable:true,sourceIndependentAttackReason:''}]})]);
 const branchContext={...context,sourceCastleId:'okazaki',player:F.branchTarget(city,'nagoya_east')};assert.equal(F.attackValidation(branchContext).ok,true,'a source-independent branch capability is preserved through normalization');
});
test('occupied source options come from the current game ownership and do not mutate the saved state',()=>{
 const state={clan:'織田家',home:'kiyosu',castles:{kiyosu:{owner:'織田家'},okazaki:{owner:'織田家'},kochi:{owner:'長宗我部家'}}},before=JSON.stringify(state);
 assert.deepEqual(F.attackSourceCastles(null,state).map(c=>c.id),['kiyosu','okazaki']);assert.equal(JSON.stringify(state),before);
 const sources=F.attackSourceCastles({ownedCastles:()=>[D.castles.find(c=>c.id==='okazaki')]},state);assert.deepEqual(sources.map(c=>c.id),['okazaki'],'the engine can exclude a castle when role-based ownership is unavailable');
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(`${tests.length} regional field attack selection scenarios passed. No external requests.`);})().catch(error=>{console.error(error);process.exitCode=1;});
