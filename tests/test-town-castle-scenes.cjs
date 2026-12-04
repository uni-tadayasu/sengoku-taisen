'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {SengokuEngine,SENGOKU_DATA:data}=require('../engine.js');
const {setup}=require('./helpers/dom-model.cjs');
const {fitRect,placeLabels}=require('../town-fit.js');
const root=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(root,'app.js'),'utf8');
function fn(name){
  const start=source.indexOf('  function '+name+'(');assert(start>=0,name);
  const first=source.indexOf('\n',start);if(source.slice(start,first).endsWith('}'))return source.slice(start,first);
  const end=source.indexOf('\n  }',start);assert(end>start,name);return source.slice(start,end+4);
}
const {doc,host,$}=setup();
let appearance={town:'castle-heritage',ownedProducts:['castle-heritage']},phase='day';
const context={document:doc,data,settings:{tips:false},currentView:'town',townSection:'town-overview',SENGOKU_DATA:data,
  syncAccess:{linked:false},evaluationOwnerId:'',
  state:()=>context.game.state,$,icon:()=>'',num:String,esc:value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])),
  SengokuPremiumRuntime:{getAppearance:()=>appearance},SengokuMusic:{daypart:()=>phase},
  // Other dashboard panels are outside this regression; the complete town
  // template, owner resolver, artwork resolver and live art updater are real.
  edoSalvoEntry:()=>'',currentJob:()=>null,premiumTownBanner:()=>'',premiumLord:()=>'',townCourtShortcut:()=>'',townTabMarkup:()=>'',townPanelAttributes:()=>'',heading:()=>'',castleLevelLimit:()=>32,
  durabilityMarkup:()=>'',governorAssignmentEntry:()=>'',buildingCard:()=>'',walkingEntry:()=>'',staffBaseNotice:()=>'',officerCrest:()=>'',constructionJobs:()=>[],logItems:()=>'',date:()=>({season:'冬'})};
Object.assign(context,{syncDomesticResidence:()=>context.game.domesticBaseId?.()||context.game.state.home,retainedDomesticPanel:()=>''});context.window=context;vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'premium-catalog.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(root,'artwork.js'),'utf8'),context);
vm.runInContext(['currentAffiliationPlayer','playerClanName','playerAffiliationText','homeCastleAppearance','townSceneArt','premiumTownBanner','nationalInfrastructureEntry','renderTown','refreshTownArt'].map(fn).join('\n'),context);
function select(id,roles={}){
  context.game=new SengokuEngine({seed:77,startCastle:id,isStaff:id==='kyoto_gosho',isDeputy:id==='kagoshima',isSecondaryOperator:id==='muromachi_dono',...roles});
  host.innerHTML=context.renderTown();
}
for(const [id,name] of [['himeji','姫路城'],['kyoto_gosho','京都御所'],['kagoshima','鹿児島城（鶴丸城）'],['muromachi_dono','室町殿']]){
  for(const selected of [null,'moonlit-castle','sakura-town','snow-town','castle-heritage']){
    if(id==='himeji'&&selected!=='castle-heritage')continue;
    appearance={town:selected,ownedProducts:selected?[selected]:[]};
    for(phase of ['morning','day','night']){
      select(id);const scene=context.SengokuArt.castleScene(id,phase,appearance);
      assert.equal($('[data-town-caption-title]').textContent,name);
      assert.equal($('[data-town-caption-description]').textContent,scene.description);
      assert.equal($('[data-town-scene-type]').textContent,id==='muromachi_dono'?'独立拠点':'特別城下町');
      assert.equal($('.town-scene-image').getAttribute('width'),'1536');
      assert.equal($('.town-scene-image').getAttribute('height'),'864');
      assert.equal($('.town-scene').dataset.townScenery,scene.scenery);
      assert.equal($('.town-scene-board').querySelectorAll('.hotspot').length,8);
      if(id!=='kagoshima')assert(!$('.scene-caption').textContent.includes('鹿児島'));
      if(selected&&selected!=='castle-heritage'){
        assert(!$('.town-scene-image').getAttribute('src').includes(selected),'City and Kagoshima imagery takes precedence over an equipped themed town');
        assert.equal($('[data-town-premium-banner]').querySelector('img'),null,'A town cosmetic never becomes a nameplate banner');
      }
    }
  }
}
console.log('PASS real town captions name Himeji, Kyoto and Kagoshima correctly across phases and pre-existing town cosmetics');

