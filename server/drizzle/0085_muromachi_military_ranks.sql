-- Existing appointments start at the entry rank without changing their
-- revision or historical receipts. Old clients can still recover requests.
ALTER TABLE muromachi_military_officers ADD COLUMN rank_id TEXT DEFAULT 'konoe_shoso'
  CHECK(rank_id IS NULL OR rank_id IN ('konoe_shoso','konoe_shogen','konoe_shosho','konoe_chujo','konoe_taisho'));
--> statement-breakpoint
UPDATE muromachi_military_officers SET rank_id=NULL WHERE active=0;
