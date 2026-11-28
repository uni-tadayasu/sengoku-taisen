-- Preserve every immutable v1 receipt while admitting explicit v2 project
-- actions. Account JSON is upgraded only with its next successful transaction.
CREATE TABLE insei_requests_next (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  succession_id TEXT NOT NULL CHECK(length(succession_id) > 0),
  claim_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('policy','duty','decree','project')),
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  commit_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL CHECK(created_at >= 0),
  protocol_version INTEGER NOT NULL DEFAULT 1 CHECK(protocol_version IN (1,2)),
  PRIMARY KEY(actor_id,request_id),
  UNIQUE(actor_id,claim_key)
);
--> statement-breakpoint
INSERT INTO insei_requests_next(actor_id,request_id,succession_id,claim_key,kind,request_hash,result_json,commit_token,created_at,protocol_version)
 SELECT actor_id,request_id,succession_id,claim_key,kind,request_hash,result_json,commit_token,created_at,1 FROM insei_requests;
--> statement-breakpoint
DROP TABLE insei_requests;
--> statement-breakpoint
ALTER TABLE insei_requests_next RENAME TO insei_requests;
--> statement-breakpoint
CREATE INDEX insei_history ON insei_requests(actor_id,created_at DESC,request_id DESC);
--> statement-breakpoint
CREATE INDEX insei_publications ON insei_requests(kind,created_at DESC,actor_id DESC,request_id DESC);
