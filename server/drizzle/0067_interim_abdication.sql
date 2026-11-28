-- A regent-backed abdication does not invent a successor account. Its
-- immutable receipt is separate from certified, named imperial successions.
CREATE TABLE court_interim_abdication_requests (
 actor_id TEXT NOT NULL REFERENCES users(id),
 request_id TEXT NOT NULL,
 regent_id TEXT NOT NULL REFERENCES users(id),
 regent_appointment_token TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 commit_token TEXT NOT NULL UNIQUE,
 source_appointment_token TEXT NOT NULL UNIQUE,
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),
 created_at INTEGER NOT NULL CHECK(created_at>=0),
 PRIMARY KEY(actor_id,request_id),
 CHECK(actor_id<>regent_id)
);
--> statement-breakpoint
CREATE TABLE court_interim_retirements (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 succession_id TEXT NOT NULL UNIQUE REFERENCES court_interim_abdication_requests(commit_token),
 retired_at INTEGER NOT NULL CHECK(retired_at>=0)
);
--> statement-breakpoint
CREATE TABLE court_interim_ordination_requests (
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 succession_id TEXT NOT NULL UNIQUE REFERENCES court_interim_abdication_requests(commit_token),
 request_hash TEXT NOT NULL,
 commit_token TEXT NOT NULL UNIQUE,
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),
 created_at INTEGER NOT NULL CHECK(created_at>=0),
 PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE TABLE court_provisional_emperor (
 id INTEGER PRIMARY KEY CHECK(id=1),
 abdication_id TEXT NOT NULL UNIQUE REFERENCES court_interim_abdication_requests(commit_token),
 established_at INTEGER NOT NULL CHECK(established_at>=0)
);
--> statement-breakpoint
-- New receipts get one order across both ledgers. Existing history is read
-- directly, with no migration-time player rewrite or backfill.
CREATE TABLE court_retirement_event_order (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 succession_id TEXT NOT NULL UNIQUE,
 source TEXT NOT NULL CHECK(source IN ('succession','interim'))
);
--> statement-breakpoint
CREATE TRIGGER court_retirement_succession_order AFTER INSERT ON court_succession_requests
BEGIN INSERT INTO court_retirement_event_order(succession_id,source) VALUES(NEW.commit_token,'succession'); END;
--> statement-breakpoint
CREATE TRIGGER court_retirement_interim_order AFTER INSERT ON court_interim_abdication_requests
BEGIN INSERT INTO court_retirement_event_order(succession_id,source) VALUES(NEW.commit_token,'interim'); END;
--> statement-breakpoint
CREATE VIEW court_retirement_history AS
SELECT s.actor_id,s.commit_token,s.created_at,s.source_appointment_token,s.target_id,'succession' AS source,
 COALESCE(o.id,0) AS event_order,s.rowid AS legacy_order
FROM court_succession_requests s LEFT JOIN court_retirement_event_order o ON o.succession_id=s.commit_token AND o.source='succession'
UNION ALL
SELECT s.actor_id,s.commit_token,s.created_at,s.source_appointment_token,NULL AS target_id,'interim' AS source,
 COALESCE(o.id,0) AS event_order,s.rowid AS legacy_order
FROM court_interim_abdication_requests s LEFT JOIN court_retirement_event_order o ON o.succession_id=s.commit_token AND o.source='interim';
--> statement-breakpoint
DROP VIEW court_estate_current;
--> statement-breakpoint
DROP VIEW court_external_offices;
--> statement-breakpoint
DROP VIEW court_kyoto_offices;
--> statement-breakpoint
DROP VIEW court_retirement_holders;
--> statement-breakpoint
CREATE VIEW court_retirement_holders AS
SELECT r.user_id,u.name,r.succession_id,r.successor_id,r.retired_at,c.ordained_at,
 CASE WHEN c.user_id IS NULL THEN 'retired-emperor' ELSE 'cloistered-emperor' END AS kind,'succession' AS source
