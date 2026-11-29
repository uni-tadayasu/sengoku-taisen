import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createECDH,generateKeyPairSync,randomBytes} from 'node:crypto';
import {harness} from './test-support.mjs';
import {fixture,post,appoint,nominateSuccessor,certifySuccessor} from './test-court-support.mjs';
import {dispatchMessageNotifications} from './notifications.js';

// Native Node SQLite accepts expression trees that production D1 rejects.
// Capture the actual composed queries from the affected endpoints and push
// delivery, then prepare them with SQLite's production expression-depth limit.
const statements=new Map(),scopes=new Set(),pushes=[];
let activeScope=null,calls=0;
function capture(sql,params){
 if(!activeScope)return;
 const found=statements.get(sql)||{sql,params,scopes:[]};
 if(!found.scopes.includes(activeScope))found.scopes.push(activeScope);
 statements.set(sql,found);
}
async function record(name,run){activeScope=name;try{const result=await run();scopes.add(name);return result;}finally{activeScope=null;}}
const h=harness(),network=globalThis.fetch;
h.beforeStatement=capture;h.beforeBatch=queries=>queries.forEach(query=>capture(query.sql,query.params));
globalThis.fetch=async()=>{throw Error('Social notification limit tests must not contact production');};
try{
 const admin=await fixture(h,'通知深さ検証の太政大臣',{admin:true}),target=await fixture(h,'通知深さ検証の上皇',{staff:true}),emperor=await fixture(h,'通知深さ検証の天皇',{staff:true}),outsider=await h.session('通知深さ検証の第三者');
 await appoint(h,target);await certifySuccessor(h,admin,(await nominateSuccessor(h,target,emperor)).nomination);
 const me=player=>h.api('/me',{token:player.token});
 await record('empty community entry',async()=>{
  assert.equal((await me(target)).data.unreadSocial.court,0);
  await h.api('/chat?channel=world&read=manual',{token:target.token});
  await h.api('/online');
 });

 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),jwk=keys.publicKey.export({format:'jwk'}),ecdh=createECDH('prime256v1');ecdh.generateKeys();
 Object.assign(h.env,{WEB_PUSH_PRIVATE_JWK:JSON.stringify(keys.privateKey.export({format:'jwk'})),WEB_PUSH_PUBLIC_KEY:Buffer.concat([Buffer.from([4]),Buffer.from(jwk.x,'base64url'),Buffer.from(jwk.y,'base64url')]).toString('base64url')});
 const endpoint='https://fcm.googleapis.com/fcm/send/local-social-depth-fixture';
 await h.api('/notifications/preferences',post(target,{enabled:true,battle:false,letter:false,operation:false,construction:false,event:false,chat:true,worldChat:false,announcement:false,quietStart:0,quietEnd:0,digestMinutes:0}));
 await h.api('/notifications/subscribe',post(target,{subscription:{endpoint,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}}));
 const endpoints=new Set([endpoint]);
 globalThis.fetch=async(url,options)=>{assert(endpoints.has(url));pushes.push({url,options});return new Response(null,{status:201});};
 const propose=async()=>(await h.api('/admin/court/leader',post(admin,{requestId:crypto.randomUUID(),targetPlayerId:target.user.id,expectedRetirementKind:'retired-emperor'}))).data;
 const created=await propose();assert.equal(created.requiresConsent,true);
 const pending=await record('pending community entry',async()=>{
  const result=(await me(target)).data;
  assert.equal(result.unreadSocial.court,1);assert.equal(result.socialNotifications[0].destination,'courtReaccession');
  assert.equal((await me(outsider)).data.unreadSocial.court,0);
  return result.socialNotifications[0];
 });
 const dispatch=()=>dispatchMessageNotifications(h.env,null,{path:'/admin/court/leader',actorId:admin.user.id,since:h.now});
 await record('push audience and final delivery proof',async()=>{
  assert.equal((await dispatch()).sent,1);assert.equal(pushes.length,1);
  assert.equal((await dispatch()).sent,0,'Repeating the delivery cannot send the notice twice');
 });
 await record('notification acknowledgement',async()=>{
  assert.deepEqual((await h.api('/notifications/read',post(outsider,{ids:[pending.id]}))).data.readIds,[]);
  assert.deepEqual((await h.api('/notifications/read',post(target,{ids:[pending.id]}))).data.readIds,[pending.id]);
  assert.equal((await me(target)).data.unreadSocial.court,0);
  assert.equal(h.sql.prepare('SELECT status FROM court_reaccession_consents WHERE id=?').get(created.reaccessionRequest.id).status,'pending','Reading is not consent');
  assert.equal(h.sql.prepare('SELECT user_id FROM court_leader WHERE id=1').get().user_id,emperor.user.id);
 });

 await h.api('/admin/court/reaccession/'+created.reaccessionRequest.id+'/cancel',post(admin,{requestId:crypto.randomUUID(),expectedRevision:created.reaccessionRequest.revision,confirmed:true}));
 h.now+=60001;await propose();
 let invalidated=false;
 h.beforeStatement=(sql,params)=>{
  capture(sql,params);
  if(!invalidated&&sql.startsWith('UPDATE notification_subscriptions SET last_sent_at=?')){
   invalidated=true;h.sql.prepare('UPDATE court_retired_emperors SET retired_at=retired_at+1 WHERE user_id=?').run(target.user.id);
  }
 };
 await record('role change before delivery',async()=>{
  assert.equal((await dispatch()).sent,0);assert(invalidated);assert.equal(pushes.length,1);
  assert.equal((await me(target)).data.unreadSocial.court,0,'A changed retirement invalidates the old private notice');
 });
 h.beforeStatement=capture;
 const recipient=await h.session('まとめ通知の受信者'),digestEndpoint=endpoint+'-digest';endpoints.add(digestEndpoint);
 await h.api('/notifications/preferences',post(recipient,{enabled:true,battle:false,letter:false,operation:false,construction:false,event:false,chat:true,worldChat:false,announcement:false,quietStart:0,quietEnd:0,digestMinutes:0}));
 await h.api('/notifications/subscribe',post(recipient,{subscription:{endpoint:digestEndpoint,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}}));
 const senders=[admin,target,emperor,outsider];
 for(let i=0;i<4;i++)senders.push((await h.api('/session',{method:'POST',body:{name:'まとめ通知の送信者'+i,clan:'織田家'},headers:{'CF-Connecting-IP':'192.0.2.'+(100+i)}})).data);
 for(const sender of senders)await h.api('/friends/request',post(sender,{userId:recipient.user.id}));
 await record('eight message digest delivery',async()=>{
  const result=await dispatchMessageNotifications(h.env,null,{path:'/friends/request',actorId:senders[0].user.id,since:h.now});
  assert.equal(result.sent,1);assert.equal(result.failed,0);assert.equal(pushes.length,2);
  assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM notification_delivery_receipts r JOIN notification_subscriptions s ON s.id=r.subscription_id WHERE s.user_id=?').get(recipient.user.id).n,8);
 });
 calls=h.calls;
}finally{h.close();globalThis.fetch=network;}

