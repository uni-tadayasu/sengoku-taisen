-- Keep existing notification contents and sequence high-water marks while
-- allowing a recipient to open their retired-sovereign consent request.
-- Temporarily remove the dependent trigger so SQLite can validate the table
-- rename, then restore its original behavior without replaying any event.
DROP TRIGGER court_vassal_end_apply;
--> statement-breakpoint
CREATE TABLE notification_social_events_next (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT NOT NULL UNIQUE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 actor_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL,
 destination TEXT NOT NULL CHECK(destination IN ('friends','guild','trade','courtNegotiations','courtReaccession')),
 source_id TEXT NOT NULL DEFAULT '',
 subject_id TEXT NOT NULL DEFAULT '',
 source_revision INTEGER NOT NULL DEFAULT 0,
 guild_id TEXT REFERENCES guilds(id) ON DELETE CASCADE,
 audience TEXT NOT NULL CHECK(audience IN ('person','member','officer','owner')),
 role_stamp TEXT NOT NULL DEFAULT '',
 membership_epoch INTEGER,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 read_at INTEGER,
 push_eligible INTEGER NOT NULL DEFAULT 1 CHECK(push_eligible IN (0,1))
);
--> statement-breakpoint
INSERT INTO notification_social_events_next SELECT * FROM notification_social_events;
--> statement-breakpoint
UPDATE sqlite_sequence SET seq=MAX(seq,COALESCE((SELECT seq FROM sqlite_sequence WHERE name='notification_social_events'),0)) WHERE name='notification_social_events_next';
--> statement-breakpoint
INSERT INTO sqlite_sequence(name,seq) SELECT 'notification_social_events_next',seq FROM sqlite_sequence WHERE name='notification_social_events' AND NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='notification_social_events_next');
--> statement-breakpoint
DROP TABLE notification_social_events;
--> statement-breakpoint
ALTER TABLE notification_social_events_next RENAME TO notification_social_events;
--> statement-breakpoint
CREATE INDEX notification_social_unread ON notification_social_events(user_id,read_at,seq);
--> statement-breakpoint
CREATE INDEX notification_social_sender ON notification_social_events(actor_id,created_at,user_id);
--> statement-breakpoint
CREATE TRIGGER court_vassal_end_apply AFTER INSERT ON court_vassal_endings
BEGIN
 INSERT INTO notification_social_events(id,user_id,actor_id,kind,destination,source_id,subject_id,source_revision,audience,created_at,expires_at,push_eligible)
 SELECT 'court-vassal-ended:'||NEW.negotiation_id||':'||NEW.lord_id,NEW.lord_id,NEW.vassal_id,'court-vassal-ended','courtNegotiations',NEW.negotiation_id,NEW.vassal_id,0,'person',NEW.created_at,NEW.created_at+2592000000,1
 WHERE EXISTS(SELECT 1 FROM court_vassals v WHERE v.negotiation_id=NEW.negotiation_id AND v.lord_id=NEW.lord_id AND v.vassal_id=NEW.vassal_id)
 ON CONFLICT(id) DO NOTHING;
 INSERT INTO notification_social_events(id,user_id,actor_id,kind,destination,source_id,subject_id,source_revision,audience,created_at,expires_at,push_eligible)
 SELECT 'court-vassal-ended:'||NEW.negotiation_id||':'||NEW.vassal_id,NEW.vassal_id,NEW.lord_id,'court-vassal-ended','courtNegotiations',NEW.negotiation_id,NEW.vassal_id,0,'person',NEW.created_at,NEW.created_at+2592000000,1
 WHERE EXISTS(SELECT 1 FROM court_vassals v WHERE v.negotiation_id=NEW.negotiation_id AND v.lord_id=NEW.lord_id AND v.vassal_id=NEW.vassal_id)
 ON CONFLICT(id) DO NOTHING;
 DELETE FROM court_vassals WHERE negotiation_id=NEW.negotiation_id AND lord_id=NEW.lord_id AND vassal_id=NEW.vassal_id;
END;
