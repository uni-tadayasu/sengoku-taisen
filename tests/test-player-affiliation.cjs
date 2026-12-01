'use strict';
// Read-only public identity regressions. Synthetic players; no network or saves.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {setup}=require('./helpers/dom-model.cjs');
const read=name=>fs.readFileSync(require.resolve('../'+name),'utf8');
const house=(houseId='kujo',extra={})=>({class:'kuge',houseId,houseName:'ignored server caption',imperialHouseName:null,originalClan:'織田家',needsHouseSelection:false,...extra});
const upper={title:'上皇',kind:'retired-emperor'};
const member={title:'左大臣',kind:'official',jurisdiction:'kyoto'};
function harness(){
 const {doc,host}=setup();
 const context={console,document:doc};context.window=context;
 vm.createContext(context);vm.runInContext(read('stable-dom.js'),context);vm.runInContext(read('public-court.js'),context);
 return{court:context.SengokuPublicCourt,stable:context.SengokuStableDOM,context,doc,host};
}
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
test('current sovereigns show the Imperial family and retain their separate noble pedigree',()=>{
 const {court}=harness();
 for(const courtOffice of [upper,{title:'天皇',kind:'emperor'},{title:'法皇',kind:'cloistered-emperor'}]){
  const person={id:'u_sovereign',clan:'織田家',courtOffice,courtLineage:house()},before=JSON.stringify(person);
  assert.equal(court.clanName(person),'天皇家');
  assert.equal(court.affiliationText(person),'天皇家 · 九条家');
  assert.equal(court.lineage(person).houseName,'九条家');
  assert.equal(JSON.stringify(person),before,'Presentation must not change the campaign faction or public DTO');
 }
 assert.equal(court.affiliationText({id:'u_legacy',clan:'織田家',courtOffice:upper,courtLineage:null}),'天皇家');
});
test('noble houses, imperial houses, unselected houses and ordinary clans remain distinct',()=>{
 const {court}=harness();
 for(const [houseId,name]of [['konoe','近衛家'],['kujo','九条家'],['ichijo','一条家'],['nijo','二条家'],['takatsukasa','鷹司家']]){
  const person={id:'u_noble',clan:'徳川家',courtOffice:member,courtLineage:house(houseId)};
  assert.equal(court.clanName(person),name);assert.equal(court.affiliationText(person),'公家 · '+name);
 }
 const imperial={id:'u_imperial',clan:'織田家',courtOffice:null,courtLineage:house('kujo',{class:'imperial',imperialHouseName:'桜宮家'})};
 assert.equal(court.clanName(imperial),'桜宮家');assert.match(court.affiliationText(imperial),/^皇族 · 桜宮家/);
 const unselected={id:'u_new_noble',clan:'徳川家',courtOffice:member,courtLineage:house(null,{houseName:null,needsHouseSelection:true})};
 assert.equal(court.clanName(unselected),'公家');assert.equal(court.affiliationText(unselected),'公家 · 家柄未選択');
 assert.equal(court.clanName({id:'u_ordinary',clan:'武田家',courtOffice:null,courtLineage:null}),'武田家');
 assert.equal(court.affiliationText({id:'u_ordinary',clan:'武田家'}),'武田家');
 assert.equal(court.affiliationText({id:'u_unregistered'}),'浪人');
});
test('administration flags and unrelated appointments cannot manufacture a royal family',()=>{
 const {court}=harness();
 for(const extra of [{isAdmin:true},{isStaff:true},{isSecondaryOperator:true},{isSento:true},{title:'上皇'},{courtOffice:{title:'上皇',kind:'official'}},{courtOffice:{title:'左大臣',kind:'official',jurisdiction:'external'}}]){
  assert.equal(court.affiliationText({id:'u_flags',clan:'武田家',...extra}),'武田家');
 }
});
test('family names are validated and escaped without accepting arbitrary HTML',()=>{
 const {court}=harness();
 const person={id:'u_markup',clan:'織田家',courtOffice:null,courtLineage:house('kujo',{class:'imperial',imperialHouseName:'<桜宮>'})};
 const markup=court.affiliationMarkup(person);
 assert.match(markup,/&lt;桜宮&gt;/);assert.doesNotMatch(markup,/<桜宮>/);
 assert.match(court.affiliationMarkup({id:'u_plain',clan:'<script>家</script>'}),/&lt;script&gt;/);
 assert.doesNotMatch(court.affiliationMarkup({id:'u_plain',clan:'<script>家</script>'}),/<script>/);
 assert.equal(court.affiliationText({clan:'武田家',courtLineage:house('unrecognised')}),'武田家');
 assert.equal(court.affiliationText({clan:'武田家',courtLineage:house('kujo',{class:'unrecognised'})}),'武田家');
});
test('public responses resolve identity after UI normalizers retain only an id and original clan',()=>{
 const {court}=harness();
 court.update({players:[{id:'u_upper',clan:'織田家',courtOffice:upper,courtLineage:house()},{id:'u_noble',clan:'徳川家',courtOffice:member,courtLineage:house('konoe')}]});
 assert.equal(court.affiliationText({id:'u_upper',clan:'織田家'}),'天皇家 · 九条家');
 assert.equal(court.clanName({playerId:'u_noble',clan:'徳川家'}),'近衛家');
 assert.equal(court.affiliationText('u_upper'),'天皇家 · 九条家');
});
test('flat owner and battle aliases carry current families independently of historical clan values',()=>{
 const {court}=harness();
 court.update({guild:{ownerId:'u_guild',ownerCourtOffice:upper,ownerCourtLineage:house()},field:{playerId:'u_field',playerCourtOffice:member,playerCourtLineage:house('konoe')},battle:{attackerPlayerId:'u_attacker',attackerCourtOffice:upper,attackerCourtLineage:house(),defenderPlayerId:'u_defender',defenderCourtOffice:null,defenderCourtLineage:house('nijo')}});
 assert.equal(court.affiliationText({id:'u_guild',clan:'織田家'}),'天皇家 · 九条家');
 assert.equal(court.affiliationText({id:'u_field',clan:'徳川家'}),'公家 · 近衛家');
 assert.equal(court.affiliationText({id:'u_attacker',clan:'織田家'}),'天皇家 · 九条家');
 assert.equal(court.affiliationText({id:'u_defender',clan:'武田家'}),'公家 · 二条家');
});
test('an omitted lineage preserves the known family while explicit null removes it',()=>{
 const {court}=harness(),person={id:'u_changes',clan:'織田家'};
 court.update({...person,courtOffice:member,courtLineage:house()});
 court.update({...person,courtOffice:null});assert.equal(court.affiliationText(person),'公家 · 九条家');
 court.update({...person,courtLineage:null});assert.equal(court.affiliationText(person),'織田家');
 court.update({...person,courtOffice:upper});assert.equal(court.affiliationText(person),'天皇家');
 court.update({...person,courtOffice:null});assert.equal(court.affiliationText(person),'織田家');
});
test('office-only updates do not suppress a separately requested family response',()=>{
 const {court}=harness(),person={id:'u_independent',clan:'織田家'};
 const familyRead=court.beginRequest(),officeRead=court.beginRequest();
 court.update({...person,courtOffice:upper},{requestSequence:officeRead});
 court.update({...person,courtLineage:house()},{requestSequence:familyRead});
 assert.equal(court.affiliationText(person),'天皇家 · 九条家');
 const old=court.beginRequest(),recent=court.beginRequest();
 court.update({...person,courtLineage:house('konoe')},{requestSequence:recent});
 court.update({...person,courtLineage:house()},{requestSequence:old});
 assert.equal(court.affiliationText(person),'天皇家 · 近衛家');
});
test('late replies cannot revive a removed family after dismissal, forgetting or identity reset',()=>{
 const {court}=harness(),person={id:'u_retired',clan:'織田家'},appointed={...person,courtOffice:upper,courtLineage:house()};
 court.update(appointed);const old=court.beginRequest(),recent=court.beginRequest();
 court.update({...person,courtOffice:null,courtLineage:null},{requestSequence:recent});court.update(appointed,{requestSequence:old});
 assert.equal(court.affiliationText(person),'織田家');
 court.update(appointed);const pending=court.beginRequest();court.forget(person.id);court.update(appointed,{requestSequence:pending});
 assert.doesNotMatch(court.affiliationText(person),/天皇家|九条家/);
 court.update({...person,courtOffice:null,courtLineage:null});assert.equal(court.affiliationText(person),'織田家');
 court.update(appointed);const pendingReset=court.beginRequest();court.clear();court.update(appointed,{requestSequence:pendingReset});
 assert.equal(court.affiliationText(person),'織田家');
});
test('save snapshots and appearance projections cannot overwrite public family identity',()=>{
 const {court}=harness(),person={id:'u_private',clan:'武田家'},privateIdentity={...person,courtOffice:upper,courtLineage:house()};
 court.update({...person,courtOffice:null,courtLineage:null});
 court.update({save:{state:privateIdentity},state:privateIdentity,appearance:privateIdentity,entitlements:{owner:privateIdentity},staffBase:{state:privateIdentity}});
 assert.equal(court.affiliationText(person),'武田家');
 court.update({staffBase:{jobs:[{startedBy:{...person,courtOffice:member,courtLineage:house('konoe')}}]}});
 assert.equal(court.affiliationText(person),'公家 · 近衛家','Verified public construction owners may refresh identity');
});
test('mounted family labels update without replacing their card, form draft or unchanged text nodes',()=>{
 const {court,stable,host,doc}=harness(),person={id:'u_live',clan:'織田家'};
 const render=()=>stable.patch(host,`<article data-stable-key="player"><h3>同じ領主</h3><p>${court.affiliationMarkup(person)}</p><input value="下書き"></article>`);
 render();const card=host.querySelector('article'),slot=host.querySelector('[data-affiliation-player]'),input=host.querySelector('input');
 assert(slot,'The current family has a public identity slot');input.value='編集中の下書き';input.focus();
 court.update({...person,courtOffice:upper,courtLineage:house()});
 assert.equal(slot.textContent,'天皇家 · 九条家');assert.equal(host.querySelector('article'),card);assert.equal(host.querySelector('input'),input);assert.equal(input.value,'編集中の下書き');assert.equal(doc.activeElement,input);
 const textNode=slot.firstChild;court.update({...person,courtOffice:upper,courtLineage:house()});
 assert.equal(slot.firstChild,textNode,'Unchanged polling should keep the existing text node');
 court.update({...person,courtOffice:member,courtLineage:house('konoe')});assert.equal(slot.textContent,'公家 · 近衛家');
 render();assert.equal(host.querySelector('[data-affiliation-player]').textContent,'公家 · 近衛家','The next parent render must retain the latest family');
 court.update({...person,courtOffice:null,courtLineage:null});assert.equal(host.querySelector('[data-affiliation-player]').textContent,'織田家');
});
console.log(`${count} public affiliation scenarios passed. No network requests or save mutations.`);