assert([...statements.keys()].some(sql=>sql.startsWith('SELECT n.*,SUM(')),'Capture the /me summary');
assert([...statements.keys()].some(sql=>sql.startsWith('UPDATE notification_social_events AS n')),'Capture the read acknowledgement');
assert([...statements.keys()].some(sql=>sql.startsWith('UPDATE notification_subscriptions SET last_sent_at=?')&&sql.includes('court_reaccession_consents')),'Capture the final push authority check');
assert([...statements.keys()].some(sql=>sql.includes('notification_preferences p')&&sql.includes('court_reaccession_consents')),'Capture the push recipient selection');
const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const prepared=spawnSync('python3',['-c',`
import json, sqlite3, sys
payload=json.load(sys.stdin)
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in payload['migrations']:
    db.executescript(migration)
limits=[(sqlite3.SQLITE_LIMIT_EXPR_DEPTH,100),(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT,5),
        (sqlite3.SQLITE_LIMIT_VARIABLE_NUMBER,100),(sqlite3.SQLITE_LIMIT_SQL_LENGTH,100000),
        (sqlite3.SQLITE_LIMIT_FUNCTION_ARG,32),(sqlite3.SQLITE_LIMIT_COLUMN,100)]
for limit,value in limits:
    db.setlimit(limit,value)
    assert db.getlimit(limit)==value
try:
    db.execute('SELECT 1 WHERE '+' AND '.join(['1']*101))
except sqlite3.OperationalError as error:
    assert 'Expression tree is too large' in str(error)
else:
    raise AssertionError('The production expression-depth limit was not enforced')
for index,statement in enumerate(payload['statements']):
    try:
        db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
    except sqlite3.Error as error:
        raise AssertionError('Statement '+str(index)+' ('+', '.join(statement['scopes'])+') exceeds D1 limits: '+str(error)+'; '+statement['sql'][:120]) from error
print(json.dumps({'preparedStatements':len(payload['statements']),'expressionDepthLimit':100,'compoundSelectLimit':5}))
`],{input:JSON.stringify({migrations,statements:[...statements.values()]}),encoding:'utf8',maxBuffer:1024*1024});
assert.equal(prepared.status,0,prepared.error?.message||prepared.stderr);
console.log('PASS actual community, acknowledgement and push SQL prepares within D1 limits '+prepared.stdout.trim());
console.log(JSON.stringify({scopes:scopes.size,localHttpRequests:calls,mockedPushes:pushes.length,productionRequests:0}));
