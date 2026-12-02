CREATE TABLE edo_shitenno_members (
  slot INTEGER PRIMARY KEY CHECK (slot BETWEEN 1 AND 4),
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  appointed_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE edo_shitenno_roster (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_appoint AFTER INSERT ON edo_shitenno_members
BEGIN
  INSERT INTO edo_shitenno_roster(id, revision) VALUES (1, 1)
    ON CONFLICT(id) DO UPDATE SET revision = revision + 1;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_vacate AFTER DELETE ON edo_shitenno_members
BEGIN
  INSERT INTO edo_shitenno_roster(id, revision) VALUES (1, 1)
    ON CONFLICT(id) DO UPDATE SET revision = revision + 1;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_ban_insert AFTER INSERT ON player_bans WHEN NEW.active = 1
BEGIN
  DELETE FROM edo_shitenno_members WHERE user_id = NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_ban_update AFTER UPDATE OF active ON player_bans WHEN NEW.active = 1
BEGIN
  DELETE FROM edo_shitenno_members WHERE user_id = NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_expulsion_insert AFTER INSERT ON player_expulsions WHEN NEW.pending = 1
BEGIN
  DELETE FROM edo_shitenno_members WHERE user_id = NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_expulsion_update AFTER UPDATE OF pending ON player_expulsions WHEN NEW.pending = 1
BEGIN
  DELETE FROM edo_shitenno_members WHERE user_id = NEW.user_id;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_lord_insert AFTER INSERT ON settings WHEN NEW.key = 'adminUserId'
BEGIN
  DELETE FROM edo_shitenno_members WHERE user_id = NEW.value;
END;
--> statement-breakpoint
CREATE TRIGGER edo_shitenno_lord_update AFTER UPDATE OF value ON settings WHEN NEW.key = 'adminUserId'
BEGIN
  DELETE FROM edo_shitenno_members WHERE user_id = NEW.value;
END;
