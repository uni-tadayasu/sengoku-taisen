-- Schema only. A primary-operator-confirmed recovery issues a short-lived,
-- one-use pairing code without updating any player, role or game save.
CREATE TABLE cloistered_recovery_requests (
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 succession_id TEXT NOT NULL,
 holder_source TEXT NOT NULL CHECK(holder_source IN ('succession','interim')),
 ordained_at INTEGER NOT NULL CHECK(ordained_at>=0),
 actor_admin_updated_at INTEGER NOT NULL CHECK(actor_admin_updated_at>=0),
 actor_moderation_epoch INTEGER NOT NULL CHECK(actor_moderation_epoch>=0),
 actor_expulsion_epoch INTEGER NOT NULL CHECK(actor_expulsion_epoch>=0),
 target_moderation_epoch INTEGER NOT NULL CHECK(target_moderation_epoch>=0),
 target_expulsion_epoch INTEGER NOT NULL CHECK(target_expulsion_epoch>=0),
 created_at INTEGER NOT NULL CHECK(created_at>=0),
 expires_at INTEGER NOT NULL CHECK(expires_at=created_at+600000),
 commit_token TEXT NOT NULL UNIQUE,
 code_hash TEXT NOT NULL UNIQUE CHECK(length(code_hash)=64),
 redeemed_at INTEGER CHECK(redeemed_at IS NULL OR redeemed_at>=created_at),
 PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE INDEX cloistered_recovery_target_idx ON cloistered_recovery_requests(target_id,created_at);
--> statement-breakpoint
-- Removing an actor/target (including permanent-deletion processing) must
-- never leave a recovery code that could be mistaken for ordinary pairing.
CREATE TRIGGER cloistered_recovery_delete_code BEFORE DELETE ON cloistered_recovery_requests
BEGIN
 DELETE FROM pairing_codes WHERE code_hash=OLD.code_hash;
END;
