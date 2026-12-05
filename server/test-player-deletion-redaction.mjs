import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {deletionSchema} from './player-deletion-schema.js';
import {preparePlayerDeletionRedaction} from './player-deletion-redaction.js';

const TARGET='u_11111111111111111111111111111111',OTHER='u_22222222222222222222222222222222';
const ALIAS='system:deleted-player:ffeeddccbbaa',NAME='同じ名前',LABEL='削除済みの領主';
const gateSql='EXISTS(SELECT 1 FROM deletion_test_gate WHERE nonce=?)',gateArgs=['confirmed'];
const quote=name=>'"'+name+'"';
const createSchema=deletionSchema.map(table=>'CREATE TABLE '+quote(table.name)+' ('+table.columns.map(column=>quote(column)+' TEXT').join(',')+')');
createSchema.push('CREATE TABLE deletion_test_gate(nonce TEXT)');
const sql=new DatabaseSync(':memory:');for(const query of createSchema)sql.exec(query);
const db={prepare(query){return{bind(...params){return{sql:query,params};}}}};
const statements=await preparePlayerDeletionRedaction({db},{targetId:TARGET,targetName:NAME,surrogateId:ALIAS,gateSql,gateArgs});
const tableStatement=(name)=>statements.filter(row=>row.sql.includes('UPDATE '+quote(name)+' SET '));
assert(statements.length>0);assert(statements.every(row=>row.params.length<=100&&row.sql.includes(gateSql)));
for(const name of ['player_saves','covert_states','branch_states'])assert.equal(tableStatement(name).length,0,name+' must not be rewritten');
assert.equal(tableStatement('staff_base').length,1,'Shared construction has one narrowly scoped starter-identity update');

const fixtures=[];
function insert(table,row){fixtures.push({table,row});sql.prepare('INSERT INTO '+quote(table)+' ('+Object.keys(row).map(quote).join(',')+') VALUES('+Object.keys(row).map(()=>'?').join(',')+')').run(...Object.values(row));}
const history={
 attackerPlayerId:OTHER,attackerName:NAME,defenderPlayerId:TARGET,defenderName:NAME,
 defenderAvatarVersion:'photo-secret',defenderAppearance:{badge:'personal'},
 user:{id:TARGET,name:NAME,avatarVersion:'portrait',evaluation:{score:20},appearance:{nameplate:'premium'},commander:{name:'個人編成'}},
 other:{id:OTHER,name:NAME,avatarVersion:'keep-portrait'},
 covertTarget:{kind:'player',playerId:TARGET,name:'清洲城',playerName:NAME,castleId:'kiyosu'},
 assignments:[{id:'task-1',playerId:TARGET,playerName:NAME,body:NAME+'へ連絡する',done:false}],
 playerIds:[OTHER,TARGET],text:NAME+'についての他者の原文',reason:NAME,body:TARGET,
 loot:{gold:140,wood:22},revision:3,
 nested:[{holder:{id:TARGET,name:NAME}}]
};
insert('field_requests',{actor_id:OTHER,request_id:'history',result_json:JSON.stringify(history)});
const battleId='fb_'+'a'.repeat(32);
insert('field_battles',{id:battleId,attacker_id:OTHER,defender_id:TARGET,result_json:JSON.stringify(history)});
insert('trades',{id:'trade',sender_id:TARGET,sender_name:NAME,recipient_id:OTHER,recipient_name:NAME,offer_json:'{"gold":50}'});
insert('court_reaccession_consents',{id:'consent',requester_id:OTHER,requester_name:NAME,target_id:TARGET,target_name:NAME,emperor_id:OTHER,emperor_name:NAME});
insert('battle_marches',{id:'live',status:'marching',target_player_id:TARGET,target_name:NAME+'・清洲城',payload_json:JSON.stringify({body:{targetPlayerId:TARGET},marker:{travel:{targetName:NAME}}})});
insert('battle_marches',{id:'history-march',status:'cancelled',target_player_id:TARGET,target_name:NAME+'・清洲城',payload_json:JSON.stringify({body:{targetPlayerId:TARGET},target:{id:TARGET,name:NAME}}),result_json:JSON.stringify({targetPlayerId:TARGET,targetName:NAME})});
insert('player_saves',{user_id:OTHER,save_json:JSON.stringify(history)});
const staffState={
 initial:{castleLevel:1,buildings:{farm:1}},castleLevel:4,buildings:{farm:5},
 jobs:[
  {jobId:'construction-target',kind:'building',id:'farm',targetLevel:6,startedElapsedMs:12,completesElapsedMs:5000,startedBy:{id:TARGET,name:NAME,termId:'original-staff-term'},cost:{gold:730,rice:50}},
  {jobId:'construction-other',kind:'castle',id:'castle',targetLevel:5,startedElapsedMs:20,completesElapsedMs:6000,startedBy:{id:OTHER,name:NAME,termId:'other-term'}},
  {jobId:'construction-without-name',kind:'building',id:'forge',targetLevel:2,completesElapsedMs:7000,startedBy:{id:TARGET,termId:'earlier-term'}}
 ],
 history:[{jobId:'past-construction',level:4,effectiveElapsedMs:10,startedBy:{id:TARGET,name:NAME}},{jobId:'other-past-construction',level:2,effectiveElapsedMs:8,startedBy:{id:OTHER,name:NAME}}],
 unrelated:{id:TARGET,name:NAME},createdElapsedMs:0,updatedElapsedMs:22
};
insert('staff_base',{id:'kyoto_gosho',state_json:JSON.stringify(staffState),revision:41,commit_token:'previous-construction-token',updated_at:123});
insert('messages',{id:'message',user_id:OTHER,body:NAME+' '+TARGET,mentions_json:JSON.stringify([TARGET,OTHER])});
insert('mail_campaigns',{id:'battle-mail',sender_id:OTHER,target_user_id:OTHER,request_id:'system:field:'+battleId+':attacker',body:NAME+'の清洲城へ出陣しました。\n結果：勝利。\n金銭140を獲得。'});
insert('mail_campaigns',{id:'operator-mail',sender_id:OTHER,target_user_id:OTHER,request_id:'user-message',body:NAME+'の清洲城へ出陣しました。\nこれは運営が書いた原文です。'});
const tournament={id:'tb_history',name:'天下分け目の合戦',governmentName:'天下分け目幕府',winnerId:TARGET,
 participants:[{seed:1,playerId:TARGET,name:NAME,totalTroops:12000,militaryPower:12000,combatPower:16000},{seed:2,playerId:OTHER,name:NAME,totalTroops:10000,militaryPower:10000,combatPower:14000}],
 matches:[{id:'final',round:'final',aId:TARGET,bId:OTHER,winnerId:TARGET,aPower:17000,bPower:15000},{id:'semifinal',round:'semifinal',aId:OTHER,bId:TARGET,winnerId:TARGET,aPower:12000,bPower:18000}],
 standings:[{rank:1,playerId:TARGET,name:NAME},{rank:2,playerId:OTHER,name:NAME}]};
