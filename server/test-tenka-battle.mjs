import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import {harness} from './test-support.mjs';
import {GameEngine,GAME_OFFICERS} from './game-runtime.js';
import {resolveTenkaTournament} from './tenka-battle.js';
import {SHOGUNATE_TERM_MS} from './shogunate-term.js';

const ROOT='/tenka-battle',post=(p,body,expected=200)=>({method:'POST',token:p.token,body,expected});
const row=(h,p)=>h.sql.prepare('SELECT * FROM player_saves WHERE user_id=?').get(p.user.id);
const save=(h,p)=>JSON.parse(row(h,p).save_json);
const count=(h,t)=>h.sql.prepare('SELECT COUNT(*) AS n FROM '+t).get().n;
const uid=p=>p+crypto.randomUUID().replaceAll('-','');
const frontend={};for(const file of ['tenka-battle.js','shogunate-gosanke.js'])runInNewContext(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{window:frontend});
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Tournament tests cannot use remote services');};
let passed=0,calls=0,maxBindings=0;const tournamentStatements=[];
async function scope(name,test){
 const h=harness();h.now=Date.UTC(2026,11,5,9);
 const info=console.info;h.info=[];console.info=(...args)=>{h.info.push(args);};
 const original=h.db.statement.bind(h.db);h.db.statement=(sql,params)=>{maxBindings=Math.max(maxBindings,params.length);assert(params.length<=100,'D1 binding limit');if(sql.includes('tenka_battle'))tournamentStatements.push({sql,params});return original(sql,params);};
 try{await test(h);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);passed++;console.log('PASS '+name);}finally{console.info=info;calls+=h.calls;h.close();}
}
async function operator(h){const p=await h.session('合戦運営');await h.api('/admin/claim',post(p,{key:h.env.SENGOKU_ADMIN_KEY}));return p;}
async function player(h,name,troops=1000,home='kiyosu'){
 const p=await h.session(name),deviceId=uid('tenka-device-'),lease=(await h.api('/sync/lease',post(p,{deviceId}))).data;
 p.deviceId=deviceId;const s=h.fresh(home);Object.assign(s.state.resources,{gold:1000000,rice:1000000,wood:1000000,stone:1000000});s.state.troops=troops;s.state.castles[home].troops=0;s.state.worldClock={id:lease.clock.id,elapsedMs:lease.clock.elapsedMs};s.state.turn=Math.floor(lease.clock.elapsedMs/60000);s.state.realtime.elapsed=lease.clock.elapsedMs%60000/1000;
 await h.api('/sync',{method:'PUT',token:p.token,body:{deviceId,revision:lease.revision,save:s}});h.sql.prepare('UPDATE world_clock SET running=0').run();return p;
}
async function roster(h,n=4){const result=[];for(let i=0;i<n;i++)result.push(await player(h,'参加領主'+i,1000000-i*50000,i===1?'saga':'kiyosu'));return result;}
const view=async(h,p)=>{const value=(await h.api(ROOT,{token:p.token})).data.tenkaBattle;assert(frontend.SengokuTenkaBattle.cleanData(value),'actual tournament API passes browser contract');return value;};
const bodyFor=async(h,op)=>({requestId:uid('tenka-'),rankingToken:(await view(h,op)).rankingToken});
const start=async(h,op,body,expected=200)=>h.api(ROOT+'/start',post(op,body||await bodyFor(h,op),expected));
function setSave(h,p,s){h.sql.prepare('UPDATE player_saves SET save_json=?,revision=revision+1,updated_at=? WHERE user_id=?').run(JSON.stringify(s),h.now,p.user.id);}
function government(h,p){const id=uid('sg_');h.sql.prepare("INSERT INTO shogunate_rights(id,user_id,source_type,source_id,title,earned_at,opened_at,government_name) VALUES(?,?,'event',?,'既存幕府',?,?,?)").run(id,p.user.id,uid('old-'),h.now-1000,h.now-1000,'既存幕府');return id;}

