import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,updateSave} from './test-court-support.mjs';

// Exercise the existing negotiation transaction with a real retirement receipt,
// including older sovereigns who never selected one of the five court houses.
const ROOT='/court/negotiations',KEYS=['gold','rice','wood','stone'];
const captured=new Map();let checks=0,calls=0,maxBindings=0;
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Insei negotiation tests cannot contact real services');};
const transaction=statements=>statements[0]?.sql.startsWith('INSERT INTO court_negotiation_requests');
const core=h=>JSON.stringify(['player_saves','court_negotiations','court_negotiation_requests','court_vassals','notification_social_events'].map(table=>[table,h.sql.prepare('SELECT * FROM '+table).all()]));
const assets=(h,p)=>({...save(h,p).state.resources});
const request=(target,offer={gold:101,rice:37,wood:19,stone:7})=>({requestId:crypto.randomUUID(),targetPlayerId:target.user.id,offer,confirmed:true});
const action=(revision,extra={})=>({requestId:crypto.randomUUID(),proposalRevision:revision,confirmed:true,...extra});
const accept=(h,p,revision=1)=>action(revision,{deviceId:p.deviceId,expectedRevision:row(h,p).revision});
const send=(h,p,id,verb,body,expected=200,query='')=>h.api(ROOT+(id?'/'+id+'/'+verb:'')+query,post(p,body,expected));
const propose=async(h,lord,target,offer)=>(await send(h,lord,null,'propose',request(target,offer))).data;
const list=async(h,p)=>(await h.api(ROOT,{token:p.token})).data;
const detail=async(h,p,id)=>(await h.api(ROOT+'/'+id,{token:p.token})).data.negotiation;
function noble(h,p){h.sql.prepare("INSERT INTO court_lineages(user_id,house_id,original_clan,revision,created_at,updated_at) VALUES(?,'kujo',?,1,?,?)").run(p.user.id,save(h,p).state.clan,h.now,h.now);}
async function setup(h,cloistered=false){
 const holder=await fixture(h,'交渉を行う院',{startCastle:'kawagoe'}),target=await fixture(h,'他拠点の独立領主',{startCastle:'kiyosu'}),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),target.user.id,'negotiation-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,target.user.id,h.now);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));
 if(cloistered){const retirement=(await h.api('/court/retirement',{token:holder.token})).data.retirement;await h.api('/court/retirement/ordain',post(holder,{requestId:crypto.randomUUID(),expectedRevision:retirement.revision,successionId:retirement.successionId,confirmed:true}));}
 assert.equal(save(h,holder).state.home,'sento_gosho');assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM court_lineages WHERE user_id=?').get(holder.user.id).n,0);
 return{holder,target,term};
}
async function scope(name,run,options={}){
 const h=harness(options),batch=h.db.batch.bind(h.db);
 const capture=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 binding limit');if(h.capture)captured.set(sql,{sql,params});};
 h.beforeStatement=capture;h.db.batch=statements=>{statements.forEach(statement=>capture(statement.sql,statement.params));return batch(statements);};
 try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}
}
try{
 await scope('health requires the retirement-aware transaction trigger before advertising capability',async h=>{
  const old=h.sql.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='court_vassal_insert_guard'").get().sql;
  await h.api('/health',{expected:503});
  h.sql.exec(readFileSync(new URL('./drizzle/0078_insei_negotiations.sql',import.meta.url),'utf8'));
  await h.api('/health',{expected:503});
  // The current Worker also requires later migrations. Keep this historical
  // trigger boundary, then finish the journal before testing overall readiness.
  h.sql.exec('BEGIN IMMEDIATE');
  for(const entry of JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.filter(entry=>entry.idx>78))for(const statement of readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(sql=>sql.trim()).filter(Boolean))h.sql.exec(statement);
  h.sql.exec('COMMIT');
  const ready=(await h.api('/health')).data;assert.equal(ready.features.inseiNegotiations,true);assert.equal(ready.features.fullArmyFieldAttacks,true);
  h.sql.exec('DROP TRIGGER court_vassal_insert_guard');h.sql.exec(old);await h.api('/health',{expected:503});
 },{throughMigration:77});
 for(const cloistered of [false,true])await scope((cloistered?'法皇':'上皇')+' without lineage can propose and accept a counteroffer once, preserving both independent bases',async h=>{
  const{holder,target}=await setup(h,cloistered);h.capture=true;
  assert.equal((await list(h,holder)).canPropose,true);assert.equal((await list(h,target)).canPropose,false);
  const recipient=(await h.api(ROOT+'/recipient?playerId='+target.user.id,{token:holder.token})).data;assert.equal(recipient.eligible,true);
  const beforeProposal=[row(h,holder),row(h,target)],p=await propose(h,holder,target),id=p.negotiation.id;
  assert.equal(p.negotiation.lord.houseName,null);assert.equal(p.negotiation.lord.imperialHouseName,null);
  assert.equal((await detail(h,target,id)).canAccept,true);assert.equal((await detail(h,holder,id)).canAccept,false);
  const notice=(await h.api('/me',{token:target.token})).data.socialNotifications.find(n=>n.kind==='court-negotiation-proposed');assert.equal(notice.destination,'courtNegotiations');
  const offer={gold:251,rice:43,wood:23,stone:11};await send(h,target,id,'counter',action(1,{offer}));
  assert.deepEqual([row(h,holder),row(h,target)],beforeProposal,'Offers and counters cannot transfer any assets');
  const before=[save(h,holder),save(h,target)],body=accept(h,holder,2),result=(await send(h,holder,id,'accept',body)).data;
  assert.equal(result.negotiation.status,'accepted');assert.equal(result.idempotent,false);assert.equal(result.receipt.lordId,holder.user.id);assert.deepEqual(result.receipt.offer,offer);
  assert.equal(count(h,'court_vassals'),1);assert.equal(count(h,'court_negotiation_requests'),3);
  for(let index=0;index<2;index++){
   const after=save(h,[holder,target][index]);
   for(const key of KEYS)assert.equal(after.state.resources[key],before[index].state.resources[key]+(index?offer[key]:-offer[key]));
   assert.equal(after.state.home,before[index].state.home);assert.equal(after.state.clan,before[index].state.clan);assert.equal(after.state.troops,before[index].state.troops);assert.equal(after.state.walking.campaignId,before[index].state.walking.campaignId);assert.deepEqual(after.state.castles,before[index].state.castles);
  }
  const publicTarget=(await h.api('/players/'+target.user.id+'/profile')).data.player,publicHolder=(await h.api('/players/'+holder.user.id+'/profile')).data.player;
  assert.deepEqual(Object.fromEntries(['id','name','houseName','imperialHouseName'].map(key=>[key,publicTarget.courtRelations.suzerain[key]])),{id:holder.user.id,name:holder.user.name,houseName:null,imperialHouseName:null});
  assert.equal(publicTarget.courtRelations.suzerain.courtOffice.title,cloistered?'法皇':'上皇');
  assert.equal(publicHolder.courtRelations.vassalCount,1);assert.equal(publicHolder.courtRelations.vassals[0].id,target.user.id);
  assert.equal(result.user.isSento,true);assert.equal(result.user.canOperate,false);assert.equal(result.user.isStaff,false);
  for(const key of ['offer','requestId','gold','rice','wood','stone','deviceId','token_hash','isAdmin','isDeputy'])assert(!JSON.stringify(publicTarget.courtRelations).includes('"'+key+'"'),key);
  const committed=core(h);assert.equal((await send(h,holder,id,'accept',body)).data.idempotent,true);assert.equal(core(h),committed);
  const recipientMe=(await h.api('/me',{token:target.token})).data;assert(recipientMe.socialNotifications.some(n=>n.kind==='court-negotiation-accepted'));assert.equal(recipientMe.user.courtRelations.suzerain.id,holder.user.id);
 });
 for(const cloistered of [false,true])await scope((cloistered?'法皇':'上皇')+' proposals support recipient rejection and proposer cancellation without payment',async h=>{
  const{holder,target}=await setup(h,cloistered),before=[assets(h,holder),assets(h,target)];
  let p=await propose(h,holder,target);assert.equal((await send(h,target,p.negotiation.id,'reject',action(1))).data.negotiation.status,'rejected');
  p=await propose(h,holder,target);assert.equal((await send(h,holder,p.negotiation.id,'cancel',action(1))).data.negotiation.status,'cancelled');
  assert.deepEqual([assets(h,holder),assets(h,target)],before);assert.equal(count(h,'court_vassals'),0);assert.equal((await list(h,holder)).negotiations.length,0);
 });
 await scope('past retirement, a sovereign-looking name and forged saved flags cannot grant issuer authority',async h=>{
  const{holder,target}=await setup(h),p=await propose(h,holder,target),before=[assets(h,holder),assets(h,target)];
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
  assert.equal((await list(h,holder)).canPropose,false);assert.equal((await detail(h,target,p.negotiation.id)).canAccept,false);
  await send(h,target,p.negotiation.id,'accept',accept(h,target),409);await send(h,holder,null,'propose',request(target),409);
  const fake=await fixture(h,'法皇と名乗る一般領主',{startCastle:'odawara'});updateSave(h,fake,state=>{state.isSento=true;state.retirement={kind:'cloistered-emperor'};state.courtLineage={class:'imperial'};});
  assert.equal((await list(h,fake)).canPropose,false);await send(h,fake,null,'propose',request(target),409);assert.deepEqual([assets(h,holder),assets(h,target)],before);assert.equal(count(h,'court_vassals'),0);
  assert.equal((await send(h,holder,p.negotiation.id,'cancel',action(1))).data.negotiation.status,'cancelled','The former holder can still dismiss an obsolete offer');
 });
 await scope('commit-time loss of retirement authority cannot create a receipt, debit, credit or subject',async h=>{
  const{holder,target}=await setup(h,true),p=await propose(h,holder,target),before=[assets(h,holder),assets(h,target)],receipts=count(h,'court_negotiation_requests');
  h.beforeBatch=statements=>{if(!transaction(statements))return;h.beforeBatch=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);};
  await send(h,target,p.negotiation.id,'accept',accept(h,target),409);
  assert.equal(count(h,'court_negotiation_requests'),receipts);assert.equal(count(h,'court_vassals'),0);assert.deepEqual([assets(h,holder),assets(h,target)],before);assert.equal((await detail(h,target,p.negotiation.id)).status,'pending');
 });
 await scope('future retirement and ordination timestamps cannot grant the sovereign negotiation capability early',async h=>{
  const{holder,target}=await setup(h,true);
  for(const [table,column]of [['court_retired_emperors','retired_at'],['court_cloistered_emperors','ordained_at']]){
   h.sql.prepare('UPDATE '+table+' SET '+column+'=? WHERE user_id=?').run(h.now+1,holder.user.id);
   assert.equal((await list(h,holder)).canPropose,false);await send(h,holder,null,'propose',request(target),409);
   h.sql.prepare('UPDATE '+table+' SET '+column+'=? WHERE user_id=?').run(h.now,holder.user.id);
  }
  assert.equal((await list(h,holder)).canPropose,true);assert.equal(count(h,'court_negotiation_requests'),0);
 });
 await scope('a lost acceptance response is recovered once after the holder loses retirement authority',async h=>{
  const{holder,target}=await setup(h),p=await propose(h,holder,target),body=accept(h,target);
  h.afterBatch=statements=>{if(!transaction(statements))return;h.afterBatch=null;throw Error('fixture lost committed acceptance response');};
  await send(h,target,p.negotiation.id,'accept',body,500);assert.equal(count(h,'court_vassals'),1);const paid=[assets(h,holder),assets(h,target)];
  h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
  const replay=(await send(h,target,p.negotiation.id,'accept',{...body,expectedRevision:0},200,'?receipt=1')).data;
  assert.equal(replay.idempotent,true);assert.equal(replay.receipt.action,'accept');assert.deepEqual([assets(h,holder),assets(h,target)],paid);assert.equal(count(h,'court_negotiation_requests'),2);
 });
 await scope('retirement does not weaken existing target restrictions or permit subjects to control their sovereign',async h=>{
  const{holder,target}=await setup(h),nobleTarget=await fixture(h,'家柄を選択した他拠点の公家',{startCastle:'odawara'}),retainer=await fixture(h,'他家に仕える家臣',{startCastle:'kiyosu'});noble(h,nobleTarget);
  for(const person of [holder,nobleTarget,retainer]){assert.equal((await h.api(ROOT+'/recipient?playerId='+person.user.id,{token:holder.token})).data.eligible,false);await send(h,holder,null,'propose',request(person),409);}
  assert.equal((await h.api(ROOT+'/recipient?playerId='+holder.user.id,{token:nobleTarget.token})).data.eligible,false);await send(h,nobleTarget,null,'propose',request(holder),409);
  const p=await propose(h,holder,target);await send(h,target,p.negotiation.id,'accept',accept(h,target));await send(h,nobleTarget,null,'propose',request(target),409);assert.equal((await list(h,target)).canPropose,false);
 });
 await scope('ordinary noble eligibility survives retirement expiry when the chosen house still exists',async h=>{
  const{holder,target}=await setup(h);noble(h,holder);h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);
  assert.equal((await list(h,holder)).canPropose,true);const p=await propose(h,holder,target);await send(h,target,p.negotiation.id,'accept',accept(h,target));assert.equal(count(h,'court_vassals'),1);assert.equal((await h.api('/players/'+target.user.id+'/profile')).data.player.courtRelations.suzerain.houseName,'九条家');
 });
 const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
 const prepared=spawnSync('python3',['-c',`
import json, sqlite3, sys
p=json.load(sys.stdin)
db=sqlite3.connect(':memory:',cached_statements=0)
for migration in p['migrations']: db.executescript(migration)
for limit,value in [(sqlite3.SQLITE_LIMIT_EXPR_DEPTH,100),(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT,5),(sqlite3.SQLITE_LIMIT_VARIABLE_NUMBER,100),(sqlite3.SQLITE_LIMIT_SQL_LENGTH,100000),(sqlite3.SQLITE_LIMIT_FUNCTION_ARG,32),(sqlite3.SQLITE_LIMIT_COLUMN,100)]: db.setlimit(limit,value)
for index,statement in enumerate(p['statements']):
    try: db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
    except sqlite3.Error as error: raise AssertionError('Insei negotiation statement '+str(index)+' exceeds production limits: '+str(error)+'; '+statement['sql'][:120]) from error
print(json.dumps({'preparedStatements':len(p['statements']),'expressionDepthLimit':100}))
`],{input:JSON.stringify({migrations,statements:[...captured.values()]}),encoding:'utf8',maxBuffer:1024*1024});
 assert.equal(prepared.status,0,prepared.error?.message||prepared.stderr);console.log('PASS actual negotiation, profile and notification SQL meets D1 limits '+prepared.stdout.trim());
 console.log(JSON.stringify({ok:true,scenarios:checks,calls,maxBindings,productionRequests:0}));
}finally{globalThis.fetch=network;}
