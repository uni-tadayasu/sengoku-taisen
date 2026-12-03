'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const {create}=require('../live-dom.js');
const {SengokuEngine:E,SENGOKU_DATA:D}=require('../engine.js');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
function fixture(markup=''){
 const {doc,host}=setup();host.innerHTML=markup;let observer,queries=0;
 const original=doc.querySelectorAll.bind(doc);doc.querySelectorAll=selector=>{queries++;return original(selector);};
 class Observer{
  constructor(callback){this.callback=callback;this.records=[];observer=this;}
  observe(_root,options){this.options=options;}
  takeRecords(){return this.records.splice(0);}
  disconnect(){this.disconnected=true;}
 }
 const registry=create(doc,Observer),record=value=>observer.records.push(value);
 return{doc,host,registry,observer,queries:()=>queries,record,attribute:(target,attributeName)=>record({type:'attributes',target,attributeName}),children:(target,addedNodes=[],removedNodes=[])=>record({type:'childList',target,addedNodes,removedNodes})};
}
test('60 unchanged ticks and changing clock text never rescan the document',()=>{
 const f=fixture('<button data-action="train">訓練</button><span data-job-clock="farm">60秒</span><span data-cost-resource="gold">100</span>');
 const selectors=['[data-action]','[data-job-clock]','[data-cost-resource]'];selectors.forEach(selector=>f.registry.nodes(selector));const initial=f.queries();
 const clock=f.host.querySelector('[data-job-clock]');
 for(let tick=0;tick<60;tick++){
  const removed=[...clock.childNodes];clock.textContent=String(60-tick)+'秒';f.children(clock,[...clock.childNodes],removed);
  for(const selector of selectors)assert.equal(f.registry.nodes(selector).length,1);
 }
 assert.equal(initial,1);assert.equal(f.queries(),initial,'Text-only updates do not invalidate live control membership');
});
test('new views, moved nodes, detached trees and same-task refresh retain the right controls',()=>{
 const f=fixture('<section id="old"><button data-action="train">元の訓練</button></section><section id="next"></section>');
 const old=f.host.querySelector('#old'),next=f.host.querySelector('#next'),train=old.firstElementChild;
 assert.deepEqual(f.registry.nodes('[data-action]'),[train]);const scans=f.queries();
 next.appendChild(train);f.children(old,[],[train]);f.children(next,[train]);assert.deepEqual(f.registry.nodes('[data-action]'),[train]);
 const section=f.doc.createElement('section');section.innerHTML='<button data-action="research">研究</button><span data-cost-resource="wood">30</span>';
 next.appendChild(section);f.children(next,[section]);const research=section.firstElementChild;
 assert.deepEqual(new Set(f.registry.nodes('[data-action]')),new Set([train,research]),'takeRecords applies an insertion before the observer microtask');
 section.remove();f.children(next,[],[section]);assert.deepEqual(f.registry.nodes('[data-action]'),[train]);
 next.appendChild(section);f.children(next,[section]);f.observer.callback(f.observer.takeRecords());assert(f.registry.nodes('[data-action]').includes(research));
 assert.equal(f.queries(),scans,'Only changed subtrees are inspected after initial membership');
 next.remove();f.children(f.host,[],[next]);assert.deepEqual(f.registry.nodes('[data-action]'),[]);
});
test('selector-changing attributes update membership without watching every decoration attribute',()=>{
 const f=fixture('<button id="candidate">候補</button>'),button=f.host.firstElementChild;
 assert.deepEqual(f.registry.nodes('[data-action]'),[]);button.dataset.action='train';f.attribute(button,'data-action');assert.deepEqual(f.registry.nodes('[data-action]'),[button]);
 button.removeAttribute('data-action');f.attribute(button,'data-action');assert.deepEqual(f.registry.nodes('[data-action]'),[]);
 const selectors='#new-start-castle,#new-difficulty,.clan-choice,[data-action="choose-residency-mode"],[data-action="residency-retry"]';
 assert.deepEqual(f.registry.nodes(selectors),[]);button.classList.add('clan-choice');f.attribute(button,'class');assert.deepEqual(f.registry.nodes(selectors),[button]);
 button.classList.remove('clan-choice');f.attribute(button,'class');assert.deepEqual(f.registry.nodes(selectors),[]);
 button.id='new-start-castle';f.attribute(button,'id');assert.deepEqual(f.registry.nodes(selectors),[button]);
 assert(!f.observer.options.attributeFilter.includes('style'));assert(!f.observer.options.attributeFilter.includes('aria-label'));assert(!f.observer.options.attributeFilter.includes('disabled'));
});
test('unsupported queries, old browsers and a disposed index use current DOM directly',()=>{
 const f=fixture('<button>一</button>');assert.equal(f.registry.nodes('button').length,1);
 const second=f.doc.createElement('button');f.host.appendChild(second);assert.equal(f.registry.nodes('button').length,2);
 const noObserver=create(f.doc,null);assert.equal(noObserver.nodes('[data-action]').length,0);second.dataset.action='train';assert.equal(noObserver.nodes('[data-action]').length,1);
 f.registry.dispose();assert(f.observer.disconnected);second.removeAttribute('data-action');assert.equal(f.registry.nodes('[data-action]').length,0);
});
test('a large insertion batch avoids pairwise subtree comparisons and visits nested insertions once',()=>{
 const f=fixture();f.registry.nodes('[data-action]');
 let subtreeComparisons=0,subtreeQueries=0;
 // Model the browser's native connection test separately from the intentionally
 // recursive fixture implementation, then count actual root-selection work.
 f.doc.body.contains=()=>true;
 const nodes=[];
 for(let i=0;i<1024;i++){
  const row=f.doc.createElement('section'),button=f.doc.createElement('button');button.dataset.action='train';row.appendChild(button);f.host.appendChild(row);
  const contains=row.contains.bind(row),query=row.querySelectorAll.bind(row);
  row.contains=node=>{subtreeComparisons++;return contains(node);};
  row.querySelectorAll=selector=>{subtreeQueries++;return query(selector);};
  f.children(f.host,[row]);f.children(row,[button]);nodes.push(button);
 }
 assert.deepEqual(f.registry.nodes('[data-action]'),nodes);
 assert.equal(subtreeComparisons,0,'No all-pairs inserted-tree contains() work');
 assert.equal(subtreeQueries,1024,'Each outer insertion is inspected exactly once');
});
test('removing decorative nodes never checks unrelated cached controls for connectivity',()=>{
 const f=fixture(Array.from({length:1024},(_,i)=>'<button data-action="train" data-officer-health="'+i+'">訓練</button>').join(''));
 const controls=f.registry.nodes('[data-action]');assert.equal(controls.length,1024);
 let reads=0;for(const node of controls)Object.defineProperty(node,'isConnected',{get(){reads++;return true;},configurable:true});
 const icon=f.doc.createElement('svg');icon.appendChild(f.doc.createElement('path'));controls[0].appendChild(icon);f.children(controls[0],[icon]);
 f.registry.nodes('[data-action]');reads=0;
 icon.remove();f.children(controls[0],[],[icon]);
 assert.deepEqual(f.registry.nodes('[data-action]'),controls);assert.equal(reads,0,'Only the removed tree is pruned');
 assert.equal(f.registry.nodes('[data-officer-health]').length,1024);
});
test('a removed tree loses every indexed membership even after its attributes change',()=>{
 const f=fixture('<section id="removed"><button data-action="train" data-officer-health="u1" class="clan-choice">訓練</button></section><button data-action="save">保存</button>');
 const section=f.host.firstElementChild,button=section.firstElementChild,save=f.host.childNodes[1];
 assert.equal(f.registry.nodes('[data-action]').length,2);
 section.remove();f.children(f.host,[],[section]);
 // Detached code can strip attributes before the queued removal is delivered.
 // Cleanup uses the indexed ownership, not today's selector matches.
 button.removeAttribute('data-action');button.removeAttribute('data-officer-health');button.removeAttribute('class');
 assert.deepEqual(f.registry.nodes('[data-action]'),[save]);assert.equal(f.registry.nodes('[data-officer-health]').length,0);
 const choices='#new-start-castle,#new-difficulty,.clan-choice,[data-action="choose-residency-mode"],[data-action="residency-retry"]';
 assert.equal(f.registry.nodes(choices).length,0);
 button.dataset.action='research';f.host.appendChild(section);f.children(f.host,[section]);
 assert.deepEqual(new Set(f.registry.nodes('[data-action]')),new Set([save,button]));
});
test('nested removal batches inspect each detached tree once and retain moved descendants',()=>{
 const f=fixture('<section id="removed"><article id="row"><button data-action="train">訓練</button><span data-job-clock>残り</span></article></section><section id="keep"></section>');
 const removed=f.host.firstElementChild,row=removed.firstElementChild,button=row.firstElementChild,clock=row.childNodes[1],keep=f.host.childNodes[1];
 f.registry.nodes('[data-action]');
 keep.appendChild(button);f.children(row,[],[button]);f.children(keep,[button]);
 removed.remove();f.children(f.host,[],[removed]);f.children(removed,[],[row]);
 let scans=0;for(const node of [removed,row]){const query=node.querySelectorAll.bind(node);node.querySelectorAll=selector=>{scans++;return query(selector);};}
 assert.deepEqual(f.registry.nodes('[data-action]'),[button]);assert.deepEqual(f.registry.nodes('[data-job-clock]'),[]);assert.equal(scans,1);
 assert.equal(clock.isConnected,false);
});
function liveFunction(){const start=source.indexOf('  function refreshLiveControls('),end=source.indexOf('\n  function ',start+1);assert(start>=0&&end>start);return source.slice(start,end);}
test('reinforcement guidance clears a finished operation and follows new blockers without replacing the mounted controls',()=>{
 const notices=require('../sync-notices.js'),branches=require('../branches.js'),game=new E({seed:78,isAdmin:true});
 game.state.troops=4000;game.state.command=game.commandMax();game.state.branches=[{id:'edo_north',parentCastleId:'edo',direction:'north',level:2,fallen:false,stationedTroops:200}];
 const f=fixture(),c={document:f.doc,window:{SengokuLiveDOM:f.registry,SengokuBranches:branches,SengokuSyncNotices:notices},game,data:D,state:()=>game.state,currentView:'town',activeModal:'',saveEnabled:true,branchBookingPending:true,mutationActions:new Set(),writable:true,syncReason:'',
  $:selector=>f.doc.querySelector(selector),canMutate:()=>c.writable,syncMessage:()=>c.syncReason,syncDomesticResidence:()=>game.state.home,refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshTroopDismissal(){},refreshEdoSalvo(){},num:String};
 f.doc.getElementById=id=>f.doc.querySelector('#'+id);
 const helperStart=source.indexOf('  function branchDeploymentHelpers('),helperEnd=source.indexOf('\n  }',helperStart)+4;assert(helperStart>=0&&helperEnd>helperStart);
 vm.createContext(c);vm.runInContext(source.slice(helperStart,helperEnd)+'\n'+liveFunction(),c);
 f.host.innerHTML='<input id="reinforcement-unrelated-draft" value="275">'+branches.renderReinforcementEntry(game,c.branchDeploymentHelpers('town'));
 const button=f.host.querySelector('[data-action="open-branch-reinforcement"]'),status=f.doc.getElementById(button.getAttribute('aria-describedby')),draft=f.host.firstElementChild,before=JSON.stringify(game.state);
 Object.defineProperty(status,'hidden',{get:()=>status.hasAttribute('hidden'),set:value=>value?status.setAttribute('hidden',''):status.removeAttribute('hidden')});
 draft.focus();f.host.scrollTop=125;assert(button.disabled);assert.match(status.textContent,/拠点の操作を確認/);c.refreshLiveControls();assert.equal(status.hidden,false);
 c.branchBookingPending=false;c.refreshLiveControls();assert.equal(button.disabled,false);assert.equal(status.textContent,'');assert.equal(status.hidden,true,'The completed request must not leave its busy reason visible');
 game.state.troops=0;const shortage=branches.quickReinforcementReason(game,'edo',{writable:true});assert(shortage);c.refreshLiveControls();assert(button.disabled);assert.equal(status.textContent,shortage);assert.equal(status.hidden,false);
 c.writable=false;c.syncReason='最新の進行を反映しています。';c.refreshLiveControls();assert(button.disabled);assert.equal(status.textContent,shortage,'A routine sync barrier retains the real troop shortage guidance');
 game.state.troops=4000;c.refreshLiveControls();assert(button.disabled);assert.equal(status.textContent,'');assert.equal(status.hidden,true,'Routine sync text stays silent while its write barrier still disables the action');
 c.writable=true;c.syncReason='';c.refreshLiveControls();assert.equal(button.disabled,false);assert.equal(status.textContent,'');assert.equal(status.hidden,true);
 assert.strictEqual(f.host.querySelector('[data-action="open-branch-reinforcement"]'),button);assert.strictEqual(f.doc.getElementById(button.getAttribute('aria-describedby')),status);assert.strictEqual(f.doc.activeElement,draft);assert.equal(draft.value,'275');assert.equal(f.host.scrollTop,125);assert.equal(JSON.stringify(game.state),before);
});
test('mounted recruitment buttons share one fresh batch and hidden panes do no quote work',()=>{
 const rosterScope={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../officers-data.js'),'utf8'),rosterScope);
 const game=new E({officers:JSON.parse(JSON.stringify(rosterScope.window.SENGOKU_OFFICERS)),seed:71});
 const ids=game.searchOfficers().filter(officer=>!game.state.officers.includes(officer.id)).slice(0,12).map(officer=>officer.id);
 const rows=ids.map(id=>'<article><button data-action="recruit-officer" data-id="'+id+'">登用</button><span data-recruit-reason="'+id+'"></span></article>').join('');
 const f=fixture('<section>'+rows+'</section><dialog>'+rows+'</dialog><section hidden>'+rows+'</section><section inert>'+rows+'</section>');
 const context={document:f.doc,window:{SengokuLiveDOM:f.registry},game,data:D,state:()=>game.state,currentView:'officers',activeModal:'',saveEnabled:true,mutationActions:new Set(['recruit-officer']),canMutate:()=>true,
  $:()=>null,refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshTroopDismissal(){},refreshEdoSalvo(){},hasResources:cost=>D.resources.every(key=>game.state.resources[key]>=(cost?.[key]||0)),num:String};
 context.syncDomesticResidence=()=>game.domesticBaseId?.()||game.state.home;vm.createContext(context);vm.runInContext(liveFunction(),context);
 let batches=0,individual=0,quoted=[];const batch=game.canRecruitOfficers.bind(game),single=game.canRecruitOfficer.bind(game);
 game.canRecruitOfficers=values=>{batches++;quoted=[...values];return batch(values);};game.canRecruitOfficer=(id,modifiers)=>{if(!modifiers)individual++;return single(id,modifiers);};
 const before=JSON.stringify(game.state);context.refreshLiveControls();assert.equal(batches,1);assert.equal(individual,0);assert.deepEqual(quoted,ids);assert.equal(JSON.stringify(game.state),before);
 const visible=f.host.firstElementChild,buttons=visible.querySelectorAll('button'),reasons=visible.querySelectorAll('[data-recruit-reason]');
 for(let i=0;i<ids.length;i++){const expected=single(ids[i]);assert.equal(buttons[i].disabled,!expected.ok);assert.equal(reasons[i].textContent,expected.ok?'':expected.reason);}
 game.state.resources.gold=0;context.refreshLiveControls();assert.equal(batches,2);assert.equal(individual,0);assert(buttons.every(button=>button.disabled));assert(reasons.every(node=>node.textContent.length>0));
 const dialog=f.host.querySelector('dialog');dialog.open=true;context.refreshLiveControls();assert.equal(batches,3);assert(dialog.querySelectorAll('button').every(button=>button.disabled));
 visible.setAttribute('hidden','');dialog.open=false;context.refreshLiveControls();assert.equal(batches,3,'No recruitment is quoted when every roster pane is hidden');
});
test('visually present decorative ability bars update even when hidden from assistive reading',()=>{
 const game=new E({seed:19}),f=fixture('<span data-army-health-stat="lead"></span><div aria-hidden="true"><i data-army-health-stat-bar="lead"></i></div><section hidden><i data-army-health-stat-bar="lead"></i></section>');
 let lead=80;game.armyStats=()=>({lead});
 const context={document:f.doc,window:{SengokuLiveDOM:f.registry},game,data:D,state:()=>game.state,currentView:'army',activeModal:'',saveEnabled:true,mutationActions:new Set(),canMutate:()=>true,
  $:()=>null,refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshTroopDismissal(){},refreshEdoSalvo(){},num:String};
 context.syncDomesticResidence=()=>game.domesticBaseId?.()||game.state.home;vm.createContext(context);vm.runInContext(liveFunction(),context);context.refreshLiveControls();
 const bars=f.host.querySelectorAll('[data-army-health-stat-bar]');assert.equal(bars[0].style.width,'80%');assert.equal(bars[1].style.width,undefined);
 lead=42;context.refreshLiveControls();assert.equal(f.host.querySelector('[data-army-health-stat]').textContent,'42');assert.equal(bars[0].style.width,'42%');
});
test('visible upgrade controls share one fresh price batch and skip completed or hidden facilities',()=>{
 const {fixture:campaign}=require('../tools/audit-economy.cjs'),game=campaign(8,6);
 game.state.command=game.commandMax();for(const key of D.resources)game.state.resources[key]=100000000;
 const ids=['farm','market','lumber','quarry','barracks','wall','academy'];
 const rows=ids.map(id=>'<button data-action="upgrade" data-id="'+id+'">増築</button>').join('');
 const f=fixture('<section>'+rows+'</section><dialog>'+rows+'</dialog>');
 const c={document:f.doc,window:{SengokuLiveDOM:f.registry},game,data:D,state:()=>game.state,currentView:'facilities',activeModal:'',saveEnabled:true,mutationActions:new Set(['upgrade']),canMutate:()=>true,
  $:()=>null,refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshTroopDismissal(){},refreshEdoSalvo(){},constructionJobs:()=>game.constructionJobs(),staffConstructionReady:()=>true,constructionCount:()=>0,
  resNames:Object.fromEntries(D.resources.map(key=>[key,key])),syncAccess:{},num:String};
 c.syncDomesticResidence=()=>game.domesticBaseId?.()||game.state.home;
 const start=source.indexOf('  function buildingAvailability('),end=source.indexOf('\n  function ',start+1);
 vm.createContext(c);vm.runInContext(source.slice(start,end)+'\n'+liveFunction(),c);
 let batches=0,singles=0,quoted=[];const batch=game.buildingCosts.bind(game),single=game.costs.bind(game);
 game.buildingCosts=values=>{batches++;quoted=[...values];return batch(values);};game.costs=(id,level,pricing)=>{if(!pricing)singles++;return single(id,level,pricing);};
 const before=JSON.stringify(game.state);c.refreshLiveControls();assert.equal(batches,1);assert.equal(singles,0);assert.deepEqual(quoted,ids);assert.equal(JSON.stringify(game.state),before);
 const buttons=f.host.firstElementChild.querySelectorAll('button');assert(buttons.every(button=>!button.disabled));
 game.state.resources.gold=0;c.refreshLiveControls();assert.equal(batches,2);assert(buttons.every(button=>button.disabled),'the next paint sees changed balances');
 for(const id of ids)game.state.buildings[id]=32;
 c.refreshLiveControls();assert.equal(batches,2,'a fully upgraded page does not quote unused prices');
 f.host.firstElementChild.setAttribute('hidden','');c.refreshLiveControls();assert.equal(batches,2,'closed and hidden panes do no price work');
});
test('economic meters reuse the index across ticks and see inserted panels in the same task',()=>{
 const f=fixture('<span data-rank-rice-bonus="percent"></span><section data-economy-panel><span data-economy-rate="gross" data-economy-resource="gold"></span></section>');
 const start=source.indexOf('  function refreshEconomyPanels('),end=source.indexOf('\n  function ',start+1);
 const c={document:f.doc,window:{SengokuLiveDOM:f.registry},num:String,economyNumber:String};vm.createContext(c);vm.runInContext(source.slice(start,end),c);
 for(let tick=0;tick<60;tick++)c.refreshEconomyPanels({rankRiceBonus:{percent:tick},gross:{gold:tick}});
 assert.equal(f.queries(),1,'one shared initial lookup, not two document scans per tick');
 assert.equal(f.host.firstElementChild.textContent,'+59%');assert.equal(f.host.querySelector('[data-economy-rate]').textContent,'59');
 const panel=f.doc.createElement('section');panel.setAttribute('data-economy-panel','');panel.innerHTML='<span data-economy-rate="gross" data-economy-resource="gold"></span>';f.host.appendChild(panel);f.children(f.host,[panel]);
 c.refreshEconomyPanels({rankRiceBonus:{percent:60},gross:{gold:60}});assert.equal(panel.firstElementChild.textContent,'60');assert.equal(f.queries(),1);
});
test('retained hidden recruitment forms do no economy work and catch up immediately on reopening',()=>{
 for(const kind of ['hidden','inert','dialog']){
  const game=new E({seed:754}),tag=kind==='dialog'?'dialog':'section',f=fixture(`<${tag}${kind==='dialog'?'':' '+kind}><input id="recruit-amount" value="700"></${tag}>`);
  let incomes=0,budgets=0,previews=0;
  game.income=()=>{incomes++;return{revision:incomes};};game.recruitmentBudget=income=>{budgets++;return{income};};
  const c={document:f.doc,window:{SengokuLiveDOM:f.registry},game,data:D,state:()=>game.state,currentView:'town',activeModal:'',saveEnabled:true,mutationActions:new Set(),canMutate:()=>true,
   $:selector=>f.doc.querySelector(selector),refreshTouchHeaderStatus(){},refreshBranchDeploymentPanels(){},refreshTroopDismissal(){},refreshEdoSalvo(){},num:String,refreshRecruitmentPreview(income,budget){previews++;assert.equal(budget.income,income);}};
  c.syncDomesticResidence=()=>game.state.home;vm.createContext(c);vm.runInContext(liveFunction(),c);
  const pane=f.host.firstElementChild,input=pane.firstElementChild;input.value='700';
  for(let tick=0;tick<60;tick++)c.refreshLiveControls();
  assert.deepEqual([incomes,budgets,previews],[0,0,0],kind);
  if(kind==='dialog')pane.open=true;else pane.removeAttribute(kind);
  input.focus();c.refreshLiveControls();assert.deepEqual([incomes,budgets,previews],[1,1,1]);assert.equal(input.value,'700');assert.equal(f.doc.activeElement,input);
  if(kind==='dialog')pane.open=false;else pane.setAttribute(kind,'');
  c.refreshLiveControls();assert.deepEqual([incomes,budgets,previews],[1,1,1]);
 }
});
console.log(`${checks} live DOM and recruitment checks passed. 60 unchanged ticks: 0 document rescans after one shared selector read.`);
