-- One operator-appointed Muromachi holder; immutable requests fence every mutation.
CREATE TABLE secondary_operator_state (
 id INTEGER PRIMARY KEY CHECK(id=1), user_id TEXT UNIQUE REFERENCES users(id),
 term_id TEXT, revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 appointed_by TEXT REFERENCES users(id), appointed_at INTEGER, updated_at INTEGER NOT NULL DEFAULT 0,
 CHECK((user_id IS NULL AND term_id IS NULL) OR (user_id IS NOT NULL AND term_id IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE secondary_role_requests (
 actor_id TEXT NOT NULL REFERENCES users(id),request_id TEXT NOT NULL,target_id TEXT NOT NULL REFERENCES users(id),
 action TEXT NOT NULL CHECK(action IN ('appoint','dismiss')),request_hash TEXT NOT NULL,commit_token TEXT NOT NULL UNIQUE,
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),created_at INTEGER NOT NULL,PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE TABLE secondary_campaign_backups (
 user_id TEXT PRIMARY KEY REFERENCES users(id),term_id TEXT NOT NULL,original_home TEXT NOT NULL,
 save_json TEXT NOT NULL CHECK(json_valid(save_json)),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE muromachi_requests (
 actor_id TEXT NOT NULL REFERENCES users(id),request_id TEXT NOT NULL,term_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('ritual','suppress','subjugate','ninja')),request_hash TEXT NOT NULL,
 commit_token TEXT NOT NULL UNIQUE,result_json TEXT NOT NULL CHECK(json_valid(result_json)),created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE TABLE muromachi_effects (
 id TEXT PRIMARY KEY REFERENCES muromachi_requests(commit_token),actor_id TEXT NOT NULL REFERENCES users(id),term_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN('ritual','suppression')),started_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,
 start_elapsed_ms INTEGER NOT NULL,end_elapsed_ms INTEGER NOT NULL,running INTEGER NOT NULL CHECK(running IN(0,1)),speed INTEGER NOT NULL,
 CHECK(expires_at>=started_at),CHECK(end_elapsed_ms>=start_elapsed_ms)
);
--> statement-breakpoint
CREATE TABLE muromachi_effect_targets (
 effect_id TEXT NOT NULL REFERENCES muromachi_effects(id),user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(effect_id,user_id)
);
--> statement-breakpoint
CREATE INDEX muromachi_effect_target_user ON muromachi_effect_targets(user_id,effect_id);
--> statement-breakpoint
CREATE TABLE muromachi_subjects (
 target_id TEXT PRIMARY KEY REFERENCES users(id),lord_id TEXT NOT NULL REFERENCES users(id),term_id TEXT NOT NULL,
 created_at INTEGER NOT NULL,request_token TEXT NOT NULL REFERENCES muromachi_requests(commit_token),CHECK(target_id<>lord_id)
);
--> statement-breakpoint
CREATE TABLE muromachi_clock_events (
 revision INTEGER PRIMARY KEY,real_ms INTEGER NOT NULL,elapsed_ms INTEGER NOT NULL,running INTEGER NOT NULL,speed INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER muromachi_clock_update AFTER UPDATE ON world_clock
BEGIN
 INSERT INTO muromachi_clock_events(revision,real_ms,elapsed_ms,running,speed) VALUES(NEW.revision,NEW.anchor_real_ms,NEW.base_elapsed_ms,NEW.running,NEW.speed) ON CONFLICT(revision) DO NOTHING;
 UPDATE muromachi_effects SET end_elapsed_ms=MAX(start_elapsed_ms,NEW.base_elapsed_ms+CASE WHEN NEW.running=1 THEN MAX(0,expires_at-NEW.anchor_real_ms)*NEW.speed ELSE 0 END) WHERE expires_at>NEW.anchor_real_ms;
END;
--> statement-breakpoint
DROP VIEW court_retirement_holders;
--> statement-breakpoint
CREATE VIEW court_retirement_holders AS
SELECT r.user_id,u.name,r.succession_id,r.successor_id,r.retired_at,c.ordained_at,
 CASE WHEN c.user_id IS NULL THEN 'retired-emperor' ELSE 'cloistered-emperor' END AS kind,'succession' AS source
FROM court_retired_emperors r JOIN users u ON u.id=r.user_id
JOIN court_succession_requests s ON s.commit_token=r.succession_id AND s.actor_id=r.user_id AND s.target_id=r.successor_id
LEFT JOIN court_cloistered_emperors c ON c.user_id=r.user_id AND c.succession_id=r.succession_id
WHERE NOT EXISTS(SELECT 1 FROM secondary_operator_state so WHERE so.user_id=r.user_id) AND r.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id
  WHERE l.id=1 AND l.user_id=r.user_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at))
UNION ALL
SELECT r.user_id,u.name,r.succession_id,NULL AS successor_id,r.retired_at,o.created_at AS ordained_at,
 CASE WHEN o.actor_id IS NULL THEN 'retired-emperor' ELSE 'cloistered-emperor' END AS kind,'interim' AS source
FROM court_interim_retirements r JOIN users u ON u.id=r.user_id
JOIN court_interim_abdication_requests s ON s.commit_token=r.succession_id AND s.actor_id=r.user_id AND s.created_at=r.retired_at
LEFT JOIN court_interim_ordination_requests o ON o.actor_id=r.user_id AND o.succession_id=r.succession_id AND o.created_at>=r.retired_at
WHERE NOT EXISTS(SELECT 1 FROM secondary_operator_state so WHERE so.user_id=r.user_id) AND r.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id
  WHERE l.id=1 AND l.user_id=r.user_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at))