insert('tenka_battle_events',{id:'tb_history',creator_id:OTHER,government_id:'sg_history',created_at:123,result_json:JSON.stringify(tournament)});
insert('tenka_battle_requests',{actor_id:OTHER,request_id:'start-history',event_id:'tb_history',result_json:JSON.stringify({eventId:'tb_history',requestId:'start-history',winnerId:TARGET,governmentId:'sg_history'})});
const before=()=>Object.fromEntries(['field_requests','field_battles','trades','court_reaccession_consents','battle_marches','player_saves','staff_base','messages','mail_campaigns','tenka_battle_events','tenka_battle_requests'].map(table=>[table,sql.prepare('SELECT * FROM '+quote(table)).all()]));
const original=JSON.stringify(before());
for(const query of statements)sql.prepare(query.sql).run(...query.params);
assert.equal(JSON.stringify(before()),original,'An unaccepted transaction cannot redact any content');

// The helper was prepared before this newer history value. Runtime JSON SQL
// must retain it, rather than overwriting with a stale preflight snapshot.
history.newerConcurrentField={troops:87,reason:'保持する最新の追記'};
sql.prepare('UPDATE field_requests SET result_json=? WHERE request_id=?').run(JSON.stringify(history),'history');
fixtures.find(item=>item.table==='field_requests').row.result_json=JSON.stringify(history);
staffState.buildings.warehouse=3;
sql.prepare('UPDATE staff_base SET state_json=? WHERE id=?').run(JSON.stringify(staffState),'kyoto_gosho');
fixtures.find(item=>item.table==='staff_base').row.state_json=JSON.stringify(staffState);
sql.exec("INSERT INTO deletion_test_gate VALUES('confirmed')");
sql.exec('BEGIN');for(const query of statements)sql.prepare(query.sql).run(...query.params);sql.exec('COMMIT');
const redacted=JSON.parse(sql.prepare('SELECT result_json FROM field_requests').get().result_json);
assert.equal(redacted.defenderPlayerId,ALIAS);assert.equal(redacted.defenderName,LABEL);assert.equal(redacted.defenderAvatarVersion,null);assert.equal(redacted.defenderAppearance,null);
assert.equal(redacted.attackerPlayerId,OTHER);assert.equal(redacted.attackerName,NAME);
assert.deepEqual(redacted.user,{id:ALIAS,name:LABEL,avatarVersion:null,evaluation:null,appearance:null,commander:null});
assert.deepEqual(redacted.other,history.other);assert.deepEqual(redacted.loot,history.loot);
assert.deepEqual(redacted.covertTarget,{kind:'player',playerId:ALIAS,name:'清洲城',playerName:LABEL,castleId:'kiyosu'});
assert.equal(redacted.assignments[0].playerId,ALIAS);assert.equal(redacted.assignments[0].playerName,LABEL);assert.equal(redacted.assignments[0].body,history.assignments[0].body);
assert.deepEqual(redacted.playerIds,[OTHER,ALIAS]);assert.equal(redacted.text,history.text);assert.equal(redacted.reason,NAME);assert.equal(redacted.body,TARGET);
assert.deepEqual(redacted.newerConcurrentField,history.newerConcurrentField);assert.equal(redacted.nested[0].holder.id,ALIAS);assert.equal(redacted.nested[0].holder.name,LABEL);
const trade=sql.prepare('SELECT * FROM trades').get();assert.equal(trade.sender_name,LABEL);assert.equal(trade.recipient_name,NAME);assert.equal(trade.offer_json,'{"gold":50}');
const consent=sql.prepare('SELECT * FROM court_reaccession_consents').get();assert.equal(consent.target_name,LABEL);assert.equal(consent.requester_name,NAME);assert.equal(consent.emperor_name,NAME);
const live=sql.prepare("SELECT * FROM battle_marches WHERE id='live'").get();assert.equal(live.target_player_id,TARGET);assert.equal(live.target_name,LABEL);assert.equal(live.payload_json,fixtures.find(item=>item.table==='battle_marches'&&item.row.id==='live').row.payload_json);
const oldMarch=JSON.parse(sql.prepare("SELECT payload_json FROM battle_marches WHERE id='history-march'").get().payload_json);assert.equal(oldMarch.body.targetPlayerId,ALIAS);assert.equal(oldMarch.target.name,LABEL);
assert.equal(sql.prepare('SELECT save_json FROM player_saves').get().save_json,fixtures.find(item=>item.table==='player_saves').row.save_json);
const staffRow=sql.prepare('SELECT * FROM staff_base').get(),expectedStaff=JSON.parse(JSON.stringify(staffState));
expectedStaff.jobs[0].startedBy.id=ALIAS;expectedStaff.jobs[0].startedBy.name=LABEL;expectedStaff.jobs[2].startedBy.id=ALIAS;
expectedStaff.history[0].startedBy.id=ALIAS;expectedStaff.history[0].startedBy.name=LABEL;
assert.deepEqual(JSON.parse(staffRow.state_json),expectedStaff,'Only matching job/history starter IDs/names change; amounts, jobs, timing, history entries, other identities and latest fields stay intact');
assert.equal(Number(staffRow.revision),42);assert.equal(staffRow.commit_token,ALIAS);assert.equal(Number(staffRow.updated_at),123);
assert.equal(sql.prepare('UPDATE staff_base SET state_json=?,revision=revision+1,commit_token=? WHERE id=? AND revision=?').run(JSON.stringify(staffState),'stale-completion','kyoto_gosho',41).changes,0,'A settlement prepared from the old revision cannot overwrite anonymized starters');
const message=sql.prepare('SELECT * FROM messages').get();assert.equal(message.body,NAME+' '+TARGET);assert.deepEqual(JSON.parse(message.mentions_json),[OTHER]);
assert.equal(sql.prepare("SELECT body FROM mail_campaigns WHERE id='battle-mail'").get().body,'削除済みの領主との合戦記録です。\n結果：勝利。\n金銭140を獲得。');
assert.equal(sql.prepare("SELECT body FROM mail_campaigns WHERE id='operator-mail'").get().body,fixtures.find(item=>item.row.id==='operator-mail').row.body);
const expectedTournament=JSON.parse(JSON.stringify(tournament));expectedTournament.winnerId=ALIAS;
for(const participant of [...expectedTournament.participants,...expectedTournament.standings])if(participant.playerId===TARGET){participant.playerId=ALIAS;participant.name=LABEL;}
for(const match of expectedTournament.matches)for(const key of ['aId','bId','winnerId'])if(match[key]===TARGET)match[key]=ALIAS;
assert.deepEqual(JSON.parse(sql.prepare('SELECT result_json FROM tenka_battle_events').get().result_json),expectedTournament,'Tournament ranks, match outcomes and troop counts survive identity redaction');
assert.deepEqual(JSON.parse(sql.prepare('SELECT result_json FROM tenka_battle_requests').get().result_json),{eventId:'tb_history',requestId:'start-history',winnerId:ALIAS,governmentId:'sg_history'});
const settled=JSON.stringify(before());for(const query of statements)sql.prepare(query.sql).run(...query.params);assert.equal(JSON.stringify(before()),settled,'Repeating the gated history cleanup is stable');
const historyOnly={...staffState,jobs:[staffState.jobs[1]]};
sql.prepare('UPDATE staff_base SET state_json=?,revision=80,commit_token=? WHERE id=?').run(JSON.stringify(historyOnly),'history-only-before','kyoto_gosho');
for(const query of tableStatement('staff_base'))sql.prepare(query.sql).run(...query.params);
const historyOnlyRow=sql.prepare('SELECT * FROM staff_base').get(),historyOnlyExpected=JSON.parse(JSON.stringify(historyOnly));historyOnlyExpected.history[0].startedBy.id=ALIAS;historyOnlyExpected.history[0].startedBy.name=LABEL;
assert.deepEqual(JSON.parse(historyOnlyRow.state_json),historyOnlyExpected);assert.equal(Number(historyOnlyRow.revision),81);assert.equal(historyOnlyRow.commit_token,ALIAS);

