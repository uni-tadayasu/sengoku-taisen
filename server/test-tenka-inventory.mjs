import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave} from './test-court-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {marchRecord,insertMarch} from './marches.js';
import {mapTroopRecallContext} from './map-troop-recall.js';
import {applyBranchProgress} from './branches.js';

// Authoritative inventories, including role-based residences, are exercised
// through the actual local API. No game data or remote service is contacted.
const ROOT='/tenka-battle',requests=[],network=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('Inventory tests cannot contact production');};
let cases=0,calls=0;
const view=async(h,p)=>(await h.api(ROOT,{token:p.token})).data.tenkaBattle;
const write=(h,p,value)=>h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1 WHERE user_id=?').run(JSON.stringify(value),p.user.id);
const campaign=(h,p)=>save(h,p).state.walking.campaignId;
async function scope(name,run){const h=harness();h.now=Date.UTC(2026,11,5,9);try{await run(h);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);cases++;console.log('PASS '+name);}finally{calls+=h.calls;h.close();}}
async function march(h,p,{kind='field',troops=500}={}){
 const saved=save(h,p),clock=(await h.api('/world-clock')).data.clock,travel=globalThis.SengokuTravel.plan({sourceCastleId:saved.state.home,targetCastleId:'inuyama'});
 const record=marchRecord({user:p.user,requestId:crypto.randomUUID(),kind,save:saved,travel,targetName:'犬山城',troops,tactic:'balanced',foodCost:70,clock,now:h.now,digest:crypto.randomUUID(),payload:{}});
 await h.db.batch([insertMarch(h.db,record,'1=1',[])]);return record;
}
function unit(h,p,id,troops,kind='aid'){
 h.sql.prepare("INSERT INTO alliance_units(id,guild_id,owner_id,owner_epoch,castle_id,kind,state,troops,sent,expires_at,created_at,home_castle_id,travel_phase) VALUES(?,'inventory-guild',?,0,'inuyama',?,'stationed',?,?,?,?,?,'arrived')").run(id,p.user.id,kind,troops,troops,h.now+3600000,h.now,save(h,p).state.home);
}
try{
await scope('all held stocks match upkeep and recall authority without double-counting rally armies',async h=>{
 const op=await fixture(h,'軍勢確認の運営',{admin:true}),p=await fixture(h,'分散した軍勢',{holdings:['nijo'],startCastle:'kiyosu'});
 h.sql.prepare('UPDATE world_clock SET running=0').run();
 const branch={id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:300},retreat={id:'nijo_east',parentCastleId:'nijo',direction:'east',level:2,fallen:true,retreating:true,stationedTroops:125};
 updateSave(h,p,s=>{for(const c of Object.values(s.castles))if(c.owner===s.clan)c.troops=0;s.castles[s.home].troops=1000;s.castles.nijo.troops=800;s.troops=3500;s.command=5;s.branches=[branch,retreat];});
 const game=GameEngine.fromSave(save(h,p),GAME_OFFICERS);assert(game.createHero({name:'配備の武将'}).ok);game.state.hero.troops=250;
 game.state.covert.reserves.nijo=200;
 assert(game.dispatchCovert('nijo',{kind:'castle',castleId:'uchijo'},40,'station',{requestId:'station'}).ok);
 assert(game.departCovertDispatch('nijo',{kind:'castle',castleId:'himeji'},30,'scout',{requestId:'outbound'}).ok);
 const remote=game.dispatchCovert('nijo',{kind:'castle',castleId:'nagoya'},20,'station',{requestId:'remote'});assert(remote.ok);assert(game.recallCovert(remote.result.stationId,{requestId:'returning'}).ok);
 const canonical=JSON.parse(game.exportSave()),covert=structuredClone(canonical.state.covert),cid=campaign(h,p);
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,1,?,?,?)').run(p.user.id,cid,JSON.stringify({branches:[branch,retreat],jobs:[]}),canonical.state.worldClock.elapsedMs,h.now);
 h.sql.prepare('INSERT INTO covert_states(actor_id,campaign_id,sequence,state_json,updated_at) VALUES(?,?,?,?,?)').run(p.user.id,cid,covert.sequence,JSON.stringify(covert),h.now);
 // Stale browser copies deliberately disagree with canonical ledgers.
 canonical.state.branches[0].stationedTroops=999999;canonical.state.covert.reserves.nijo=999999;canonical.state.march=null;canonical.state.marchQueue=[];write(h,p,canonical);
 await march(h,p);await march(h,p,{kind:'rally',troops:1000});
 h.sql.prepare('INSERT INTO vacant_garrisons(actor_id,campaign_id,castle_id,troops,sequence,updated_at) VALUES(?,?,?,?,1,?)').run(p.user.id,cid,'himeji',100,h.now);
 h.sql.prepare('INSERT INTO vacant_garrisons(actor_id,campaign_id,castle_id,troops,sequence,updated_at) VALUES(?,?,?,?,1,?)').run(p.user.id,'old-campaign','himeji',900000,h.now);
 unit(h,p,'own-aid',70);unit(h,p,'own-rally',40,'rally');unit(h,op,'foreign-rally',960,'rally');
 h.sql.prepare("INSERT INTO trades(id,sender_id,recipient_id,sender_name,recipient_name,offer_json,want_json,status,created_at,updated_at) VALUES('own-offer',?,?,?,?,?,?,'pending',?,?)").run(p.user.id,op.user.id,p.user.name,op.user.name,'{"troops":20}','{"gold":1}',h.now,h.now);
 h.sql.prepare("INSERT INTO trades(id,sender_id,recipient_id,sender_name,recipient_name,offer_json,want_json,status,created_at,updated_at) VALUES('incoming',?,?,?,?,?,?,'accepted',?,?)").run(op.user.id,p.user.id,op.user.name,p.user.name,'{"troops":30}','{"gold":1}',h.now,h.now);
 h.sql.prepare("INSERT INTO trade_deliveries(trade_id,recipient_id,kind,assets_json,created_at) VALUES('incoming',?,'proceeds','{\"troops\":30}',?)").run(p.user.id,h.now);
 const before=row(h,p),rank=(await view(h,op)).ranking.find(r=>r.playerId===p.user.id);assert(rank);assert.equal(rank.totalTroops,6935);assert.deepEqual(row(h,p),before,'Viewing the inventory does not normalize or rewrite a personal save');
 const trusted=save(h,p);applyBranchProgress(trusted,{branches:[branch,retreat],jobs:[]},trusted.state.worldClock);
 const recalled=await mapTroopRecallContext(h.db,p.user.id,cid,trusted),trustedGame=GameEngine.fromSave(trusted,GAME_OFFICERS),external=h.sql.prepare('SELECT vacant_troops+trade_troops+alliance_troops AS total FROM external_troop_current_counts WHERE user_id=?').get(p.user.id).total;
 assert.equal(trustedGame.maintenance().totalTroops+external,rank.totalTroops);assert.equal(recalled.externalSources.reduce((n,r)=>n+r.troops,0),210);
 h.sql.prepare("UPDATE battle_marches SET campaign_id='old-campaign' WHERE actor_id=? AND kind='field'").run(p.user.id);
 assert(!(await view(h,op)).ranking.some(r=>r.playerId===p.user.id),'An owner with an unresolved previous-campaign army cannot participate');
});

