-- National public works belong to the shared world, not an uploaded campaign.
-- The first paid action creates the singleton; reads never seed or alter it.
CREATE TABLE national_infrastructure_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  commit_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE national_infrastructure_requests (
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('build', 'renew')),
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  commit_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (actor_id, request_id)
);
--> statement-breakpoint
CREATE INDEX national_infrastructure_requests_history
  ON national_infrastructure_requests(created_at DESC, actor_id, request_id);
--> statement-breakpoint
CREATE INDEX national_infrastructure_clock_history
  ON muromachi_clock_events(real_ms DESC, revision DESC);
--> statement-breakpoint
-- Retain the initial epoch before the first pause/speed change as well as the
-- NEW epochs already recorded by muromachi_clock_update. This trigger has no
-- effect until a real clock update occurs after this migration is applied.
CREATE TRIGGER national_infrastructure_clock_previous BEFORE UPDATE ON world_clock
BEGIN
  INSERT INTO muromachi_clock_events(revision,real_ms,elapsed_ms,running,speed)
    VALUES(OLD.revision,OLD.anchor_real_ms,OLD.base_elapsed_ms,OLD.running,OLD.speed)
    ON CONFLICT(revision) DO NOTHING;
END;
