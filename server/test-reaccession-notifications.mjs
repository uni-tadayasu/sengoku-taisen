import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createECDH,generateKeyPairSync,randomBytes} from 'node:crypto';
import {harness} from './test-support.mjs';
import {fixture,post,appoint,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';
import {dispatchMessageNotifications} from './notifications.js';
import {socialNotificationSummaryStatement,socialNotificationSummary} from './social-notifications.js';

let scopes=0,calls=0,maxBindings=0;
const network=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Reaccession notification tests must not contact a real service');};
async function scope(name,run){
 const h=harness(),statement=h.db.statement;
 h.db.statement=function(sql,params){maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');return statement.call(this,sql,params);};
 try{await run(h);scopes++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
const me=async(h,p)=>(await h.api('/me',{token:p.token})).data;
const notices=(h,p)=>h.sql.prepare("SELECT * FROM notification_social_events WHERE user_id=? AND kind='court-reaccession-request' ORDER BY seq").all(p.user.id);
async function ordain(h,p){
 const r=(await h.api('/court/retirement',{token:p.token})).data.retirement;
 return h.api('/court/retirement/ordain',post(p,{requestId:crypto.randomUUID(),expectedRevision:r.revision,successionId:r.successionId,confirmed:true}));
}
async function setup(h,{ordained=false}={}){
 const admin=await fixture(h,'再即位通知の太政大臣',{admin:true}),target=await fixture(h,'再即位通知の退位者',{staff:true}),emperor=await fixture(h,'再即位通知の在位者',{staff:true});
 await appoint(h,target);await certifySuccessor(h,admin,(await nominateSuccessor(h,target,emperor)).nomination);
 if(ordained)await ordain(h,target);
 return{admin,target,emperor};
}
async function propose(h,admin,target,extra={}){
 const kind=h.sql.prepare('SELECT kind FROM court_retirement_holders WHERE user_id=?').get(target.user.id).kind,
 body={requestId:crypto.randomUUID(),targetPlayerId:target.user.id,expectedRetirementKind:kind,...extra},data=(await h.api('/admin/court/leader',post(admin,body))).data;
 assert.equal(data.requiresConsent,true);assert.equal(data.reaccessionRequest.status,'pending');return{data,body,request:data.reaccessionRequest};
}
async function answer(h,p,request,action,requestId=crypto.randomUUID()){
 const path=(action==='cancel'?'/admin':'')+'/court/reaccession/'+request.id+'/'+action,
 body={requestId,expectedRevision:request.revision,confirmed:true};
 return{path,body,data:(await h.api(path,post(p,body))).data};
}

try{
 {
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
  const entries=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url))).entries,
   apply=entry=>{for(const sql of readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').filter(s=>s.trim()))db.exec(sql);};
  try{
   for(const entry of entries.filter(e=>e.idx<76))apply(entry);
   for(const id of ['notice_sender','notice_recipient'])db.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,1,1)').run(id,id,id,'織田家',id);
   db.prepare("INSERT INTO notification_social_events(id,user_id,actor_id,kind,destination,source_id,subject_id,source_revision,audience,role_stamp,created_at,expires_at,read_at,push_eligible) VALUES('preserved','notice_recipient','notice_sender','court-negotiation-proposed','courtNegotiations','source','subject',7,'person','stamp',100,200,150,0)").run();
   db.prepare("INSERT INTO notification_social_events(seq,id,user_id,actor_id,kind,destination,audience,created_at,expires_at) VALUES(9000,'deleted-high-water','notice_recipient','notice_sender','friend-request','friends','person',100,200)").run();
   db.prepare("DELETE FROM notification_social_events WHERE id='deleted-high-water'").run();
   const before=db.prepare('SELECT * FROM notification_social_events ORDER BY seq').all(),triggers=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name").all();
   apply(entries.find(e=>e.idx===76));
   assert.deepEqual(db.prepare('SELECT * FROM notification_social_events ORDER BY seq').all(),before);
   assert.deepEqual(db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name").all(),triggers,'dependent vassal-ending trigger is restored unchanged');
   assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='notification_social_events'").get().seq,9000);
   const insert=destination=>db.prepare("INSERT INTO notification_social_events(id,user_id,actor_id,kind,destination,audience,created_at,expires_at) VALUES(?,'notice_recipient','notice_sender','court-reaccession-request',?,'person',100,9007199254740991) RETURNING seq").get(destination,destination);
   assert.equal(insert('courtReaccession').seq,9001);assert.throws(()=>insert('untrustedDestination'),/CHECK constraint/);
   assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
   console.log('PASS notification migration preserves all rows, read state, sequence and dependent triggers');scopes++;
  }finally{db.close();}
 }
 await scope('an unstaffed low-rank retiree receives exactly one private notice without Web Push',async h=>{
  const {admin,target,emperor}=await setup(h),court=(await h.api('/court',{token:target.token})).data;
  assert.equal(court.eligible,false);assert.equal(court.self.canAppointOffices,false);assert.equal(h.sql.prepare('SELECT 1 FROM staff_members WHERE user_id=?').get(target.user.id),undefined);
  const created=await propose(h,admin,target),first=notices(h,target)[0],inbox=await me(h,target);
  assert.equal(notices(h,target).length,1);assert.equal(first.source_id,created.request.id);assert.equal(first.user_id,target.user.id);assert.equal(first.actor_id,admin.user.id);assert.equal(first.push_eligible,1);
  assert.equal(inbox.unreadSocial.court,1);assert.equal(inbox.unreadSocial.total,1);assert.equal(inbox.socialNotifications.length,1);
  const notice=inbox.socialNotifications[0];assert.equal(notice.destination,'courtReaccession');assert.equal(notice.kind,'court-reaccession-request');assert.match(notice.body,/承諾・辞退/);
  assert(!JSON.stringify({title:notice.title,body:notice.body}).includes(target.user.name));assert(!JSON.stringify({title:notice.title,body:notice.body}).includes(admin.user.name));
  assert.equal((await me(h,admin)).unreadSocial.total,0);assert.equal((await me(h,emperor)).unreadSocial.total,0);
  assert.deepEqual((await h.api('/notifications/read',post(emperor,{ids:[notice.id]}))).data.readIds,[]);
  assert.deepEqual((await h.api('/notifications/read',post(target,{ids:[notice.id]}))).data.readIds,[notice.id]);
  assert.equal((await me(h,target)).unreadSocial.total,0);
  const readAt=notices(h,target)[0].read_at,replay=(await h.api('/admin/court/leader',post(admin,created.body))).data;
  assert.equal(replay.idempotent,true);assert.equal(notices(h,target).length,1);assert.equal(notices(h,target)[0].read_at,readAt);
  assert.equal(h.sql.prepare('SELECT status FROM court_reaccession_consents WHERE id=?').get(created.request.id).status,'pending','reading a notice is not consent');
  assert.equal(h.sql.prepare('SELECT user_id FROM court_leader WHERE id=1').get().user_id,emperor.user.id);
 });
 await scope('pending requests remain visible beyond thirty days without inventing a consent deadline',async h=>{
  const {admin,target}=await setup(h,{ordained:true});await propose(h,admin,target);
  const later=h.now+45*86400000,summary=socialNotificationSummary(await socialNotificationSummaryStatement(h.db,target.user.id,later).all());
  assert.equal(summary.unreadSocial.court,1);assert.equal(summary.socialNotifications[0].destination,'courtReaccession');assert(notices(h,target)[0].expires_at>later);
 });
 for(const action of ['decline','cancel','accept'])await scope(action+' hides the old notice and an action replay never restores it',async h=>{
  const {admin,target}=await setup(h,{ordained:true}),created=await propose(h,admin,target),id=notices(h,target)[0].id,actor=action==='cancel'?admin:target,
   result=await answer(h,actor,created.request,action);
  assert.equal((await me(h,target)).unreadSocial.court,0);assert.deepEqual((await h.api('/notifications/read',post(target,{ids:[id]}))).data.readIds,[]);
  assert.equal((await h.api(result.path,post(actor,result.body))).data.idempotent,true);assert.equal((await me(h,target)).unreadSocial.court,0);assert.equal(notices(h,target).length,1);
 });
 await scope('ordination invalidates a prior notice before settlement and a fresh reviewed request gets a new notice',async h=>{
  const {admin,target}=await setup(h),created=await propose(h,admin,target),old=notices(h,target)[0];
  await ordain(h,target);
  const row=h.sql.prepare('SELECT status,invalidated_reason FROM court_reaccession_consents WHERE id=?').get(created.request.id);assert.equal(row.status,'pending');assert.equal(row.invalidated_reason,'target_changed');
  assert.equal((await me(h,target)).unreadSocial.court,0);assert.deepEqual((await h.api('/notifications/read',post(target,{ids:[old.id]}))).data.readIds,[]);
  const fresh=await propose(h,admin,target),inbox=await me(h,target);assert.notEqual(fresh.request.id,created.request.id);assert.equal(inbox.unreadSocial.court,1);assert.equal(inbox.socialNotifications.length,1);assert.notEqual(inbox.socialNotifications[0].id,old.id);
 });
 await scope('a failed proposal transaction cannot leak a notification or a consent receipt',async h=>{
  const {admin,target,emperor}=await setup(h);
  h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO court_reaccession_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE missing_notification_fixture SET value=1'));};
  await h.api('/admin/court/leader',post(admin,{requestId:crypto.randomUUID(),targetPlayerId:target.user.id,expectedRetirementKind:'retired-emperor'},500));
  assert.equal(notices(h,target).length,0);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM court_reaccession_consents').get().n,0);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM court_reaccession_requests').get().n,0);
  assert.equal(h.sql.prepare('SELECT user_id FROM court_leader WHERE id=1').get().user_id,emperor.user.id);
 });
 await scope('both appointment and succession notifications use existing mocked delivery and suppress invalidated requests',async h=>{
  const {admin,target,emperor}=await setup(h),keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=keys.publicKey.export({format:'jwk'}),ecdh=createECDH('prime256v1');ecdh.generateKeys();
  Object.assign(h.env,{WEB_PUSH_PRIVATE_JWK:JSON.stringify(keys.privateKey.export({format:'jwk'})),WEB_PUSH_PUBLIC_KEY:Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url')});
  const prefs={enabled:true,battle:false,letter:false,operation:false,construction:false,event:false,chat:true,worldChat:false,announcement:false,quietStart:0,quietEnd:0,digestMinutes:0},endpoint='https://fcm.googleapis.com/fcm/send/local-reaccession-fixture';
  await h.api('/notifications/preferences',post(target,prefs));await h.api('/notifications/subscribe',post(target,{subscription:{endpoint,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}}));
  const fetch=globalThis.fetch,pushes=[];globalThis.fetch=async(url,options)=>{pushes.push({url,options});return new Response(null,{status:201});};
  try{
   const created=await propose(h,admin,target),immediate=path=>dispatchMessageNotifications(h.env,null,{path,actorId:admin.user.id,since:h.now});
   assert.equal((await immediate('/admin/court/leader')).sent,1);assert.equal(pushes[0].url,endpoint);assert.equal((await immediate('/admin/court/leader')).sent,0);
   assert.equal(h.sql.prepare("SELECT destination FROM notification_outbox WHERE category='chat'").get().destination,'courtReaccession');
   await answer(h,admin,created.request,'cancel');h.now+=60001;
   const nomination=(await nominateSuccessor(h,emperor,target)).nomination,path='/admin/court/succession/'+nomination.id+'/approve';
   const next=(await h.api(path,post(admin,{requestId:crypto.randomUUID(),expectedRevision:nomination.revision,expectedRetirementKind:'retired-emperor'}))).data;
   assert.equal(next.requiresConsent,true);assert.equal((await immediate(path)).sent,1);assert.equal(pushes.length,2);assert.equal((await immediate(path)).sent,0);
   await answer(h,admin,next.reaccessionRequest,'cancel');h.now+=60001;
   const another=(await h.api(path,post(admin,{requestId:crypto.randomUUID(),expectedRevision:nomination.revision,expectedRetirementKind:'retired-emperor'}))).data;
   h.beforeStatement=query=>{if(!query.startsWith('UPDATE notification_subscriptions SET last_sent_at=?'))return;h.beforeStatement=null;h.sql.prepare('UPDATE court_retired_emperors SET retired_at=retired_at+1 WHERE user_id=?').run(target.user.id);};
   assert.equal((await immediate(path)).sent,0);assert.equal(pushes.length,2);assert.equal((await me(h,target)).unreadSocial.court,0);
   assert.equal(h.sql.prepare('SELECT invalidated_reason FROM court_reaccession_consents WHERE id=?').get(another.reaccessionRequest.id).invalidated_reason,'target_changed');
  }finally{globalThis.fetch=fetch;}
 });
}finally{globalThis.fetch=network;}

console.log(`Reaccession notifications: ${scopes} scopes, ${calls} API calls, max ${maxBindings} bindings; local SQLite and mocked push only.`);
