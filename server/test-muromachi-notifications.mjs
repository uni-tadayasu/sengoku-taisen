import assert from 'node:assert/strict';
import {createECDH,generateKeyPairSync,randomBytes} from 'node:crypto';
import worker from './index.js';
import {harness} from './test-support.mjs';
import {fixture,post,appoint,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';
import {dispatchMessageNotifications,dispatchNotifications} from './notifications.js';

const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=keys.publicKey.export({format:'jwk'}),preferences={enabled:true,battle:false,letter:false,operation:false,construction:false,event:false,chat:true,worldChat:false,announcement:false,quietStart:0,quietEnd:0,digestMinutes:0};
let scopes=0,calls=0;
async function scope(name,run){
 const h=harness(),fetch=globalThis.fetch;h.pushes=[];
 Object.assign(h.env,{WEB_PUSH_PRIVATE_JWK:JSON.stringify(keys.privateKey.export({format:'jwk'})),WEB_PUSH_PUBLIC_KEY:Buffer.concat([Buffer.from([4]),Buffer.from(publicKey.x,'base64url'),Buffer.from(publicKey.y,'base64url')]).toString('base64url')});
 globalThis.fetch=async(url,options)=>{assert(url.startsWith('https://fcm.googleapis.com/fcm/send/muromachi-fixture-'));h.pushes.push({url,options});return new Response(null,{status:201});};
 try{await run(h);scopes++;console.log('PASS '+name);}finally{globalThis.fetch=fetch;calls+=h.calls;h.close();}
}
const get=async(h,p,path)=>(await h.api(path,{token:p.token})).data;
async function enable(h,p){
 const ecdh=createECDH('prime256v1');ecdh.generateKeys();p.endpoint='https://fcm.googleapis.com/fcm/send/muromachi-fixture-'+crypto.randomUUID();
 await h.api('/notifications/preferences',post(p,preferences));
 await h.api('/notifications/subscribe',post(p,{subscription:{endpoint:p.endpoint,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}}));return p;
}
async function role(h,admin,p,action='appoint'){
 const state=await get(h,admin,'/admin/secondary-operator');
 return(await h.api('/admin/secondary-operator',post(admin,{action,targetPlayerId:p.user.id,expectedRevision:state.revision,requestId:crypto.randomUUID()}))).data;
}
const chat=(h,p)=>Number(h.sql.prepare("INSERT INTO messages(room_key,channel,user_id,body,created_at) VALUES('admin','admin',?,'PRIVATE_ADMIN_BODY',?) RETURNING id").get(p.user.id,h.now).id);
const immediate=(h,p,path='/chat')=>dispatchMessageNotifications(h.env,null,{path,actorId:p.user.id,since:h.now});
async function tick(h){h.now+=60001;return(await h.api('/notifications/tick',{method:'POST',body:{}})).data;}
async function workerPost(h,p,path,body){
 const pending=[],response=await worker.fetch(new Request('https://local.invalid/api/v1'+path,{method:'POST',headers:{Origin:'https://www.kasai-solutions-inc.com',Authorization:'Bearer '+p.token,'Content-Type':'application/json'},body:JSON.stringify(body)}),h.env,{waitUntil:promise=>pending.push(promise)});
 h.calls++;assert.equal(response.status,200,JSON.stringify(await response.json()));await Promise.all(pending);
}

await scope('secondary admin chat has current-term unread and push access, with no pre-appointment replay',async h=>{
 const admin=await fixture(h,'通知を管理する運営',{admin:true}),lord=await enable(h,await fixture(h,'通知を受ける上皇')),outsider=await enable(h,await fixture(h,'通知の第三者'));
 h.now++;chat(h,admin);h.now++;await role(h,admin,lord);const firstTerm=h.sql.prepare('SELECT term_id FROM secondary_operator_state WHERE id=1').get().term_id;
 assert.equal((await get(h,lord,'/me')).unreadChat.admin,0);h.now++;chat(h,admin);
 assert.equal((await get(h,lord,'/me')).unreadChat.admin,1);assert.equal((await get(h,outsider,'/me')).unreadChat.admin,0);
 assert.equal((await immediate(h,admin)).sent,1);assert.equal(h.pushes[0].url,lord.endpoint);
 assert.equal(h.sql.prepare("SELECT source_scope FROM notification_outbox WHERE user_id=? AND id LIKE 'chat:%'").get(lord.user.id).source_scope,'secondary:'+firstTerm);
 h.now++;chat(h,admin);let replaced=false;
 h.beforeStatement=async sql=>{
  if(!sql.startsWith('UPDATE notification_subscriptions SET last_sent_at=?'))return;
  h.beforeStatement=null;await role(h,admin,lord,'dismiss');await role(h,admin,lord);replaced=true;
 };
 assert.equal((await immediate(h,admin)).sent,0);assert(replaced);assert.equal(h.pushes.length,1);
 assert.notEqual(h.sql.prepare('SELECT term_id FROM secondary_operator_state WHERE id=1').get().term_id,firstTerm);
 h.now++;chat(h,admin);assert.equal((await immediate(h,admin)).sent,1);assert.equal(h.pushes.length,2);
 await role(h,admin,lord,'dismiss');h.now++;chat(h,admin);
 assert.equal((await get(h,lord,'/me')).unreadChat.admin,0);assert.equal((await immediate(h,admin)).sent,0);
});

await scope('secondary court-audience notices start at appointment and recheck the exact term after encryption',async h=>{
 const admin=await fixture(h,'謁見通知の運営',{admin:true}),requester=await fixture(h,'謁見通知の参内者',{score:35000}),lord=await enable(h,await fixture(h,'謁見通知の上皇'));
 h.now++;const thread=(await h.api('/court/audiences',post(requester,{requestId:crypto.randomUUID(),title:'PRIVATE_TITLE',text:'PRIVATE_AUDIENCE_BODY'}))).data.thread;
 h.now+=10;await role(h,admin,lord);const appointedAt=h.now;
 assert.equal((await tick(h)).sent,0,'Messages before appointment do not become a notification');
 assert.equal(h.sql.prepare('SELECT since FROM notification_court_access WHERE user_id=?').get(lord.user.id).since,appointedAt);
 h.now++;await workerPost(h,admin,'/court/audiences/'+thread.id+'/replies',{requestId:crypto.randomUUID(),text:'PRIVATE_REPLY_BODY'});
 assert.equal(h.pushes.length,1);assert.equal(h.pushes[0].url,lord.endpoint);
 assert.equal(h.sql.prepare("SELECT destination FROM notification_outbox WHERE user_id=? AND id LIKE 'court-audience:%'").get(lord.user.id).destination,'courtAudiences');
 h.now++;await h.api('/court/audiences/'+thread.id+'/replies',post(admin,{requestId:crypto.randomUUID(),text:'PRIVATE_SCHEDULED_REPLY'}));
 assert.equal((await tick(h)).sent,1,'The periodic audience scan includes the secondary operator');
 h.now++;await h.api('/court/audiences/'+thread.id+'/replies',post(admin,{requestId:crypto.randomUUID(),text:'PRIVATE_OLD_TERM_REPLY'}));
 let replaced=false;h.beforeStatement=async sql=>{
  if(!sql.startsWith('UPDATE notification_subscriptions SET last_sent_at=?'))return;
  h.beforeStatement=null;await role(h,admin,lord,'dismiss');await role(h,admin,lord);replaced=true;
 };
 assert.equal((await tick(h)).sent,0);assert(replaced);assert.equal(h.pushes.length,2);
});

await scope('same-timestamp secondary reappointment invalidates a prior reaccession invitation and its private notice',async h=>{
 const admin=await fixture(h,'再即位任期の運営',{admin:true}),retired=await fixture(h,'再即位任期の法皇',{staff:true}),emperor=await fixture(h,'再即位任期の天皇',{staff:true});
 await appoint(h,retired);await certifySuccessor(h,admin,(await nominateSuccessor(h,retired,emperor)).nomination);
 const retirement=(await get(h,retired,'/court/retirement')).retirement;
 await h.api('/court/retirement/ordain',post(retired,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));
 const lord=await fixture(h,'再即位を依頼する上皇');await role(h,admin,lord);
 const first=h.sql.prepare('SELECT term_id,appointed_at FROM secondary_operator_state WHERE id=1').get();
 const invitation=(await h.api('/admin/court/leader',post(lord,{requestId:crypto.randomUUID(),targetPlayerId:retired.user.id,expectedRetirementKind:'cloistered-emperor'}))).data;
 assert(invitation.requiresConsent);assert.equal((await get(h,retired,'/me')).unreadSocial.court,1);
 assert.equal(h.sql.prepare('SELECT requester_secondary_term FROM court_reaccession_consents WHERE id=?').get(invitation.reaccessionRequest.id).requester_secondary_term,first.term_id);
 await role(h,admin,lord,'dismiss');await role(h,admin,lord);
 const next=h.sql.prepare('SELECT term_id,appointed_at FROM secondary_operator_state WHERE id=1').get();assert.equal(next.appointed_at,first.appointed_at);assert.notEqual(next.term_id,first.term_id);
 assert.equal((await get(h,retired,'/me')).unreadSocial.court,0);
 await h.api('/court/reaccession/'+invitation.reaccessionRequest.id+'/accept',post(retired,{requestId:crypto.randomUUID(),expectedRevision:invitation.reaccessionRequest.revision,confirmed:true},409));
 assert.equal(h.sql.prepare('SELECT user_id FROM court_leader WHERE id=1').get().user_id,emperor.user.id);
});

await scope('a shared eight-message social proof rejects a digest if any source is revoked before delivery',async h=>{
 const recipient=await enable(h,await h.session('まとめ通知の任期検証者')),senders=[];
 for(let i=0;i<8;i++){
  const sender=(await h.api('/session',{method:'POST',body:{name:'まとめ通知の差出人'+i,clan:'織田家'},headers:{'CF-Connecting-IP':'192.0.2.'+(100+i)}})).data;
  senders.push(sender);await h.api('/friends/request',post(sender,{userId:recipient.user.id}));
 }
 let revoked=false;h.beforeStatement=sql=>{
  if(!sql.startsWith('UPDATE notification_subscriptions SET last_sent_at=?'))return;
  h.beforeStatement=null;h.sql.prepare('DELETE FROM friendships WHERE requested_by=?').run(senders[7].user.id);revoked=true;
 };
 assert.equal((await immediate(h,senders[0],'/friends/request')).sent,0);assert(revoked);assert.equal(h.pushes.length,0);
 assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM notification_delivery_receipts').get().n,0);
 h.now+=60001;const retried=await dispatchNotifications(h.env);assert.equal(retried.sent,1);assert.equal(retried.failed,0);
 assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM notification_delivery_receipts').get().n,7);
});

console.log(JSON.stringify({ok:true,scopes,localHttpRequests:calls,productionRequests:0}));
