'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {SengokuEngine:E}=require('../engine.js'),B=require('../branches.js'),stable=require('../stable-dom.js'),{setup}=require('./helpers/dom-model.cjs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8'),tests=[],test=(name,run)=>tests.push([name,run]);
function fn(name){const start=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m'));assert(start>=0,name);const line=source.indexOf('\n',start);if(source.slice(start,line).endsWith('}'))return source.slice(start,line);const end=source.indexOf('\n  }',start);return source.slice(start,end+4);}
function fixture(){
 const game=new E({seed:29});game.state.troops=4000;game.state.command=3;game.state.resources.gold=10000;game.state.resources.rice=10000;
 const dom=setup(),stored=new Map(),posts=[],dialogs=[],toasts=[],control={writable:true,user:{id:'dismiss-player'},closed:0,onRequest:null};
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const c={game,document:dom.doc,window:{SengokuBranches:B,SengokuSocial:{getUser:()=>control.user}},roleEpoch:1,startPending:false,branchBookingPending:false,saveEnabled:true,troopDismissalDraft:null,activeModal:'',activeModalContext:null,
  state:()=>c.game.state,$:selector=>dom.$(selector),esc,num:value=>Math.max(0,Math.floor(Number(value)||0)).toLocaleString('ja-JP'),icon:()=>'',canMutate:()=>control.writable,syncMessage:()=>control.writable?'':'別の端末で操作中です。',patchHTML:(node,html)=>stable.patch(node,html),
  localStorage:{get length(){return stored.size;},key:i=>[...stored.keys()][i],getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)},
  modal:(title,subtitle,body,footer,kind,context)=>{dialogs.push({title,subtitle,body,footer,kind,context});c.activeModal=kind;c.activeModalContext=context;},
  toast:(message,error)=>toasts.push({message,error}),closeModal:()=>{control.closed++;c.activeModal='';c.activeModalContext=null;},refreshLiveControls:()=>{},preserveInteraction:()=>{},render:()=>{},refreshActiveModal:()=>{},
  requestBranches:async(route,options)=>{posts.push({route,options});return control.onRequest?control.onRequest(route,options):{ok:true,result:game.dismissTroops(options.data.troops,{confirmationKey:options.data.confirmationKey})};}
 };
 vm.createContext(c);vm.runInContext(['armyPlanScope','branchDeploymentHelpers','pendingTroopDismissal','troopDismissalAmount','troopDismissalReason','troopDismissalPreview','renderTroopDismissal','troopDismissalReviewReason','refreshTroopDismissal','openTroopDismissal','confirmTroopDismissal','openBranchReinforcement'].map(fn).join('\n'),c);
 const mount=()=>stable.patch(dom.host,c.renderTroopDismissal(),{key:'dismiss-panel'});mount();return{c,dom,stored,posts,dialogs,toasts,control,mount};
}
test('panel shows returned resources, reserve-only scope and an explicit review without mutation',()=>{
 const h=fixture(),before=JSON.stringify(h.c.game.state),quote=h.c.game.troopDismissalQuote(1000);
 assert.match(h.dom.host.textContent,/兵士を解雇・資源返還/);assert.match(h.dom.host.textContent,/現在の募兵単価/);assert.match(h.dom.host.textContent,/端数切り捨て/);assert.match(h.dom.host.textContent,/指令1回/);assert.match(h.dom.host.textContent,/先に本隊へ戻して/);assert(h.dom.host.textContent.includes('+'+quote.refund.gold.toLocaleString('ja-JP')));
 assert.equal(h.dom.$('#dismiss-troop-amount').value,'1000');assert.equal(h.dom.$('[data-action="review-troop-dismissal"]').getAttribute('aria-haspopup'),'dialog');h.c.openTroopDismissal();assert.equal(h.dialogs.length,1);assert.equal(h.posts.length,0);assert.equal(JSON.stringify(h.c.game.state),before);assert.match(h.dialogs[0].footer,/confirm-troop-dismissal/);
 for(const el of h.dom.host.querySelectorAll('[aria-labelledby],[aria-describedby]'))for(const attr of ['aria-labelledby','aria-describedby'])for(const id of (el.getAttribute(attr)||'').split(/\s+/).filter(Boolean))assert(h.dom.$('#'+id),id);
});
test('invalid counts, caps and missing command keep their reason visible and cannot open a fresh review',()=>{
 for(const mode of ['zero','fraction','excess','cap','command','readonly']){const h=fixture();
  if(mode==='zero')h.c.troopDismissalDraft='0';if(mode==='fraction')h.c.troopDismissalDraft='1.5';if(mode==='excess')h.c.troopDismissalDraft='4001';if(mode==='cap')h.c.game.state.resources.gold=E.ASSET_CAP;if(mode==='command')h.c.game.state.command=0;if(mode==='readonly')h.control.writable=false;
  h.mount();if(h.c.troopDismissalDraft!==null)h.dom.$('#dismiss-troop-amount').value=h.c.troopDismissalDraft;assert(h.dom.$('[data-action="review-troop-dismissal"]').disabled,mode);assert(h.dom.$('#dismiss-troop-reason').textContent,mode);h.c.openTroopDismissal();assert.equal(h.dialogs.length,0,mode);assert.equal(h.posts.length,0,mode);
 }
});
test('confirmation rejects changed stock, pricing, role and campaign before transport',async()=>{
 for(const change of [h=>h.c.game.state.troops--,h=>h.c.game.state.tech.conscription++,h=>h.c.game.state.troopTransferSequence++,h=>h.c.game.state.walking.campaignId='different',h=>h.c.roleEpoch++,h=>h.control.user={id:'other'},h=>h.c.game.state.command=0]){
  const h=fixture();h.c.openTroopDismissal();change(h);await h.c.confirmTroopDismissal();assert.equal(h.posts.length,0);assert(h.toasts.some(row=>row.error));
 }
});
test('one deliberate confirmation sends exact count/key and repeated clicks cannot submit twice',async()=>{
 const h=fixture();h.c.openTroopDismissal();const review=h.c.activeModalContext;let finish;h.control.onRequest=()=>new Promise(done=>{finish=done;});const promise=h.c.confirmTroopDismissal();assert.equal(h.posts.length,1);assert(h.c.branchBookingPending);await h.c.confirmTroopDismissal();assert.equal(h.posts.length,1);
 assert.equal(h.posts[0].route,'/branches/dismiss-troops');assert.deepEqual(JSON.parse(JSON.stringify(h.posts[0].options.data)),{troops:1000,confirmationKey:review.key});finish({ok:true,result:{message:'1,000人を解雇し、資源を返還しました。'}});await promise;assert.equal(h.control.closed,1);assert.equal(h.c.branchBookingPending,false);assert(h.toasts.some(row=>!row.error&&row.message.includes('返還')));
});
test('failed confirmation retains a review, while switching accounts prevents a late success message',async()=>{
 const h=fixture();h.c.openTroopDismissal();h.control.onRequest=async()=>{throw Error('条件が変わりました。');};await h.c.confirmTroopDismissal();assert.equal(h.control.closed,0);assert(h.c.activeModalContext.error);assert(h.toasts.every(row=>row.error));
 const late=fixture();late.c.openTroopDismissal();let finish;late.control.onRequest=()=>new Promise(done=>{finish=done;});const promise=late.c.confirmTroopDismissal();late.control.user={id:'other'};finish({ok:true,result:{message:'wrong player'}});await promise;assert.equal(late.control.closed,0);assert.equal(late.toasts.length,0);
});
test('persisted dismissal recovery remains available when the current troop balance or lease changed',async()=>{
 const h=fixture(),quote=h.c.game.troopDismissalQuote(1000),campaignId=h.c.game.state.walking.campaignId,payload={campaignId,troops:1000,confirmationKey:quote.confirmationKey};
 const record={playerId:'dismiss-player',requestId:'original-dismissal',branchCampaignId:campaignId,branchSequence:0,payload,signature:JSON.stringify({route:'/branches/dismiss-troops',payload}),createdAt:1};h.stored.set('sengoku-branch-command-pending-v1:dismiss-player:original',JSON.stringify(record));
 h.c.game.state.troops=0;h.control.writable=false;h.mount();assert(!h.dom.$('[data-action="review-troop-dismissal"]').disabled);h.c.openTroopDismissal();assert.equal(h.c.activeModalContext.key,quote.confirmationKey);assert.equal(h.c.troopDismissalReviewReason(h.c.activeModalContext),'');assert.match(h.dialogs[0].body,/二重になることはありません/);
 h.control.onRequest=async()=>({ok:true,idempotent:true,result:{message:'前回の結果を確認しました。'}});await h.c.confirmTroopDismissal();assert.equal(h.posts.length,1);assert.equal(h.posts[0].options.data.confirmationKey,quote.confirmationKey);
});
test('resource ticks update refunds without replacing the focused count input',()=>{
 const h=fixture(),input=h.dom.$('#dismiss-troop-amount');input.value='789';h.c.troopDismissalDraft='789';input.focus();h.dom.host.scrollTop=90;h.c.game.state.resources.gold+=10;h.c.refreshTroopDismissal();assert.strictEqual(h.dom.$('#dismiss-troop-amount'),input);assert.equal(input.value,'789');assert.strictEqual(h.dom.doc.activeElement,input);assert.equal(h.dom.host.scrollTop,90);
});
test('quick reinforcement opens with the chosen real branch and original main troop pool',()=>{
 const h=fixture();h.c.game.state.castles.nijo.owner=h.c.game.state.clan;h.c.game.state.branches=[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:20}];const before=JSON.stringify(h.c.game.state);h.c.openBranchReinforcement('nijo','nijo_north');assert.equal(h.dialogs.length,1);assert.equal(h.dialogs[0].kind,'branch-reinforcement');assert.match(h.dialogs[0].body,/data-branch-troop-mode="quick"/);assert.equal(B.troopTransferSelection(h.c.game,'nijo').from,'army');assert.equal(B.troopTransferSelection(h.c.game,'nijo').to,'branch:nijo_north');assert.equal(JSON.stringify(h.c.game.state),before);
});
(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' dismissal and quick-send app UI checks passed. No live requests.');})().catch(error=>{console.error(error);process.exitCode=1;});
