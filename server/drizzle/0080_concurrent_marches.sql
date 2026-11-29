-- Preserve all existing reservations and receipts. Ordinary personal marches
-- share three slots; the season's alliance army and covert dispatches retain
-- their independent rules and troop pools.
DROP INDEX IF EXISTS battle_marches_one_army;
--> statement-breakpoint
CREATE INDEX battle_marches_active ON battle_marches(actor_id,created_at,id) WHERE status='marching';
--> statement-breakpoint
CREATE TRIGGER battle_marches_limit_insert BEFORE INSERT ON battle_marches
WHEN NEW.status='marching' AND (SELECT COUNT(*) FROM battle_marches WHERE actor_id=NEW.actor_id AND status='marching')>=3
BEGIN
 SELECT RAISE(ABORT,'battle_marches_limit');
END;
--> statement-breakpoint
CREATE TRIGGER battle_marches_limit_update BEFORE UPDATE OF actor_id,status ON battle_marches
WHEN NEW.status='marching' AND (SELECT COUNT(*) FROM battle_marches WHERE actor_id=NEW.actor_id AND status='marching' AND id<>OLD.id)>=3
BEGIN
 SELECT RAISE(ABORT,'battle_marches_limit');
END;