UNION ALL
SELECT so.user_id,u.name,so.term_id AS succession_id,NULL AS successor_id,so.appointed_at AS retired_at,NULL AS ordained_at,'retired-emperor' AS kind,'secondary' AS source
FROM secondary_operator_state so JOIN users u ON u.id=so.user_id WHERE so.id=1;
--> statement-breakpoint
DROP TRIGGER court_retirement_capacity_insert;
--> statement-breakpoint
DROP TRIGGER court_retirement_capacity_update;
--> statement-breakpoint
DROP TRIGGER court_interim_retirement_capacity_insert;
--> statement-breakpoint
DROP TRIGGER court_interim_retirement_capacity_update;
--> statement-breakpoint
DROP TRIGGER court_cloistered_capacity_insert;
--> statement-breakpoint
DROP TRIGGER court_cloistered_capacity_update;
--> statement-breakpoint
CREATE TRIGGER court_retirement_capacity_insert BEFORE INSERT ON court_retired_emperors
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id) OR EXISTS(SELECT 1 FROM court_interim_retirements WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_retirement_capacity_update BEFORE UPDATE ON court_retired_emperors
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id) OR EXISTS(SELECT 1 FROM court_interim_retirements WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_capacity_insert BEFORE INSERT ON court_interim_retirements
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id) OR EXISTS(SELECT 1 FROM court_retired_emperors WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_capacity_update BEFORE UPDATE ON court_interim_retirements
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id) OR EXISTS(SELECT 1 FROM court_retired_emperors WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_cloistered_capacity_insert BEFORE INSERT ON court_cloistered_emperors
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='cloistered-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_CLOISTERED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_cloistered_capacity_update BEFORE UPDATE ON court_cloistered_emperors
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='cloistered-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_CLOISTERED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_ordination_capacity_insert BEFORE INSERT ON court_interim_ordination_requests
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='cloistered-emperor' AND user_id<>NEW.actor_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.actor_id)
BEGIN SELECT RAISE(ABORT,'COURT_CLOISTERED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_ordination_capacity_update BEFORE UPDATE ON court_interim_ordination_requests
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='cloistered-emperor' AND user_id<>NEW.actor_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.actor_id)
BEGIN SELECT RAISE(ABORT,'COURT_CLOISTERED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER secondary_capacity_insert BEFORE INSERT ON secondary_operator_state
WHEN NEW.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER secondary_capacity_update BEFORE UPDATE ON secondary_operator_state
WHEN NEW.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER secondary_term_ends AFTER UPDATE OF term_id ON secondary_operator_state
WHEN COALESCE(NEW.term_id,'')<>COALESCE(OLD.term_id,'')
BEGIN
 DELETE FROM muromachi_subjects WHERE lord_id=OLD.user_id AND term_id=OLD.term_id;
 UPDATE muromachi_effects SET expires_at=MAX(started_at,MIN(expires_at,NEW.updated_at)),
  end_elapsed_ms=MAX(start_elapsed_ms,MIN(end_elapsed_ms,COALESCE((SELECT base_elapsed_ms+CASE WHEN running=1 THEN MAX(0,NEW.updated_at-anchor_real_ms)*speed ELSE 0 END FROM world_clock WHERE id='world-v1'),end_elapsed_ms)))
  WHERE actor_id=OLD.user_id AND term_id=OLD.term_id;
END;

--> statement-breakpoint
ALTER TABLE voice_sessions ADD COLUMN secondary_term TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE court_reaccession_consents ADD COLUMN requester_secondary_term TEXT;
