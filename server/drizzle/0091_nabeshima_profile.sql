-- Requested existing Saga lord. The immutable account, current name, and Saga
-- lordship are all checked; no account, token, privilege, or residency is created.
-- Campaign assets are normalized by the shared engine on read and persisted by
-- the first ordinary authenticated synchronization with revision/role guards.
UPDATE users SET clan='鍋島家'
WHERE id='u_44b23bb62a204502a4cc5a3e58f37e30' AND name='鍋島'
  AND EXISTS(SELECT 1 FROM castle_residents cr JOIN castle_seats cs ON cs.castle_id=cr.castle_id
    WHERE cr.user_id=users.id AND cs.castle_id='saga' AND cs.lord_user_id=users.id)
  AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=users.id AND b.active=1);