FROM court_retired_emperors r JOIN users u ON u.id=r.user_id
JOIN court_succession_requests s ON s.commit_token=r.succession_id AND s.actor_id=r.user_id AND s.target_id=r.successor_id
LEFT JOIN court_cloistered_emperors c ON c.user_id=r.user_id AND c.succession_id=r.succession_id
WHERE r.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id
  WHERE l.id=1 AND l.user_id=r.user_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at))
UNION ALL
SELECT r.user_id,u.name,r.succession_id,NULL AS successor_id,r.retired_at,o.created_at AS ordained_at,
 CASE WHEN o.actor_id IS NULL THEN 'retired-emperor' ELSE 'cloistered-emperor' END AS kind,'interim' AS source
FROM court_interim_retirements r JOIN users u ON u.id=r.user_id
JOIN court_interim_abdication_requests s ON s.commit_token=r.succession_id AND s.actor_id=r.user_id AND s.created_at=r.retired_at
LEFT JOIN court_interim_ordination_requests o ON o.actor_id=r.user_id AND o.succession_id=r.succession_id AND o.created_at>=r.retired_at
WHERE r.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id
  WHERE l.id=1 AND l.user_id=r.user_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at));
--> statement-breakpoint
CREATE VIEW court_kyoto_offices AS
SELECT user_id,CASE WHEN emperor=1 THEN 'emperor'
 WHEN merit>=2000 THEN 'sadaijin' WHEN merit>=1000 THEN 'udaijin'
 WHEN merit>=500 THEN 'naidaijin' WHEN merit>=200 THEN 'dainagon'
 WHEN merit>=50 THEN 'chunagon' ELSE 'sangi' END AS office_id
FROM (
 SELECT p.user_id,p.merit,EXISTS(SELECT 1 FROM court_leader l JOIN staff_members sm ON sm.user_id=l.user_id
  WHERE l.id=1 AND l.user_id=p.user_id AND l.term_id=COALESCE(sm.term_id,'legacy:'||sm.appointed_at)) AS emperor
 FROM court_rank_progress p
 WHERE p.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
  AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=p.user_id AND b.active=1)
) ranked
WHERE emperor=1 OR (NOT EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=ranked.user_id)
 AND NOT EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=ranked.user_id));
--> statement-breakpoint
CREATE VIEW court_external_offices AS
SELECT a.* FROM court_office_appointments a JOIN player_saves ps ON ps.user_id=a.user_id
WHERE NOT EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=a.user_id)
 AND NOT EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=a.user_id)
 AND a.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=a.user_id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM court_kyoto_offices k WHERE k.office_id=a.office_id)
 AND NOT EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=a.user_id)
 AND NOT EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=a.user_id)
 AND (CASE WHEN json_valid(ps.save_json) THEN json_extract(ps.save_json,'$.state.home') END) NOT IN ('edo','kyoto_gosho');
--> statement-breakpoint
CREATE VIEW court_estate_current AS
SELECT u.id AS user_id,
 CASE WHEN EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=u.id)
  THEN 'regent:'||(SELECT appointment_token FROM court_regent g WHERE g.id=1 AND g.user_id=u.id)
 WHEN EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=u.id)
  THEN 'member:'||(SELECT term_id FROM court_retained_memberships cm WHERE cm.user_id=u.id)
 WHEN EXISTS(SELECT 1 FROM court_external_offices o WHERE o.user_id=u.id)
  THEN 'office:'||(SELECT office_id||':'||appointment_token FROM court_external_offices o WHERE o.user_id=u.id)
 ELSE 'retired:'||(SELECT r.succession_id FROM court_retirement_holders r WHERE r.user_id=u.id) END AS authority_key
FROM users u JOIN (SELECT user_id FROM court_regent UNION SELECT user_id FROM court_office_appointments UNION SELECT user_id FROM court_retirement_holders UNION SELECT user_id FROM court_retained_memberships) candidates ON candidates.user_id=u.id
WHERE u.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND (NOT EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=u.id) OR EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id))
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)
 AND (EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=u.id)
  OR EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=u.id)
  OR EXISTS(SELECT 1 FROM court_external_offices o WHERE o.user_id=u.id)
  OR EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id));
