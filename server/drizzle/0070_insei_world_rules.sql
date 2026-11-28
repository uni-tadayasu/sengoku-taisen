-- World rules are a world-owned policy, independent of a holder's saved game.
-- Every adoption keeps its original receipt and effective clock boundary.
CREATE TABLE insei_world_rule_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  plan_id TEXT NOT NULL DEFAULT 'neutral',
  effective_elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK(effective_elapsed_ms >= 0),
  sealed_elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK(sealed_elapsed_ms >= 0),
  actor_id TEXT REFERENCES users(id),
  actor_name TEXT NOT NULL DEFAULT '',
  actor_title TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT 0 CHECK(updated_at >= 0)
);
--> statement-breakpoint
CREATE TABLE insei_world_rule_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  commit_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL CHECK(created_at >= 0),
  PRIMARY KEY(actor_id, request_id)
);
--> statement-breakpoint
CREATE TABLE insei_world_rule_events (
  revision INTEGER PRIMARY KEY CHECK(revision > 0),
  plan_id TEXT NOT NULL,
  effective_elapsed_ms INTEGER NOT NULL UNIQUE CHECK(effective_elapsed_ms >= 0),
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  created_at INTEGER NOT NULL CHECK(created_at >= 0)
);
--> statement-breakpoint
CREATE INDEX insei_world_rule_boundaries ON insei_world_rule_events(effective_elapsed_ms);
