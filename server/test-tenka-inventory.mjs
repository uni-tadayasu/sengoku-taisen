import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {harness} from './test-support.mjs';
import {fixture,post,row,save,updateSave,count} from './test-court-support.mjs';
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
const savedRows=h=>h.sql.prepare('SELECT * FROM player_saves ORDER BY user_id').all();
const condition=(current,max,at,repairPendingHP=0)=>({version:1,current,max,updatedElapsedMs:at,repairPendingHP,repairRemainder:0});
function branches(h,p,state){
 const saved=save(h,p);
 h.sql.prepare('INSERT INTO branch_states(actor_id,campaign_id,sequence,state_json,resolved_elapsed_ms,updated_at) VALUES(?,?,1,?,?,?) ON CONFLICT(actor_id,campaign_id) DO UPDATE SET sequence=branch_states.sequence+1,state_json=excluded.state_json,resolved_elapsed_ms=excluded.resolved_elapsed_ms,updated_at=excluded.updated_at').run(p.user.id,saved.state.walking.campaignId,JSON.stringify(state),saved.state.worldClock.elapsedMs,h.now);
}
function homeForce(h,p,hp,troops=0){
 updateSave(h,p,s=>{s.troops=troops;for(const castle of Object.values(s.castles))castle.troops=0;delete s.retainerSupport;Object.assign(s.castles[s.home],{level:1,wall:1,durability:condition(hp,10000,s.worldClock.elapsedMs,1000)});});
}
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
 const before=row(h,p),rank=(await view(h,op)).ranking.find(r=>r.playerId===p.user.id);assert(rank);assert.equal(rank.totalTroops,6935);assert(rank.totalDurability>0);assert.equal(rank.militaryPower,rank.totalTroops+rank.totalDurability);assert.deepEqual(row(h,p),before,'Viewing the inventory does not normalize or rewrite a personal save');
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
 for(const p of entrants){const ranked=ranking.ranking.find(r=>r.playerId===p.user.id);assert.equal(ranked.totalTroops,GameEngine.fromSave(save(h,p),GAME_OFFICERS,p===cloistered?{isSento:true,isCloisteredEmperor:true}:{}).maintenance().totalTroops);assert.equal(ranked.militaryPower,ranked.totalTroops+ranked.totalDurability);}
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

