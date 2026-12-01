-- Production is observed from committed server saves, never a client counter.
-- Keep the previous snapshot until its exact elapsed interval has been replayed.
CREATE TABLE muromachi_production_state (
  source_id TEXT NOT NULL REFERENCES users(id),
  term_id TEXT NOT NULL,
  processed_elapsed_ms INTEGER NOT NULL CHECK(processed_elapsed_ms>=0),
  remainders_json TEXT NOT NULL DEFAULT '{}',
  last_distribution_json TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  commit_token TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(source_id,term_id)
);
--> statement-breakpoint
CREATE TABLE muromachi_production_segments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL REFERENCES users(id),
  term_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL,
  before_json TEXT NOT NULL,
  evidence_json TEXT,
  through_elapsed_ms INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE(source_id,term_id,source_revision)
);
--> statement-breakpoint
CREATE TABLE muromachi_production_pending (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  gold INTEGER NOT NULL DEFAULT 0 CHECK(gold BETWEEN 0 AND 100000000),
  rice INTEGER NOT NULL DEFAULT 0 CHECK(rice BETWEEN 0 AND 100000000),
  wood INTEGER NOT NULL DEFAULT 0 CHECK(wood BETWEEN 0 AND 100000000),
  stone INTEGER NOT NULL DEFAULT 0 CHECK(stone BETWEEN 0 AND 100000000),
  magatama INTEGER NOT NULL DEFAULT 0 CHECK(magatama BETWEEN 0 AND 100000000),
  revision INTEGER NOT NULL DEFAULT 0,
  claim_token TEXT,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER muromachi_production_capture
AFTER UPDATE OF save_json ON player_saves
WHEN NEW.revision>OLD.revision AND CASE WHEN json_valid(OLD.save_json) AND json_valid(NEW.save_json) THEN
  json_extract(OLD.save_json,'$.game')='sengoku-tento'
  AND json_extract(OLD.save_json,'$.state.home')='muromachi_dono'
  AND json_extract(OLD.save_json,'$.state.worldClock.id')='world-v1'
  AND json_extract(NEW.save_json,'$.state.worldClock.id')='world-v1'
  AND json_type(OLD.save_json,'$.state.worldClock.elapsedMs')='integer'
  AND json_type(NEW.save_json,'$.state.worldClock.elapsedMs')='integer'
  AND json_extract(NEW.save_json,'$.state.worldClock.elapsedMs')>json_extract(OLD.save_json,'$.state.worldClock.elapsedMs')
  ELSE 0 END
BEGIN
  -- Initialize an existing holder at the first post-release commit's current
  -- world time. Schema deployment never backfills an old offline interval.
  INSERT OR IGNORE INTO muromachi_production_state(source_id,term_id,processed_elapsed_ms,updated_at)
  SELECT NEW.user_id,so.term_id,w.base_elapsed_ms+CASE WHEN w.running=1 THEN MAX(0,NEW.updated_at-w.anchor_real_ms)*w.speed ELSE 0 END,NEW.updated_at
  FROM secondary_operator_state so JOIN world_clock w ON w.id='world-v1'
  WHERE so.id=1 AND so.user_id=NEW.user_id AND so.term_id IS NOT NULL;
  INSERT OR IGNORE INTO muromachi_production_segments(source_id,term_id,source_revision,before_json,evidence_json,through_elapsed_ms,created_at)
  SELECT NEW.user_id,so.term_id,NEW.revision,OLD.save_json,
    json_object('before',json_extract(OLD.save_json,'$.productionEvidence'),'after',json_extract(NEW.save_json,'$.productionEvidence'),'fromElapsedMs',json_extract(OLD.save_json,'$.state.worldClock.elapsedMs'),'client',COALESCE(json_extract(NEW.save_json,'$.productionSource')='sync',0),
      'end',json_object('gold',json_extract(NEW.save_json,'$.state.resources.gold'),'rice',json_extract(NEW.save_json,'$.state.resources.rice'),'wood',json_extract(NEW.save_json,'$.state.resources.wood'),'stone',json_extract(NEW.save_json,'$.state.resources.stone'),'magatama',json_extract(NEW.save_json,'$.state.magatama'))),
    json_extract(NEW.save_json,'$.state.worldClock.elapsedMs'),NEW.updated_at
  FROM secondary_operator_state so WHERE so.id=1 AND so.user_id=NEW.user_id AND so.term_id IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM player_bans WHERE user_id=NEW.user_id AND active=1)
    AND NOT EXISTS(SELECT 1 FROM player_expulsions WHERE user_id=NEW.user_id AND pending=1);
END;
