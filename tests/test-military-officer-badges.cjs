'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public-court.js'),'utf8'),id='u_military_one';
const ranks=[['konoe_shoso','近衛将曹'],['konoe_shogen','近衛将監'],['konoe_shosho','近衛少将'],['konoe_chujo','近衛中将'],['konoe_taisho','近衛大将']];
function harness(extra={}){
 let self=id;
 const window={SengokuSocial:{getPublicCourtIdentity:()=>self},...extra};
 vm.runInNewContext(source,{window});
 return{api:window.SengokuPublicCourt,window,self:value=>{self=value;}};
}
const formal={title:'左大臣',kind:'official',jurisdiction:'kyoto'};
const active=(rank,revision=1,playerId=id)=>({id:playerId,isMilitaryOfficer:true,militaryRevision:revision,...(rank===undefined?{}:{militaryRank:rank})});
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
test('each military rank is visible beside the unchanged court office and shared 1.5x benefit',()=>{
 const {api}=harness();
 for(const [index,[rank,name]] of ranks.entries()){
  api.update({user:{...active(rank,index+1),courtOffice:formal,militaryRankName:'<img src=x>',militaryRankLevel:999}});
  const html=api.slot(id),profile=api.militaryProfile(id);
  assert.match(html,/左大臣/);assert.match(html,/public-court-designation">武官/);assert(html.includes(`public-court-title">${name}</span>`));
  assert(html.includes(`data-court-military-rank="${rank}"`));assert.match(api.selfSlot(id),/兵士の強さ1\.5倍/);assert.doesNotMatch(html,/<img src=x>|999/);
  assert.equal(api.office(id).title,'左大臣');assert.equal(profile.militaryRank,rank);assert.equal(profile.militaryRankName,name);assert.equal(profile.militaryRankLevel,index+1);
  assert.equal(api.text(id),'左大臣（京都御所の正式官職） · 武官・'+name);assert.equal(api.selfText(id),api.text(id));
 }
});
test('legacy officers receive a safe initial rank and a same-revision explicit rank fills the missing value',()=>{
 const {api}=harness();api.update(active(undefined,10));
 assert.equal(api.militaryProfile(id).militaryRank,'konoe_shoso');assert.match(api.slot(id),/近衛将曹/);
 api.update({id,...api.militaryProfile(id)});
 api.update({id,...api.militaryProfile(id)});
 api.update(active('konoe_taisho',10));assert.match(api.slot(id),/近衛大将/,'Repeated normalized legacy fallbacks must not block a later explicit rank');
 for(const rank of [undefined,null,'<script>alert(1)</script>']){
  api.update(active(rank,10));assert.equal(api.militaryProfile(id).militaryRank,'konoe_taisho');
  assert.match(api.badge(active(rank,10)),/近衛大将/,'Direct sparse DTOs retain the known rank too');
 }
});
test('authoritative revisions prevent stale promotions and allow current demotions',()=>{
 const {api}=harness();api.update(active('konoe_chujo',20));
 const oldRequest=api.beginRequest(),recentRequest=api.beginRequest();
 api.update(active('konoe_taisho',21),{requestSequence:oldRequest});
 api.update(active('konoe_shogen',20),{requestSequence:recentRequest});
 assert.equal(api.militaryProfile(id).militaryRank,'konoe_taisho');assert.match(api.badge(active('konoe_shoso',20)),/近衛大将/);
 api.update(active('konoe_shosho',22));assert.equal(api.militaryProfile(id).militaryRank,'konoe_shosho');
 api.update(active('konoe_taisho',21));assert.equal(api.militaryProfile(id).militaryRank,'konoe_shosho');
 api.update(active('konoe_taisho',22));assert.equal(api.militaryProfile(id).militaryRank,'konoe_shosho','Contradictory same-revision ranks do not replace known state');
});
test('dismissal clears rank metadata and dominates a contradictory appointment at the same revision',()=>{
 for(const dismissalFirst of [false,true]){
  const {api}=harness();api.update({...active('konoe_taisho',29),courtOffice:formal});
  const dismissal={id,isMilitaryOfficer:false,militaryRevision:30,militaryRank:'konoe_taisho'};
  for(const value of dismissalFirst?[dismissal,active('konoe_taisho',30)]:[active('konoe_taisho',30),dismissal])api.update(value);
  const profile=api.militaryProfile(id);
  assert.equal(profile.isMilitaryOfficer,false);assert.equal(profile.militaryRank,null);assert.equal(profile.militaryRankName,null);assert.equal(profile.militaryRankLevel,0);
  assert.doesNotMatch(api.slot(id),/武官|近衛大将|data-court-military-rank/);assert.match(api.slot(id),/左大臣/);
  assert.doesNotMatch(api.badge(active('konoe_taisho',30)),/武官/);assert.doesNotMatch(api.badge(active('konoe_taisho',29)),/武官/);
  api.update(active('konoe_shogen',31));assert.match(api.slot(id),/近衛将監/,'A genuinely later appointment restores the role');
 }
});
test('flat chat, battle, owner and succession references carry safe rank-aware badges',()=>{
 const {api}=harness();
 const fields=[['playerId','player'],['ownerId','owner'],['authorId','author'],['targetPlayerId','target'],['attackerPlayerId','attacker'],['defenderPlayerId','defender'],['actorPlayerId','actor'],['lordPlayerId','lord'],['previousLordPlayerId','previousLord']];
 for(const [idKey,prefix] of fields){
  const playerId='u_'+prefix;
  api.update({record:{[idKey]:playerId,[prefix+'IsMilitaryOfficer']:true,[prefix+'MilitaryRevision']:2,[prefix+'MilitaryRank']:'konoe_chujo',[prefix+'MilitaryRankName']:'<img src=x>'}});
  assert.equal(api.militaryProfile(playerId).militaryRank,'konoe_chujo');assert.match(api.slot(playerId),/近衛中将/);assert.doesNotMatch(api.slot(playerId),/<img src=x>/);
  api.update({record:{[idKey]:playerId,[prefix+'IsMilitaryOfficer']:true,[prefix+'MilitaryRevision']:2}});assert.match(api.slot(playerId),/近衛中将/);
  api.update({record:{[idKey]:playerId,[prefix+'IsMilitaryOfficer']:false,[prefix+'MilitaryRevision']:2}});assert.doesNotMatch(api.slot(playerId),/武官/);
 }
});
test('malformed rank labels cannot supply HTML or create an appointment',()=>{
 for(const rank of ['<img src=x onerror=alert(1)>','__proto__','constructor','unknown',{},1,null]){
  const {api}=harness();api.update({...active(rank),militaryRankName:'<script>alert(1)</script>',militaryRankLevel:999});
  const html=api.slot(id);assert.match(html,/近衛将曹/);assert.doesNotMatch(html,/<img src=x|<script|onerror=|999/);
  assert.equal(api.militaryProfile(id).militaryRank,'konoe_shoso');
 }
 for(const record of [{id,militaryRank:'konoe_taisho'},{id,isMilitaryOfficer:true,militaryRank:'konoe_taisho'},{id,isMilitaryOfficer:true,militaryRevision:-1,militaryRank:'konoe_taisho'},{id,isMilitaryOfficer:'true',militaryRevision:10,militaryRank:'konoe_taisho'}]){
  const {api}=harness();api.update(record);assert.doesNotMatch(api.slot(id),/武官|近衛/);
 }
});
test('local save projections and disconnected identities cannot grant self rank badges',()=>{
 const {api,self}=harness();
 api.update({save:{state:active('konoe_taisho',99)},state:active('konoe_taisho',99),entitlements:active('konoe_taisho',99)});
 assert.doesNotMatch(api.slot(id),/武官/);assert.doesNotMatch(api.selfBadge(active('konoe_taisho',99)),/武官/);assert.equal(api.selfText(active('konoe_taisho',99)),'');
 api.update(active('konoe_shosho',1));self('u_other');assert.doesNotMatch(api.selfSlot(id),/武官/);assert.equal(api.selfText(id),'');assert.match(api.slot(id),/近衛少将/);
 const pending=api.beginRequest();api.clear();api.update(active('konoe_taisho',99),{requestSequence:pending});assert.doesNotMatch(api.slot(id),/武官/);
});
test('late responses from a forgotten connection cannot restore its military rank',()=>{
 const {api}=harness();api.update(active('konoe_taisho',1));
 const pending=api.beginRequest();api.forget(id);api.update(active('konoe_taisho',2),{requestSequence:pending});
 assert.doesNotMatch(api.slot(id),/武官/);assert.equal(api.selfText(id),'');
 api.update(active('konoe_chujo',2),{requestSequence:api.beginRequest()});assert.match(api.selfSlot(id),/近衛中将/);
});
test('direct public relationship DTOs keep each member military rank without private fields',()=>{
 const {api}=harness(),player={id:'u_retired',courtRelations:{vassals:[{...active('konoe_chujo',1),name:'配下',courtOffice:{title:'院司',kind:'inji'},militaryRankName:'<img src=x>',appointmentToken:'secret'}],vassalCount:1}};
 const member=api.relations(player).vassals[0],html=api.relationsMarkup(player);
 assert.equal(member.militaryRank,'konoe_chujo');assert.equal(member.militaryRankName,'近衛中将');assert.equal(member.appointmentToken,undefined);
 assert.match(html,/院司/);assert.match(html,/武官・近衛中将/);assert.doesNotMatch(html,/<img src=x|secret/);
});
test('mounted public and self badges repaint rank changes without repeated unchanged-poll writes',()=>{
 const {doc,host}=require('./helpers/dom-model.cjs').setup(),stable=require('../stable-dom.js');
 let patches=0;
 const {api}=harness({document:doc,SengokuStableDOM:{forget:node=>stable.forget(node),patch(node,html){patches++;return stable.patch(node,html);}}});
 const render=()=>stable.patch(host,`<div data-stable-key="public">${api.slot(id)}</div><div data-stable-key="self">${api.selfSlot(id)}</div>`);
 render();api.update({...active('konoe_shoso',1),courtOffice:formal});render();
 const verify=(rank,name)=>{
  const badges=host.querySelectorAll('[data-court-military-rank]');assert.equal(badges.length,2);
  for(const badge of badges){assert.equal(badge.dataset.courtMilitaryRank,rank);assert.equal(badge.querySelector('.public-court-title').textContent,name);assert.match(badge.getAttribute('aria-label'),new RegExp('武官・'+name));}
  assert.equal(host.querySelectorAll('[data-court-seal="pine"]').length,2);return badges;
 };
 const before=verify('konoe_shoso','近衛将曹'),initialWrites=patches;
 for(let i=0;i<3;i++)api.update(active('konoe_shoso',1));
 assert.equal(patches,initialWrites);assert.deepEqual(verify('konoe_shoso','近衛将曹'),before);
 api.update(active('konoe_taisho',2));assert.equal(patches,initialWrites+2);verify('konoe_taisho','近衛大将');render();verify('konoe_taisho','近衛大将');
 const promoted=host.querySelectorAll('[data-court-military-rank]'),promotedWrites=patches;
 api.update(active(undefined,2));api.update(active('konoe_shoso',1));api.refresh();
 assert.equal(patches,promotedWrites);assert.deepEqual(verify('konoe_taisho','近衛大将'),promoted);
 api.update(active('konoe_shogen',3));verify('konoe_shogen','近衛将監');render();verify('konoe_shogen','近衛将監');
 api.update({id,isMilitaryOfficer:false,militaryRevision:4});assert.equal(host.querySelectorAll('[data-court-military-rank]').length,0);assert.equal(host.querySelectorAll('[data-court-seal="pine"]').length,2);
 const dismissedWrites=patches;api.update(active('konoe_taisho',4));assert.equal(patches,dismissedWrites);render();assert.equal(host.querySelectorAll('[data-court-military-rank]').length,0);
});
console.log(`PASS ${count} military rank badge, freshness, identity and mounted DOM scenarios`);
