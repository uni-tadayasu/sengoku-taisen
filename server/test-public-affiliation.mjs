import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post,save} from './test-court-support.mjs';
import {resolvePublicCourtOffices} from './public-court.js';

let scenarios=0,calls=0;
async function scope(name,run){const h=harness();try{await run(h);scenarios++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
const family=(h,p,house='kujo',imperial=null)=>h.sql.prepare(`INSERT INTO court_lineages
 (user_id,house_id,original_clan,imperial_house_name,imperial_house_key,revision,created_at,updated_at)
 VALUES(?,?, '織田家',?,?,1,?,?)`).run(p.user.id,house,imperial,imperial,h.now,h.now);
async function appoint(h,admin,p,action='appoint'){
 const current=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 return(await h.api('/admin/secondary-operator',post(admin,{action,targetPlayerId:p.user.id,requestId:crypto.randomUUID(),expectedRevision:current.revision}))).data;
}
const publicOnly=person=>{for(const key of ['isAdmin','isStaff','isDeputy','isSecondaryOperator','is_secondary_operator','secondary_term','termId','canOperate','canAdminAll'])assert(!Object.hasOwn(person,key),'Private role leaked: '+key);};
const snapshot=h=>({families:h.sql.prepare('SELECT * FROM court_lineages ORDER BY user_id').all(),clans:h.sql.prepare('SELECT id,clan FROM users ORDER BY id').all(),saves:h.sql.prepare('SELECT user_id,save_json,revision FROM player_saves ORDER BY user_id').all()});
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Public affiliation tests must not contact real services');};
try{
 await scope('online, recent-login, profile and field rows agree on current Muromachi family while retaining the gameplay clan',async h=>{
  const admin=await fixture(h,'所属表示の運営',{admin:true}),p=await fixture(h,'所属表示の上皇',{startCastle:'inuyama'});
  family(h,p,'nijo','元の二条宮');await appoint(h,admin,p);
  await h.api('/presence',post(p,{deviceId:p.deviceId,online:true}));
  const me=(await h.api('/me',{token:p.token})).data.user;
  assert.equal(me.courtOffice.title,'上皇');assert.equal(me.courtLineage.houseName,'九条家');assert.equal(me.courtLineage.originalClan,'天皇家');
  const before=save(h,p).state.clan;
  const online=(await h.api('/online')).data.players.find(x=>x.id===p.user.id);
  const recent=(await h.api('/staff/recent-logins',{token:admin.token})).data.players.find(x=>x.id===p.user.id);
  const profile=(await h.api('/players/'+p.user.id+'/profile')).data.player;
  const field=(await h.api('/field',{token:admin.token})).data.players.find(x=>x.playerId===p.user.id);
  assert(field,'The appointed holder is present in the public field');
  for(const person of [online,recent,profile]){assert.deepEqual(person.courtLineage,me.courtLineage);assert.deepEqual(person.courtOffice,me.courtOffice);}
  assert.deepEqual(field.courtLineage,me.courtLineage);assert.deepEqual(field.courtOffice,me.courtOffice);
  for(const person of [online,profile,field])publicOnly(person);
  assert.equal(save(h,p).state.clan,before);assert.equal(profile.clan,before,'Public presentation does not overwrite the original gameplay faction');
 });

 await scope('all public participant references receive family metadata in one batch without modifying private snapshots or clans',async h=>{
  const admin=await fixture(h,'人物投影の運営',{admin:true}),p=await fixture(h,'人物投影の公家',{staff:true});family(h,p);
  const direct={id:p.user.id,name:p.user.name,clan:'織田家'},author={id:p.user.id,name:p.user.name};
  const fields=[['playerId','playerName','player'],['ownerId','ownerName','owner'],['authorId','authorName','author'],['targetPlayerId','targetName','target'],['attackerPlayerId','attackerName','attacker'],['defenderPlayerId','defenderName','defender'],['actorPlayerId','actorName','actor'],['lordPlayerId','lordName','lord'],['previousLordPlayerId','previousLordName','previousLord']];
  const payload={people:[direct],references:fields.map(([id,name])=>({[id]:p.user.id,[name]:p.user.name})),updates:[{playerId:p.user.id,evaluation:null}],save:{state:{...direct}},state:{...direct},entitlements:{...direct},appearance:{...direct},staffBase:{jobs:[{startedBy:author}],personal:{...direct}}};
  const privateBefore=structuredClone({save:payload.save,state:payload.state,entitlements:payload.entitlements,appearance:payload.appearance,personal:payload.staffBase.personal}),before=snapshot(h);
  let batches=0,queries=0;h.beforeBatch=statements=>{batches++;queries+=statements.length;for(const statement of statements)assert(statement.params.length<=100);};
  await resolvePublicCourtOffices(h.db,payload,h.now);h.beforeBatch=null;
  assert.equal(batches,1);assert.equal(queries,1,'Repeated references share one public metadata query');
  assert.equal(direct.courtLineage.class,'kuge');assert.equal(direct.courtLineage.houseName,'九条家');assert.equal(direct.clan,'織田家');
  for(let i=0;i<fields.length;i++)assert.deepEqual(payload.references[i][fields[i][2]+'CourtLineage'],direct.courtLineage);
  assert.deepEqual(payload.updates[0].courtLineage,direct.courtLineage);assert.deepEqual(author.courtLineage,direct.courtLineage);
  assert.deepEqual({save:payload.save,state:payload.state,entitlements:payload.entitlements,appearance:payload.appearance,personal:payload.staffBase.personal},privateBefore);
  assert.deepEqual(snapshot(h),before);publicOnly(direct);publicOnly(author);
 });

 await scope('family projections restore the original imperial house immediately after a Muromachi dismissal',async h=>{
  const admin=await fixture(h,'家柄復帰の運営',{admin:true}),p=await fixture(h,'家柄復帰の上皇',{startCastle:'inuyama'});
  family(h,p,'ichijo','保存する一条宮');const original=h.sql.prepare('SELECT * FROM court_lineages WHERE user_id=?').get(p.user.id);
  await appoint(h,admin,p);
  const payload={player:{id:p.user.id,name:p.user.name,clan:'織田家'}};
  await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.player.courtOffice.title,'上皇');assert.equal(payload.player.courtLineage.houseName,'九条家');
  await appoint(h,admin,p,'dismiss');
  await resolvePublicCourtOffices(h.db,payload,h.now);
  assert.equal(payload.player.courtOffice,null);assert.equal(payload.player.courtLineage.class,'imperial');assert.equal(payload.player.courtLineage.houseName,'一条家');assert.equal(payload.player.courtLineage.imperialHouseName,'保存する一条宮');assert.equal(payload.player.courtLineage.originalClan,'織田家');
  assert.deepEqual(h.sql.prepare('SELECT * FROM court_lineages WHERE user_id=?').get(p.user.id),original);
 });

 await scope('ordinary, missing and banned players explicitly clear stale family metadata',async h=>{
  const admin=await fixture(h,'所属消去の運営',{admin:true}),p=await fixture(h,'所属消去の武家');
  const stale={class:'kuge',houseId:'kujo',houseName:'九条家',originalClan:'織田家',imperialHouseName:null,needsHouseSelection:false};
  const payload={people:[{id:p.user.id,name:p.user.name,clan:'織田家',courtLineage:{...stale}},{id:'u_missing',name:'存在しない領主',courtLineage:{...stale}}]};
  await resolvePublicCourtOffices(h.db,payload,h.now);assert.deepEqual(payload.people.map(x=>x.courtLineage),[null,null]);assert.equal(payload.people[0].clan,'織田家');
  family(h,p);await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.people[0].courtLineage.houseName,'九条家');
  h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?)').run(p.user.id,admin.user.id,h.now,h.now);
  await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.people[0].courtLineage,null);
 });

 await scope('voice family labels use visible session IDs and clear when the session expires',async h=>{
  await fixture(h,'通話家柄の運営',{admin:true});const p=await fixture(h,'通話家柄の公家',{staff:true});family(h,p);
  const sessionId='vc_'+'b'.repeat(32);
  h.sql.prepare("INSERT INTO voice_sessions(id,user_id,room_key,channel,membership_epoch,moderation_epoch,is_admin,staff_term,muted,joined_at,last_seen,lease_until) VALUES(?,?,'staff','admin',0,0,0,'current-term',1,?,?,?)").run(sessionId,p.user.id,h.now,h.now,h.now+30000);
  const payload={participants:[{sessionId,name:p.user.name}]};
  await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.participants[0].courtLineage.houseName,'九条家');assert(!JSON.stringify(payload).includes(p.user.id));
  h.now+=30001;await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.participants[0].courtLineage,null);assert.equal(payload.participants[0].courtOffice,null);
 });
}finally{globalThis.fetch=originalFetch;}
console.log(JSON.stringify({ok:true,scenarios,localHttpRequests:calls,productionRequests:0}));
