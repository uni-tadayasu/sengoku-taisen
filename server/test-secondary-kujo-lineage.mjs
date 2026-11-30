import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {harness} from './test-support.mjs';
import {fixture,post,row,save} from './test-court-support.mjs';
import {publicCourtLineage,isCourtImperialFamily} from './court-lineage.js';

const require=createRequire(import.meta.url),CourtUI=require('../court.js');
let scenarios=0,calls=0;
const get=async(h,p,path)=>(await h.api(path,{token:p?.token})).data;
const lineageRows=h=>h.sql.prepare('SELECT * FROM court_lineages ORDER BY user_id').all();
const family=(h,p,house='konoe',imperial=null)=>h.sql.prepare(`INSERT INTO court_lineages
 (user_id,house_id,original_clan,imperial_house_name,imperial_house_key,revision,created_at,updated_at)
 VALUES(?,?,?,?,?,7,?,?)`).run(p.user.id,house,save(h,p).state.clan,imperial,imperial,h.now-1000,h.now-500);
async function appointment(h,admin,p,action='appoint'){
 const state=await get(h,admin,'/admin/secondary-operator');
 return(await h.api('/admin/secondary-operator',post(admin,{action,targetPlayerId:p.user.id,requestId:crypto.randomUUID(),expectedRevision:state.revision}))).data;
}
function kujo(value){
 assert(value);assert.equal(value.houseId,'kujo');assert.equal(value.houseName,'九条家');
 assert.equal(value.originalClan,'天皇家','The current Muromachi holder has the imperial family as their public origin');
 assert.equal(value.imperialHouseName,null);assert.equal(value.needsHouseSelection,false);
}
function publicIdentity(value){
 const text=JSON.stringify(value);
 for(const key of ['isAdmin','isSecondaryOperator','canAdminAll','secondary_term','is_secondary_operator','appointedBy'])assert(!text.includes('"'+key+'"'),'Private role leaked through public identity: '+key);
 assert.doesNotMatch(text,/サブサブ運営/);
}
async function scope(name,run){
 const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Kujo lineage tests must not contact real services');};
try{
 await scope('an already appointed holder receives Kujo in every identity API without reappointment or ancestry writes',async h=>{
  const admin=await fixture(h,'既任の家柄を確認する運営',{admin:true}),p=await fixture(h,'既任の室町上皇',{startCastle:'inuyama'});
  family(h,p,'nijo','保存する二条宮');const before=lineageRows(h);
  await appointment(h,admin,p);
  // Read an already durable appointment without replaying its command or
  // changing the retained original family. Every API derives the same house.
  const roleBefore=h.sql.prepare('SELECT * FROM secondary_operator_state').all();
  const receiptsBefore=h.sql.prepare('SELECT * FROM secondary_role_requests').all();
  kujo((await get(h,p,'/me')).user.courtLineage);
  kujo((await get(h,p,'/sync?deviceId='+p.deviceId)).user.courtLineage);
  kujo((await get(h,admin,'/admin/secondary-operator')).secondaryOperator.courtLineage);
  const profile=(await get(h,null,'/players/'+p.user.id+'/profile')).player;kujo(profile.courtLineage);publicIdentity(profile);assert(!Object.hasOwn(profile.courtLineage,'houseFixed'));
  const found=(await get(h,admin,'/players?q='+p.user.id)).players.find(x=>x.id===p.user.id);kujo(found.courtLineage);publicIdentity(found);
  const court=await get(h,p,'/court');kujo(court.lineage);assert.equal(court.lineage.houseFixed,true);assert(CourtUI.cleanInfo(court));
  assert.equal(court.lineage.canChooseHouse,false);assert.equal(court.lineage.canCreateImperialHouse,false);assert.match(court.lineage.reason,/九条家/);
  assert.equal((await get(h,p,'/court/membership')).membership.houseId,'kujo');
  assert.deepEqual(lineageRows(h),before);assert.deepEqual(h.sql.prepare('SELECT * FROM secondary_operator_state').all(),roleBefore);
  assert.deepEqual(h.sql.prepare('SELECT * FROM secondary_role_requests').all(),receiptsBefore);
  assert.equal((await get(h,admin,'/me')).user.courtLineage,null,'The primary operator is not assigned this house');
 });

 for(const original of [null,'konoe','kujo','imperial'])await scope('new appointment and dismissal preserve original '+(original||'unassigned')+' ancestry',async h=>{
  const admin=await fixture(h,'新任家柄の運営',{admin:true}),p=await fixture(h,'新任九条家の候補',{startCastle:'inuyama'});
  if(original)family(h,p,original==='imperial'?'takatsukasa':original,original==='imperial'?'保存する鷹司宮':null);
  const before=lineageRows(h),oldIdentity=(await get(h,p,'/me')).user.courtLineage;
  const accepted=await appointment(h,admin,p);kujo(accepted.secondaryOperator.courtLineage);
  assert.equal(accepted.secondaryOperator.isAdmin,false);assert.equal(accepted.secondaryOperator.isSecondaryOperator,true);
  const self=(await get(h,p,'/me')).user;kujo(self.courtLineage);assert.equal(self.courtLineage.class,original==='imperial'?'imperial':'kuge');
  const current=(await get(h,p,'/court')).lineage;
  const request={requestId:crypto.randomUUID(),expectedRevision:current.revision,termId:current.termId||'forged-membership-term',confirmed:true};
  const blocked=(await h.api('/court/house',post(p,{...request,houseId:'ichijo'},409))).data;assert.equal(blocked.error.code,'COURT_HOUSE_ALREADY_CHOSEN');
  const imperial=(await h.api('/court/imperial-house',post(p,{...request,requestId:crypto.randomUUID(),name:'任命中の変更宮'},403))).data;assert.equal(imperial.error.code,'COURT_IMPERIAL_HOUSE_REQUIRED');
  assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM court_lineage_requests').get().n,0);assert.deepEqual(lineageRows(h),before);
  await h.api('/admin/secondary-operator',{token:p.token,expected:403});
  await appointment(h,admin,p,'dismiss');
  assert.deepEqual((await get(h,p,'/me')).user.courtLineage,oldIdentity);
  assert.deepEqual((await get(h,null,'/players/'+p.user.id+'/profile')).player.courtLineage,oldIdentity);
  assert.deepEqual(lineageRows(h),before);
 });

 await scope('a retained palace member cannot use an old family or imperial-house command during the appointment',async h=>{
  const admin=await fixture(h,'在任固定を確認する運営',{admin:true}),p=await fixture(h,'京都所属を保つ候補',{startCastle:'inuyama'});
  family(h,p);const term='retained-kujo-test',requestId='retained-kujo-admission',original=save(h,p);
  h.sql.prepare(`INSERT INTO court_membership_requests(actor_id,request_id,request_hash,commit_token,source_campaign_id,source_home,
   released_castle_count,term_id,created_at,house_id,join_mode,destination_home,retained_castle_count)
   VALUES(?,?,?,?,?,?,0,?,?,'konoe','retained-base',?,1)`).run(p.user.id,requestId,'fixture-hash','fixture-token',original.state.walking.campaignId,original.state.home,term,h.now,original.state.home);
  h.sql.prepare('INSERT INTO court_retained_memberships(user_id,request_id,term_id,base_id,joined_at) VALUES(?,?,?,?,?)').run(p.user.id,requestId,term,original.state.home,h.now);
  for(let left=2000;left>0;left-=128){const points=Math.min(128,left);h.sql.prepare("INSERT INTO court_contributions VALUES(?,?,?,'castle','kyoto_gosho',?,?,0,?)").run(crypto.randomUUID(),p.user.id,term,points,points,h.now);}
  const before=lineageRows(h),initial=(await get(h,p,'/court')).lineage;assert.equal(initial.canCreateImperialHouse,true);
  const stale={requestId:crypto.randomUUID(),expectedRevision:initial.revision,termId:initial.termId,confirmed:true,name:'任命前に入力した宮'};
  await appointment(h,admin,p);const current=(await get(h,p,'/court')).lineage;kujo(current);assert.equal(current.canCreateImperialHouse,false);
  await h.api('/court/imperial-house',post(p,stale,403));assert.deepEqual(lineageRows(h),before);
  await appointment(h,admin,p,'dismiss');const restored=(await get(h,p,'/court')).lineage;
  assert.equal(restored.houseId,'konoe');assert.equal(restored.canCreateImperialHouse,true);assert.deepEqual(lineageRows(h),before);
 });

 await scope('a lost Konoe choice recovers its original receipt after appointment and again after dismissal',async h=>{
  const admin=await fixture(h,'家柄の受付照会を守る運営',{admin:true}),p=await fixture(h,'未確認の家柄を持つ候補',{startCastle:'inuyama'}),term='legacy-unselected-membership',admission='legacy-unselected-admission',original=save(h,p);
  h.sql.prepare(`INSERT INTO court_membership_requests(actor_id,request_id,request_hash,commit_token,source_campaign_id,source_home,
   released_castle_count,term_id,created_at,house_id,join_mode,destination_home,retained_castle_count)
   VALUES(?,?,?,?,?,?,0,?,?,NULL,'retained-base',?,1)`).run(p.user.id,admission,'legacy-hash','legacy-token',original.state.walking.campaignId,original.state.home,term,h.now,original.state.home);
  h.sql.prepare('INSERT INTO court_retained_memberships(user_id,request_id,term_id,base_id,joined_at) VALUES(?,?,?,?,?)').run(p.user.id,admission,term,original.state.home,h.now);
  const initial=(await get(h,p,'/court')).lineage;assert.equal(initial.canChooseHouse,true);
  const body={requestId:crypto.randomUUID(),expectedRevision:initial.revision,termId:initial.termId,houseId:'konoe',confirmed:true},pending={kind:'house',houseId:'konoe',data:body};
  h.afterBatch=statements=>{if(!statements.some(s=>s.sql.startsWith('INSERT INTO court_lineage_requests')))return;h.afterBatch=null;throw Error('lost family selection response');};
  await h.api('/court/house',post(p,body,500));
  const ancestry=lineageRows(h),receipts=h.sql.prepare('SELECT * FROM court_lineage_requests').all();assert.equal(ancestry[0].house_id,'konoe');assert.equal(receipts.length,1);
  await appointment(h,admin,p);
  const recovered=(await h.api('/court/house?receipt=1',post(p,body))).data;assert.equal(recovered.idempotent,true);assert.equal(recovered.receipt.houseId,'konoe');kujo(recovered.lineage);assert.equal(recovered.lineage.houseFixed,true);
  const cleaned=CourtUI.cleanLineageResult(recovered,pending);assert.equal(cleaned.receipt.houseId,'konoe');assert.equal(cleaned.lineage.houseId,'kujo');
  assert.throws(()=>CourtUI.cleanLineageResult({...recovered,idempotent:false},pending),'A new acceptance cannot substitute a different family');
  assert.throws(()=>CourtUI.cleanLineageResult({...recovered,lineage:{...recovered.lineage,houseFixed:false}},pending),'An ordinary current family must still match its receipt');
  await appointment(h,admin,p,'dismiss');
  const restored=(await h.api('/court/house?receipt=1',post(p,body))).data;assert.equal(restored.lineage.houseId,'konoe');assert(!Object.hasOwn(restored.lineage,'houseFixed'));assert(CourtUI.cleanLineageResult(restored,pending));
  assert.deepEqual(lineageRows(h),ancestry);assert.deepEqual(h.sql.prepare('SELECT * FROM court_lineage_requests').all(),receipts);
 });

 await scope('normal and Muromachi subjects and current negotiations show Kujo only for the current holder',async h=>{
  const admin=await fixture(h,'主従表示の運営',{admin:true}),lord=await fixture(h,'元宮家を保つ上皇',{startCastle:'inabayama'}),warrior=await fixture(h,'通常の家臣',{startCastle:'kiyosu'}),pending=await fixture(h,'交渉を受ける武家',{startCastle:'inuyama'}),court=await fixture(h,'室町殿の院司',{staff:true,startCastle:'himeji'});
  family(h,lord,'ichijo','保存する一条宮');const before=lineageRows(h);
  const propose=async target=>(await h.api('/court/negotiations',post(lord,{requestId:crypto.randomUUID(),targetPlayerId:target.user.id,offer:{gold:1},confirmed:true}))).data;
  const first=await propose(warrior);assert.equal(first.negotiation.lord.houseName,'一条家');assert.equal(first.negotiation.lord.imperialHouseName,'保存する一条宮');
  await h.api('/court/negotiations/'+first.negotiation.id+'/accept',post(warrior,{requestId:crypto.randomUUID(),proposalRevision:first.negotiation.revision,deviceId:warrior.deviceId,expectedRevision:row(h,warrior).revision,confirmed:true}));
  const second=await propose(pending),relationships=h.sql.prepare('SELECT * FROM court_vassals ORDER BY vassal_id').all();
  await appointment(h,admin,lord);
  const current=(await get(h,lord,'/muromachi')).muromachi;
  await h.api('/muromachi/action',post(lord,{action:'subjugate',requestId:crypto.randomUUID(),termId:current.termId,confirmed:true,targetPlayerId:court.user.id}));
  for(const person of [warrior,court]){
   const profile=(await get(h,null,'/players/'+person.user.id+'/profile')).player,leader=profile.courtRelations.suzerain;
   assert.equal(leader.id,lord.user.id);assert.equal(leader.houseName,'九条家');assert.equal(leader.imperialHouseName,null);publicIdentity(profile);
  }
  for(const person of [lord,pending]){
   const detail=(await get(h,person,'/court/negotiations/'+second.negotiation.id)).negotiation;
   assert.equal(detail.lord.houseName,'九条家');assert.equal(detail.lord.imperialHouseName,null);publicIdentity(detail);
   const directory=(await get(h,person,'/court/negotiations')).negotiations.find(n=>n.id===second.negotiation.id);
   assert.equal(directory.lord.houseName,'九条家');assert.equal(directory.lord.imperialHouseName,null);
  }
  const accepted=(await get(h,warrior,'/court/negotiations/'+first.negotiation.id)).negotiation;assert.equal(accepted.lord.houseName,'九条家');
  assert.deepEqual(lineageRows(h),before);assert.deepEqual(h.sql.prepare('SELECT * FROM court_vassals ORDER BY vassal_id').all(),relationships);
  await appointment(h,admin,lord,'dismiss');
  const restored=(await get(h,null,'/players/'+warrior.user.id+'/profile')).player.courtRelations.suzerain;
  assert.equal(restored.houseName,'一条家');assert.equal(restored.imperialHouseName,'保存する一条宮');
  assert.equal((await get(h,null,'/players/'+court.user.id+'/profile')).player.courtRelations.suzerain,null);
  const negotiation=(await get(h,pending,'/court/negotiations/'+second.negotiation.id)).negotiation;
  assert.equal(negotiation.lord.houseName,'一条家');assert.equal(negotiation.lord.imperialHouseName,'保存する一条宮');
  assert.deepEqual(lineageRows(h),before);assert.deepEqual(h.sql.prepare('SELECT * FROM court_vassals ORDER BY vassal_id').all(),relationships);
 });

 await scope('names, public flags and the ordinary Kujo family grant neither the fixed identity nor operator authority',async h=>{
  for(const fake of [{name:'九条家の上皇'},{isSecondaryOperator:true},{courtOffice:{title:'上皇',kind:'retired-emperor'}},{is_secondary_operator:'true'},{is_secondary_operator:'1'}])assert.equal(publicCourtLineage(fake),null);
  assert.equal(isCourtImperialFamily({is_secondary_operator:1}),false,'Kujo projection does not confer imperial candidacy');
  const admin=await fixture(h,'家柄偽装の運営',{admin:true}),ordinary=await fixture(h,'九条家の上皇を名乗る人',{startCastle:'inuyama'});
  assert.equal((await get(h,ordinary,'/me')).user.courtLineage,null);family(h,ordinary,'kujo');
  const self=(await get(h,ordinary,'/me')).user;assert.equal(self.courtLineage.houseId,'kujo');assert.equal(self.isSecondaryOperator,false);assert.equal(self.canAdminAll,false);
  assert.equal(self.courtLineage.originalClan,save(h,ordinary).state.clan,'An ordinary Kujo member retains their own original clan');
  assert.equal((await get(h,ordinary,'/muromachi')).muromachi.available,false);
  const state=await get(h,admin,'/admin/secondary-operator');await h.api('/admin/secondary-operator',post(ordinary,{action:'appoint',targetPlayerId:ordinary.user.id,requestId:crypto.randomUUID(),expectedRevision:state.revision},403));
  assert.equal((await get(h,admin,'/admin/secondary-operator')).secondaryOperator,null);
 });
}finally{globalThis.fetch=originalFetch;}
console.log(JSON.stringify({ok:true,scenarios,localHttpRequests:calls,productionRequests:0}));
