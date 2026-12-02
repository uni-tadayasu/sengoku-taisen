/* Isolated order-sheet behavior. Engine battle rules are verified separately. */
'use strict';
const assert=require('node:assert/strict'),UI=require('../edo-salvo-ui.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const tests=[],test=(name,run)=>tests.push([name,run]),copy=value=>JSON.parse(JSON.stringify(value));
function fixture(){
 const rows=[
  {kind:'castle',targetId:'odawara',castleId:'odawara',name:'小田原城',region:'関東',province:'相模',ok:true},
  {kind:'castle',targetId:'gifu',castleId:'gifu',name:'岐阜城',region:'東海',province:'美濃',ok:true},
  {kind:'branch',targetId:'osaka_north',castleId:'osaka',name:'大坂城・北支拠点',region:'近畿',province:'摂津',ok:true},
  {kind:'castle',targetId:'osaka',castleId:'osaka',name:'大坂城',region:'近畿',province:'摂津',ok:false,message:'残っている支拠点を先に攻略してください。'},
  {kind:'castle',targetId:'edo',castleId:'edo',name:'江戸城',region:'関東',province:'武蔵',ok:false,message:'自領の拠点です。'},
  {kind:'castle',targetId:'kyoto_gosho',castleId:'kyoto_gosho',name:'京都御所',region:'近畿',province:'山城',ok:false,message:'保護された拠点です。'}
 ];
 const game={isAdmin:true,state:{home:'edo',clan:'徳川家',command:5,troops:4001,resources:{rice:9000},castles:{edo:{owner:'徳川家'},odawara:{owner:'北条家'},gifu:{owner:'織田家'},osaka:{owner:'豊臣家'}}},rosterReads:0,quoteReads:0,marches:[],rows,
  getMarchStatuses(){return this.marches;},
  edoSalvoTargets(){this.rosterReads++;return copy(rows);},
  castle(id){return{name:rows.find(row=>row.targetId===id)?.name||id};},
  officer(id){return{name:id==='leader'?'本多忠勝':id};},
  edoSalvoQuote(targets,{troops,tactic}){
   this.quoteReads++;const count=targets.length,maxTargets=Math.max(0,Math.min(35,this.state.command,147-this.marches.length)),validAmount=Number.isSafeInteger(troops)&&troops>=count*300&&troops<=this.state.troops;
   const message=!this.isAdmin||this.state.home!=='edo'?'江戸城領主専用です。':!count?'攻撃先を選んでください。':count>maxTargets?'指令が足りません。':targets.some(target=>!rows.some(row=>row.kind===target.kind&&row.targetId===target.targetId&&row.ok))?'攻撃先の状態が変わりました。':!validAmount?'1部隊300人以上、現在の本隊以下で指定してください。':'';
   const allocations=validAmount&&count?targets.map((target,index)=>({...target,name:rows.find(row=>row.kind===target.kind&&row.targetId===target.targetId)?.name||target.targetId,troops:Math.floor(troops/count)+(index<troops%count?1:0),army:index?[]:['leader'],commanderName:index?'武将なし':'本多忠勝',foodCost:350,commandCost:1})):[];
   return{ok:!message,message,targets:copy(targets),allocations,troops,foodCost:350*count,cost:{rice:350*count},commandCost:count,maxTargets,availableTroops:this.state.troops,remainingTroops:this.state.troops-(validAmount?troops:0),tactic,confirmationKey:JSON.stringify([targets,troops,tactic,this.state.command])};
  },departEdoSalvo(){assert.fail('Selecting or reviewing must never send an attack');}
 };
 return game;
}
function choose(g,d,kind,targetId,selected=true){return UI.updateDraft(g,d,{target:{kind,targetId},selected});}
function mount(g,d,helpers={writable:true}){const dom=setup();stable.patch(dom.host,UI.render(g,d,helpers),{key:'salvo'});return dom;}

test('picker is read-only, accessible, and quotes exactly once rather than per target',()=>{
 const g=fixture(),draft=UI.createDraft(g),before=copy(g.state);assert(choose(g,draft,'castle','odawara').ok);
 g.rosterReads=0;g.quoteReads=0;const dom=mount(g,draft);assert.equal(g.rosterReads,1);assert.equal(g.quoteReads,1);assert.deepEqual(g.state,before);
 assert.equal(dom.$('[data-edo-salvo-field="troops"]').value,'4001');assert.equal(dom.$('[data-action="review-edo-salvo"]').disabled,false);
 const checkbox=dom.$('[data-edo-salvo-target="odawara"]');assert(checkbox.checked);assert.equal(checkbox.getAttribute('type'),'checkbox');
 for(const label of dom.host.querySelectorAll('label[for]'))assert(dom.$('#'+label.getAttribute('for')));
 assert.match(dom.host.textContent,/天下地図/);assert.match(dom.host.textContent,/1拠点につき指令1回/);assert.match(dom.host.textContent,/本多忠勝/);
 assert(dom.$('[data-edo-salvo-target="edo"]').disabled);assert(dom.$('[data-edo-salvo-target="kyoto_gosho"]').disabled);assert(dom.$('[data-edo-salvo-target="osaka"]').disabled);
});

test('region and text filters preserve selected targets outside the visible results',()=>{
 const g=fixture(),draft=UI.createDraft(g);assert(choose(g,draft,'castle','odawara').ok);assert(choose(g,draft,'branch','osaka_north').ok);
 assert(UI.updateDraft(g,draft,{region:'東海',query:'織田'}).ok);let dom=mount(g,draft);
 assert.equal(dom.host.querySelectorAll('[data-edo-salvo-target]').length,1);assert(dom.$('[data-edo-salvo-target="gifu"]'));assert.equal(draft.targets.length,2);assert.match(dom.$('.edo-salvo-allocations').textContent,/小田原城/);assert.match(dom.$('.edo-salvo-allocations').textContent,/大坂城/);
 UI.updateDraft(g,draft,{query:'該当なし'});dom=mount(g,draft);assert.match(dom.host.textContent,/条件に合う拠点がありません/);assert.equal(draft.targets.length,2);
});

test('remaining commands limit new selections, while stale selected targets can be removed',()=>{
 const g=fixture(),draft=UI.createDraft(g);g.state.command=2;assert(choose(g,draft,'castle','odawara').ok);assert(choose(g,draft,'castle','gifu').ok);assert.equal(choose(g,draft,'branch','osaka_north').ok,false);
 let dom=mount(g,draft);assert(dom.$('[data-edo-salvo-target="osaka_north"]').disabled);assert.equal(dom.$('[data-edo-salvo-target="odawara"]').disabled,false);
 g.state.command=1;g.rows[0].ok=false;g.rows[0].message='進軍中の拠点です。';dom=mount(g,draft);
 assert.equal(draft.targets.length,2);assert(dom.$('[data-action="review-edo-salvo"]').disabled);assert.equal(dom.$('[data-edo-salvo-target="odawara"]').disabled,false);assert.match(dom.host.textContent,/進軍中/);
 assert(choose(g,draft,'castle','odawara',false).ok);assert.equal(draft.targets.length,1);assert.equal(mount(g,draft).$('[data-action="review-edo-salvo"]').disabled,false);
 assert.equal(choose(g,draft,'castle','kyoto_gosho').ok,false);
});

test('the picker supports more than three selected attacks and caps at available marching space',()=>{
 const g=fixture(),draft=UI.createDraft(g);g.state.command=35;g.state.troops=40000;draft.troops='40000';
 for(let index=0;index<40;index++)g.rows.push({kind:'castle',targetId:'extra_'+index,castleId:'extra_'+index,name:'検証城'+index,region:'東北',province:'陸奥',ok:true});
 for(let index=0;index<35;index++)assert(choose(g,draft,'castle','extra_'+index).ok);
 assert.equal(choose(g,draft,'castle','extra_35').ok,false);let dom=mount(g,draft);assert.equal(dom.$('.edo-salvo-allocations').querySelectorAll('li').length,35);assert.equal(dom.$('[data-action="review-edo-salvo"]').disabled,false);
 g.marches=Array.from({length:146},(_,index)=>({id:'march_'+index}));UI.updateDraft(g,draft,{clear:true});assert(choose(g,draft,'castle','extra_0').ok);assert.equal(choose(g,draft,'castle','extra_1').ok,false);
});

test('invalid totals disable review; maximum, tactic and exact integer allocation remain visible',()=>{
 const g=fixture(),draft=UI.createDraft(g);choose(g,draft,'castle','odawara');choose(g,draft,'branch','osaka_north');
 for(const amount of ['','0','-1','599','1.5','2e3','4002','9007199254740992']){UI.updateDraft(g,draft,{troops:amount});assert(mount(g,draft).$('[data-action="review-edo-salvo"]').disabled,amount);}
 UI.updateDraft(g,draft,{max:true,tactic:'siege'});const q=UI.quote(g,draft);assert(q.ok);assert.deepEqual(q.allocations.map(row=>row.troops),[2001,2000]);assert.equal(q.troops,4001);assert.equal(q.tactic,'siege');assert.equal(UI.updateDraft(g,draft,{tactic:'fake'}).ok,false);
 const dom=mount(g,draft);assert.match(dom.$('.edo-salvo-allocations').textContent,/2,001/);assert.match(dom.$('.edo-salvo-allocations').textContent,/2,000/);assert.match(dom.$('.edo-salvo-cost').textContent,/700/);
});

test('review renders the captured allocation and can show the connection gate without hiding the plan',()=>{
 const g=fixture(),draft=UI.createDraft(g);choose(g,draft,'castle','odawara');const q=UI.quote(g,draft),dom=setup();g.state.troops=999;
 stable.patch(dom.host,UI.renderReview(g,q,{linked:false}),{key:'review'});assert.match(dom.host.textContent,/4,001/);assert.match(dom.host.textContent,/接続・保存を確認/);assert.equal(dom.host.querySelectorAll('[data-action="confirm-edo-salvo"]').length,0);
 g.state.troops=4001;const planning=mount(g,draft,{writable:true,linked:false});assert.match(planning.host.textContent,/接続・保存を確認/);assert.equal(planning.$('[data-action="review-edo-salvo"]').disabled,false);
 const blocked=mount(g,draft,{writable:false,writableReason:'保存中です。'});assert(blocked.$('[data-action="review-edo-salvo"]').disabled);assert(blocked.$('[data-edo-salvo-target="odawara"]').disabled);assert.match(blocked.$('[data-edo-salvo-reason]').textContent,/保存中/);
 g.isAdmin=false;assert(mount(g,draft).$('[data-action="review-edo-salvo"]').disabled);assert.equal(choose(g,draft,'castle','gifu').ok,false);
});

test('resource refreshes preserve focused inputs and selected targets and escape displayed names',()=>{
 const g=fixture(),draft=UI.createDraft(g);choose(g,draft,'castle','odawara');const dom=mount(g,draft),input=dom.$('[data-edo-salvo-field="troops"]');input.focus();input.value='4001';dom.host.scrollTop=300;g.state.resources.rice++;
 stable.patch(dom.host,UI.render(g,draft,{writable:true}),{key:'salvo'});assert.strictEqual(dom.$('[data-edo-salvo-field="troops"]'),input);assert.strictEqual(dom.doc.activeElement,input);assert.equal(dom.host.scrollTop,300);assert(dom.$('[data-edo-salvo-target="odawara"]').checked);
 g.rows[0].name='<img src=x onerror=alert(1)>';const html=UI.render(g,draft,{writable:true});assert(html.includes('&lt;img'));assert(!html.includes('<img src=x'));
});

test('the real engine roster and quote share exact limits and allocations with the picker',()=>{
 const {SengokuEngine:E}=require('../engine.js'),g=new E({isAdmin:true,seed:31});g.state.command=5;g.state.troops=9000000;g.state.resources={gold:10000000,rice:10000000,wood:10000000,stone:10000000};
 const before=JSON.stringify(g.state),draft=UI.createDraft(g),targets=g.edoSalvoTargets().filter(row=>row.ok).slice(0,5);assert.equal(targets.length,5);assert.equal(draft.troops,'1000000');
 for(const target of targets)assert(choose(g,draft,target.kind,target.targetId).ok);
 UI.updateDraft(g,draft,{max:true});assert.equal(draft.troops,'5000000');const q=UI.quote(g,draft);assert(q.ok,q.message);assert.equal(q.allocations.length,5);assert.equal(q.allocations.reduce((sum,row)=>sum+row.troops,0),5000000);assert(q.allocations.every(row=>row.troops===1000000));
 const dom=mount(g,draft);assert.equal(dom.$('[data-edo-salvo-field="troops"]').getAttribute('max'),'5000000');assert.equal(dom.$('[data-action="review-edo-salvo"]').disabled,false);assert.equal(dom.$('.edo-salvo-allocations').querySelectorAll('li').length,5);assert.equal(JSON.stringify(g.state),before);
});

(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' Edo salvo UI checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
