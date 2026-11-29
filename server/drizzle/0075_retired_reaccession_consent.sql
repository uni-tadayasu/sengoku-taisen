-- Consent is an additive ledger. Creating an invitation never changes a
-- crown, membership, retirement, campaign or asset balance.
CREATE TABLE court_reaccession_consents (
 id TEXT PRIMARY KEY NOT NULL,
 source TEXT NOT NULL CHECK(source IN ('appointment','succession')),
 requester_id TEXT NOT NULL REFERENCES users(id),
 requester_name TEXT NOT NULL,
 requester_admin_stamp INTEGER NOT NULL,
 requester_moderation_epoch INTEGER NOT NULL,
 requester_expulsion_epoch INTEGER NOT NULL,
 target_id TEXT NOT NULL REFERENCES users(id),
 target_name TEXT NOT NULL,
 target_kind TEXT NOT NULL CHECK(target_kind IN ('retired-emperor','cloistered-emperor')),
 target_succession_id TEXT NOT NULL,
 target_retirement_source TEXT NOT NULL CHECK(target_retirement_source IN ('succession','interim')),
 target_retired_at INTEGER NOT NULL,
 target_ordained_at INTEGER,
 target_staff_term TEXT,
 target_retained_term TEXT,
 target_deputy_term TEXT,
 target_accession_term TEXT NOT NULL,
 target_moderation_epoch INTEGER NOT NULL,
 target_expulsion_epoch INTEGER NOT NULL,
 emperor_id TEXT REFERENCES users(id),
 emperor_name TEXT,
 emperor_term TEXT,
 emperor_token TEXT,
 provisional_token TEXT,
 nomination_id TEXT REFERENCES court_succession_nominations(id),
 nomination_revision INTEGER,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','cancelled','invalidated')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 created_at INTEGER NOT NULL,
 resolved_at INTEGER,
 resolved_by TEXT REFERENCES users(id),
 reason TEXT,
 invalidated_reason TEXT CHECK(invalidated_reason IN ('requester_changed','target_changed','emperor_changed','nomination_changed')),
 CHECK(requester_id<>target_id),
 CHECK((source='appointment' AND nomination_id IS NULL AND nomination_revision IS NULL)
  OR (source='succession' AND nomination_id IS NOT NULL AND nomination_revision IS NOT NULL)),
 CHECK((status='pending' AND revision=0 AND resolved_at IS NULL AND resolved_by IS NULL AND reason IS NULL)
  OR (status<>'pending' AND revision=1 AND resolved_at>=created_at)),
 CHECK(status<>'accepted' OR (resolved_by=target_id AND invalidated_reason IS NULL AND reason IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX court_reaccession_pending_idx ON court_reaccession_consents(status) WHERE status='pending';
--> statement-breakpoint
CREATE INDEX court_reaccession_target_idx ON court_reaccession_consents(target_id,created_at DESC,id);
--> statement-breakpoint
CREATE INDEX court_reaccession_requester_idx ON court_reaccession_consents(requester_id,created_at DESC,id);
--> statement-breakpoint
CREATE TABLE court_reaccession_requests (
 actor_id TEXT NOT NULL REFERENCES users(id),
 request_id TEXT NOT NULL,
 consent_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('create','accept','decline','cancel')),
 request_hash TEXT NOT NULL,
 commit_token TEXT NOT NULL UNIQUE,
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),
 created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,request_id)
);