appearance={nameplate:'gold-banner',town:'moonlit-castle',ownedProducts:['gold-banner','moonlit-castle']};select('kyoto_gosho');
assert.equal($('[data-town-caption-title]').textContent,'京都御所');
assert.equal($('[data-town-premium-banner] img').getAttribute('src'),context.SengokuPremiumCatalog.getProduct('gold-banner').art.src);
assert.equal($('[data-town-premium-banner] img').getAttribute('alt'),'金彩の旗印');
appearance={nameplate:'moonlit-castle',town:'sakura-town',ownedProducts:['moonlit-castle','sakura-town']};select('kagoshima');
assert.equal($('[data-town-premium-banner]').querySelector('img'),null);
console.log('PASS a separately equipped flag remains a flag and a themed town cannot leak its title into a city or Kagoshima banner');

appearance={town:'castle-heritage',ownedProducts:['castle-heritage']};phase='day';select('himeji');
const board=$('.town-scene-board'),marker=board.querySelector('.hotspot'),front=$('.town-scene-image');
marker.focus();
appearance={town:null,ownedProducts:[]};context.refreshTownArt(true);
assert.equal($('[data-town-caption-title]').textContent,context.game.state.clan+'の城下');
assert.equal($('[data-town-caption-description]').textContent,'人を集め、地を耕し、次の一手を。');
assert.equal($('[data-town-scene-type]').textContent,'城下町');
assert.equal(front.getAttribute('height'),'1024');
assert.equal($('.town-scene').dataset.townScenery,'standard');
appearance={town:'castle-heritage',ownedProducts:['castle-heritage']};context.refreshTownArt(true);
assert.equal($('[data-town-caption-title]').textContent,'姫路城');
assert.equal(front.getAttribute('height'),'864');
phase='night';context.refreshTownArt();
assert.equal($('.town-scene').dataset.townDaypart,'night');
assert.equal($('[data-town-phase-label]').textContent,'夜');
assert.strictEqual($('.town-scene-board'),board);
assert.strictEqual($('.town-scene-image'),front);
assert.strictEqual(board.querySelector('.hotspot'),marker);
assert.strictEqual(doc.activeElement,marker,'Equipment and daylight refresh preserve facility controls and focus');
console.log('PASS ownership revocation, equipment changes and time refresh update all captions in place without replacing facility controls');

phase='morning';select('muromachi_dono');
const muromachiState=JSON.stringify(context.game.state),muromachiBoard=$('.town-scene-board'),muromachiType=$('[data-town-scene-type]');
for(phase of ['day','night','morning']){
  context.refreshTownArt(true);
  assert.equal(muromachiType.textContent,'独立拠点','a daypart or appearance refresh must keep the independent residence label');
  assert.equal($('[data-town-caption-title]').textContent,'室町殿');
  assert.equal($('.town-scene').dataset.townDaypart,phase);
  assert.strictEqual($('.town-scene-board'),muromachiBoard);
  assert.strictEqual($('[data-town-scene-type]'),muromachiType);
  assert.equal(JSON.stringify(context.game.state),muromachiState,'live title/artwork presentation does not rename the campaign clan or holdings');
}
console.log('PASS Muromachi remains an independent residence across live artwork refreshes without mutating the campaign');

appearance={town:null,ownedProducts:[]};phase='morning';select('saga',{isNabeshima:true});
const sagaState=JSON.stringify(context.game.state),sagaAppearance=JSON.stringify(appearance),sagaBoard=$('.town-scene-board'),sagaMarker=sagaBoard.querySelector('.hotspot'),sagaFront=$('.town-scene-image');
sagaMarker.focus();
for(phase of ['morning','day','night']){
  context.refreshTownArt(true);
  assert.equal($('[data-town-scene-type]').textContent,'特別城下町');
  assert.equal($('[data-town-caption-title]').textContent,'佐賀城');
  assert.equal($('.town-scene').dataset.townScenery,'heritage');
  assert.equal($('.town-scene').dataset.townDaypart,phase);
  assert.equal(sagaFront.getAttribute('src'),'assets/castle-scenes/saga-1536.webp');
  assert.equal(sagaFront.getAttribute('height'),'864');
  assert(sagaFront.getAttribute('srcset').includes('saga-400.webp 400w'));
  assert.strictEqual($('.town-scene-board'),sagaBoard);assert.strictEqual($('.town-scene-image'),sagaFront);
  assert.strictEqual(sagaBoard.querySelector('.hotspot'),sagaMarker);assert.strictEqual(doc.activeElement,sagaMarker);
  assert.equal(JSON.stringify(context.game.state),sagaState);assert.equal(JSON.stringify(appearance),sagaAppearance);
}
assert.equal(context.SengokuArt.castleScene('saga','day',appearance),null,'Other Saga viewers keep the ordinary appearance gate');
assert.equal(context.SengokuArt.castleScene('hirado','day',appearance,{nabeshimaHome:true}),null,'The personal town context never grants another castle\'s artwork');
console.log('PASS the verified Saga home uses its responsive special town across all phases without changing saves, purchases or focused controls');

