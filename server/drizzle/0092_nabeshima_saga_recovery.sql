-- Schema only. The verified account is repaired once during its ordinary
-- authenticated synchronization, with a guarded atomic D1 batch.
-- Retain the exact pre-repair save for audit; deleting the account removes it.
CREATE TABLE IF NOT EXISTS nabeshima_saga_recovery_receipts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL,
  source_event_id TEXT NOT NULL,
  source_save_revision INTEGER NOT NULL,
  source_save_json TEXT NOT NULL,
  source_seat_epoch INTEGER NOT NULL,
  source_seat_revision INTEGER NOT NULL,
  source_resident_revision INTEGER NOT NULL,
  recovered_elapsed_ms INTEGER NOT NULL,
  recovered_running INTEGER NOT NULL CHECK(recovered_running IN (0,1)),
  recovered_at INTEGER NOT NULL,
  commit_token TEXT NOT NULL
);
