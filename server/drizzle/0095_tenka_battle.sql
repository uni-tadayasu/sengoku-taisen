-- Tournament history is retained when an account is anonymized. The government
-- identifier deliberately has no FK: removing a former winner's private rights
-- must not erase the other three participants' public results.
CREATE TABLE tenka_battle_state (
  id INTEGER PRIMARY KEY CHECK(id=1),
  revision INTEGER NOT NULL CHECK(revision>=0)
);
--> statement-breakpoint
INSERT INTO tenka_battle_state(id,revision) VALUES(1,0);
--> statement-breakpoint
CREATE TABLE tenka_battle_events (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id),
  government_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  result_json TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX tenka_battle_history ON tenka_battle_events(created_at DESC,id DESC);
--> statement-breakpoint
CREATE TABLE tenka_battle_participants (
  event_id TEXT NOT NULL REFERENCES tenka_battle_events(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  seed INTEGER NOT NULL CHECK(seed BETWEEN 1 AND 4),
  rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 4),
  PRIMARY KEY(event_id,user_id),
  UNIQUE(event_id,seed),
  UNIQUE(event_id,rank)
);
--> statement-breakpoint
CREATE TABLE tenka_battle_requests (
  actor_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  commit_token TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(actor_id,request_id)
);