try{
await scope('health rejects a missing tournament revision singleton before advertising readiness',async h=>{
 const ready=(await h.api('/health')).data;assert.equal(ready.status,'ready');assert.equal(ready.features.tenkaBattle,true);
 h.sql.prepare('DELETE FROM tenka_battle_state WHERE id=1').run();
 const unavailable=(await h.api('/health',{expected:503})).data;assert.equal(unavailable.error.code,'SERVICE_UNAVAILABLE');assert.equal(unavailable.features,undefined);
});

await scope('only current operators see rankings and can start; four eligible saved owners are required',async h=>{
 const op=await operator(h),p=await player(h,'一般');
 await h.api(ROOT,{expected:401});const publicView=await view(h,p);assert.equal(publicView.canManage,false);assert.deepEqual(publicView.ranking,[]);assert.equal(publicView.rankingToken,null);
 assert.equal(h.info.length,0,'Unauthenticated and ordinary reads emit no private ranking diagnostics');
 const body=await bodyFor(h,op);assert.match(body.rankingToken,/^[a-f0-9]{64}$/);await start(h,p,body,403);await start(h,op,body,409);
 await start(h,op,{...body,participants:[p.user.id]},400);await start(h,op,{...body,rankingToken:'forged'},400);assert.equal(count(h,'tenka_battle_events'),0);
 assert.equal(h.info.length,1,'Only the authorized GET logs; rejected starts do not');
});

await scope('private read diagnostics retain the ranking and identify exclusions without exposing save or identity content',async h=>{
 const op=await player(h,'非公開名の運営',4000000);await h.api('/admin/claim',post(op,{key:h.env.SENGOKU_ADMIN_KEY}));
 const players=await roster(h,12),broken=await player(h,'非公開名の旧保存',3000000),invalid=await player(h,'非公開名の不整合',3000000),empty=await player(h,'非公開名の空兵力',0),fallen=await player(h,'非公開名の落城',3000000);
 const same=save(h,players[11]);same.state.troops=save(h,players[10]).state.troops;setSave(h,players[11],same);
 const legacy=save(h,broken);delete legacy.state.walking;setSave(h,broken,legacy);
 const malformed=save(h,invalid);malformed.state.morale=101;setSave(h,invalid,malformed);
 const zero=save(h,empty),zeroGame=GameEngine.fromSave(zero,GAME_OFFICERS);for(const [id,castle]of Object.entries(zero.state.castles))if(castle.owner===zero.state.clan){castle.troops=0;castle.durability={version:1,current:0,max:zeroGame.castle(id).durability.max,updatedElapsedMs:zero.state.worldClock.elapsedMs};}setSave(h,empty,zero);
 const lost=save(h,fallen);for(const castle of Object.values(lost.state.castles))if(castle.owner===lost.state.clan)castle.owner='在地衆';setSave(h,fallen,lost);
 const before=h.sql.prepare('SELECT * FROM player_saves ORDER BY user_id').all(),expected=players.map(p=>{const game=GameEngine.fromSave(save(h,p),GAME_OFFICERS),totalTroops=game.maintenance().totalTroops,totalDurability=game.castle(game.state.home).durability.current;return{playerId:p.user.id,totalTroops,totalDurability,militaryPower:totalTroops+totalDurability};}).sort((a,b)=>b.militaryPower-a.militaryPower||(a.playerId<b.playerId?-1:a.playerId>b.playerId?1:0));
 h.info.length=0;const got=await view(h,op);
 assert.deepEqual(got.ranking.map(({playerId,totalTroops,totalDurability,militaryPower})=>({playerId,totalTroops,totalDurability,militaryPower})),expected.slice(0,10));
 assert.equal(Object.hasOwn(got,'diagnostics'),false,'Diagnostics never enter the public response');
 assert.equal(h.info.length,1);assert.equal(h.info[0].length,1);
 const encoded=h.info[0][0],log=JSON.parse(encoded);
 assert.deepEqual(Object.keys(log).sort(),['event','players','revision']);assert.equal(log.event,'tenka-ranking-diagnostics');assert.equal(log.revision,0);
 assert.equal(log.players.length,17);
 const eligible=log.players.filter(p=>p.rank!==null).sort((a,b)=>a.rank-b.rank);
 assert.deepEqual(eligible,expected.map((p,index)=>({playerId:p.playerId,status:index<10?'ranked':'outside_top10',rank:index+1,totalTroops:p.totalTroops,totalDurability:p.totalDurability,militaryPower:p.militaryPower})));
 const excluded=id=>log.players.find(p=>p.playerId===id);
 assert.deepEqual(excluded(op.user.id),{playerId:op.user.id,status:'excluded',rank:null,stage:'roles',reason:'operator_role'});
 assert.deepEqual(excluded(broken.user.id),{playerId:broken.user.id,status:'excluded',rank:null,stage:'campaign',reason:'invalid_save',errorType:'TypeError'});
 assert.deepEqual(excluded(invalid.user.id),{playerId:invalid.user.id,status:'excluded',rank:null,stage:'load_game',reason:'invalid_save',errorType:'Error'});
 assert.deepEqual(excluded(empty.user.id),{playerId:empty.user.id,status:'excluded',rank:null,stage:'durability_total',totalTroops:0,totalDurability:0,militaryPower:0,reason:'invalid_total'});
 assert.deepEqual(excluded(fallen.user.id),{playerId:fallen.user.id,status:'excluded',rank:null,stage:'game_state',reason:'game_over'});
 for(const p of [op,...players,broken,invalid,empty,fallen]){assert(!encoded.includes(p.user.name));assert(!encoded.includes(p.token));}
 for(const privateField of ['save_json','resources','officers','signature','rankingToken','message','stack'])assert(!encoded.includes('"'+privateField+'"'));
 assert.deepEqual(h.sql.prepare('SELECT * FROM player_saves ORDER BY user_id').all(),before);
 console.info=()=>{throw Error('Private logging sink unavailable');};
 const noSink=await view(h,op);assert.deepEqual(noSink,got,'A logging failure cannot change the ranking, token or response');
 assert.deepEqual(h.sql.prepare('SELECT * FROM player_saves ORDER BY user_id').all(),before);
});

await scope('an operator army never fills the fourth regular entrant slot',async h=>{
 const op=await player(h,'兵力最多の運営',4000000);await h.api('/admin/claim',post(op,{key:h.env.SENGOKU_ADMIN_KEY}));
 const players=await roster(h,3),ranking=await view(h,op);assert(ranking.canManage);assert.equal(ranking.ranking.length,3);
 assert.deepEqual(new Set(ranking.ranking.map(p=>p.playerId)),new Set(players.map(p=>p.user.id)));assert(save(h,op).state.troops>ranking.ranking[0].totalTroops);
 const denied=(await start(h,op,{requestId:uid('tenka-'),rankingToken:ranking.rankingToken},409)).data;
 assert.equal(denied.error.code,'TENKA_PLAYERS_REQUIRED');assert.equal(count(h,'tenka_battle_events'),0);assert.equal(count(h,'tenka_battle_requests'),0);
});

await scope('top ten include all own stocks and DB escrow, exclude NPC armies, bans and missing saves',async h=>{
 const op=await operator(h),players=await roster(h,12),p=players[11],s=save(h,p);
 s.state.troops=50;s.state.castles[s.state.home].troops=2000000;
 const foreign=Object.keys(s.state.castles).find(id=>s.state.castles[id].owner!==s.state.clan&&id!=='edo');s.state.castles[foreign].troops=100000000;
 setSave(h,p,s);h.sql.prepare('INSERT INTO vacant_garrisons(actor_id,campaign_id,castle_id,troops,sequence,updated_at) VALUES(?,?,?,?,1,?)').run(p.user.id,s.state.walking.campaignId,'inuyama',3000000,h.now);
 h.sql.prepare('INSERT INTO vacant_garrisons(actor_id,campaign_id,castle_id,troops,sequence,updated_at) VALUES(?,?,?,?,1,?)').run(p.user.id,'old-campaign','himeji',9000000,h.now);
 const expected=GameEngine.fromSave(save(h,p),GAME_OFFICERS).maintenance().totalTroops+3000000;
 const got=await view(h,op);assert.equal(got.ranking.length,10);assert.equal(got.ranking[0].playerId,p.user.id);assert.equal(got.ranking[0].totalTroops,expected);assert.equal(got.ranking[0].totalDurability,GameEngine.fromSave(save(h,p),GAME_OFFICERS).castle(s.state.home).durability.current);assert.equal(got.ranking[0].militaryPower,expected+got.ranking[0].totalDurability);
 assert.equal(got.ranking.find(r=>r.playerId===players[1].user.id).baseName,'佐賀城');
 h.sql.prepare('INSERT INTO player_bans(user_id,active,revision,reason,banned_by,banned_at,updated_at) VALUES(?,1,1,?,?,?,?)').run(p.user.id,'fixture',op.user.id,h.now,h.now);
 const filtered=await view(h,op);assert(!filtered.ranking.some(r=>r.playerId===p.user.id));assert.equal(filtered.ranking.length,10);assert.notEqual(filtered.rankingToken,got.rankingToken);
});

await scope('visible ranking tokens survive unrelated resource sync but detect army or entrant changes',async h=>{
 const op=await operator(h),players=await roster(h),before=await view(h,op),s=save(h,players[0]);s.state.resources.gold+=100;setSave(h,players[0],s);
 assert.equal((await view(h,op)).rankingToken,before.rankingToken);
 const originalBody={requestId:uid('tenka-'),rankingToken:before.rankingToken};s.state.troops+=1;setSave(h,players[0],s);assert.equal((await start(h,op,originalBody,409)).data.error.code,'TENKA_RANKING_CHANGED');
 assert.equal(count(h,'tenka_battle_events'),0);
});

await scope('a participant appointed to operations after review or just before commit invalidates the start',async h=>{
 const op=await operator(h),players=await roster(h,5),reviewed=await bodyFor(h,op);
 await h.api('/admin/staff',post(op,{targetPlayerId:players[0].user.id,action:'appoint',requestId:uid('staff-')}));
 assert.equal((await start(h,op,reviewed,409)).data.error.code,'TENKA_RANKING_CHANGED');
 const current=await view(h,op);assert.equal(current.ranking.length,4);assert(!current.ranking.some(p=>p.playerId===players[0].user.id));
 let appointed=false;h.beforeBatch=statements=>{if(!appointed&&statements.some(s=>s.sql.startsWith('INSERT INTO tenka_battle_requests'))){appointed=true;h.sql.prepare('INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id) VALUES(?,?,?,?)').run(players[1].user.id,op.user.id,h.now,uid('staff-term-'));}};
 assert.equal((await start(h,op,{requestId:uid('tenka-'),rankingToken:current.rankingToken},409)).data.error.code,'TENKA_RANKING_CHANGED');assert(appointed);
 for(const table of ['tenka_battle_events','tenka_battle_requests','tenka_battle_participants','shogunate_rights'])assert.equal(count(h,table),0);
});

await scope('two semifinals, final and third-place match produce four unique ranks and one immediate fifteen-day shogun',async h=>{
 const op=await operator(h),players=await roster(h),before=players.map(p=>row(h,p)),body=await bodyFor(h,op),done=(await start(h,op,body)).data,e=done.event;
 assert.equal(h.info.length,1,'The start and its management response do not emit ranking diagnostics');
 assert(frontend.SengokuTenkaBattle.cleanEvent(e),'actual tournament result passes browser contract');assert.equal(e.scoringVersion,2);assert.equal(e.name,'天下分け目の合戦');assert.deepEqual(e.matches.map(m=>m.round),['semifinal','semifinal','final','third']);assert.equal(e.matches[0].aId,e.participants[0].playerId);assert.equal(e.matches[0].bId,e.participants[3].playerId);assert.equal(e.matches[1].aId,e.participants[1].playerId);assert.equal(e.matches[1].bId,e.participants[2].playerId);
 assert.deepEqual(e.standings.map(s=>s.rank),[1,2,3,4]);assert.equal(new Set(e.standings.map(s=>s.playerId)).size,4);assert.equal(e.matches[2].winnerId,e.winnerId);assert.equal(e.expiresAt,e.createdAt+SHOGUNATE_TERM_MS);
 const right=h.sql.prepare('SELECT * FROM shogunate_rights WHERE id=?').get(e.governmentId);assert.equal(right.user_id,e.winnerId);assert.equal(right.opened_at,h.now);assert.equal(right.source_type,'event');assert.equal(right.source_id,e.id);assert.equal(count(h,'shogunate_approvals'),0);
 for(const [i,p]of players.entries())assert.deepEqual(row(h,p),before[i],'home, troops, resources and save revision are unchanged');
 const again=(await start(h,op,body)).data;assert(again.idempotent);assert.deepEqual(again.event,e);assert.deepEqual(again.receipt,done.receipt);assert.equal(count(h,'tenka_battle_events'),1);
 await start(h,op,{...body,rankingToken:'a'.repeat(64)},409);
 const shared=await view(h,players[0]);assert.equal(shared.latest.id,e.id);assert.equal(shared.ranking.length,0);
 assert.equal(h.info.length,1,'Successful replays and ordinary result reads emit no private ranking diagnostics');
});

await scope('old successful receipts recover their event beyond history after the operator role is revoked',async h=>{
 const op=await operator(h),players=await roster(h),body=await bodyFor(h,op),first=(await start(h,op,body)).data.event;
 // Pre-upgrade history and successful request receipts keep their original
 // troop-only scoring even after new tournaments use territory durability.
 delete first.scoringVersion;for(const p of first.participants){delete p.totalDurability;p.militaryPower=p.totalTroops;}
 h.sql.prepare('UPDATE tenka_battle_events SET result_json=? WHERE id=?').run(JSON.stringify(first),first.id);
 for(let i=0;i<10;i++){h.now+=1;await start(h,op);}
 const current=await view(h,op);assert.equal(current.history.length,10);assert(!current.history.some(e=>e.id===first.id));
 h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(players[0].user.id);
 const recovered=(await start(h,op,body)).data;assert(recovered.idempotent);assert.equal(recovered.tenkaBattle.canManage,false);assert.deepEqual(frontend.SengokuTenkaBattle.cleanEvent(recovered.event),frontend.SengokuTenkaBattle.cleanEvent(first));assert(frontend.SengokuTenkaBattle.cleanEvent(recovered.event));assert.equal(count(h,'tenka_battle_events'),11);
});

await scope('concurrent starts from one reviewed ranking admit exactly one immutable tournament',async h=>{
 const op=await operator(h);await roster(h);const body=await bodyFor(h,op);
 const replies=await Promise.all([start(h,op,body,null),start(h,op,{...body,requestId:uid('other-')},null)]);
 assert.equal(replies.filter(r=>r.response.status===200).length,1);assert.equal(replies.filter(r=>r.response.status===409).length,1);assert.equal(count(h,'tenka_battle_events'),1);assert.equal(count(h,'tenka_battle_participants'),4);assert.equal(count(h,'tenka_battle_requests'),1);
});

await scope('admission rechecks every army and operator term at the exact commit boundary',async h=>{
 const op=await operator(h),players=await roster(h),body=await bodyFor(h,op);let fired=false;
 h.beforeBatch=statements=>{if(!fired&&statements.some(s=>s.sql.startsWith('INSERT INTO tenka_battle_requests'))){fired=true;const s=save(h,players[3]);s.state.troops+=1;setSave(h,players[3],s);}};
 await start(h,op,body,409);assert(fired);assert.equal(count(h,'tenka_battle_events'),0);h.beforeBatch=null;
 const retry=await bodyFor(h,op);fired=false;h.beforeBatch=statements=>{if(!fired&&statements.some(s=>s.sql.startsWith('INSERT INTO tenka_battle_requests'))){fired=true;h.sql.prepare("UPDATE settings SET value=? WHERE key='adminUserId'").run(players[0].user.id);}};
 await start(h,op,retry,409);assert(fired);assert.equal(count(h,'tenka_battle_requests'),0);assert.equal(count(h,'shogunate_rights'),0);
});

await scope('the winner appoints only places two to four under each own base title and never relocates them',async h=>{
 const op=await operator(h),players=await roster(h),outsider=await player(h,'圏外',100),old=government(h,outsider);
 h.sql.prepare("INSERT INTO shogunate_gosanke_members(government_id,house,user_id,appointed_at,term_id) VALUES(?,'owari',?,?,?)").run(old,players[0].user.id,h.now,uid('term-'));
 const originals=players.map(p=>row(h,p)),e=(await start(h,op)).data.event,winner=players.find(p=>p.user.id===e.winnerId),root='/shogunate/gosanke';
 assert.equal(count(h,'shogunate_gosanke_members'),0);assert(h.sql.prepare('SELECT id FROM shogunate_rights WHERE id=?').get(old));
 let g=(await h.api(root+'?governmentId='+e.governmentId,{token:winner.token})).data.gosanke;
 assert(frontend.SengokuGosanke.cleanData(g),'actual tournament appointments pass browser contract');assert.equal(g.candidateSource,'tenka-battle');assert.equal(g.eligibilityEventId,e.id);assert.deepEqual(new Set(g.candidates.map(p=>p.id)),new Set(e.standings.slice(1).map(p=>p.playerId)));
 assert(g.candidates.every(p=>p.title==='御三家・'+p.baseName));
 const request=(house,target)=>({governmentId:e.governmentId,house,targetPlayerId:target,expectedRevision:g.revision,requestId:uid('appoint-')});
 await h.api(root+'/appoint',post(winner,request('owari',outsider.user.id),403));
 for(const [i,person]of e.standings.slice(1).entries()){
  await h.api(root+'/appoint',post(winner,request(['owari','kii','mito'][i],person.playerId)));
  g=(await h.api(root+'?governmentId='+e.governmentId,{token:winner.token})).data.gosanke;
 }
 assert.equal(g.members.length,3);for(const m of g.members)assert.equal(m.title,'御三家・'+m.baseName);
 const member=players.find(p=>p.user.id===e.standings[1].playerId),delegated=(await h.api('/shogunate/governance?governmentId='+e.governmentId,{token:member.token})).data.governance;assert.equal(delegated.role,'gosanke');assert.equal(delegated.governanceTitle,g.members.find(m=>m.playerId===member.user.id).title);
 await h.api(root+'/dismiss',post(member,{governmentId:e.governmentId,house:g.members[0].house,targetPlayerId:g.members[0].playerId,expectedRevision:g.revision,requestId:uid('forged-')},403));
 for(const [i,p]of players.entries())assert.deepEqual(row(h,p),originals[i]);
 const act={governmentId:e.governmentId,membershipTerm:delegated.membershipTerm,kind:'project',targetId:'granary',day:delegated.calendar.day,governanceRevision:delegated.revision,requestId:uid('governance-'),deviceId:member.deviceId,expectedRevision:row(h,member).revision};
 const applied=(await h.api('/shogunate/governance/action',post(member,act))).data;assert.equal(applied.receipt.governanceTitle,delegated.governanceTitle);assert.equal(applied.governance.history[0].governanceTitle,delegated.governanceTitle);assert.equal(save(h,member).state.home,e.standings.find(s=>s.playerId===member.user.id).baseId);
 h.now=e.expiresAt;assert.equal((await h.api(root+'?governmentId='+e.governmentId,{token:winner.token})).data.gosanke.available,false);
});

await scope('a rejected event insert rolls back receipt, offices and tournament revision together',async h=>{
 const op=await operator(h);await roster(h);h.sql.exec("CREATE TRIGGER tenka_test_abort BEFORE INSERT ON tenka_battle_events BEGIN SELECT RAISE(ABORT,'fixture'); END");
 await start(h,op,null,500);for(const table of ['tenka_battle_events','tenka_battle_requests','tenka_battle_participants','shogunate_rights'])assert.equal(count(h,table),0);assert.equal(h.sql.prepare('SELECT revision FROM tenka_battle_state').get().revision,0);
});

const pure=[1,2,3,4].map(seed=>({seed,playerId:'player-'+seed,name:'領主'+seed,combatPower:100,baseId:'kiyosu',baseName:'清洲城'}));
assert.deepEqual(resolveTenkaTournament(pure,()=>.5).standings.map(s=>s.playerId),['player-1','player-2','player-3','player-4']);
const journal=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url))),migrations=journal.entries.map(e=>readFileSync(new URL('./drizzle/'+e.tag+'.sql',import.meta.url),'utf8'));
const unique=[...new Map(tournamentStatements.map(s=>[s.sql,s])).values()];
const checked=spawnSync('python3',['-c',`import json,sqlite3,sys
p=json.load(sys.stdin);db=sqlite3.connect(':memory:')
for sql in p['migrations']:db.executescript(sql)
for key,value in {'SQLITE_LIMIT_EXPR_DEPTH':100,'SQLITE_LIMIT_COMPOUND_SELECT':5,'SQLITE_LIMIT_VARIABLE_NUMBER':100,'SQLITE_LIMIT_SQL_LENGTH':100000,'SQLITE_LIMIT_FUNCTION_ARG':32,'SQLITE_LIMIT_COLUMN':100,'SQLITE_LIMIT_LENGTH':2000000}.items():db.setlimit(getattr(sqlite3,key),value)
for s in p['statements']:
 try:db.execute('EXPLAIN '+s['sql'],s['params']).fetchall()
 except Exception as e:raise RuntimeError(str(e)+' SQL '+str(len(s['sql']))+' chars: '+s['sql'][:110]) from e
print(len(p['statements']))`],{input:JSON.stringify({migrations,statements:unique}),encoding:'utf8',maxBuffer:4000000});
assert.equal(checked.status,0,checked.stderr||checked.error?.message);
console.log(`PASS ${passed} tournament API scenarios, ${calls} API calls, ${maxBindings} bindings max; ${checked.stdout.trim()} distinct statements compile under D1 limits.`);
}finally{globalThis.fetch=originalFetch;}