await scope('every current operator is excluded while independent retired rulers and ordinary players compete',async h=>{
 const admin=await fixture(h,'大会の江戸城',{admin:true}),staff=await fixture(h,'大会の京都御所',{staff:true,startCastle:'kiyosu'}),secondary=await fixture(h,'大会のサブサブ運営',{startCastle:'inuyama'}),deputy=await fixture(h,'大会の副運営',{startCastle:'himeji'}),cloistered=await fixture(h,'大会の法皇',{startCastle:'kawagoe'});
 const ordinary=[];for(const [i,home]of ['sunpu','okazaki','odawara'].entries())ordinary.push(await fixture(h,'運営外の参加者'+i,{startCastle:home}));
 const term=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(cloistered.user.id,crypto.randomUUID(),staff.user.id,'inventory-fixture',term,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(cloistered.user.id,term,staff.user.id,h.now);
 h.sql.prepare('INSERT INTO court_cloistered_emperors(user_id,succession_id,ordained_at) VALUES(?,?,?)').run(cloistered.user.id,term,h.now);
 const directory=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{targetPlayerId:secondary.user.id,action:'appoint',expectedRevision:directory.revision,requestId:crypto.randomUUID()}));
 const deputies=(await h.api('/admin/deputy',{token:admin.token})).data;
 await h.api('/admin/deputy',post(admin,{targetPlayerId:deputy.user.id,action:'appoint',expectedRevision:deputies.revision,requestId:crypto.randomUUID()}));
 const operators=[admin,staff,secondary,deputy],entrants=[cloistered,...ordinary],people=[...operators,...entrants];
 for(const p of people)await h.api('/sync/lease',post(p,{deviceId:p.deviceId}));
 h.sql.prepare('UPDATE world_clock SET running=0').run();
 for(const p of operators)updateSave(h,p,s=>{s.troops=100000000;});
 updateSave(h,staff,s=>{s.castles.kyoto_gosho.troops=100000000;});
 for(const [i,p]of entrants.entries())updateSave(h,p,s=>{s.troops=900000-i*100000;});
 for(const [i,p]of operators.entries())assert(GameEngine.fromSave(save(h,p),GAME_OFFICERS,[{isAdmin:true},{isStaff:true},{isSecondaryOperator:true},{isDeputy:true}][i]).maintenance().totalTroops>=100000000,'Every excluded operator has a valid overwhelmingly stronger army');
 const ranking=await view(h,admin);
 assert.equal(ranking.ranking.length,4);
 assert.deepEqual(new Set(ranking.ranking.map(r=>r.playerId)),new Set(entrants.map(p=>p.user.id)));
 assert(operators.every(p=>!ranking.ranking.some(r=>r.playerId===p.user.id)),'All four operational flags exclude an account from the top ten');
 for(const p of entrants)assert.equal(ranking.ranking.find(r=>r.playerId===p.user.id).totalTroops,GameEngine.fromSave(save(h,p),GAME_OFFICERS,p===cloistered?{isSento:true,isCloisteredEmperor:true}:{}).maintenance().totalTroops);
 const before=people.map(p=>row(h,p));h.beforeBatch=statements=>{if(statements.some(s=>s.sql.startsWith('INSERT INTO tenka_battle_requests')))for(const s of statements){assert(s.params.length<=100);requests.push({sql:s.sql,params:s.params});}};
 const completed=(await h.api(ROOT+'/start',post(admin,{requestId:crypto.randomUUID(),rankingToken:ranking.rankingToken}))).data;
 assert.equal(completed.event.participants.length,4);assert.equal(completed.event.standings.length,4);assert.equal(completed.event.governmentName,'天下分け目幕府');
 assert.deepEqual(new Set(completed.event.participants.map(p=>p.playerId)),new Set(entrants.map(p=>p.user.id)));
 assert.deepEqual(people.map(p=>row(h,p)),before,'Hosting the tournament changes no operator or participant save, base, troops or resources');
 const secondaryView=await view(h,secondary);assert(secondaryView.canManage);assert.equal(secondaryView.latest.id,completed.event.id);
 assert((await view(h,deputy)).canManage,'Deputy operational access remains available despite participation exclusion');

 // The existing court permits one retired-emperor seat. Release the secondary
 // operator's seat before testing an emperor who has no operational role.
 const currentDirectory=(await h.api('/admin/secondary-operator',{token:admin.token})).data;
 await h.api('/admin/secondary-operator',post(admin,{targetPlayerId:secondary.user.id,action:'dismiss',expectedRevision:currentDirectory.revision,requestId:crypto.randomUUID()}));
 const retired=ordinary[0],retiredTerm=crypto.randomUUID();
 h.sql.prepare('INSERT INTO court_succession_requests VALUES(?,?,?,?,?,?,?,?)').run(retired.user.id,crypto.randomUUID(),staff.user.id,'independent-retirement',retiredTerm,crypto.randomUUID(),'{}',h.now);
 h.sql.prepare('INSERT INTO court_retired_emperors VALUES(?,?,?,?)').run(retired.user.id,retiredTerm,staff.user.id,h.now);
 const retiredSnapshot=(await h.api('/sync/lease',post(retired,{deviceId:retired.deviceId}))).data;
 assert(retiredSnapshot.user.isSento);assert.equal(retiredSnapshot.user.isSecondaryOperator,false);assert.equal(retiredSnapshot.user.isCloisteredEmperor,false);assert.equal(retiredSnapshot.user.isAdmin,false);assert.equal(retiredSnapshot.user.isDeputy,false);assert.equal(retiredSnapshot.user.isStaff,false);
 updateSave(h,secondary,s=>{s.troops=1;});
 const independent=await view(h,admin);assert.deepEqual(new Set(independent.ranking.slice(0,4).map(p=>p.playerId)),new Set(entrants.map(p=>p.user.id)));
 const retiredRank=independent.ranking.find(p=>p.playerId===retired.user.id);assert(retiredRank);assert.equal(retiredRank.totalTroops,GameEngine.fromSave(save(h,retired),GAME_OFFICERS,{isSento:true}).maintenance().totalTroops);
 const settledBefore=people.map(p=>row(h,p)),second=(await h.api(ROOT+'/start',post(admin,{requestId:crypto.randomUUID(),rankingToken:independent.rankingToken}))).data;
 assert(second.event.participants.some(p=>p.playerId===retired.user.id));assert(second.event.participants.some(p=>p.playerId===cloistered.user.id));assert.deepEqual(people.map(p=>row(h,p)),settledBefore);
});
}finally{globalThis.fetch=network;}

const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url))).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const result=spawnSync('python3',['-c',`
import json,sqlite3,sys
p=json.load(sys.stdin);db=sqlite3.connect(':memory:')
for migration in p['migrations']:db.executescript(migration)
for name,limit in [('SQLITE_LIMIT_EXPR_DEPTH',100),('SQLITE_LIMIT_VARIABLE_NUMBER',100),('SQLITE_LIMIT_SQL_LENGTH',100000),('SQLITE_LIMIT_COMPOUND_SELECT',5),('SQLITE_LIMIT_FUNCTION_ARG',32),('SQLITE_LIMIT_COLUMN',100)]:db.setlimit(getattr(sqlite3,name),limit)
for s in p['statements']:db.execute('EXPLAIN '+s['sql'],s['params']).fetchall()
print('PASS role-based tournament admission compiles within D1 limits')
`],{input:JSON.stringify({migrations,statements:requests}),encoding:'utf8',maxBuffer:3*1024*1024});
assert.equal(result.status,0,result.error?.message||result.stderr);console.log(result.stdout.trim());
console.log(JSON.stringify({ok:true,cases,localHttpRequests:calls,productionRequests:0}));