const migrations=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url))).entries.map(entry=>readFileSync(new URL('./drizzle/'+entry.tag+'.sql',import.meta.url),'utf8'));
const production=spawnSync('python3',['-c',`
import json,sqlite3,sys
p=json.load(sys.stdin)
limits={'SQLITE_LIMIT_EXPR_DEPTH':100,'SQLITE_LIMIT_COMPOUND_SELECT':5,'SQLITE_LIMIT_VARIABLE_NUMBER':100,'SQLITE_LIMIT_SQL_LENGTH':100000,'SQLITE_LIMIT_FUNCTION_ARG':32,'SQLITE_LIMIT_COLUMN':100,'SQLITE_LIMIT_LENGTH':2000000}
def restrict(db):
 for key,value in limits.items(): db.setlimit(getattr(sqlite3,key),value)
db=sqlite3.connect(':memory:')
for migration in p['migrations']: db.executescript(migration)
db.execute('CREATE TABLE deletion_test_gate(nonce TEXT)')
restrict(db)
for statement in p['statements']: db.execute('EXPLAIN '+statement['sql'],statement['params']).fetchall()
runtime=sqlite3.connect(':memory:')
for ddl in p['createSchema']: runtime.execute(ddl)
for fixture in p['fixtures']:
 row=fixture['row'];columns=list(row)
 runtime.execute('INSERT INTO "'+fixture['table']+'" ('+','.join('"'+x+'"' for x in columns)+') VALUES('+','.join('?' for _ in columns)+')',[row[x] for x in columns])
runtime.execute("INSERT INTO deletion_test_gate VALUES('confirmed')")
restrict(runtime)
for statement in p['statements']: runtime.execute(statement['sql'],statement['params'])
actual=json.loads(runtime.execute('SELECT result_json FROM field_requests').fetchone()[0])
assert actual==p['expected']
staff=runtime.execute('SELECT state_json,revision,commit_token FROM staff_base').fetchone()
assert json.loads(staff[0])==p['expectedStaff'] and int(staff[1])==42 and staff[2]==p['alias']
assert json.loads(runtime.execute('SELECT result_json FROM tenka_battle_events').fetchone()[0])==p['expectedTournament']
print(str(len(p['statements']))+' statements compile against all migrations and execute under D1 limits')
`],{input:JSON.stringify({migrations,createSchema,fixtures,statements,expected:redacted,expectedStaff,expectedTournament,alias:ALIAS}),encoding:'utf8',maxBuffer:4*1024*1024});
assert.equal(production.status,0,production.error?.message||production.stderr);
console.log('PASS exact identity redaction, untouched user prose and live player saves, shared construction starter references/revision fence, runtime concurrency, guarded retry, and generated mail boundaries');
console.log('PASS '+production.stdout.trim());
sql.close();
