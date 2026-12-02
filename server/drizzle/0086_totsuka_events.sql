CREATE TABLE totsuka_events (
  event_id INTEGER PRIMARY KEY,
  organizer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  request_id TEXT NOT NULL,
  castle_id TEXT NOT NULL,
  started_elapsed_ms INTEGER NOT NULL CHECK (started_elapsed_ms >= 0),
  holder_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  acquired_elapsed_ms INTEGER,
  expires_elapsed_ms INTEGER,
  UNIQUE (organizer_id, request_id),
  CHECK ((acquired_elapsed_ms IS NULL AND expires_elapsed_ms IS NULL AND holder_id IS NULL)
    OR (acquired_elapsed_ms IS NOT NULL AND acquired_elapsed_ms >= started_elapsed_ms
      AND expires_elapsed_ms IS NOT NULL AND expires_elapsed_ms > acquired_elapsed_ms))
);
--> statement-breakpoint
CREATE INDEX totsuka_events_holder_idx ON totsuka_events(holder_id, expires_elapsed_ms)
  WHERE holder_id IS NOT NULL;
