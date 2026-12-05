-- The four powers are authorized by the current cloistered appointment.
-- Requests, curses, tax demands and their letters commit together.
CREATE TABLE cloistered_evil_requests (
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('curse','halve','tax','pay')),
 target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_hash TEXT NOT NULL,
 result_json TEXT NOT NULL,
 commit_token TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE TABLE cloistered_curses (
 id TEXT PRIMARY KEY,
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 succession_id TEXT NOT NULL,
 started_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 start_elapsed_ms INTEGER NOT NULL,
 end_elapsed_ms INTEGER NOT NULL CHECK(end_elapsed_ms=start_elapsed_ms+600000)
);
--> statement-breakpoint
CREATE INDEX cloistered_curses_target_idx ON cloistered_curses(target_id,end_elapsed_ms,start_elapsed_ms);
--> statement-breakpoint
CREATE TABLE cloistered_taxes (
 id TEXT PRIMARY KEY,
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 actor_name TEXT NOT NULL,
 target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 target_name TEXT NOT NULL,
 succession_id TEXT NOT NULL,
 campaign_id TEXT NOT NULL,
 amounts_json TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 due_at INTEGER NOT NULL CHECK(due_at=created_at+600000),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','fallen','cancelled')),
 settled_at INTEGER,
 castle_id TEXT,
 castle_name TEXT,
 result_json TEXT,
 commit_token TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX cloistered_taxes_pending_idx ON cloistered_taxes(target_id) WHERE status='pending';
--> statement-breakpoint
CREATE INDEX cloistered_taxes_due_idx ON cloistered_taxes(status,due_at);
--> statement-breakpoint
CREATE INDEX cloistered_taxes_actor_idx ON cloistered_taxes(actor_id,created_at);
