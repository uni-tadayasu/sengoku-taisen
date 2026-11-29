-- An immutable receipt gates both personal balances in one D1 transaction.
CREATE TABLE insei_onmyoji_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  succession_id TEXT NOT NULL CHECK(length(succession_id)>0),
  target_user_id TEXT NOT NULL REFERENCES users(id),
  target_castle_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  commit_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL CHECK(created_at>=0),
  PRIMARY KEY(actor_id,request_id),
  CHECK(actor_id<>target_user_id)
);
--> statement-breakpoint
CREATE INDEX insei_onmyoji_history ON insei_onmyoji_requests(actor_id,created_at DESC,request_id DESC);
