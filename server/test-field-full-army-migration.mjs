import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';

const tag='0079_field_full_army';
const parts=readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(sql=>sql.trim()).filter(Boolean);
const journal=JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url))).entries;
assert.equal(journal.filter(entry=>entry.tag===tag).length,1);
assert.equal(journal.find(entry=>entry.tag===tag).idx,79);
assert(journal.find(entry=>entry.idx===79).when>journal.find(entry=>entry.idx===78).when);

const h=harness({throughMigration:78}),db=h.sql;
const rows=table=>db.prepare('SELECT * FROM '+table+' ORDER BY 1').all();
const columns=['id','actor_id','request_id','kind','campaign_id','source_castle_id','target_castle_id','target_player_id','target_campaign_id','target_name','troops','food_cost','command_cost','departed_ms','arrives_ms','duration_ms','distance_km','status','request_hash','payload_json','result_json','commit_token','revision','created_at','updated_at'];
const march=(id,kind,status='resolved',troops=100000,actor='field')=>({
 id,actor_id:actor,request_id:'request-'+id,kind,campaign_id:'campaign-'+actor,
 source_castle_id:'kiyosu',target_castle_id:'inuyama',target_player_id:'target',
 target_campaign_id:'campaign-target',target_name:'保存される目標・犬山城',troops,
 food_cost:Math.ceil(troops*.3)+150,command_cost:1,departed_ms:1234,
 arrives_ms:2234,duration_ms:1000,distance_km:12.5,status,
 request_hash:'hash-'+id,payload_json:JSON.stringify({body:{troops},marker:{id},roll:.3456}),
 result_json:status==='marching'?null:JSON.stringify({message:'保存される戦報',battle:{won:status==='resolved'}}),
 commit_token:'commit-'+id,revision:status==='marching'?0:3,created_at:100,updated_at:500
});
const insert=row=>db.prepare('INSERT INTO battle_marches('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')').run(...columns.map(key=>row[key]));
const indexes=()=>db.prepare("SELECT name,sql FROM sqlite_master WHERE type='index' AND tbl_name='battle_marches' AND sql IS NOT NULL ORDER BY name").all();
const unrelated=()=>({users:rows('users'),saves:rows('player_saves'),units:rows('alliance_units'),operations:rows('alliance_operations'),triggers:db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name").all()});
try{
 for(const id of ['field','rally','castle','branch','roaming','target','cascade']){
  db.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,1,1)').run(id,id,id,'織田家','token-'+id);
  db.prepare('INSERT INTO player_saves(user_id,save_json,revision,updated_at) VALUES(?,?,4,10)').run(id,JSON.stringify({state:{troops:25,resources:{gold:10000,rice:20000},march:{id:'active-'+id,kind:id}}}));
 }
 for(const kind of ['field','rally','castle','branch','roaming']){
  insert(march('active-'+kind,kind,'marching',kind==='field'?100000:1000000,kind));
  insert(march('resolved-'+kind,kind,'resolved',12345,kind));
  insert(march('cancelled-'+kind,kind,'cancelled',300,kind));
 }
 db.prepare("INSERT INTO alliance_operations(id,guild_id,creator_id,title,kind,target_player_id,castle_id,starts_at,expires_at,created_at,march_id) VALUES('operation','guild','rally','集結の保存','attack','target','inuyama',1,10000,1,'active-rally')").run();
 db.prepare("INSERT INTO alliance_units(id,guild_id,owner_id,owner_epoch,castle_id,operation_id,kind,state,troops,sent,expires_at,created_at,march_id) VALUES('unit','guild','rally',1,'inuyama','operation','rally','stationed',1000,1000,10000,1,'active-rally')").run();
 const incoming=[];
 for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())for(const fk of db.prepare('PRAGMA foreign_key_list('+JSON.stringify(name)+')').all())if(fk.table==='battle_marches')incoming.push(name);
 assert.deepEqual(incoming,[],'A table rebuild must not cascade-delete foreign-key dependents');
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='trigger' AND instr(sql,'battle_marches')>0").get().n,0);
 const before=rows('battle_marches'),beforeOther=unrelated(),beforeIndexes=indexes(),beforeSql=db.prepare("SELECT sql FROM sqlite_master WHERE name='battle_marches'").get().sql;
 assert.throws(()=>insert(march('old-overflow','field','resolved',1000001)),/CHECK constraint failed/);

 // Simulate a failed D1 migration batch after DROP, rename and index creation.
 db.exec('BEGIN IMMEDIATE');
 try{for(const sql of parts)db.exec(sql);db.exec('SELECT * FROM deliberate_missing_migration_fixture');assert.fail('Expected injected failure');}
 catch(error){assert.match(error.message,/no such table/);db.exec('ROLLBACK');}
 assert.deepEqual(rows('battle_marches'),before);
 assert.deepEqual(unrelated(),beforeOther);
 assert.deepEqual(indexes(),beforeIndexes);
 assert.equal(db.prepare("SELECT sql FROM sqlite_master WHERE name='battle_marches'").get().sql,beforeSql);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='battle_marches_next'").get().n,0);
 console.log('PASS failed migration rolls back table replacement, original rows, indexes and linked data');

 db.exec('BEGIN IMMEDIATE');try{for(const sql of parts)db.exec(sql);db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
 assert.deepEqual(rows('battle_marches'),before,'All statuses, kinds, reservations, random rolls and receipts survive byte-for-byte');
 assert.deepEqual(unrelated(),beforeOther,'Player resources, alliance references and unrelated triggers stay unchanged');
 assert.deepEqual(indexes(),beforeIndexes);
 assert.match(db.prepare("SELECT sql FROM sqlite_master WHERE name='battle_marches'").get().sql,/CONSTRAINT field_full_army_troops/);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='battle_marches_next'").get().n,0);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log('PASS migration preserves all existing in-flight and historical marches, indexes and alliance links');

 for(const kind of ['field','rally'])for(const troops of [1000001,100000000])insert(march('large-'+kind+'-'+troops,kind,'resolved',troops,kind));
 for(const kind of ['castle','branch','roaming']){
  insert(march('native-limit-'+kind,kind,'resolved',1000000,kind));
  assert.throws(()=>insert(march('native-overflow-'+kind,kind,'resolved',1000001,kind)),/CHECK constraint failed/);
 }
 for(const troops of [0,-1,100000001])for(const kind of ['field','rally'])assert.throws(()=>insert(march('invalid-'+kind+'-'+troops,kind,'resolved',troops,kind)),/CHECK constraint failed/);
 assert.throws(()=>insert(march('unknown-kind','invalid','resolved',1000)),/CHECK constraint failed/);
 assert.throws(()=>insert(march('duplicate-active','field','marching',10000000)),/UNIQUE constraint failed/);
 assert.throws(()=>insert({...march('duplicate-request','field'),request_id:'request-active-field'}),/UNIQUE constraint failed/);
 assert.throws(()=>insert(march('missing-owner','field','resolved',10000000,'missing')),/FOREIGN KEY constraint failed/);
 insert(march('cascade-test','field','resolved',10000000,'cascade'));
 db.prepare('DELETE FROM player_saves WHERE user_id=?').run('cascade');db.prepare('DELETE FROM users WHERE id=?').run('cascade');
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM battle_marches WHERE actor_id='cascade'").get().n,0);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log('PASS large PvP force limits, unchanged native limits, one-army lock, request uniqueness and actor cascade');
}finally{h.close();}
