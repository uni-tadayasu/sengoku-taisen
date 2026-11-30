-- Permanent account deletion receipts deliberately have no user FK: the
-- original player row is removed and only an opaque audit/idempotency key stays.
CREATE TABLE player_deletion_requests (
 actor_id TEXT NOT NULL,request_id TEXT NOT NULL,target_id TEXT NOT NULL UNIQUE,
 request_hash TEXT NOT NULL,commit_token TEXT NOT NULL UNIQUE,
 result_json TEXT NOT NULL CHECK(json_valid(result_json)),created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,request_id),CHECK(actor_id<>target_id)
);
--> statement-breakpoint
-- Transaction-local row marks are inserted and removed by the same D1 batch.
-- They never retain player content, even if a transaction fails.
CREATE TABLE player_deletion_rows (
 request_token TEXT NOT NULL REFERENCES player_deletion_requests(commit_token),
 table_name TEXT NOT NULL,row_id INTEGER NOT NULL,
 PRIMARY KEY(request_token,table_name,row_id)
);
--> statement-breakpoint
-- R2 and D1 have no shared transaction. Persist cleanup until deletion succeeds;
-- replaying the same deletion request retries the outstanding objects.
CREATE TABLE player_deletion_objects (
 request_token TEXT NOT NULL REFERENCES player_deletion_requests(commit_token),
 object_key TEXT NOT NULL,created_at INTEGER NOT NULL,
 PRIMARY KEY(request_token,object_key)
);
--> statement-breakpoint
-- Changing only a historical successor reference does not change a retirement
-- seat. Keep capacity enforcement for the fields that identify its holder/term.
DROP TRIGGER court_retirement_capacity_update;
--> statement-breakpoint
CREATE TRIGGER court_retirement_capacity_update BEFORE UPDATE OF user_id,succession_id ON court_retired_emperors
WHEN EXISTS(SELECT 1 FROM court_retirement_holders WHERE kind='retired-emperor' AND user_id<>NEW.user_id) OR EXISTS(SELECT 1 FROM secondary_operator_state WHERE user_id=NEW.user_id) OR EXISTS(SELECT 1 FROM court_interim_retirements WHERE user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'COURT_RETIRED_EMPEROR_OCCUPIED'); END;
