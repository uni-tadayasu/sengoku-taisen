import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,count,updateSave} from './test-court-support.mjs';
import {marchRecord,insertMarch} from './marches.js';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';

const PATH='/insei/evil',KEYS=['gold','rice','wood','stone'];
let checks=0,calls=0,maxBindings=0;const statements=new Map();
async function scope(name,run){const h=harness(),statement=h.db.statement.bind(h.db);h.now=Date.UTC(2026,11,5,8);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 bind limit');if(!sql.includes('nonexistent_evil_table'))statements.set(sql,{sql,params});return statement(sql,params);};try{await run(h);checks++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function setup(h,{cloistered=true}={}){
 const holder=await fixture(h,'呪詛を操る法皇',{startCastle:'kawagoe'}),other=await fixture(h,'悪行の対象領主',{startCastle:'kiyosu'}),term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(holder.user.id,crypto.randomUUID(),other.user.id,'evil-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(holder.user.id,term,other.user.id,h.now);
 if(cloistered)h.sql.prepare('INSERT INTO court_cloistered_emperors(user_id,succession_id,ordained_at) VALUES(?,?,?)').run(holder.user.id,term,h.now);
 await h.api('/sync/lease',post(holder,{deviceId:holder.deviceId}));h.sql.prepare('UPDATE world_clock SET running=0').run();
 for(const p of[holder,other])updateSave(h,p,s=>Object.assign(s.resources,{gold:12000,rice:23000,wood:34000,stone:45000}));
 return{holder,other,term};
}
const read=async(h,p)=>(await h.api(PATH,{token:p.token})).data.evil;
const body=(h,p,target,action,term)=>({action,targetPlayerId:target.user.id,successionId:term,requestId:crypto.randomUUID(),deviceId:p.deviceId,expectedRevision:row(h,p).revision,confirmed:true});
const invoke=(h,p,b,status=200)=>h.api(PATH,post(p,b,status));
const taxRow=(h,id)=>h.sql.prepare('SELECT * FROM cloistered_taxes WHERE id=?').get(id);
const owned=s=>Object.keys(s.state.castles).filter(id=>s.state.castles[id].owner===s.state.clan);

await scope('only the reigning cloistered holder can use the four powers',async h=>{
 const{holder,other,term}=await setup(h,{cloistered:false});assert(!(await read(h,holder)).available);await invoke(h,holder,body(h,holder,other,'curse',term),403);
 h.sql.prepare('INSERT INTO court_cloistered_emperors(user_id,succession_id,ordained_at) VALUES(?,?,?)').run(holder.user.id,term,h.now);
 assert((await read(h,holder)).available);assert.deepEqual((await read(h,other)).targets,[]);
 await invoke(h,other,body(h,other,holder,'curse',term),403);await h.api(PATH,{expected:401});
});
await scope('curse commits an authoritative timeline and one letter, never a resource transfer',async h=>{
 const{holder,other,term}=await setup(h),before=save(h,other),b=body(h,holder,other,'curse',term),out=(await invoke(h,holder,b)).data;
 assert.equal(out.receipt.endElapsedMs-out.receipt.startElapsedMs,600000);assert.equal(count(h,'cloistered_curses'),1);
 assert.deepEqual(save(h,other).state.resources,before.state.resources);assert.deepEqual(save(h,other).state.worldClock,before.state.worldClock);
 const snap=(await h.api('/sync?deviceId='+other.deviceId,{token:other.token})).data;assert.equal(snap.courtEstateProjection.cloisteredEffects.intervals[0].multiplier,-1);
 const mails=count(h,'mail_campaigns');assert((await invoke(h,holder,b)).data.idempotent);assert.equal(count(h,'cloistered_curses'),1);assert.equal(count(h,'mail_campaigns'),mails);
 assert(h.sql.prepare('SELECT body FROM mail_campaigns WHERE sender_id=? AND target_user_id=? ORDER BY created_at DESC LIMIT 1').get(holder.user.id,other.user.id).body.includes('生むほどに失う'));
});
await scope('military curse halves the complete inventory with a single rounding step',async h=>{
 const{holder,other,term}=await setup(h);updateSave(h,other,s=>{s.troops=9001;for(const c of Object.values(s.castles))if(c.owner===s.clan)c.troops=0;if(s.hero)s.hero.troops=0;});
 const b=body(h,holder,other,'halve',term),out=(await invoke(h,holder,b)).data;
 assert.equal(out.receipt.troopsBefore,9001);assert.equal(out.receipt.removedTroops,4500);assert.equal(out.receipt.troopsAfter,4501);assert.equal(save(h,other).state.troops,4501);
 const again=(await invoke(h,holder,b)).data;assert(again.idempotent);assert.equal(save(h,other).state.troops,4501);
 const mail=h.sql.prepare('SELECT body FROM mail_campaigns WHERE sender_id=? AND target_user_id=?').get(holder.user.id,other.user.id);assert(mail.body.includes('我が慈悲'));
});
await scope('a target revision race prevents the effect and its letter together',async h=>{
 const{holder,other,term}=await setup(h),b=body(h,holder,other,'halve',term),before=save(h,other),mails=count(h,'mail_campaigns');
 h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO cloistered_evil_requests')))return;h.beforeBatch=null;h.sql.prepare('UPDATE player_saves SET revision=revision+1 WHERE user_id=?').run(other.user.id);};
 await invoke(h,holder,b,409);assert.deepEqual(save(h,other).state.resources,before.state.resources);assert.equal(save(h,other).state.troops,before.state.troops);assert.equal(count(h,'cloistered_evil_requests'),0);assert.equal(count(h,'mail_campaigns'),mails);
});
await scope('half-army decree can finish a one-soldier march without refunds or resurrection',async h=>{
 const{holder,other,term}=await setup(h);updateSave(h,other,s=>{s.troops=0;for(const c of Object.values(s.castles))if(c.owner===s.clan)c.troops=0;if(s.hero)s.hero.troops=0;});
 const clock=(await h.api('/world-clock')).data.clock,saved=save(h,other),before=structuredClone(saved.state.resources);
 for(const targetCastleId of ['inuyama','odawara','sunpu']){
  const travel=globalThis.SengokuTravel.plan({sourceCastleId:saved.state.home,targetCastleId});
  const march=marchRecord({user:other.user,requestId:crypto.randomUUID(),kind:'field',save:saved,travel,targetName:targetCastleId,troops:1,tactic:'balanced',foodCost:50,clock,now:h.now,digest:'half-march',payload:{body:{troops:1}}});
  await h.db.batch([insertMarch(h.db,march,'1=1',[])]);
 }
 const b=body(h,holder,other,'halve',term),out=(await invoke(h,holder,b)).data;
 assert.deepEqual([out.receipt.troopsBefore,out.receipt.removedTroops,out.receipt.troopsAfter],[3,1,2]);
 const marches=h.sql.prepare('SELECT status,result_json FROM battle_marches WHERE actor_id=?').all(other.user.id);assert.equal(marches.filter(m=>m.status==='cancelled').length,1);assert.equal(marches.filter(m=>m.status==='marching').length,2);
 assert.deepEqual(JSON.parse(marches.find(m=>m.status==='cancelled').result_json).refund,{troops:0,rice:0,command:0});assert.deepEqual(save(h,other).state.resources,before);
 const snapshot=(await h.api('/sync?deviceId='+other.deviceId,{token:other.token})).data;assert.equal([snapshot.save.state.march,...snapshot.save.state.marchQueue].filter(Boolean).length,2);assert.equal(save(h,other).state.troops,0);assert((await invoke(h,holder,b)).data.idempotent);
});
await scope('tax is fixed at ten percent, visible to its recipient, and paid only once',async h=>{
 const{holder,other,term}=await setup(h),issued=(await invoke(h,holder,body(h,holder,other,'tax',term))).data,tax=issued.receipt.tax;
 assert.deepEqual(tax.amounts,{gold:1200,rice:2300,wood:3400,stone:4500});assert.equal(tax.dueAt-tax.createdAt,600000);assert.equal((await read(h,other)).incomingTaxes[0].id,tax.id);
 const payerBefore=save(h,other).state.resources,actorBefore=save(h,holder).state.resources;
 const b={action:'pay',taxId:tax.id,requestId:crypto.randomUUID(),deviceId:other.deviceId,expectedRevision:row(h,other).revision,confirmed:true},out=(await invoke(h,other,b)).data;
 assert.equal(taxRow(h,tax.id).status,'paid');for(const k of KEYS){assert.equal(save(h,other).state.resources[k],payerBefore[k]-tax.amounts[k]);assert.equal(save(h,holder).state.resources[k],actorBefore[k]+tax.amounts[k]);}
 assert.equal(out.receipt.taxId,tax.id);const after=save(h,other),mails=count(h,'mail_campaigns');assert((await invoke(h,other,b)).data.idempotent);assert.deepEqual(save(h,other),after);assert.equal(count(h,'mail_campaigns'),mails);
 h.now+=600001;await read(h,other);assert.equal(taxRow(h,tax.id).status,'paid');
});
await scope('only one pending tax can target a player and a different player cannot pay it',async h=>{
 const{holder,other,term}=await setup(h),tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax;
 await invoke(h,holder,body(h,holder,other,'tax',term),409);
 await invoke(h,holder,{action:'pay',taxId:tax.id,requestId:crypto.randomUUID(),deviceId:holder.deviceId,expectedRevision:row(h,holder).revision,confirmed:true},404);
 assert.equal(count(h,'cloistered_taxes'),1);
});
await scope('unpaid real-time deadline drops exactly one territory once, even with the world paused',async h=>{
 const{holder,other,term}=await setup(h);updateSave(h,other,s=>{for(const id of['odawara','sunpu','uchijo'])s.castles[id].owner=s.clan;});
 const before=owned(save(h,other)),tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax;
 h.now+=600001;const view=await read(h,other),entry=view.incomingTaxes.find(t=>t.id===tax.id);assert.equal(entry.status,'fallen');assert(!['edo','kyoto_gosho','kagoshima','sento_gosho','muromachi_dono'].includes(entry.castleId));
 const after=owned(save(h,other));assert.equal(before.filter(id=>!after.includes(id)).length,1);assert(!after.includes(entry.castleId));
 const mails=count(h,'mail_campaigns');await read(h,other);assert.equal(count(h,'mail_campaigns'),mails);assert.deepEqual(owned(save(h,other)),after);
});
for(const withRetainer of [false,true])await scope('home default '+(withRetainer?'promotes the first retainer':'vacates an empty seat')+' and a later save cannot restore the lost castle',async h=>{
 const{holder,other,term}=await setup(h),home=save(h,other).state.home,retainer=withRetainer?await fixture(h,'家臣列の先頭',{startCastle:home}):null;
 updateSave(h,other,s=>{for(const [id,c] of Object.entries(s.castles))if(id!==home&&c.owner===s.clan){c.owner='在地衆';c.troops=0;}});
 const tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax;
 h.now+=600001;await read(h,other);assert.equal(taxRow(h,tax.id).castle_id,home);
 assert.equal(h.sql.prepare('SELECT lord_user_id FROM castle_seats WHERE castle_id=?').get(home).lord_user_id,retainer?.user.id||null);
 assert.notEqual(save(h,other).state.castles[home].owner,save(h,other).state.clan);
 const snap=(await h.api('/sync/lease',post(other,{deviceId:other.deviceId}))).data,game=GameEngine.fromSave(snap.save,GAME_OFFICERS,{maintenanceAuthority:snap.maintenanceAuthority,courtEstateProjection:snap.courtEstateProjection});
 game.applyWorldClock(snap.clock);
 await h.api('/sync',{...post(other,{deviceId:other.deviceId,revision:snap.revision,save:game.exportSnapshot()}),method:'PUT'});
 assert.notEqual(save(h,other).state.castles[home].owner,save(h,other).state.clan);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM castle_successions WHERE event_id=?').get('field:evil-tax:'+tax.id).n,1);
 const field=(await h.api('/field?limit=100')).data;assert(!field.targets.some(p=>p.playerId===other.user.id&&p.targetCastleId===home));
});
await scope('an appointed home keeps its capture protection and a protected-only tax is cancelled',async h=>{
 const{holder,other,term}=await setup(h),home=save(h,other).state.home;
 h.sql.prepare('INSERT INTO court_office_appointments(office_id,user_id,appointment_token,appointed_by,appointed_at) VALUES(?,?,?,?,?)').run('chunagon',other.user.id,crypto.randomUUID(),holder.user.id,h.now);
 updateSave(h,other,s=>{for(const [id,c] of Object.entries(s.castles))if(id!==home&&c.owner===s.clan){c.owner='在地衆';c.troops=0;}});
 const tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax,before=save(h,other);h.now+=600001;
 await read(h,other);assert.equal(taxRow(h,tax.id).status,'cancelled');assert.deepEqual(save(h,other),before);assert.equal(taxRow(h,tax.id).castle_id,null);
});
await scope('concurrent deadline workers commit a single fall and a single final letter',async h=>{
 const{holder,other,term}=await setup(h);updateSave(h,other,s=>{for(const id of ['odawara','sunpu','uchijo'])s.castles[id].owner=s.clan;});
 const tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax;h.now+=600001;
 let arrived=0,release;const waiting=new Promise(resolve=>release=resolve);h.beforeBatch=async list=>{if(!list[0]?.sql.startsWith('UPDATE cloistered_taxes SET status='))return;if(++arrived===2){h.beforeBatch=null;release();}await waiting;};
 await Promise.all([read(h,other),read(h,holder)]);assert.equal(arrived,2);assert.equal(taxRow(h,tax.id).status,'fallen');assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM mail_campaigns WHERE request_id=?').get('system:evil:due:'+tax.id).n,1);
});
await scope('concurrent payment retries transfer assets once and preserve the same receipt',async h=>{
 const{holder,other,term}=await setup(h),tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax,before=save(h,other).state.resources;
 const b={action:'pay',taxId:tax.id,requestId:crypto.randomUUID(),deviceId:other.deviceId,expectedRevision:row(h,other).revision,confirmed:true};
 let arrived=0,release;const waiting=new Promise(resolve=>release=resolve);h.beforeBatch=async list=>{if(!list[0]?.sql.startsWith('INSERT INTO cloistered_evil_requests'))return;if(++arrived===2){h.beforeBatch=null;release();}await waiting;};
 const results=await Promise.all([invoke(h,other,b),invoke(h,other,b)]);assert.equal(results.filter(r=>r.data.idempotent).length,1);assert.equal(taxRow(h,tax.id).status,'paid');
 for(const k of KEYS)assert.equal(save(h,other).state.resources[k],before[k]-tax.amounts[k]);assert.equal(h.sql.prepare('SELECT COUNT(*) AS n FROM mail_campaigns WHERE request_id=?').get('system:evil:paid:'+tax.id).n,1);
});
await scope('full receiver inventory cannot trap a taxpayer into forced default',async h=>{
 const{holder,other,term}=await setup(h),tax=(await invoke(h,holder,body(h,holder,other,'tax',term))).data.receipt.tax;
 updateSave(h,holder,s=>{for(const k of KEYS)s.resources[k]=100000000;});const before=save(h,other).state.resources;
 const out=(await invoke(h,other,{action:'pay',taxId:tax.id,requestId:crypto.randomUUID(),deviceId:other.deviceId,expectedRevision:row(h,other).revision,confirmed:true})).data;
 assert.equal(taxRow(h,tax.id).status,'paid');assert.deepEqual(out.receipt.paidAmounts,{gold:0,rice:0,wood:0,stone:0});assert.deepEqual(save(h,other).state.resources,before);
});
await scope('whole transaction rolls back if letter delivery fails',async h=>{
 const{holder,other,term}=await setup(h),b=body(h,holder,other,'halve',term),before=row(h,other).save_json;
 h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.includes('INSERT INTO cloistered_evil_requests')))return;h.beforeBatch=null;statements.push(h.db.prepare('UPDATE nonexistent_evil_table SET value=1'));};
 await invoke(h,holder,b,500);assert.equal(row(h,other).save_json,before);assert.equal(count(h,'cloistered_evil_requests'),0);await invoke(h,holder,b);
});
await scope('a postcommit snapshot failure remains retryable and cannot repeat a half-army decree',async h=>{
 const{holder,other,term}=await setup(h),b=body(h,holder,other,'halve',term);
 h.afterBatch=list=>{if(!list[0]?.sql.startsWith('INSERT INTO cloistered_evil_requests'))return;h.afterBatch=null;h.beforeStatement=query=>{if(!query.startsWith('SELECT 1 AS allowed WHERE '))return;h.beforeStatement=null;h.sql.prepare('DELETE FROM court_retired_emperors WHERE user_id=?').run(holder.user.id);};};
 const pending=await invoke(h,holder,b,503);assert.equal(pending.data.error.code,'CLOISTERED_RESULT_PENDING');const after=row(h,other).save_json,mails=count(h,'mail_campaigns');
 const replay=await invoke(h,holder,b);assert(replay.data.idempotent);assert.equal(row(h,other).save_json,after);assert.equal(count(h,'mail_campaigns'),mails);
});
await scope('existing Sento saves permanently reach all level 200 without changing resources or troops',async h=>{
 const{holder}=await setup(h);updateSave(h,holder,s=>{for(const k of Object.keys(s.sentoDevelopment.buildings))s.sentoDevelopment.buildings[k]=1;s.castles.sento_gosho.level=1;s.castles.sento_gosho.wall=1;s.command=3;});const before=save(h,holder),revision=row(h,holder).revision;
 await h.api('/sync?deviceId='+holder.deviceId,{token:holder.token});const after=save(h,holder);assert.equal(Object.keys(after.state.sentoDevelopment.buildings).length,12);assert(Object.values(after.state.sentoDevelopment.buildings).every(l=>l===200));assert.equal(after.state.castles.sento_gosho.level,200);assert.equal(after.state.castles.sento_gosho.wall,200);assert.deepEqual(after.state.resources,before.state.resources);assert.equal(after.state.troops,before.state.troops);assert.equal(row(h,holder).revision,revision+1);
});
const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.map(({tag})=>readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8'));
const d1=spawnSync('python3',['-c',`
import json,sqlite3,sys
data=json.load(sys.stdin);db=sqlite3.connect(':memory:',cached_statements=0)
for migration in data['migrations']: db.executescript(migration)
for name,limit in {'SQLITE_LIMIT_SQL_LENGTH':100000,'SQLITE_LIMIT_VARIABLE_NUMBER':100,'SQLITE_LIMIT_COMPOUND_SELECT':5,'SQLITE_LIMIT_FUNCTION_ARG':32,'SQLITE_LIMIT_COLUMN':100,'SQLITE_LIMIT_LENGTH':2000000,'SQLITE_LIMIT_EXPR_DEPTH':100,'SQLITE_LIMIT_TRIGGER_DEPTH':10}.items(): db.setlimit(getattr(sqlite3,name),limit)
for i,item in enumerate(data['statements']):
 try: db.execute('EXPLAIN '+item['sql'],item['params']).fetchall()
 except sqlite3.Error as error: raise AssertionError(str(i)+' '+item['sql'][:100]+': '+str(error)) from error
print(str(len(data['statements']))+' actual SQL statements compile under D1 limits')
`],{input:JSON.stringify({migrations,statements:[...statements.values()]}),encoding:'utf8',maxBuffer:1024*1024});assert.equal(d1.status,0,d1.error?.message||d1.stderr);console.log('PASS '+d1.stdout.trim());
console.log(checks+' cloistered evil scenarios passed ('+calls+' API requests; max '+maxBindings+' D1 bindings).');