await scope('only current personal defenses count, using remaining HP and authoritative active branches',async h=>{
 const op=await fixture(h,'耐久確認の運営',{admin:true}),p=await fixture(h,'城と支拠点の領主',{startCastle:'kiyosu',holdings:['inuyama','nijo','osaka']});
 await fixture(h,'共有京都の領主',{staff:true});
 const regents=(await h.api('/admin/court/regent',{token:op.token})).data;
 await h.api('/admin/court/regent',post(op,{requestId:crypto.randomUUID(),action:'appoint',targetPlayerId:p.user.id,expectedRevision:regents.revision}));
 const shared=(await h.api('/court/estate',{token:p.token})).data.courtEstate;
 assert.equal(shared.holding.id,'kyoto_gosho');assert.equal(shared.holding.ownership,'shared');assert.equal(shared.home.id,'kiyosu');
 h.sql.prepare('UPDATE world_clock SET running=0').run();
 const at=save(h,p).state.worldClock.elapsedMs,active={id:'nijo_north',parentCastleId:'nijo',direction:'north',level:2,fallen:false,stationedTroops:0,durability:condition(404,6500,at,1500)};
 const ledger={branches:[active,
  {id:'nijo_east',parentCastleId:'nijo',direction:'east',level:0,fallen:false,stationedTroops:0,durability:condition(0,0,at)},
  {id:'osaka_north',parentCastleId:'osaka',direction:'north',level:1,fallen:true,stationedTroops:0,durability:condition(888,5000,at)},
  {id:'osaka_east',parentCastleId:'osaka',direction:'east',level:1,fallen:true,retreating:true,stationedTroops:125,durability:condition(777,5000,at)},
  {id:'nagoya_north',parentCastleId:'nagoya',direction:'north',level:1,fallen:false,stationedTroops:0,durability:condition(909,5000,at)}
 ],jobs:[{kind:'branch',id:'nijo_east',targetLevel:1,total:1,remaining:1,totalSeconds:60,remainingSeconds:60,completesElapsedMs:at+60000}]};
 updateSave(h,p,s=>{
  assert(s.repair,'The fixture uses paid repair, so pending work cannot become free HP');
  const owned=new Set(['kiyosu','inuyama','nijo','osaka']);for(const [id,castle]of Object.entries(s.castles)){castle.owner=owned.has(id)?s.clan:'在地衆';castle.troops=0;}
  // Explicit maxima match these fixed levels and walls. Expected remaining HP
  // below is independent of durabilityView and the production summation.
  for(const [id,hp,max,level,wall]of [['kiyosu',101,10000,1,1],['inuyama',202,13000,2,3],['nijo',303,20000,1,1],['osaka',505,20000,1,1],['nagoya',606,20000,1,1],['himeji',808,10000,1,1],['kyoto_gosho',39999,40000,1,1]])Object.assign(s.castles[id],{level,wall,durability:condition(hp,max,at,900)});
  s.troops=100;s.castles.kiyosu.troops=25;delete s.retainerSupport;
  s.captureRewards=[...new Set([...s.captureRewards,'nagoya'])];
  s.branches=structuredClone(ledger.branches);s.jobs=structuredClone(ledger.jobs);
  s.branches[0].durability.current=6000; // The browser copy must lose to the ledger's 404 HP.
 });
 branches(h,p,ledger);
 const before=savedRows(h),branchBefore=h.sql.prepare('SELECT * FROM branch_states ORDER BY actor_id,campaign_id').all(),ranking=await view(h,op),rank=ranking.ranking.find(r=>r.playerId===p.user.id);
 assert(rank);assert.equal(ranking.version,2);assert.equal(rank.totalTroops,250,'The retreating 125 troops remain owned even though their fortification does not');
 assert.equal(rank.totalDurability,1515,'Home 101 + captured castle 202 + major cities 303 and 505 + active branch 404; no maxima, pending repairs, lost/NPC/shared castles or inactive branches');
 assert.equal(rank.militaryPower,1765);assert.equal((await view(h,op)).rankingToken,ranking.rankingToken);
 assert.deepEqual(savedRows(h),before,'Reading defenses does not rewrite personal saves or apply repairs');
 assert.deepEqual(h.sql.prepare('SELECT * FROM branch_states ORDER BY actor_id,campaign_id').all(),branchBefore,'Reading defenses does not persist branch projection or prune the authoritative ledger');
});

await scope('zero-troop lords enter with remaining defenses and fight without invented troops or defense multipliers',async h=>{
 const op=await fixture(h,'無兵開催の運営',{admin:true}),people=[];
 for(const [i,home]of ['kiyosu','inuyama','himeji','odawara'].entries()){
  const p=await fixture(h,'耐久のみの領主'+i,{startCastle:home});homeForce(h,p,(i+1)*1000);
  updateSave(h,p,s=>{s.morale=100;s.tech.discipline=5;s.tech.gunnery=5;});people.push(p);
 }
 h.sql.prepare('UPDATE world_clock SET running=0').run();
 const before=savedRows(h),ranking=await view(h,op);
 assert.deepEqual(ranking.ranking.map(r=>r.playerId),people.toReversed().map(p=>p.user.id));
 for(const [i,p]of people.entries()){const ranked=ranking.ranking.find(r=>r.playerId===p.user.id);assert.equal(ranked.totalTroops,0);assert.equal(ranked.totalDurability,(i+1)*1000);assert.equal(ranked.militaryPower,(i+1)*1000);}
 assert.deepEqual(savedRows(h),before);
 const done=(await h.api(ROOT+'/start',post(op,{requestId:crypto.randomUUID(),rankingToken:ranking.rankingToken}))).data.event;
 assert.equal(done.scoringVersion,2);assert.equal(done.participants.length,4);assert.equal(done.matches.length,4);
 for(const p of done.participants){const expected=(people.findIndex(person=>person.user.id===p.playerId)+1)*1000;assert.equal(p.totalTroops,0);assert.equal(p.totalDurability,expected);assert.equal(p.militaryPower,expected);assert.equal(p.combatPower,expected,'No minimum-one phantom troop, morale/technology boost or other army multiplier applies to durability');}
 assert.deepEqual(savedRows(h),before,'Ranking and hosting preserve every saved home, troop balance, repair state and resource');
});

