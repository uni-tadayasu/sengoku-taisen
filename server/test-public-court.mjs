import assert from 'node:assert/strict';
import {harness} from './test-support.mjs';
import {fixture,post} from './test-court-support.mjs';
import {resolvePublicCourtOffices,PUBLIC_COURT_TITLES} from './public-court.js';
let count=0;
async function scope(name,run){const h=harness();try{await run(h);count++;console.log('PASS '+name);}finally{h.close();}}
async function account(h,name){h.resetRates();return(await h.session(name)).user;}
async function officials(h){const admin=await account(h,'公職の任命者'),staff=await account(h,'現在の参議'),player=await account(h,'一般の領主');h.sql.prepare("INSERT INTO settings(key,value,updated_at) VALUES('adminUserId',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run(admin.id,h.now);h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id) VALUES(?,?,?,?)').run(staff.id,admin.id,h.now,'current-term');return{admin,staff,player};}
function contributions(h,id,amount){const term=h.sql.prepare("SELECT COALESCE(term_id,'legacy:'||appointed_at) AS id FROM staff_members WHERE user_id=?").get(id)?.id||null;h.sql.prepare('DELETE FROM court_contributions WHERE actor_id=?').run(id);while(amount>0){const points=Math.min(128,amount);h.sql.prepare("INSERT INTO court_contributions(job_id,actor_id,staff_term,kind,target_id,target_level,points,completed_elapsed_ms,created_at) VALUES(?,?,?,'castle','kyoto_gosho',?,?,0,?)").run(crypto.randomUUID(),id,term,points,points,h.now);amount-=points;}}
const publicList=(h,users)=>resolvePublicCourtOffices(h.db,{players:users.map(user=>({id:user.id,name:user.name}))},h.now);
await scope('current court offices are public without site privileges or raw contribution totals',async h=>{const{admin,staff,player}=await officials(h),list=await publicList(h,[admin,staff,player]);assert.deepEqual(list.players.map(p=>p.courtOffice),[{title:'太政大臣',kind:'chancellor'},{title:'参議',kind:'official',jurisdiction:'kyoto'},null]);for(const p of list.players){assert(!Object.hasOwn(p,'isAdmin'));assert(!Object.hasOwn(p,'isStaff'));assert(!Object.hasOwn(p,'merit'));assert(!Object.hasOwn(p,'termId'));}assert.equal(list.players.length,3);});
await scope('all merit titles agree with the official thresholds and appointed emperor takes precedence',async h=>{const{admin,staff}=await officials(h);for(const definition of PUBLIC_COURT_TITLES){contributions(h,staff.id,definition.minMerit);assert.equal((await publicList(h,[staff])).players[0].courtOffice.title,definition.title);}h.sql.prepare('INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) VALUES(1,?,?,?,?,?)').run(staff.id,'current-term','appointment',admin.id,h.now);assert.deepEqual((await publicList(h,[staff])).players[0].courtOffice,{title:'天皇',kind:'emperor'});h.sql.prepare('UPDATE staff_members SET term_id=? WHERE user_id=?').run('replacement-term',staff.id);assert.deepEqual((await publicList(h,[staff])).players[0].courtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto'});});
await scope('dismissal, BAN and a missing account explicitly clear previously supplied badges',async h=>{const{admin,staff}=await officials(h);h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(staff.id);const payload={players:[{id:staff.id,name:staff.name,courtOffice:{title:'天皇',kind:'emperor'}},{id:'u_missing',name:'削除済み',courtOffice:{title:'太政大臣',kind:'chancellor'}}]};await resolvePublicCourtOffices(h.db,payload,h.now);assert.deepEqual(payload.players.map(p=>p.courtOffice),[null,null]);h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(admin.id,'停止',staff.id,h.now,h.now);assert.equal((await publicList(h,[admin])).players[0].courtOffice,null);});
await scope('every public participant reference receives a current label while saves and neutral authors remain untouched',async h=>{const{admin,staff}=await officials(h),privateSave={state:{id:admin.id,name:admin.name}},payload={user:{id:staff.id,name:staff.name},updates:[{playerId:admin.id,evaluation:{rankName:'従五位'}}],battle:{attackerPlayerId:staff.id,attackerName:staff.name,defenderPlayerId:admin.id,defenderName:admin.name},guild:{ownerId:staff.id,ownerName:staff.name},message:{author:{kind:'court',id:null,name:'朝廷'}},save:privateSave};await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.user.courtOffice.title,'参議');assert.equal(payload.updates[0].courtOffice.title,'太政大臣');assert.equal(payload.battle.attackerCourtOffice.title,'参議');assert.equal(payload.battle.defenderCourtOffice.title,'太政大臣');assert.equal(payload.guild.ownerCourtOffice.title,'参議');assert(!Object.hasOwn(payload.message.author,'courtOffice'));assert.deepEqual(payload.save,{state:{id:admin.id,name:admin.name}});});
await scope('succession nameplates and verified construction authors receive current offices without modifying personal snapshots',async h=>{
 const {admin,staff}=await officials(h);
 const author={id:staff.id,name:staff.name},privateAuthor={...author};
 const payload={
  succession:{previousLordPlayerId:staff.id,previousLordName:staff.name,lordPlayerId:admin.id,lordName:admin.name},
  staffBase:{jobs:[{startedBy:author}],personal:{jobs:[{startedBy:privateAuthor}]}},
  save:{state:{jobs:[{startedBy:{...privateAuthor}}]}}
 };
 await resolvePublicCourtOffices(h.db,payload,h.now);
 assert.deepEqual(payload.succession.previousLordCourtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto'});
 assert.deepEqual(payload.succession.lordCourtOffice,{title:'太政大臣',kind:'chancellor'});
 assert.deepEqual(author.courtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto'});
 assert(!Object.hasOwn(privateAuthor,'courtOffice'));
 assert(!Object.hasOwn(payload.save.state.jobs[0].startedBy,'courtOffice'));
});
await scope('pending appointments and stale leader records do not manufacture current offices',async h=>{const{admin,staff}=await officials(h);h.sql.prepare('UPDATE staff_members SET appointed_at=? WHERE user_id=?').run(h.now+60000,staff.id);h.sql.prepare('INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) VALUES(1,?,?,?,?,?)').run(staff.id,'current-term','future-appointment',admin.id,h.now+60000);assert.equal((await publicList(h,[staff])).players[0].courtOffice,null);h.now+=60000;assert.equal((await publicList(h,[staff])).players[0].courtOffice.title,'天皇');});
await scope('voice participants receive an office without disclosing their account ID',async h=>{const{admin,staff}=await officials(h),sessionId='vc_'+'a'.repeat(32);h.sql.prepare("INSERT INTO voice_sessions(id,user_id,room_key,channel,membership_epoch,moderation_epoch,is_admin,staff_term,muted,joined_at,last_seen,lease_until) VALUES(?,?,'staff','admin',0,0,0,'current-term',1,?,?,?)").run(sessionId,staff.id,h.now,h.now,h.now+30000);const payload={participants:[{sessionId,name:staff.name}]};await resolvePublicCourtOffices(h.db,payload,h.now);assert.deepEqual(payload.participants[0].courtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto'});assert(!JSON.stringify(payload).includes(staff.id));h.now+=30001;await resolvePublicCourtOffices(h.db,payload,h.now);assert.equal(payload.participants[0].courtOffice,null);});
await scope('external appointees start at formal Sangi and earn subsequent titles in the new Kyoto term',async h=>{
 const admin=await fixture(h,'官職区分の任命者',{admin:true}),external=await fixture(h,'任命官職の領主',{score:35000}),kyoto=await fixture(h,'正式官職の領主',{staff:true});
 contributions(h,external.user.id,50);
 const revision=(await h.api('/admin/court/offices',{token:admin.token})).data.revision;
 await h.api('/admin/court/offices',post(admin,{requestId:crypto.randomUUID(),action:'appoint',officeId:'chunagon',targetPlayerId:external.user.id,expectedRevision:revision}));
 const before=await publicList(h,[kyoto.user,external.user]);
 assert.deepEqual(before.players.map(player=>player.courtOffice),[{title:'参議',kind:'official',jurisdiction:'kyoto'},{title:'中納言',kind:'official',jurisdiction:'external'}]);
 const personal=(await h.api('/court',{token:external.token})).data;
 assert.equal(personal.self.officeJurisdiction,'external');assert.equal(personal.self.canRespond,false);
 h.resetRates();await h.api('/admin/staff',post(admin,{requestId:crypto.randomUUID(),targetPlayerId:external.user.id,action:'appoint'}));
 assert.deepEqual((await publicList(h,[external.user])).players[0].courtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto'});
 contributions(h,external.user.id,50);assert.deepEqual((await publicList(h,[external.user])).players[0].courtOffice,{title:'中納言',kind:'official',jurisdiction:'kyoto'});
 const promoted=(await h.api('/court',{token:external.token})).data;
 assert.equal(promoted.self.title,'中納言');assert.equal(promoted.self.officeJurisdiction,'kyoto');
 h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(external.user.id);
 assert.equal((await publicList(h,[external.user])).players[0].courtOffice,null,'ending formal service does not revive the old external appointment');
});
await scope('cloistered grants remain secondary to royal and formal identities, including the same formal title',async h=>{
 const admin=await fixture(h,'兼任表示の太政大臣',{admin:true}),formal=await fixture(h,'兼任表示の正式参議',{staff:true}),emperor=await fixture(h,'兼任表示の天皇',{staff:true}),regent=await fixture(h,'兼任表示の摂政');
 const term=h.sql.prepare('SELECT term_id FROM staff_members WHERE user_id=?').get(emperor.user.id).term_id;
 h.sql.prepare('INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) VALUES(1,?,?,?,?,?)').run(emperor.user.id,term,crypto.randomUUID(),admin.user.id,h.now);
 h.sql.prepare('INSERT INTO court_regent(id,user_id,appointment_token,appointed_by,appointed_at) VALUES(1,?,?,?,?)').run(regent.user.id,crypto.randomUUID(),admin.user.id,h.now);
 const people=[admin,formal,emperor,regent],ids=['chunagon','sangi','dainagon','naidaijin'],primary=[{title:'太政大臣',kind:'chancellor'},{title:'参議',kind:'official',jurisdiction:'kyoto'},{title:'天皇',kind:'emperor'},{title:'摂政',kind:'regent'}];
 for(let i=0;i<people.length;i++)h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at,grant_authority) VALUES(?,?,?,?,?,?)').run(ids[i],people[i].user.id,crypto.randomUUID(),admin.user.id,h.now,'cloistered-emperor');
 const beforeRoles={leader:h.sql.prepare('SELECT * FROM court_leader').get(),regent:h.sql.prepare('SELECT * FROM court_regent').get(),staff:h.sql.prepare('SELECT * FROM staff_members ORDER BY user_id').all()};
 const projected=(await publicList(h,people.map(person=>person.user))).players;
 for(let i=0;i<people.length;i++){
  const title={chunagon:'中納言',sangi:'参議',dainagon:'大納言',naidaijin:'内大臣'}[ids[i]],expected={...primary[i],appointedOffice:{title,kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'}};
  assert.deepEqual(projected[i].courtOffice,expected);assert(!JSON.stringify(projected[i]).includes('appointmentToken'));
 }
 const related={battle:{ownerId:emperor.user.id,ownerName:emperor.user.name},staffBase:{jobs:[{startedBy:{id:formal.user.id,name:formal.user.name}}]}};
 await resolvePublicCourtOffices(h.db,related,h.now);assert.deepEqual(related.battle.ownerCourtOffice,projected[2].courtOffice);assert.deepEqual(related.staffBase.jobs[0].startedBy.courtOffice,projected[1].courtOffice);
 assert.deepEqual({leader:h.sql.prepare('SELECT * FROM court_leader').get(),regent:h.sql.prepare('SELECT * FROM court_regent').get(),staff:h.sql.prepare('SELECT * FROM staff_members ORDER BY user_id').all()},beforeRoles);
});
await scope('cloistered grant projection survives merit and formal-service changes without reviving a dismissed appointment',async h=>{
 const admin=await fixture(h,'任命継続の任命者',{admin:true}),formal=await fixture(h,'任命継続の正式参議',{staff:true});
 const grant={title:'参議',kind:'official',jurisdiction:'external',appointedBy:'cloistered-emperor'};
 h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at,grant_authority) VALUES(?,?,?,?,?,?)').run('sangi',formal.user.id,crypto.randomUUID(),admin.user.id,h.now+60000,'cloistered-emperor');
 assert.deepEqual((await publicList(h,[formal.user])).players[0].courtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto'});
 h.now+=60000;assert.deepEqual((await publicList(h,[formal.user])).players[0].courtOffice,{title:'参議',kind:'official',jurisdiction:'kyoto',appointedOffice:grant});
 contributions(h,formal.user.id,50);assert.deepEqual((await publicList(h,[formal.user])).players[0].courtOffice,{title:'中納言',kind:'official',jurisdiction:'kyoto',appointedOffice:grant});
 h.sql.prepare('DELETE FROM staff_members WHERE user_id=?').run(formal.user.id);assert.deepEqual((await publicList(h,[formal.user])).players[0].courtOffice,grant);
 h.sql.prepare('DELETE FROM court_office_appointments WHERE user_id=?').run(formal.user.id);assert.equal((await publicList(h,[formal.user])).players[0].courtOffice,null);
 contributions(h,formal.user.id,200);assert.equal((await publicList(h,[formal.user])).players[0].courtOffice,null,'later merit cannot restore a dismissed grant');
});
await scope('cloistered rank is mysterious on profiles and battle participants without changing earned evaluations',async h=>{
 const sovereign=await account(h,'位階を秘す法皇'),successor=await account(h,'位階が見える領主'),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(sovereign.id,crypto.randomUUID(),successor.id,'rank-presentation-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(sovereign.id,term,successor.id,h.now);
 h.sql.prepare('INSERT INTO court_cloistered_emperors VALUES(?,?,?,1)').run(sovereign.id,term,h.now);
 const earned=Object.freeze({version:1,score:50000,maxScore:100000,rankId:'court-10',rankName:'従四位下',rankIndex:10});
 const payload={players:[{id:sovereign.id,name:sovereign.name,evaluation:earned},{id:successor.id,name:successor.name,evaluation:earned}],battle:{attackerPlayerId:sovereign.id,attackerName:sovereign.name,attackerEvaluation:earned,defenderPlayerId:successor.id,defenderName:successor.name,defenderEvaluation:earned},save:{state:{evaluation:earned}}};
 await resolvePublicCourtOffices(h.db,payload,h.now);
 assert.equal(payload.players[0].courtOffice.kind,'cloistered-emperor');
 assert.deepEqual(payload.players[0].evaluation,{...earned,rankName:'？？？'});
 assert.deepEqual(payload.battle.attackerEvaluation,{...earned,rankName:'？？？'});
 assert.equal(payload.players[1].evaluation,earned);assert.equal(payload.battle.defenderEvaluation,earned);assert.equal(payload.save.state.evaluation,earned);assert.equal(earned.rankName,'従四位下');
});
console.log(`${count} public court office projection scenarios passed.`);
