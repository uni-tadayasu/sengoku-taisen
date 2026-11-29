-- Free-text plans keep the reviewed original and interpretation in a private
-- immutable content registry. Existing state/event/receipt rows remain intact.
CREATE TABLE insei_world_rule_plans (
  plan_id TEXT PRIMARY KEY CHECK(length(plan_id)=71 AND substr(plan_id,1,7)='custom_'),
  plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
  created_at INTEGER NOT NULL CHECK(created_at>=0)
);
--> statement-breakpoint
-- A successful interpretation spends account-owned authority once. Its private
-- immutable result authorizes later adoption; raw prose is never public history.
CREATE TABLE insei_interpretation_requests (
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  succession_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  plan_json TEXT NOT NULL CHECK(json_valid(plan_json)),
  authority_cost INTEGER NOT NULL CHECK(authority_cost BETWEEN 1 AND 4000),
  commit_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL CHECK(created_at>=0),
  PRIMARY KEY(actor_id, request_id)
);
