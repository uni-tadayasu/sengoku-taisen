'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {SENGOKU_DATA:D}=require('../engine.js'),MapUI=require('../world-map.js'),Travel=require('../travel.js'),TravelUI=require('../travel-ui.js'),Field=require('../field.js'),Residency=require('../residency.js');
const {setup}=require('./helpers/dom-model.cjs');
const root=path.resolve(__dirname,'..'),id='muromachi_dono',rules={targetCastles:true,specialBaseBattles:true,occupiedTerritoryBattles:true};
const castle=D.castles.find(row=>row.id===id),coords={muromachi_dono:Travel.coordinates.muromachi_dono};
const holder=(extra={})=>({playerId:'retired-holder',name:'院の領主',clan:'上杉家',homeCastleId:id,homeCastleName:'室町殿',targetCastleId:id,targetCastleName:'室町殿',isHome:true,level:400,keepLevel:300,defenseTroops:1500,defensePower:4500,attackable:true,battleMode:'reward',capturable:false,unitType:'kuge',unitName:'公家',attackMultiplier:2,...extra});
const memory=()=>{const map=new Map();return{getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};};
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
(async()=>{
 await test('Muromachi map selection needs its exact appointed role, while the shared field remains inspectable',()=>{
  assert(castle);assert.equal(castle.imperialResidence,true);
  const point=options=>MapUI.castlePoints([{...castle,owner:'上杉家'}],coords,options)[0];
  for(const options of [{},{isAdmin:true},{isStaff:true},{isDeputy:true},{isSento:true},{isSecondaryOperator:'true'}])assert.equal(point(options).disabled,true,JSON.stringify(options));
  assert.equal(point({isSecondaryOperator:true}).disabled,false);assert.equal(point({allowRestrictedSelection:true}).disabled,false);
  assert.equal(point({}).restrictedLabel,'室町殿の上皇専用');assert.equal(point({isSecondaryOperator:true}).name,'室町殿');
 });
 await test('Muromachi uses a documented distinct game placement and normal authoritative travel planning',()=>{
  const route=Travel.plan({sourceCastleId:id,targetCastleId:'kyoto_gosho'});
  assert.equal(route.sourceCastleId,id);assert.equal(route.sourceName,'室町殿');assert.equal(route.targetName,'京都御所');assert(route.distanceKm>0&&route.distanceKm<5);assert(route.durationMs>0);
  const raw=JSON.parse(fs.readFileSync(path.join(root,'assets/map/castle-coordinates.json'),'utf8')),record=(Array.isArray(raw)?raw:raw.castles).find(row=>row.id===id);
  assert.equal(record.coordinateBasis,'game-placement');assert.equal(record.lat,coords[id].lat);assert.equal(record.lon,coords[id].lon);assert.match(record.accuracy,/ゲーム内/);
 });
 await test('Muromachi keeps its own palace panorama in every daypart with a capped keep and independent castle level',()=>{
  const window={SENGOKU_DATA:D,SENGOKU_OFFICERS:[],document:{readyState:'loading',addEventListener(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'artwork.js'),'utf8'),{window,document:window.document,Map,Set,WeakMap,WeakSet});
  const Art=window.SengokuArt;
  for(const phase of ['morning','day','night']){
   const scene=Art.castleScene(id,phase),kyoto=Art.castleScene('kyoto_gosho',phase);
   assert.equal(scene.id,id);assert.equal(scene.name,'室町殿');assert.equal(scene.sharedIllustrationOf,undefined);assert.notEqual(scene.src,kyoto.src);assert.equal(scene.scenery,'muromachi');assert.equal(scene.daypart,phase);assert.equal(scene.free,true);assert.match(scene.alt,/室町殿/);
   assert.equal(scene.src,'assets/responsive/muromachi-town-'+phase+'-1536.webp');
   for(const width of [400,720,1080,1536])assert(fs.existsSync(path.join(root,'assets/responsive/muromachi-town-'+phase+'-'+width+'.webp')));
   assert(fs.existsSync(path.join(root,scene.src.split('?')[0])));
  }
  const growth=Art.castleGrowthInfo(id,{castleLevel:501,keepLevel:600,home:true});assert.equal(growth.castleLevel,200);assert.equal(growth.keepLevel,200);assert.equal(growth.level,200);
  const tile=Art.tileInfo('castle',id,600);assert.equal(tile.level,200);assert.equal(tile.artLevel,32);assert(tile.finalStage);
 });
 await test('public Muromachi is an independent, non-capturable base with court troops and no branches',()=>{
  const [player]=Field.normalizePlayers([holder({branches:[{id:id+'_north',parentCastleId:id,direction:'north',level:1,attackable:true}]})]);
  assert.equal(player.level,200);assert.equal(player.keepLevel,200);assert.equal(player.branches.length,0);assert.equal(Field.battlePolicy(player,rules).mode,'reward');
  for(const altered of [{capturable:true},{battleMode:'capture',capturable:true},{battleMode:'raid'}])assert.equal(Field.battlePolicy({...player,...altered},rules).mode,'protected');
  assert.equal(Field.battlePolicy(player,{}).mode,'protected');
  assert.equal(Field.holdingLabel(player),'上皇専用拠点');assert.equal(Field.ownershipFor(player,{identity:{id:player.playerId}}).relation,'self');
  const visitor=Field.ownershipFor(player,{identity:{id:'visitor'}});assert.equal(visitor.relation,'other');assert.match(visitor.title,/室町殿/);assert.doesNotMatch(visitor.detail,/共同/);
  const markup=Field.publicRow(player,{rules});assert.match(markup,/公家 1,500人/);assert.match(markup,/城郭 Lv.200/);assert.match(markup,/天守 Lv.200/);assert.doesNotMatch(markup,/サブサブ運営/);
  const readOnly=Field.publicRow({...player,displayOnly:true},{rules});assert.match(readOnly,/上皇専用拠点/);assert.doesNotMatch(readOnly,/占領領地/);
  assert.doesNotMatch(Field.publicRow({...player,unitType:'ninja'},{rules}),/公家 1,500人/);
 });
 await test('ordinary admission, household and relocation paths reject even stale Muromachi choices before transport',async()=>{
  const raw={revision:1,castles:[{castleId:id,castleName:'室町殿',available:true},{castleId:'kiyosu',castleName:'清洲城',available:true}]};
  assert.deepEqual(Residency.cleanDirectory(raw).castles.map(row=>row.castleId),['kiyosu']);
  assert.equal(Residency.cleanMembership({role:'lord',castleId:id}),null);
  assert.deepEqual(Residency.choices(raw,'lord').map(row=>row.castleId),['kiyosu']);
  assert.equal(Residency.choices({castles:[{castleId:id,available:false,lord:{playerId:'forged'}}]},'retainer').length,0);
  let sent=0;const options={playerId:'ordinary',storage:memory(),uuid:()=> 'muromachi-rejected',writer:()=>({deviceId:'device',revision:1}),send:async()=>{sent++;},accept:async()=>({ok:true})};
  await assert.rejects(Residency.createAdmission(options).run({castleId:id,mode:'lord',clan:'上杉家',difficulty:'normal'}),/入城する城/);
  await assert.rejects(Residency.createRelocation(options).run(id),/移転先/);assert.equal(sent,0);
  Residency.configure({getContext:()=>({playerId:'appointed',user:{id:'appointed',isSecondaryOperator:true}})});
  const markup=Residency.compact();assert.match(markup,/上皇専用の独立拠点/);assert.match(markup,/室町殿/);assert.doesNotMatch(markup,/data-residency-(?:choose|open|register)|data-action="relocate/);
 });
 await test('court army advice applies exactly twice the attack strength with unchanged troop and food costs',()=>{
  const player=holder({homeCastleId:'kiyosu',targetCastleId:'kiyosu',targetCastleName:'清洲城',battleMode:'raid'}),state={troops:3000,command:3,morale:80,tech:{discipline:0,gunnery:0},resources:{rice:9000}},args={player,state,troops:1000,tactic:'balanced'};
  const ordinary=Field.estimateBattle(args),court=Field.estimateBattle({...args,attackMultiplier:2});assert(ordinary.ok&&court.ok);assert.equal(court.attackPower,ordinary.attackPower*2);assert.equal(court.foodCost,ordinary.foodCost);assert.equal(court.troops,ordinary.troops);assert.match(court.reasons.join(' '),/公家部隊.*2倍/);
  for(const bad of [true,'2',3,Infinity])assert.equal(Field.estimateBattle({...args,attackMultiplier:bad}).attackPower,ordinary.attackPower);
  const prior=global.SengokuBattleAdvisor;global.SengokuBattleAdvisor={compare:candidates=>candidates};
  try{
   const attack={ready:true,availableTroops:3000,minTroops:300,maxTroops:100000,command:3,rice:9000,unitType:'kuge',unitName:'公家',attackMultiplier:2},context={...args,identity:{id:'self'},access:{writable:true},me:{attack,relationships:[]}};
   const candidates=Field.battleAdvice(context);assert(candidates.length>0);assert(candidates.every(row=>row.attackMultiplier===2));
   const stale=Field.battleAdvice({...context,me:{attack:{...attack,unitName:'兵'},relationships:[]}});assert(stale.length>0);assert(stale.every(row=>row.attackMultiplier===1));
  }finally{global.SengokuBattleAdvisor=prior;}
 });
 await test('Muromachi departing and returning court armies keep their label without relabeling invaders or covert units',()=>{
  const make=(source,target,extra={})=>{const travel=Travel.plan({sourceCastleId:source,targetCastleId:target});return TravelUI.cleanMarch({id:'army',kind:'field',status:'marching',timeBasis:'world',travel,departedAtMs:0,arrivesAtMs:travel.durationMs,troops:1200,...extra});};
  const markup=march=>TravelUI.boardMarkup({active:[march],history:[]});
  assert.match(markup(make(id,'kiyosu')),/公家 1,200人/);
  assert.match(markup(make('kiyosu',id,{phase:'returning'})),/公家 1,200人/);
  assert.doesNotMatch(markup(make('kiyosu',id)),/公家 1,200人/);
  assert.doesNotMatch(markup(make(id,'kiyosu',{kind:'covert'})),/公家 1,200人/);
  const record=make(id,'kiyosu',{status:'resolved',battle:{won:true}});assert.match(TravelUI.boardMarkup({active:[],history:[record]}),/公家 1,200人/);
 });
 await test('the mounted economy notice follows effect start and expiry without remounting the ledger or search draft',()=>{
  const source=fs.readFileSync(path.join(root,'app.js'),'utf8'),start=source.indexOf('  function refreshEconomyPanels('),end=source.indexOf('\n  }',start)+4;assert(start>=0&&end>start);
  const {doc,host}=setup();host.innerHTML='<input id="draft" value=""><section data-economy-panel="facilities"><p data-muromachi-production hidden></p></section>';
  const note=host.querySelector('[data-muromachi-production]'),panel=host.querySelector('[data-economy-panel]'),input=host.querySelector('#draft');
  Object.defineProperty(note,'hidden',{get:()=>note.hasAttribute('hidden'),set:value=>value?note.setAttribute('hidden',''):note.removeAttribute('hidden')});
  input.value='田畑の強化';input.setSelectionRange(1,3,'backward');input.focus();host.scrollTop=125;
  const context={window:{},document:doc,num:String,economyNumber:String};vm.createContext(context);vm.runInContext(source.slice(start,end),context);
  for(const [factor,label] of [[1,''],[1.5,'室町殿の儀式：室町殿の生産量1.5倍'],[1,''],[.5,'上皇の院令：武士の生産量50%'],[1,'']]){
   context.refreshEconomyPanels({muromachiProductionMultiplier:factor});assert.equal(note.textContent,label);assert.equal(note.hidden,!label);
   assert.strictEqual(host.querySelector('[data-muromachi-production]'),note);assert.strictEqual(host.querySelector('[data-economy-panel]'),panel);assert.strictEqual(doc.activeElement,input);assert.equal(input.value,'田畑の強化');assert.equal(input.selectionStart,1);assert.equal(input.selectionEnd,3);assert.equal(host.scrollTop,125);
  }
 });
 console.log(count+' Muromachi surface checks passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
