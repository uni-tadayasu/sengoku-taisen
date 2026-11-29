-- Keep every in-flight reservation and historical receipt intact while lifting
-- the PvP force limit to the player's asset ceiling. Other march kinds retain
-- their existing 1,000,000 troop limit. No table references battle_marches and
-- no triggers attach to it; alliance march_id links keep the original IDs.
CREATE TABLE battle_marches_next (
 id TEXT PRIMARY KEY,
 actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('castle','branch','field','roaming','rally')),
 campaign_id TEXT NOT NULL,
 source_castle_id TEXT NOT NULL,
 target_castle_id TEXT NOT NULL,
 target_player_id TEXT,
 target_campaign_id TEXT,
 target_name TEXT NOT NULL,
 troops INTEGER NOT NULL CONSTRAINT field_full_army_troops CHECK(troops BETWEEN 1 AND CASE WHEN kind IN ('field','rally') THEN 100000000 ELSE 1000000 END),
 food_cost INTEGER NOT NULL CHECK(food_cost >= 0),
 command_cost INTEGER NOT NULL CHECK(command_cost BETWEEN 0 AND 1),
 departed_ms INTEGER NOT NULL CHECK(departed_ms >= 0),
 arrives_ms INTEGER NOT NULL CHECK(arrives_ms > departed_ms),
 duration_ms INTEGER NOT NULL CHECK(duration_ms > 0),
 distance_km REAL NOT NULL CHECK(distance_km >= 0),
 status TEXT NOT NULL DEFAULT 'marching' CHECK(status IN ('marching','resolved','cancelled')),
 request_hash TEXT NOT NULL,
 payload_json TEXT NOT NULL,
 result_json TEXT,
 commit_token TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 UNIQUE(actor_id,request_id)
);
--> statement-breakpoint
INSERT INTO battle_marches_next (
 id,actor_id,request_id,kind,campaign_id,source_castle_id,target_castle_id,
 target_player_id,target_campaign_id,target_name,troops,food_cost,command_cost,
 departed_ms,arrives_ms,duration_ms,distance_km,status,request_hash,payload_json,
 result_json,commit_token,revision,created_at,updated_at
)
 SELECT id,actor_id,request_id,kind,campaign_id,source_castle_id,target_castle_id,
 target_player_id,target_campaign_id,target_name,troops,food_cost,command_cost,
 departed_ms,arrives_ms,duration_ms,distance_km,status,request_hash,payload_json,
 result_json,commit_token,revision,created_at,updated_at FROM battle_marches;
--> statement-breakpoint
DROP TABLE battle_marches;
--> statement-breakpoint
ALTER TABLE battle_marches_next RENAME TO battle_marches;
--> statement-breakpoint
CREATE UNIQUE INDEX battle_marches_one_army ON battle_marches(actor_id) WHERE status='marching';
--> statement-breakpoint
CREATE INDEX battle_marches_due ON battle_marches(status,arrives_ms);
--> statement-breakpoint
CREATE INDEX battle_marches_history ON battle_marches(actor_id,created_at DESC);
