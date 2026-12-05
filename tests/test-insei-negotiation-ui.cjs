/* Sento negotiation navigation uses local fixtures and never contacts real players. */
'use strict';
const assert=require('node:assert/strict');
const {setup,view,publicView,access,drain,init,OWNER,OTHER}=require('./test-insei-ui.cjs');
async function main(){
 await init();
 for(const [kind,title] of [['retired-emperor','上皇']]){
  const snapshot=view();snapshot.holder.kind=kind;snapshot.holder.title=title;const f=setup({snapshot});let opened=0;
  f.scope.SengokuBridge.openCourtNegotiations=()=>{assert.equal(f.get('.insei-dialog'),null,'院政庁 closes before opening negotiations');opened++;return true;};
  assert(await f.api.open());const entry=f.get('[data-insei="negotiations"]');assert(entry,title+' can open negotiations');assert.equal(entry.disabled,false);assert.match(f.get('.insei-negotiation-entry').textContent,/承諾・条件の再提示・辞退/);
  f.click('tab','rules');await drain();const draft=f.get('#insei-rule-text');draft.value='木材生産を30%増やす';draft.dispatchEvent({type:'input'});
  f.click('negotiations');assert.equal(opened,1);assert.equal(f.posts().length,0);assert(!f.hasTimer());assert(await f.api.open({tab:'rules'}));assert.equal(f.get('#insei-rule-text').value,'木材生産を30%増やす','navigation preserves an unsent adviser draft');assert.equal(f.posts().length,0);f.api.close();
 }
 console.log('PASS the retired emperor keeps negotiation navigation and unsent drafts');
 {const snapshot=view();Object.assign(snapshot.holder,{kind:'cloistered-emperor',title:'法皇'});const h=setup({snapshot});assert(await h.api.open({tab:'duties'}));assert.equal(h.get('[data-insei="negotiations"]'),null);assert(h.get('#insei-tab-tithes'));assert(h.get('#insei-tab-evil'));assert.equal(h.posts().length,0);h.api.close();}
 console.log('PASS hoou replaces the old negotiation entry with the four commands and tax ledger');
 for(const [snapshot,context] of [[publicView(),access(OTHER)],[publicView(false),access(OTHER)],[view(),access(OTHER)]]){
  const f=setup({snapshot,context});assert(await f.api.open());assert.equal(f.get('[data-insei="negotiations"]'),null,'visitors and mismatched owners have no Sento negotiation entry');assert.equal(f.posts().length,0);f.api.close();
 }
 console.log('PASS public views and different accounts have no holder negotiation entry');
 const f=setup();let opened=0;f.scope.SengokuBridge.openCourtNegotiations=()=>{opened++;};await f.api.open();
 f.setHandler(async(route,opts,base)=>{const result=await base(route,opts);if(opts.method==='POST')throw Error('Response lost');return result;});
 f.api.prepare('duty','audience');assert.equal(await f.api.confirm(),false);assert(f.api.getState().hasPending);assert(f.get('[data-insei="negotiations"]').disabled);f.click('negotiations');assert.equal(opened,0,'unresolved write stays available for recovery');assert(f.get('.insei-dialog'));assert.equal(f.posts().length,1);f.api.close();
 console.log('PASS unresolved duties keep navigation disabled and preserve the pending receipt');
 const changed=setup();let staleOpened=0;changed.scope.SengokuBridge.openCourtNegotiations=()=>staleOpened++;await changed.api.open();changed.setContext({...access(),epoch:2,playerId:OTHER,user:{id:OTHER,name:'別の領主'}});changed.advance(1000);assert.equal(changed.get('.insei-dialog'),null);assert.equal(staleOpened,0);assert.equal(changed.posts().length,0);
 console.log('PASS identity changes close the previous holder surface without navigation or writes');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