context.game.state.castles.saga.owner='龍造寺家';let sagaChangedState=JSON.stringify(context.game.state);
context.refreshTownArt(true);assert.equal($('[data-town-scene-type]').textContent,'城下町');assert(!sagaFront.getAttribute('src').includes('castle-scenes/saga'));
assert.equal(JSON.stringify(context.game.state),sagaChangedState);assert.strictEqual(doc.activeElement,sagaMarker);
context.game.state.castles.saga.owner=context.game.state.clan;context.refreshTownArt(true);assert.equal($('[data-town-scene-type]').textContent,'特別城下町');
context.game.state.home='hirado';context.game.state.cycle.home='hirado';context.game.state.castles.hirado.owner=context.game.state.clan;sagaChangedState=JSON.stringify(context.game.state);
assert(!context.townSceneArt('day').special,'The exception does not follow a moved home');
context.refreshTownArt(true);assert.equal($('[data-town-scene-type]').textContent,'城下町','A retained Saga DOM cannot keep the former home exception');
assert.equal(JSON.stringify(context.game.state),sagaChangedState);
context.game.state.home='saga';context.game.state.cycle.home='saga';context.refreshTownArt(true);assert.equal($('[data-town-scene-type]').textContent,'特別城下町');
context.game.setRoleAccess({isNabeshima:false},{restoreAssets:false});sagaChangedState=JSON.stringify(context.game.state);context.refreshTownArt(true);
assert.equal($('[data-town-scene-type]').textContent,'城下町');assert.equal(JSON.stringify(context.game.state),sagaChangedState);
assert.strictEqual($('.town-scene-board'),sagaBoard);assert.strictEqual($('.town-scene-image'),sagaFront);assert.strictEqual(doc.activeElement,sagaMarker);
select('saga');const previousClan=context.game.state.clan;context.game.state.clan='鍋島家';context.game.state.isNabeshima=true;context.game.state.playerName='鍋島';
for(const castle of Object.values(context.game.state.castles))if(castle.owner===previousClan)castle.owner='鍋島家';
host.innerHTML=context.renderTown();assert.equal($('[data-town-scene-type]').textContent,'城下町');assert(!$('.town-scene-image').getAttribute('src').includes('castle-scenes/saga'));
console.log('PASS Saga ownership loss, relocation, verified access removal and forged save identity cannot keep or grant the personal town');

for(const id of ['himeji','kyoto_gosho','kagoshima','muromachi_dono']){
  select(id);
  const anchors=$('.town-scene-board').querySelectorAll('.hotspot').map(marker=>[Number(marker.dataset.townX),Number(marker.dataset.townY)]);
  for(const width of [320,390,540,720,960]){
    const fit=fitRect(width,width*9/16,1536,864);
    assert(Math.abs(fit.width/fit.height-16/9)<1e-10);
    const items=anchors.map(([x,y],i)=>({x:fit.width*x/100,y:fit.height*y/100,width:width<620?66:120,height:width<620?52:32,pinSize:44,above:[3,7].includes(i)}));
    for(const marker of items)assert(marker.x-22>=0&&marker.x+22<=fit.width&&marker.y-22>=0&&marker.y+22<=fit.height,'Every facility retains its full 44px hit area: '+id+' / '+width);
    const labels=placeLabels(items,fit.width,fit.height);
    if(labels.some(label=>label.unplaced)){assert(labels.every(label=>label.unplaced),'Small scenes use the adjacent facility list consistently');continue;}
    for(let i=0;i<labels.length;i++){
      const a=labels[i];
      for(const b of labels.slice(i+1))assert(a.left+a.width<=b.left||b.left+b.width<=a.left||a.top+a.height<=b.top||b.top+b.height<=a.top);
      for(const marker of items)assert(a.left+a.width+3.9<=marker.x-22||marker.x+22+3.9<=a.left||a.top+a.height+3.9<=marker.y-22||marker.y+22+3.9<=a.top,'A landscape label cannot cover a facility control');
    }
  }
}
console.log('PASS 16:9 town geometry preserves all eight facility hit areas and keeps labels clear or uses the existing adjacent list');