await scope('defense changes invalidate reviewed tokens and both save and branch races block tournament commits',async h=>{
 const op=await fixture(h,'耐久競合の運営',{admin:true}),people=[];
 for(const [i,home]of ['kiyosu','inuyama','himeji','odawara'].entries()){const p=await fixture(h,'耐久競合の領主'+i,{startCastle:home,holdings:i===0?['nijo']:[]});homeForce(h,p,5000-i*1000,100);people.push(p);}
 h.sql.prepare('UPDATE world_clock SET running=0').run();
 const p=people[0],at=save(h,p).state.worldClock.elapsedMs;
 updateSave(h,p,s=>{Object.assign(s.castles.nijo,{level:1,wall:1,durability:condition(0,20000,at)});});
 const ledger={branches:[{id:'nijo_north',parentCastleId:'nijo',direction:'north',level:1,fallen:false,stationedTroops:0,durability:condition(600,5000,at)}],jobs:[]};branches(h,p,ledger);
 const reviewed=await view(h,op);assert.equal(reviewed.ranking[0].totalDurability,5600);
 updateSave(h,p,s=>{s.castles[s.home].durability.current--;});
 const changed=await view(h,op);assert.notEqual(changed.rankingToken,reviewed.rankingToken);assert.deepEqual(changed.ranking.map(r=>r.playerId),reviewed.ranking.map(r=>r.playerId),'Durability changes invalidate review even when the order is stable');
 const stale=(await h.api(ROOT+'/start',post(op,{requestId:crypto.randomUUID(),rankingToken:reviewed.rankingToken},409))).data;assert.equal(stale.error.code,'TENKA_RANKING_CHANGED');
 updateSave(h,p,s=>{s.castles[s.home].durability.current--;s.troops++;});
 const sameTotal=await view(h,op);assert.equal(sameTotal.ranking[0].militaryPower,changed.ranking[0].militaryPower);assert.notEqual(sameTotal.rankingToken,changed.rankingToken,'A changed troop/durability breakdown also requires a fresh review');
 let savedRace=false;h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.startsWith('INSERT INTO tenka_battle_requests')))return;h.beforeBatch=null;savedRace=true;updateSave(h,p,s=>{s.castles[s.home].durability.current--;});};
 const saveConflict=(await h.api(ROOT+'/start',post(op,{requestId:crypto.randomUUID(),rankingToken:sameTotal.rankingToken},409))).data;assert(savedRace);assert.equal(saveConflict.error.code,'TENKA_RANKING_CHANGED');
 const fresh=await view(h,op),beforeBranchRace=savedRows(h);let branchRace=false;
 h.beforeBatch=statements=>{if(!statements.some(s=>s.sql.startsWith('INSERT INTO tenka_battle_requests')))return;h.beforeBatch=null;branchRace=true;ledger.branches[0].durability.current--;branches(h,p,ledger);};
 const branchConflict=(await h.api(ROOT+'/start',post(op,{requestId:crypto.randomUUID(),rankingToken:fresh.rankingToken},409))).data;assert(branchRace);assert.equal(branchConflict.error.code,'TENKA_RANKING_CHANGED');
 assert.deepEqual(savedRows(h),beforeBranchRace,'A canonical branch race is detected without changing any personal save revision');
 assert.notEqual((await view(h,op)).rankingToken,fresh.rankingToken,'Canonical branch HP is also part of the visible ranking token');
 for(const table of ['tenka_battle_events','tenka_battle_requests','tenka_battle_participants','shogunate_rights'])assert.equal(count(h,table),0,'A rejected durability race leaves no partial '+table);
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
