-- Add the three appointment seats without changing existing players or history.
CREATE TABLE shogunate_gosanke_rosters (
  government_id TEXT PRIMARY KEY REFERENCES shogunate_rights(id),
  revision INTEGER NOT NULL CHECK(revision >= 1)
);
--> statement-breakpoint
CREATE TABLE shogunate_gosanke_members (
  government_id TEXT NOT NULL REFERENCES shogunate_rights(id),
  house TEXT NOT NULL CHECK(house IN ('owari','kii','mito')),
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  appointed_at INTEGER NOT NULL,
  term_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(government_id,house)
);
--> statement-breakpoint
CREATE TRIGGER shogunate_gosanke_appoint AFTER INSERT ON shogunate_gosanke_members
BEGIN
  INSERT INTO shogunate_gosanke_rosters(government_id,revision) VALUES(NEW.government_id,1)
  ON CONFLICT(government_id) DO UPDATE SET revision=revision+1;
END;
--> statement-breakpoint
CREATE TRIGGER shogunate_gosanke_dismiss AFTER DELETE ON shogunate_gosanke_members
BEGIN
  UPDATE shogunate_gosanke_rosters SET revision=revision+1 WHERE government_id=OLD.government_id;
END;
--> statement-breakpoint
CREATE TRIGGER shogunate_gosanke_ban_insert AFTER INSERT ON player_bans WHEN NEW.active=1
BEGIN
  DELETE FROM shogunate_gosanke_members WHERE user_id=NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER shogunate_gosanke_ban_update AFTER UPDATE OF active ON player_bans WHEN NEW.active=1
BEGIN
  DELETE FROM shogunate_gosanke_members WHERE user_id=NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER shogunate_gosanke_expulsion_insert AFTER INSERT ON player_expulsions WHEN NEW.pending=1
BEGIN
  DELETE FROM shogunate_gosanke_members WHERE user_id=NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER shogunate_gosanke_expulsion_update AFTER UPDATE OF pending ON player_expulsions WHEN NEW.pending=1
BEGIN
  DELETE FROM shogunate_gosanke_members WHERE user_id=NEW.user_id;
END;
--> statement-breakpoint
CREATE TABLE shogunate_gosanke_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  government_id TEXT NOT NULL REFERENCES shogunate_rights(id),
  action TEXT NOT NULL CHECK(action IN ('appoint','dismiss')),
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  commit_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
-- Legacy rows retain their original owner/claim through COALESCE; no backfill.
ALTER TABLE shogunate_governance_requests ADD COLUMN owner_id TEXT REFERENCES users(id);
--> statement-breakpoint
ALTER TABLE shogunate_governance_requests ADD COLUMN owner_claim_key TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX shogunate_governance_shared_claim
ON shogunate_governance_requests(COALESCE(owner_id,actor_id),COALESCE(owner_claim_key,claim_key));
--> statement-breakpoint
CREATE INDEX shogunate_governance_owner_history
ON shogunate_governance_requests(COALESCE(owner_id,actor_id),created_at DESC,request_id DESC);