for(const [roles,eligible] of [[{isAdmin:true},true],[{},false],[{isStaff:true},false],[{isDeputy:true},false],[{isSecondaryOperator:true},false],[{isSento:true},false]]){
  context.game=new SengokuEngine({seed:77,...roles});
  host.innerHTML=context.renderTown();
  const entry=$('[data-action="edo-contribution"]');
  assert.equal(Boolean(entry),eligible);
  if(entry)assert.doesNotMatch(entry.textContent,/運営|管理者/);
}
console.log('PASS the Edo contribution opens only in its own castle town and uses a neutral label');

async function contributionForm(){
  const start=source.indexOf('  function edoContributionKey('),end=source.indexOf('  function townPanelAttributes(',start);
  assert(start>=0&&end>start);vm.runInContext(source.slice(start,end),context);
  context.game=new SengokuEngine({isAdmin:true});
  const game=context.game;
  Object.assign(context,{resNames:{gold:'金銭',rice:'兵糧',wood:'木材',stone:'石材'},saveEnabled:true,canMutate:()=>true,edoContributionBusy:false,
    renderHeader(){},save:()=>true,modal(_title,_subtitle,body,_footer,kind,scope){host.innerHTML=body;context.activeModal=kind;context.activeModalContext=scope;},
    closeModal(){host.innerHTML='';context.activeModal='';context.activeModalContext=null;}});
  context.openEdoContribution();
  const resource=$('#edo-contribution-resource'),amount=$('#edo-contribution-amount'),button=$('#edo-contribution-submit'),allButton=$('#edo-contribution-all');
  assert.deepEqual(resource.querySelectorAll('option').map(option=>option.getAttribute('value')).sort(),['gold','magatama','rice','stone','wood']);
  assert.doesNotMatch(host.textContent,/運営|管理者/);
  Object.defineProperty(amount,'valueAsNumber',{get(){return this.value===''?NaN:Number(this.value);}});
  game.state.magatama=data.assetCap-4;resource.value='magatama';
  for(const value of ['','0','-1','2.5','5']){
    amount.value=value;context.refreshEdoContribution();assert(button.disabled,'Invalid amount '+value);
  }
  amount.value='4';context.refreshEdoContribution();assert(!button.disabled);
  await context.submitEdoContribution();
  assert.equal(game.state.magatama,data.assetCap);assert(button.disabled);assert.match($('#edo-contribution-result').textContent,/勾玉/);
  resource.value='wood';amount.value='7';context.refreshEdoContribution();assert(!button.disabled);
  const before=JSON.stringify(game.state);context.save=()=>false;await context.submitEdoContribution();
  assert.equal(JSON.stringify(game.state),before);assert.match($('#edo-contribution-result').textContent,/保存/);
  amount.value='';context.refreshEdoContribution();assert(!allButton.disabled,'Bulk receipt needs no amount input');
  await context.submitEdoContribution('all');
  assert.equal(JSON.stringify(game.state),before,'A failed save rolls back every bulk resource');
  assert.match($('#edo-contribution-result').textContent,/保存/);
  context.save=()=>true;await context.submitEdoContribution('all');
  for(const key of ['gold','rice','wood','stone'])assert.equal(game.state.resources[key],data.assetCap);
  assert.equal(game.state.magatama,data.assetCap);assert(allButton.disabled);
  assert.match($('#edo-contribution-result').textContent,/全資源.*MAX/);
  const full=JSON.stringify(game.state);await context.submitEdoContribution('all');assert.equal(JSON.stringify(game.state),full);
  context.activeModalContext.pending={payload:{mode:'all'}};context.refreshEdoContribution();
  assert(!allButton.disabled,'A pending receipt remains recoverable when every balance is already full');
  assert(button.disabled&&resource.disabled&&amount.disabled);assert.match(allButton.textContent,/結果を確認/);
  context.activeModalContext.pending={payload:{resource:'gold',amount:1}};context.refreshEdoContribution();
  assert(allButton.disabled);assert(!button.disabled,'Resolve a pending individual receipt before a bulk request');
  context.game=new SengokuEngine({isDeputy:true});context.refreshEdoContribution();assert.equal($('#edo-contribution-form'),null);
  console.log('PASS individual/bulk contribution controls, full balances, atomic failed-save rollback, pending recovery and loss of eligibility');
}
contributionForm().catch(error=>{console.error(error);process.exitCode=1;});
