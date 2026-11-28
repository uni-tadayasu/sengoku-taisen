-- Insei progress and immutable receipts survive title changes. Active authority
-- is always rechecked against court_retirement_holders in the action commit.
CREATE TABLE insei_accounts (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  data_json TEXT NOT NULL CHECK(json_valid(data_json)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  commit_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL CHECK(updated_at >= 0)
);
--> statement-breakpoint
CREATE TABLE insei_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  succession_id TEXT NOT NULL CHECK(length(succession_id) > 0),
  claim_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('policy','duty','decree')),
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  commit_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL CHECK(created_at >= 0),
  PRIMARY KEY(actor_id,request_id),
  UNIQUE(actor_id,claim_key)
);
--> statement-breakpoint
CREATE INDEX insei_history ON insei_requests(actor_id,created_at DESC,request_id DESC);
--> statement-breakpoint
CREATE INDEX insei_publications ON insei_requests(kind,created_at DESC,actor_id DESC,request_id DESC);
