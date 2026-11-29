-- A common monotonic event clock protects all world-rule economy snapshots.
-- Target associations are separate so existing global event rows stay intact.
CREATE TABLE insei_player_rule_events (
 revision INTEGER PRIMARY KEY REFERENCES insei_world_rule_events(revision),
 target_user_id TEXT NOT NULL REFERENCES users(id)
);
--> statement-breakpoint
CREATE INDEX insei_player_rule_history ON insei_player_rule_events(target_user_id,revision);
--> statement-breakpoint
CREATE TABLE insei_player_rule_state (
 target_user_id TEXT PRIMARY KEY REFERENCES users(id),
 plan_id TEXT NOT NULL REFERENCES insei_world_rule_plans(plan_id),
 revision INTEGER NOT NULL REFERENCES insei_world_rule_events(revision),
 effective_elapsed_ms INTEGER NOT NULL CHECK(effective_elapsed_ms>=0),
 actor_id TEXT NOT NULL REFERENCES users(id),
 actor_name TEXT NOT NULL,
 actor_title TEXT NOT NULL,
 updated_at INTEGER NOT NULL CHECK(updated_at>=0)
);
