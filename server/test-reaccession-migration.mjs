import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from './test-support.mjs';
const h=harness({throughMigration:74});
const apply=tag=>{for(const statement of readFileSync(new URL('./drizzle/'+tag+'.sql',import.meta.url),'utf8').split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))h.sql.exec(statement);};
const tables=['users','settings','staff_members','court_leader','court_succession_requests','court_retired_emperors','court_cloistered_emperors','court_retirement_event_order','player_saves','staff_base'];
const snapshot=()=>Object.fromEntries(tables.map(table=>[table,h.sql.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
const network=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Migration checks must not contact real services');};
try{
 for(const id of ['u_previous','u_successor','u_admin'])h.sql.prepare('INSERT INTO users(id,name,name_key,clan,token_hash,created_at,last_seen) VALUES(?,?,?,?,?,?,?)').run(id,id,id,'織田家',id,1,1);
 h.sql.prepare("INSERT INTO settings(key,value,updated_at) VALUES('adminUserId','u_admin',1) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").run();
 h.sql.prepare("INSERT INTO staff_members(user_id,appointed_by,appointed_at,term_id) VALUES('u_successor','u_admin',1,'current-term')").run();
 h.sql.prepare("INSERT INTO court_leader(id,user_id,term_id,appointment_token,appointed_by,updated_at) VALUES(1,'u_successor','current-term','current-crown','u_admin',1)").run();
 h.sql.prepare("INSERT INTO court_succession_requests VALUES('u_previous','old-request','u_successor','old-hash','old-succession','old-crown','{}',1)").run();
 h.sql.prepare("INSERT INTO court_retired_emperors VALUES('u_previous','old-succession','u_successor',1)").run();
 h.sql.prepare("INSERT INTO court_cloistered_emperors VALUES('u_previous','old-succession',2,1)").run();
 h.sql.prepare("INSERT INTO player_saves(user_id,save_json,revision,updated_at) VALUES('u_previous',?,7,2)").run(JSON.stringify(h.fresh()));
 const before=snapshot();
 await h.api('/health',{expected:503});
 h.sql.exec('BEGIN IMMEDIATE');apply('0075_retired_reaccession_consent');h.sql.exec('COMMIT');
 assert.deepEqual(snapshot(),before);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM court_reaccession_consents').get().n,0);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM court_reaccession_requests').get().n,0);assert.equal(h.sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type='trigger' AND name LIKE 'court_reaccession_%'").get().n,39);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log('PASS additive consent migration preserves existing crown, ordination, memberships, saves and shared development');
 await h.api('/health',{expected:503});console.log('PASS consent migration alone is not ready before notification destination migration');
 h.sql.exec('BEGIN IMMEDIATE');apply('0076_court_reaccession_notifications');h.sql.exec('COMMIT');assert.deepEqual(snapshot(),before);await h.api('/health',{expected:503});console.log('PASS consent and notification migrations remain unready before the onmyoji receipt ledger');
 h.sql.exec('BEGIN IMMEDIATE');apply('0077_insei_onmyoji');h.sql.exec('COMMIT');assert.deepEqual(snapshot(),before);assert.equal(h.sql.prepare('SELECT COUNT(*) n FROM insei_onmyoji_requests').get().n,0);await h.api('/health',{expected:503});console.log('PASS old negotiation admission guard does not advertise the expanded retirement capability');
 h.sql.exec('BEGIN IMMEDIATE');apply('0078_insei_negotiations');h.sql.exec('COMMIT');assert.deepEqual(snapshot(),before);await h.api('/health',{expected:503});console.log('PASS historical consent and negotiation schema remains unready before full-army reservation migration');
 // Preserve the historical 0075–0078 checks, then complete later journal
 // entries before asserting that the current Worker is fully ready.
 h.sql.exec('BEGIN IMMEDIATE');for(const entry of JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json',import.meta.url),'utf8')).entries.filter(entry=>entry.idx>78))apply(entry.tag);h.sql.exec('COMMIT');assert.deepEqual(snapshot(),before);assert.deepEqual(h.sql.prepare('PRAGMA foreign_key_check').all(),[]);const ready=(await h.api('/health')).data;assert.equal(ready.features.retiredReaccessionConsent,true);assert.equal(ready.features.independentSentoBase,true);assert.equal(ready.features.inseiOnmyoji,true);assert.equal(ready.features.inseiNegotiations,true);assert.equal(ready.features.fullArmyFieldAttacks,true);console.log('PASS ordered migrations preserve existing data and make the matching Worker ready');
 const trigger=h.sql.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='court_reaccession_cloistered_insert'").get().sql;h.sql.exec('DROP TRIGGER court_reaccession_cloistered_insert');await h.api('/health',{expected:503});h.sql.exec(trigger);await h.api('/health');console.log('PASS incomplete consent invalidation triggers fail health instead of advertising readiness');
 console.log(`PASS 7 reaccession migration scenarios, ${h.calls} local health requests`);
}finally{globalThis.fetch=network;h.close();}
