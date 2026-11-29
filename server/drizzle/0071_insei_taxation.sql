-- A separate immutable ledger keeps all existing insei action contracts and
-- receipts unchanged. Only a request ID is unique: taxation has no quota.
CREATE TABLE insei_tax_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  succession_id TEXT NOT NULL CHECK(length(succession_id) > 0),
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  commit_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL CHECK(created_at >= 0),
  PRIMARY KEY(actor_id,request_id)
);
--> statement-breakpoint
CREATE INDEX insei_tax_history ON insei_tax_requests(actor_id,created_at DESC,request_id DESC);
