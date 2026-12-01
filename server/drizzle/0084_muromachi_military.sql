CREATE TABLE muromachi_military_officers (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
  appointed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  appointed_term TEXT NOT NULL,
  appointed_at INTEGER,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX muromachi_military_active ON muromachi_military_officers(active,user_id);
--> statement-breakpoint
CREATE TABLE muromachi_military_requests (
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  term_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('appoint','dismiss')),
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  commit_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE INDEX muromachi_military_history ON muromachi_military_requests(actor_id,created_at DESC);
