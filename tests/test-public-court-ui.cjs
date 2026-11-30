const assert=require('node:assert/strict'),court=require('../public-court.js');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
let count=0;function test(name,run){court.clear();run();count++;console.log('PASS '+name);}
test('each current office pairs one accessible title with its own relief and linework',()=>{
 const roles=[
  ['参議','official','fan'],['中納言','official','scroll'],['大納言','official','book'],
  ['内大臣','official','gate'],['右大臣','official','feather'],['左大臣','official','pine'],
  ['太政大臣','chancellor','stamp'],['天皇','emperor','sun']
 ];
 const art=new Set(),files=new Set();
 for(const [title,kind,seal] of roles){
  const html=court.badge({courtOffice:{title,kind}});
  assert(html.includes('role="img" aria-label="役職：'+title+'"'));assert(html.includes('public-court-'+kind));assert(html.includes('<span class="public-court-title">'+title+'</span>'));assert(html.includes('aria-hidden="true" focusable="false"'));assert(!html.includes('太政官'));
  assert(html.includes(`data-court-seal="${seal}"`));
  assert(html.includes(`data-stable-key="court-seal-${seal}"`));
  const matching=html.match(/<img [^>]*src="([^"]+)"[^>]*>/g)||[];
  assert.equal(matching.length,1,title);
  const src=`assets/court-badges/${seal}-relief.webp`;
  assert(matching[0].includes(`src="${src}"`));
  assert.match(matching[0],/width="24" height="24" alt=""/);
  assert.doesNotMatch(html,/\son(?:load|error)=/);
  assert.doesNotMatch(html,/運営/,'public office labels, including the chancellor, do not announce operator roles');
  const bytes=fs.readFileSync(path.join(__dirname,'..',src));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
  files.add(bytes.toString('base64'));
  art.add(html.match(/<svg[^>]+>(.*?)<\/svg>/)[1]);
 }
 assert.equal(files.size,8);assert.equal(art.size,8);assert.equal(court.badgeTitle('<b>天皇</b>'),'');
});
test('resource failure reveals only the fallback of the affected office without replacing the nameplate',()=>{
 let handle;
 const document={addEventListener(type,listener,capture){assert.equal(type,'error');assert.equal(capture,true);handle=listener;}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public-court.js'),'utf8'),{document});
 const failed={hidden:false,matches:s=>s==='img.public-court-relief'};
 const other={hidden:false,matches:()=>false};
 handle({target:failed});handle({target:other});handle({target:document});
 assert.equal(failed.hidden,true);assert.equal(other.hidden,false);
});
test('player rank and unverified privilege flags never imply an office',()=>{assert.equal(court.badge({id:'u_one',isAdmin:true,isStaff:true,evaluation:{rankName:'従五位'}}),'');assert.equal(court.badge({courtOffice:{title:'天皇',kind:'official'}}),'');assert.equal(court.badge({courtOffice:{title:'<img src=x onerror=alert(1)>',kind:'official'}}),'');});
test('empty participant deltas refresh cached badges and explicit null removes a demoted office',()=>{court.update({updates:[{playerId:'u_one',evaluation:{},courtOffice:{title:'参議',kind:'official'}}]});assert(court.badge('u_one').includes('参議'));court.update({updates:[{playerId:'u_one',evaluation:{},courtOffice:null}]});assert.equal(court.badge('u_one'),'');});
test('flat battle and guild owners share current names while private snapshots cannot alter public labels',()=>{court.update({battle:{attackerPlayerId:'u_one',attackerCourtOffice:{title:'天皇',kind:'emperor'},defenderPlayerId:'u_two',defenderCourtOffice:{title:'太政大臣',kind:'chancellor'}},guild:{ownerId:'u_three',ownerCourtOffice:{title:'中納言',kind:'official'}},save:{state:{id:'u_one',courtOffice:{title:'太政大臣',kind:'chancellor'}}}});assert.equal(court.office('u_one').title,'天皇');assert.equal(court.office('u_two').title,'太政大臣');assert.equal(court.office('u_three').title,'中納言');court.clear();assert.equal(court.badge('u_one'),'');});
test('already rendered names update on appointment and dismissal without rebuilding their card',()=>{let writes=0,html='';const node={dataset:{courtPlayer:'u_one'},get innerHTML(){return html;},set innerHTML(value){html=value;writes++;}};global.document={querySelectorAll:()=>[node]};try{assert(court.slot('u_one').includes('data-court-player="u_one"'));court.update({user:{id:'u_one',courtOffice:{title:'参議',kind:'official'}}});assert(html.includes('参議'));const same=writes;court.update({user:{id:'u_one',courtOffice:{title:'参議',kind:'official'}}});assert.equal(writes,same);court.update({user:{id:'u_one',courtOffice:null}});assert.equal(html,'');}finally{delete global.document;}});
test('late responses cannot revive a demoted office or badges from a cleared identity',()=>{const old=court.beginRequest(),recent=court.beginRequest();court.update({user:{id:'u_one',courtOffice:null}},{requestSequence:recent});court.update({user:{id:'u_one',courtOffice:{title:'天皇',kind:'emperor'}}},{requestSequence:old});assert.equal(court.badge('u_one'),'');court.clear();court.update({user:{id:'u_one',courtOffice:{title:'天皇',kind:'emperor'}}},{requestSequence:recent});assert.equal(court.badge('u_one'),'');});
test('shared construction and succession use only verified visible owners and discard stale projections',()=>{
 const old=court.beginRequest(),now=court.beginRequest(),left={title:'左大臣',kind:'official'},right={title:'右大臣',kind:'official'};
 court.update({staffBase:{jobs:[{startedBy:{id:'u_worker',name:'領主',courtOffice:left}}]},succession:{lordPlayerId:'u_next',lordCourtOffice:left,previousLordPlayerId:'u_former',previousLordCourtOffice:right}},{requestSequence:old});
 assert.equal(court.text('u_worker'),'左大臣');assert.equal(court.text('u_next'),'左大臣');assert.equal(court.text('u_former'),'右大臣');
 court.update({staffBase:{jobs:[{startedBy:{id:'u_worker',courtOffice:null}}]},succession:{lordPlayerId:'u_next',lordCourtOffice:null}},{requestSequence:now});
 court.update({save:{staffBase:{jobs:[{startedBy:{id:'u_worker',courtOffice:right}}]}},state:{id:'u_worker',courtOffice:left},staffBase:{jobs:[{startedBy:{id:'u_worker',courtOffice:left}}]}},{requestSequence:old});
 assert.equal(court.text('u_worker'),'');assert.equal(court.text('u_next'),'');
 court.update({save:{staffBase:{jobs:[{startedBy:{id:'u_worker',courtOffice:right}}]}},staffBase:{state:{id:'u_worker',name:'private',courtOffice:left}}});
 assert.equal(court.text('u_worker'),'');
});
test('parent renders keep one current office beside the evaluation rank after asynchronous updates',()=>{
 const {doc,host}=require('./helpers/dom-model.cjs').setup(),stable=require('../stable-dom.js');
 const id='u_minister',self={getPublicCourtIdentity:()=>id};
 const render=()=>stable.patch(host,['public','self'].map(mode=>`<div data-stable-key="${mode}"><b>従六位</b>${mode==='self'?court.selfSlot(id):court.slot(id)}</div>`).join(''));
 const verify=(title)=>{
  const rows=host.querySelectorAll('[data-stable-key="public"],[data-stable-key="self"]');
  assert.equal(rows.length,2);
  for(const row of rows){
   assert.equal(row.querySelectorAll('[data-court-seal]').length,title?1:0);
   assert.equal(row.textContent,'従六位'+(title||''));
  }
 };
 Object.assign(global,{document:doc,SengokuSocial:self,SengokuStableDOM:stable});
 try{
  render();verify(null);
  for(const title of ['右大臣','右大臣','左大臣',null]){
   court.update({user:{id,courtOffice:title?{title,kind:'official'}:null}});
   verify(title);render();verify(title);
   if(title==='左大臣'){
    // Recover slots a previous renderer already populated twice.
    for(const slot of host.querySelectorAll('[data-court-player]'))slot.append(slot.firstElementChild.cloneNode(true));
    court.update({user:{id,courtOffice:{title,kind:'official'}}});
    verify(title);render();verify(title);
   }
  }
  for(const current of ['左大臣','右大臣']){
   for(const staleOrder of [['左大臣','右大臣'],['右大臣','左大臣']]){
    for(const slot of host.querySelectorAll('[data-court-player]')){
     slot.innerHTML=staleOrder.map(title=>court.badgeTitle(title)).join('');
     assert.equal(slot.textContent,staleOrder.join(''));
    }
    court.update({user:{id,courtOffice:{title:current,kind:'official'}}});
    verify(current);render();verify(current);
   }
  }
 }finally{delete global.document;delete global.SengokuSocial;delete global.SengokuStableDOM;}
});
test('official classifications stay visible and accessible without upgrading legacy or unrelated titles',()=>{
 const kyoto={title:'右大臣',kind:'official',jurisdiction:'kyoto'},external={title:'右大臣',kind:'official',jurisdiction:'external'};
 for(const [office,caption,label]of [[kyoto,'正式官職','京都御所の正式官職'],[external,'任命官職','太政大臣による任命官職']]){
  const html=court.badge({courtOffice:office});
  assert.match(html,new RegExp('public-court-designation">'+caption));
  assert(html.includes(`aria-label="${label}：右大臣"`));
  assert(html.includes(`title="${label}：右大臣"`));
  assert.equal(court.text({courtOffice:office}),`右大臣（${label}）`);
  assert.doesNotMatch(html,/名誉職|仮職|運営|スタッフ/);
 }
 for(const [title,kind]of [['天皇','emperor'],['太政大臣','chancellor'],['摂政','regent'],['上皇','retired-emperor']])assert.doesNotMatch(court.badge({courtOffice:{title,kind,jurisdiction:'kyoto'}}),/正式官職|任命官職/);
 assert.doesNotMatch(court.badge({courtOffice:{title:'右大臣',kind:'official'}}),/正式官職|任命官職/);
 assert.doesNotMatch(court.badge({courtOffice:{title:'右大臣',kind:'official',jurisdiction:'<img src=x>'}}),/正式官職|任命官職|<img src=x>/);
});
test('same-title appointment transfers update public and self badges while unchanged polling preserves artwork',()=>{
 const {doc,host}=require('./helpers/dom-model.cjs').setup(),stable=require('../stable-dom.js'),id='u_transfer';
 const render=()=>stable.patch(host,`<div data-stable-key="public">${court.slot(id)}</div><div data-stable-key="self">${court.selfSlot(id)}</div>`);
 const verify=source=>{
  const badges=host.querySelectorAll('[data-court-seal]');assert.equal(badges.length,source?2:0);
  for(const badge of badges){assert.equal(badge.dataset.courtJurisdiction,source);assert.equal(badge.querySelector('.public-court-title').textContent,'右大臣');assert.equal(badge.querySelector('.public-court-designation').textContent,source==='kyoto'?'正式官職':'任命官職');}
 };
 Object.assign(global,{document:doc,SengokuStableDOM:stable,SengokuSocial:{getPublicCourtIdentity:()=>id}});
 try{
  render();court.update({id,name:'任官した領主',courtOffice:{title:'右大臣',kind:'official',jurisdiction:'external'}});verify('external');render();verify('external');
  const badge=host.querySelector('[data-court-seal]'),relief=badge.querySelector('.public-court-relief');relief.hidden=true;
  court.update({id,name:'任官した領主',courtOffice:{title:'右大臣',kind:'official',jurisdiction:'external'}});
  assert.equal(host.querySelector('[data-court-seal]'),badge);assert.equal(relief.hidden,true);
  const old=court.beginRequest(),current=court.beginRequest();
  court.update({id,name:'御所に任官した領主',courtOffice:{title:'右大臣',kind:'official',jurisdiction:'kyoto'}},{requestSequence:current});verify('kyoto');render();verify('kyoto');
  assert.equal(court.selfText(id),'右大臣（京都御所の正式官職）');
  court.update({id,name:'古い在任情報',courtOffice:{title:'右大臣',kind:'official',jurisdiction:'external'}},{requestSequence:old});verify('kyoto');
  court.update({id,name:'退任した領主',courtOffice:null});verify(null);render();verify(null);
 }finally{delete global.document;delete global.SengokuStableDOM;delete global.SengokuSocial;}
});
test('public suzerainty displays verified identities without private negotiation data or role authority',()=>{
 const player={id:'u_self',courtRelations:{suzerain:{id:'u_lord',name:'公家<甲>',houseName:'近衛家',imperialHouseName:'<桜宮>',token:'secret',payment:{gold:500}},vassals:[],vassalCount:0}};
 const relation=court.relations(player),html=court.relationsMarkup(player);
 assert.equal(relation.suzerain.name,'公家<甲>');assert.equal(relation.suzerain.token,undefined);assert.equal(relation.suzerain.payment,undefined);
 assert.match(html,/data-public-profile="u_lord"/);assert.match(html,/公家&lt;甲&gt;/);assert.match(html,/&lt;桜宮&gt;/);assert(!html.includes('secret'));assert(!html.includes('500'));assert.equal(court.office(player),null);
 assert.deepEqual(court.relations({id:'u_self',courtRelations:{suzerain:{id:'u_self',name:'self'},vassals:[{id:'../secret',name:'invalid'},{id:'u_self',name:'self'},{id:'u_ok',name:'乙'},{id:'u_ok',name:'duplicate'},{id:'u_control',name:'bad\nname'}]}}),{suzerain:null,vassals:[{id:'u_ok',name:'乙',clan:null,houseName:null,imperialHouseName:null}],vassalCount:1});
});
test('large vassal rosters keep a public total and a bounded linked preview',()=>{
 const player={id:'u_lord',courtRelations:{suzerain:null,vassals:Array.from({length:70},(_,i)=>({id:'u_v'+i,name:'領主'+i,clan:'武家'})),vassalCount:70}};
 assert.equal(court.relations(player).vassals.length,50);assert.equal(court.relations(player).vassalCount,70);const html=court.relationsMarkup(player);assert.match(html,/支配下の領主：70人/);assert.match(html,/最大50人/);assert.equal((html.match(/data-public-profile=/g)||[]).length,50);
 assert.equal(court.relationsMarkup({id:'u_empty'}),'');
});
test('cloistered appointments display beside primary roles and formal offices without replacing either identity',()=>{
 const appointed={title:'参議',kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'};
 for(const primary of [{title:'太政大臣',kind:'chancellor'},{title:'天皇',kind:'emperor'},{title:'摂政',kind:'regent'},{title:'上皇',kind:'retired-emperor'},{title:'法皇',kind:'cloistered-emperor'},{title:'参議',kind:'official',jurisdiction:'kyoto'}]){
  const value={...primary,appointedOffice:{...appointed,appointmentToken:'private-token',appointedByPlayerId:'u_private',appointedOffice:{title:'天皇',kind:'emperor'}}},normalized=court.normalize(value),html=court.badge({courtOffice:value});
  assert.deepEqual(normalized,{...primary,appointedOffice:appointed});assert.equal(normalized.title,primary.title);
  assert.equal((html.match(/data-court-seal=/g)||[]).length,2);assert(html.includes('法皇による任命官職：参議'));assert(html.includes('data-court-appointer="cloistered-emperor"'));assert(!html.includes('private-token'));assert(!html.includes('u_private'));
  assert.equal(court.text({courtOffice:value}),(primary.jurisdiction==='kyoto'?'参議（京都御所の正式官職）':primary.title)+' · 参議（法皇による任命官職）');
 }
 const html=court.badge({courtOffice:appointed});assert.equal((html.match(/data-court-seal=/g)||[]).length,1);assert(!html.includes('太政大臣による'));assert.equal(court.text({courtOffice:appointed}),'参議（法皇による任命官職）');
});
test('unverified, malformed or royal secondary appointments do not create public badges',()=>{
 const primary={title:'天皇',kind:'emperor'};
 for(const appointedOffice of [{title:'天皇',kind:'emperor',jurisdiction:'external',appointedBy:'cloistered-emperor'},{title:'参議',kind:'official',jurisdiction:'kyoto',appointedBy:'cloistered-emperor'},{title:'参議',kind:'official',jurisdiction:'external'},{title:'<img src=x>',kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'}])assert.deepEqual(court.normalize({...primary,appointedOffice}),primary);
 assert.equal(court.badge({id:'u_flags',isCloisteredEmperor:true,appointedOffice:{title:'参議',kind:'official'}}),'');
 assert.equal(court.normalize({title:'<img>',kind:'emperor',appointedOffice:{title:'参議',kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'}}),null);
});
test('secondary appointment updates preserve primary artwork and remove only the dismissed grant',()=>{
 const {doc,host}=require('./helpers/dom-model.cjs').setup(),stable=require('../stable-dom.js'),id='u_two_offices',primary={title:'参議',kind:'official',jurisdiction:'kyoto'},appointed={title:'参議',kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'},both={...primary,appointedOffice:appointed};
 Object.assign(global,{document:doc,SengokuStableDOM:stable,SengokuSocial:{getPublicCourtIdentity:()=>id}});
 const render=()=>stable.patch(host,`<div data-stable-key="public">${court.slot(id)}</div><div data-stable-key="self">${court.selfSlot(id)}</div>`);
 try{
  render();court.update({id,name:'同名の二官職',courtOffice:both});render();assert.equal(host.querySelectorAll('[data-court-seal]').length,4);
  const badges=host.querySelectorAll('[data-court-seal]'),images=badges.map(node=>node.querySelector('.public-court-relief'));images.forEach(image=>{image.hidden=true;});
  court.update({id,name:'同名の二官職',courtOffice:both});assert.deepEqual(host.querySelectorAll('[data-court-seal]'),badges);assert(images.every(image=>image.hidden));
  const old=court.beginRequest(),current=court.beginRequest();court.update({id,name:'正式官職を継続',courtOffice:primary},{requestSequence:current});
  assert.equal(host.querySelectorAll('[data-court-seal]').length,2);assert(host.querySelectorAll('[data-court-seal]').every(node=>node.dataset.courtJurisdiction==='kyoto'));assert(!host.textContent.includes('任命官職'));
  court.update({id,name:'古い任命',courtOffice:both},{requestSequence:old});assert.equal(host.querySelectorAll('[data-court-seal]').length,2);render();assert.equal(host.querySelectorAll('[data-court-seal]').length,2);
  assert.equal(court.selfText(id),'参議（京都御所の正式官職）');
 }finally{delete global.document;delete global.SengokuStableDOM;delete global.SengokuSocial;}
});
test('server-projected Inji is a separate role and preserves formal and appointed offices',()=>{
 const inji={title:'院司',kind:'inji'},formal={title:'右大臣',kind:'official',jurisdiction:'kyoto'},appointed={title:'参議',kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'};
 assert.deepEqual(court.normalize(inji),inji);
 const html=court.badge({courtOffice:inji});
 assert.match(html,/aria-label="役職：院司"/);assert.match(html,/data-court-seal="inji"/);
 assert.match(html,/public-court-linework-only/);assert.doesNotMatch(html,/<img|正式官職|任命官職|運営|スタッフ/);
 assert.equal(court.text({courtOffice:inji}),'院司');
 for(const primary of [formal,appointed]){
  const value={...primary,...(primary===formal?{appointedOffice:appointed}:{}),vassalOffice:{...inji,token:'private',isStaff:true,appointedOffice:formal}};
  const normalized=court.normalize(value);
  assert.deepEqual(normalized,{...primary,...(primary===formal?{appointedOffice:appointed}:{}),vassalOffice:inji});
  const text=court.text({courtOffice:value});
  assert.equal(text,(primary===formal?'右大臣（京都御所の正式官職） · ':'')+'参議（法皇による任命官職） · 院司');
  assert.equal((court.badge({courtOffice:value}).match(/data-court-seal="inji"/g)||[]).length,1);
  assert(!JSON.stringify(normalized).includes('private'));assert(!Object.hasOwn(normalized.vassalOffice,'isStaff'));
 }
 assert.deepEqual(court.normalize({...inji,vassalOffice:inji}),inji,'A duplicate role must not add a second badge');
});
test('lineage, suzerainty names and malformed role payloads cannot invent an Inji badge',()=>{
 const primary={title:'左大臣',kind:'official',jurisdiction:'external'};
 for(const vassalOffice of [{title:'院司',kind:'official'},{title:'天皇',kind:'emperor'},{title:'<img src=x>',kind:'inji'},{title:'院司'},true])assert.deepEqual(court.normalize({...primary,vassalOffice}),primary);
 assert.equal(court.normalize({title:'院司',kind:'official'}),null);
 assert.equal(court.badge({id:'u_inji',title:'院司',isInji:true,vassalOffice:{title:'院司',kind:'inji'},courtRelations:{suzerain:{id:'u_lord',name:'法皇',courtOffice:{title:'法皇',kind:'cloistered-emperor'}}}}),'');
 assert.equal(court.normalize({vassalOffice:{title:'院司',kind:'inji'}}),null);
});
test('public relation rosters label each vassal and suzerain with only their own verified office',()=>{
 const inji={title:'院司',kind:'inji'},lord={id:'u_retired',name:'上皇の領主',courtOffice:{title:'上皇',kind:'retired-emperor'}};
 const player={id:'u_subject',courtOffice:inji,courtRelations:{suzerain:lord,vassals:[],vassalCount:0}};
 const servantMarkup=court.relationsMarkup(player);
 assert.match(servantMarkup,/data-court-player="u_retired"/);assert.match(servantMarkup,/役職：上皇/);assert.doesNotMatch(servantMarkup,/院司/);
 const roster={...lord,courtRelations:{suzerain:null,vassals:[{id:player.id,name:'配下<甲>',courtOffice:{...inji,token:'secret'}}],vassalCount:1}};
 const normalized=court.relations(roster),markup=court.relationsMarkup(roster);
 assert.deepEqual(normalized.vassals[0].courtOffice,inji);assert.match(markup,/data-court-player="u_subject"/);assert.match(markup,/役職：院司/);assert.match(markup,/配下&lt;甲&gt;/);assert.doesNotMatch(markup,/secret|役職：上皇/);
 court.update({id:player.id,name:'以前の役職',courtOffice:inji});
 roster.courtRelations.vassals[0].courtOffice=null;
 assert.doesNotMatch(court.relationsMarkup(roster),/院司/,'An explicit current null must beat a previously cached role');
});
console.log(`${count} public court badge and relationship rendering scenarios passed.`);