--> statement-breakpoint
CREATE TRIGGER court_reaccession_crown_insert AFTER INSERT ON court_leader
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'emperor_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_provisional_insert AFTER INSERT ON court_provisional_emperor
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'emperor_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_admin_insert AFTER INSERT ON settings
WHEN NEW.key='adminUserId'
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'requester_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_staff_insert AFTER INSERT ON staff_members
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN target_id=NEW.user_id THEN 'target_changed' ELSE 'emperor_changed' END)
 WHERE status='pending' AND (target_id=NEW.user_id OR emperor_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_membership_insert AFTER INSERT ON court_retained_memberships
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_deputy_insert AFTER INSERT ON deputy_operator_state
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_retired_insert AFTER INSERT ON court_retired_emperors
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_cloistered_insert AFTER INSERT ON court_cloistered_emperors
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_interim_retired_insert AFTER INSERT ON court_interim_retirements
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_interim_ordained_insert AFTER INSERT ON court_interim_ordination_requests
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.actor_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_ban_insert AFTER INSERT ON player_bans
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN requester_id=NEW.user_id THEN 'requester_changed' WHEN emperor_id=NEW.user_id THEN 'emperor_changed' ELSE 'target_changed' END)
 WHERE status='pending' AND (requester_id=NEW.user_id OR target_id=NEW.user_id OR emperor_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_expulsion_insert AFTER INSERT ON player_expulsions
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN requester_id=NEW.user_id THEN 'requester_changed' WHEN emperor_id=NEW.user_id THEN 'emperor_changed' ELSE 'target_changed' END)
 WHERE status='pending' AND (requester_id=NEW.user_id OR target_id=NEW.user_id OR emperor_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_nomination_insert AFTER INSERT ON court_succession_nominations
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'nomination_changed')
 WHERE status='pending' AND (source='appointment' OR nomination_id=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_crown_update AFTER UPDATE OF user_id,term_id,appointment_token ON court_leader
WHEN OLD.user_id<>NEW.user_id OR OLD.term_id<>NEW.term_id OR OLD.appointment_token<>NEW.appointment_token
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'emperor_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_provisional_update AFTER UPDATE ON court_provisional_emperor
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'emperor_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_admin_update AFTER UPDATE OF value,updated_at ON settings
WHEN NEW.key='adminUserId' AND (OLD.value IS NOT NEW.value OR OLD.updated_at<>NEW.updated_at)
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'requester_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_staff_update AFTER UPDATE ON staff_members
WHEN COALESCE(OLD.term_id,'legacy:'||OLD.appointed_at)<>COALESCE(NEW.term_id,'legacy:'||NEW.appointed_at)
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN target_id=NEW.user_id THEN 'target_changed' ELSE 'emperor_changed' END)
 WHERE status='pending' AND (target_id=NEW.user_id OR emperor_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_membership_update AFTER UPDATE ON court_retained_memberships
WHEN OLD.term_id<>NEW.term_id
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_deputy_update AFTER UPDATE ON deputy_operator_state
WHEN OLD.user_id IS NOT NEW.user_id OR OLD.term_id IS NOT NEW.term_id
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.user_id OR target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_retired_update AFTER UPDATE ON court_retired_emperors
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_cloistered_update AFTER UPDATE ON court_cloistered_emperors
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_interim_retired_update AFTER UPDATE ON court_interim_retirements
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_interim_ordained_update AFTER UPDATE ON court_interim_ordination_requests
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=NEW.actor_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_ban_update AFTER UPDATE ON player_bans
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN requester_id=NEW.user_id THEN 'requester_changed' WHEN emperor_id=NEW.user_id THEN 'emperor_changed' ELSE 'target_changed' END)
 WHERE status='pending' AND (requester_id=NEW.user_id OR target_id=NEW.user_id OR emperor_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_expulsion_update AFTER UPDATE ON player_expulsions
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN requester_id=NEW.user_id THEN 'requester_changed' WHEN emperor_id=NEW.user_id THEN 'emperor_changed' ELSE 'target_changed' END)
 WHERE status='pending' AND (requester_id=NEW.user_id OR target_id=NEW.user_id OR emperor_id=NEW.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_nomination_update AFTER UPDATE ON court_succession_nominations
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'nomination_changed')
 WHERE status='pending' AND (source='appointment' OR nomination_id=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_crown_delete AFTER DELETE ON court_leader
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'emperor_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_provisional_delete AFTER DELETE ON court_provisional_emperor
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'emperor_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_admin_delete AFTER DELETE ON settings
WHEN OLD.key='adminUserId'
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'requester_changed')
 WHERE status='pending';
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_staff_delete AFTER DELETE ON staff_members
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN target_id=OLD.user_id THEN 'target_changed' ELSE 'emperor_changed' END)
 WHERE status='pending' AND (target_id=OLD.user_id OR emperor_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_membership_delete AFTER DELETE ON court_retained_memberships
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_deputy_delete AFTER DELETE ON deputy_operator_state
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_retired_delete AFTER DELETE ON court_retired_emperors
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_cloistered_delete AFTER DELETE ON court_cloistered_emperors
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_interim_retired_delete AFTER DELETE ON court_interim_retirements
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_interim_ordained_delete AFTER DELETE ON court_interim_ordination_requests
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'target_changed')
 WHERE status='pending' AND (target_id=OLD.actor_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_ban_delete AFTER DELETE ON player_bans
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN requester_id=OLD.user_id THEN 'requester_changed' WHEN emperor_id=OLD.user_id THEN 'emperor_changed' ELSE 'target_changed' END)
 WHERE status='pending' AND (requester_id=OLD.user_id OR target_id=OLD.user_id OR emperor_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_expulsion_delete AFTER DELETE ON player_expulsions
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,CASE WHEN requester_id=OLD.user_id THEN 'requester_changed' WHEN emperor_id=OLD.user_id THEN 'emperor_changed' ELSE 'target_changed' END)
 WHERE status='pending' AND (requester_id=OLD.user_id OR target_id=OLD.user_id OR emperor_id=OLD.user_id);
END;
--> statement-breakpoint
CREATE TRIGGER court_reaccession_nomination_delete AFTER DELETE ON court_succession_nominations
BEGIN
 UPDATE court_reaccession_consents SET invalidated_reason=COALESCE(invalidated_reason,'nomination_changed')
 WHERE status='pending' AND (source='appointment' OR nomination_id=OLD.id);
END;