--> statement-breakpoint
-- Both storage paths enforce one shared seat, including the same player.
DROP TRIGGER court_retirement_capacity_insert;
--> statement-breakpoint
CREATE TRIGGER court_retirement_capacity_insert BEFORE INSERT ON court_retired_emperors
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id<>NEW.user_id)
 OR EXISTS(SELECT 1 FROM court_interim_retirements WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
DROP TRIGGER court_retirement_capacity_update;
--> statement-breakpoint
CREATE TRIGGER court_retirement_capacity_update BEFORE UPDATE ON court_retired_emperors
WHEN ((NEW.succession_id<>OLD.succession_id OR NEW.user_id<>OLD.user_id OR NEW.successor_id<>OLD.successor_id)
 AND EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id<>NEW.user_id))
 OR EXISTS(SELECT 1 FROM court_interim_retirements WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_capacity_insert BEFORE INSERT ON court_interim_retirements
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id<>NEW.user_id)
 OR EXISTS(SELECT 1 FROM court_retired_emperors WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_capacity_update BEFORE UPDATE ON court_interim_retirements
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id<>NEW.user_id)
 OR EXISTS(SELECT 1 FROM court_retired_emperors WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_insert AFTER INSERT ON court_interim_retirements
BEGIN
 DELETE FROM court_office_appointments WHERE user_id=NEW.user_id;
 DELETE FROM court_regent WHERE user_id=NEW.user_id;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_update AFTER UPDATE ON court_interim_retirements
BEGIN
 DELETE FROM court_office_appointments WHERE user_id=NEW.user_id;
 DELETE FROM court_regent WHERE user_id=NEW.user_id;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_delete AFTER DELETE ON court_interim_retirements
BEGIN UPDATE court_office_state SET revision=revision+1 WHERE id=1; END;
--> statement-breakpoint
CREATE TRIGGER court_interim_crown_departure BEFORE DELETE ON court_leader
BEGIN
 DELETE FROM court_interim_retirements WHERE user_id=OLD.user_id
  AND NOT EXISTS(SELECT 1 FROM court_interim_abdication_requests s WHERE s.commit_token=court_interim_retirements.succession_id
   AND s.actor_id=OLD.user_id AND s.source_appointment_token=OLD.appointment_token);
END;
--> statement-breakpoint
CREATE TRIGGER court_interim_crown_replacement BEFORE UPDATE OF user_id,term_id,appointment_token ON court_leader
WHEN OLD.user_id<>NEW.user_id OR OLD.term_id<>NEW.term_id OR OLD.appointment_token<>NEW.appointment_token
BEGIN
 DELETE FROM court_interim_retirements WHERE user_id=OLD.user_id
  AND NOT EXISTS(SELECT 1 FROM court_interim_abdication_requests s WHERE s.commit_token=court_interim_retirements.succession_id
   AND s.actor_id=OLD.user_id AND s.source_appointment_token=OLD.appointment_token);
END;
--> statement-breakpoint
CREATE TRIGGER court_interim_coronation_insert AFTER INSERT ON court_leader
BEGIN
 DELETE FROM court_interim_retirements WHERE user_id=NEW.user_id;
 DELETE FROM court_provisional_emperor;
END;
--> statement-breakpoint
CREATE TRIGGER court_interim_coronation_update AFTER UPDATE OF user_id,term_id,appointment_token ON court_leader
BEGIN
 DELETE FROM court_interim_retirements WHERE user_id=NEW.user_id;
 DELETE FROM court_provisional_emperor;
END;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_staff_term BEFORE UPDATE OF term_id,appointed_at ON staff_members
WHEN COALESCE(OLD.term_id,'legacy:'||OLD.appointed_at)<>COALESCE(NEW.term_id,'legacy:'||NEW.appointed_at)
BEGIN
 DELETE FROM court_interim_retirements WHERE user_id=OLD.user_id
  AND EXISTS(SELECT 1 FROM court_leader l WHERE l.user_id=OLD.user_id)
  AND NOT EXISTS(SELECT 1 FROM court_leader l JOIN court_interim_abdication_requests s ON s.source_appointment_token=l.appointment_token
   WHERE l.user_id=OLD.user_id AND s.commit_token=court_interim_retirements.succession_id AND s.actor_id=OLD.user_id);
END;
