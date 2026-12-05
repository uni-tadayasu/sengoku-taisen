'use strict';
const assert=require('node:assert/strict');
const {view,access,setup}=require('./test-shogunate-gosanke-ui.cjs');
const EVENT='tb_'+'b'.repeat(32),MEMBER='u_'+'2'.repeat(32),OTHER='u_'+'3'.repeat(32),FOURTH='u_'+'4'.repeat(32),RIGHT='sg_'+'a'.repeat(32);
const copy=value=>JSON.parse(JSON.stringify(value));
function tenkaView(role='shogun') {
  const data=view(role);data.candidateSource='tenka-battle';data.eligibilityEventId=EVENT;
  data.candidates=role==='shogun'?[{id:MEMBER,name:'鍋島',baseId:'saga',baseName:'佐賀城',title:'御三家・佐賀城'},{id:OTHER,name:'東の領主',baseId:'kiyosu',baseName:'清洲城',title:'御三家・清洲城'},{id:FOURTH,name:'西の領主',baseId:'osaka',baseName:'大阪城',title:'御三家・大阪城'}]:[];
  if(role==='gosanke')Object.assign(data.members[0],{name:'鍋島',baseId:'saga',baseName:'佐賀城',title:'御三家・佐賀城'});
  return data;
}
function mockAppointments(s) {
  s.setHandler(async(route,opts,base)=>{
    const result=await base(route,opts);if(opts.method!=='POST')return result;
    for(const members of [s.server.snapshot.members,result.gosanke.members])for(const row of members){const person=s.server.snapshot.candidates.find(p=>p.id===row.playerId);if(person)Object.assign(row,{baseId:person.baseId,baseName:person.baseName,title:person.title});}
    return result;
  });
}
const tests=[],test=(name,run)=>tests.push([name,run]);
test('tournament candidates use their homes as roles and display immediately',async()=>{
  const s=setup({snapshot:tenkaView()});assert(await s.api.open());const content=s.get('.gosanke-content').textContent;
  for(const title of ['御三家・佐賀城','御三家・清洲城','御三家・大阪城'])assert(content.includes(title));
  for(const house of ['尾張家','紀伊家','水戸家'])assert(!content.includes(house));
  assert.equal(s.get('#gosanke-house').getAttribute('aria-label'),'任命する空席');assert.equal(s.get('.gosanke-candidates').querySelectorAll('li').length,3);assert(content.includes('本拠点は移転しません'));assert(s.api.getState().searched);s.api.close();
});
test('all three seats appoint the exact finalists with the home title in confirmation and result',async()=>{
  const s=setup({snapshot:tenkaView()});await s.api.open();mockAppointments(s);
  for(const [house,player,title] of [['owari',MEMBER,'御三家・佐賀城'],['kii',OTHER,'御三家・清洲城'],['mito',FOURTH,'御三家・大阪城']]){
    assert(s.api.prepare('appoint',house,player));assert(s.get('.gosanke-confirm').textContent.includes(title));assert(!s.get('.gosanke-confirm').textContent.includes('尾張家'));assert(await s.api.confirm());assert(s.api.getState().message.includes(title));assert(s.api.getState().data.members.some(row=>row.playerId===player&&row.title===title));
  }
  assert.equal(s.server.commits,3);assert.equal(s.api.getState().data.members.length,3);for(const post of s.posts())assert.deepEqual(Object.keys(post.opts.data).sort(),['expectedRevision','governmentId','house','requestId','targetPlayerId']);
  assert.equal(s.api.prepare('appoint','owari','outsider'),false);assert.equal(s.api.prepare('appoint','kii',MEMBER),false);s.api.close();
});
test('an appointed finalist sees their actual role and can reach the delegated government',async()=>{
  const s=setup({context:access(MEMBER),snapshot:tenkaView('gosanke')});assert(await s.api.open());assert(s.get('.gosanke-overview').textContent.includes('御三家・佐賀城'));assert(!s.get('.gosanke-content').textContent.includes('尾張家'));assert.equal(s.get('[data-gosanke-search]'),null);assert(s.api.openGovernance());assert.deepEqual(s.opened,[['shogunate',{governmentId:RIGHT}]]);
});
test('moving a candidate home invalidates an old title confirmation even without roster changes',async()=>{
  const s=setup({snapshot:tenkaView()});await s.api.open();assert(s.api.prepare('appoint','owari',MEMBER));Object.assign(s.server.snapshot.candidates[0],{baseId:'osaka',baseName:'大阪城',title:'御三家・大阪城'});assert(await s.api.refresh());assert.equal(s.api.getState().confirmation,null);assert.equal(await s.api.confirm(),false);assert.equal(s.posts().length,0);assert(s.api.prepare('appoint','owari',MEMBER));assert(s.get('.gosanke-confirm').textContent.includes('御三家・大阪城'));s.api.close();
});
test('invalid tournament source or inconsistent title cannot become an appointment candidate',()=>{
  const s=setup(),raw=tenkaView();assert(s.api.cleanData(raw));
  for(const change of [d=>d.eligibilityEventId=null,d=>d.candidateSource='operator',d=>d.candidates[0].title='尾張家',d=>d.candidates[0].baseName='別の城',d=>d.candidates[0].baseId='../escape']){const bad=copy(raw);change(bad);assert.equal(s.api.cleanData(bad),null);}
});
test('base names are escaped in role badges, candidate lists and confirmation',async()=>{
  const snapshot=tenkaView(),name='<img src=x onerror=evil()>';Object.assign(snapshot.candidates[0],{baseName:name,title:'御三家・'+name});const s=setup({snapshot});assert(await s.api.open());assert.equal(s.get('img'),null);assert(s.api.prepare('appoint','owari',MEMBER));assert.equal(s.get('img'),null);assert(s.get('.gosanke-confirm').textContent.includes(name));s.api.close();
});
if(require.main===module)(async()=>{for(const[name,run]of tests){await run();console.log('PASS '+name);}console.log(tests.length+' tournament gosanke UI scenarios passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={tenkaView};
