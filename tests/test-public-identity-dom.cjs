/* Real identity renderers share the incremental index without changing authority. */
'use strict';
const assert=require('node:assert/strict');
const {fixture,audit,auditStable,selectors,identitySelectors}=require('../tools/audit-live-dom-work.cjs');
let checks=0;function test(name,run){run();checks++;console.log('PASS '+name);}
test('all control and identity kinds use one initial and one inserted-tree scan',()=>{
 const result=audit();assert.equal(result.initialControlDocumentScans,1);assert.equal(result.insertedTreeScans,1);assert.equal(result.thirtyMetadataResponsesDocumentScans,0);assert(result.correctMembership);
 console.log('MEASURE '+JSON.stringify(result));
});
test('mixed overlapping selectors and nested insertion records keep exactly the current connected nodes',()=>{
 const f=fixture();f.nodes('[data-action]');
 const section=f.add('<button class="clan-choice" data-action="choose-residency-mode" data-player-avatar="u_one" data-city-honors-player="u_one" data-affiliation-player="u_one" data-court-player="u_one">一</button>'),button=section.firstElementChild;
 f.children(section,[button]);
 for(const selector of [selectors[0],selectors[3],...identitySelectors])assert.deepEqual(f.nodes(selector),[button]);
 button.removeAttribute('data-action');button.classList.remove('clan-choice');button.removeAttribute('data-court-player');
 assert.equal(f.nodes(selectors[0]).length,0);assert.equal(f.nodes(selectors[3]).length,0);assert.equal(f.nodes('[data-court-player]').length,0);
 section.remove();f.children(f.host,[],[section]);for(const selector of identitySelectors)assert.equal(f.nodes(selector).length,0);
 f.host.appendChild(button);f.children(f.host,[button]);assert.deepEqual(f.nodes('[data-player-avatar]'),[button]);
 assert.equal(f.scans(),1);
});
test('late metadata, appointment, dismissal and newly inserted nameplates refresh without document rescans',()=>{
 const f=fixture(),id='u_ruler',api=f.scope,photo='a'.repeat(64),newPhoto='b'.repeat(64);
 f.add('<input id="draft" value="入力中">'+f.identity(id));const draft=f.doc.querySelector('#draft');draft.focus();draft.setSelectionRange(1,2);f.host.scrollTop=125;
 const oldAvatar=api.SengokuAvatar.beginRequest(),oldOffice=api.SengokuPublicCourt.beginRequest();
 api.SengokuAvatar.observe({id,name:'葵の領主',avatarVersion:newPhoto,cityHonors:[{id:'retired_emperor'}]});
 api.SengokuPublicCourt.update({id,courtOffice:{title:'上皇',kind:'retired-emperor'}});
 const scans=f.scans(),avatar=f.nodes('[data-player-avatar]')[0],badge=f.nodes('[data-court-player]')[0];
 assert.equal(avatar.dataset.avatarVersion,newPhoto);assert.equal(f.nodes('[data-affiliation-player]')[0].textContent,'天皇家');assert(badge.textContent.includes('上皇'));
 api.SengokuAvatar.observe({id,name:'古い領主',avatarVersion:photo,cityHonors:[]},{requestSequence:oldAvatar});
 api.SengokuPublicCourt.update({id,courtOffice:{title:'参議',kind:'official'}},{requestSequence:oldOffice});
 assert.equal(avatar.dataset.avatarVersion,newPhoto);assert(badge.textContent.includes('上皇'));assert(f.nodes('[data-city-honors-player]')[0].innerHTML.includes('retired_emperor'));
 const second=f.add(f.identity(id));api.SengokuAvatar.refresh();api.SengokuPublicCourt.refresh();assert.equal(f.nodes('[data-court-player]').length,2);
 api.SengokuAvatar.observe({id,name:'葵の領主',avatarVersion:null,cityHonors:[]});api.SengokuPublicCourt.update({id,courtOffice:null});
 for(const node of f.nodes('[data-player-avatar]'))assert.equal(node.dataset.avatarVersion,'');
 for(const node of f.nodes('[data-court-player]'))assert.equal(node.innerHTML,'');
 for(const node of f.nodes('[data-city-honors-player]'))assert.equal(node.innerHTML,'');
 assert.equal(f.scans(),scans);assert.equal(f.doc.activeElement,draft);assert.equal(draft.value,'入力中');assert.equal(draft.selectionStart,1);assert.equal(f.host.scrollTop,125);
 second.remove();f.children(f.host,[],[second]);api.SengokuPublicCourt.refresh();assert.equal(f.nodes('[data-court-player]').length,1);
});
test('explicit detached avatar and crest roots keep the existing scoped refresh behavior',()=>{
 const f=fixture(),id='u_scope',api=f.scope;const detached=f.doc.createElement('section');detached.innerHTML=f.identity(id);
 api.SengokuAvatar.observe({id,name:'新しい領主',avatarVersion:'c'.repeat(64),cityHonors:[{id:'edo'}]});
 api.SengokuAvatar.refresh(detached);api.SengokuCityHonors.refresh(detached);
 assert.equal(detached.querySelector('[data-player-avatar]').dataset.playerAvatarName,'新しい領主');assert(detached.querySelector('[data-city-honors-player]').innerHTML.includes('edo'));
 assert.equal(f.nodes('[data-player-avatar]').length,0);
});
test('large stable row refreshes retain controls and read each source element once',()=>{
 const result=auditStable();assert.equal(result.sourceAttributeReads,640);assert.equal(result.addedNodes,0);assert.equal(result.removedNodes,0);assert.equal(result.textUpdates,128);assert(result.retainedInputs);
 console.log('MEASURE '+JSON.stringify(result));
});
console.log(checks+' public identity DOM groups passed; no network or persistent writes.');
