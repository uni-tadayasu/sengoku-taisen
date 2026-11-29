-- A cloistered emperor's six appointed offices may coexist with a player's
-- formal rank or royal role. Legacy chancellor grants keep their existing
-- eligibility and automatic revocation rules. Existing rows retain that
-- legacy authority; this migration does not create or renew appointments.
ALTER TABLE court_office_appointments ADD COLUMN grant_authority TEXT NOT NULL DEFAULT 'chancellor'
 CHECK(grant_authority IN ('chancellor','cloistered-emperor'));
--> statement-breakpoint
DROP VIEW court_external_offices;
--> statement-breakpoint
-- The historical view name is retained for existing appointment consumers.
-- A broad grant is still one appointed seat, never a formal membership.
CREATE VIEW court_external_offices AS
SELECT a.* FROM court_office_appointments a JOIN player_saves ps ON ps.user_id=a.user_id
WHERE ps.save_json IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=a.user_id AND b.active=1)
 AND (a.grant_authority='cloistered-emperor' OR (
  NOT EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=a.user_id)
  AND NOT EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=a.user_id)
  AND a.user_id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
  AND NOT EXISTS(SELECT 1 FROM court_kyoto_offices k WHERE k.office_id=a.office_id)
  AND NOT EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=a.user_id)
  AND NOT EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=a.user_id)
  AND (CASE WHEN json_valid(ps.save_json) THEN json_extract(ps.save_json,'$.state.home') END) NOT IN ('edo','kyoto_gosho')
 ));
--> statement-breakpoint
DROP VIEW court_estate_current;
--> statement-breakpoint
-- An additional appointment never replaces an existing estate authority.
CREATE VIEW court_estate_current AS
SELECT u.id AS user_id,
 CASE WHEN EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=u.id)
  THEN 'regent:'||(SELECT appointment_token FROM court_regent g WHERE g.id=1 AND g.user_id=u.id)
 WHEN EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=u.id)
  THEN 'member:'||(SELECT term_id FROM court_retained_memberships cm WHERE cm.user_id=u.id)
 WHEN EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id)
  THEN 'retired:'||(SELECT r.succession_id FROM court_retirement_holders r WHERE r.user_id=u.id)
 ELSE 'office:'||(SELECT office_id||':'||appointment_token FROM court_external_offices o WHERE o.user_id=u.id) END AS authority_key
FROM users u JOIN (SELECT user_id FROM court_regent UNION SELECT user_id FROM court_office_appointments UNION SELECT user_id FROM court_retirement_holders UNION SELECT user_id FROM court_retained_memberships) candidates ON candidates.user_id=u.id
WHERE u.id<>COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
 AND (NOT EXISTS(SELECT 1 FROM staff_members sm WHERE sm.user_id=u.id) OR EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id))
 AND NOT EXISTS(SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
 AND NOT EXISTS(SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)
 AND (EXISTS(SELECT 1 FROM court_regent g WHERE g.id=1 AND g.user_id=u.id)
  OR EXISTS(SELECT 1 FROM court_retained_memberships cm WHERE cm.user_id=u.id)
  OR EXISTS(SELECT 1 FROM court_external_offices o WHERE o.user_id=u.id)
  OR EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=u.id));
--> statement-breakpoint
DROP TRIGGER court_interim_retirement_insert;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_insert AFTER INSERT ON court_interim_retirements
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 DELETE FROM court_regent WHERE user_id=NEW.user_id;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_interim_retirement_update;
--> statement-breakpoint
CREATE TRIGGER court_interim_retirement_update AFTER UPDATE ON court_interim_retirements
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 DELETE FROM court_regent WHERE user_id=NEW.user_id;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_ban_delete;
--> statement-breakpoint
CREATE TRIGGER court_office_ban_delete AFTER DELETE ON player_bans
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_ban_insert;
--> statement-breakpoint
CREATE TRIGGER court_office_ban_insert AFTER INSERT ON player_bans
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_ban_update;
--> statement-breakpoint
CREATE TRIGGER court_office_ban_update AFTER UPDATE ON player_bans
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_home_update;
--> statement-breakpoint
CREATE TRIGGER court_office_home_update AFTER UPDATE OF save_json ON player_saves
WHEN EXISTS(SELECT 1 FROM court_office_appointments WHERE user_id=NEW.user_id)
 AND COALESCE((CASE WHEN json_valid(NEW.save_json) THEN json_extract(NEW.save_json,'$.state.home') END),'') IN ('','edo','kyoto_gosho')
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_office_leader_delete;
--> statement-breakpoint
CREATE TRIGGER court_office_leader_delete AFTER DELETE ON court_leader
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_leader_insert;
--> statement-breakpoint
CREATE TRIGGER court_office_leader_insert AFTER INSERT ON court_leader
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_leader_update;
--> statement-breakpoint
CREATE TRIGGER court_office_leader_update AFTER UPDATE ON court_leader
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_merit_delete;
--> statement-breakpoint
CREATE TRIGGER court_office_merit_delete AFTER DELETE ON court_contributions
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_merit_insert;
--> statement-breakpoint
CREATE TRIGGER court_office_merit_insert AFTER INSERT ON court_contributions
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_merit_update;
--> statement-breakpoint
CREATE TRIGGER court_office_merit_update AFTER UPDATE ON court_contributions
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_operator_delete;
--> statement-breakpoint
CREATE TRIGGER court_office_operator_delete AFTER DELETE ON settings
WHEN OLD.key='adminUserId'
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_operator_insert;
--> statement-breakpoint
CREATE TRIGGER court_office_operator_insert AFTER INSERT ON settings
WHEN NEW.key='adminUserId'
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_operator_update;
--> statement-breakpoint
CREATE TRIGGER court_office_operator_update AFTER UPDATE ON settings
WHEN COALESCE(NEW.key,'')='adminUserId' OR COALESCE(OLD.key,'')='adminUserId'
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_retained_delete;
--> statement-breakpoint
CREATE TRIGGER court_office_retained_delete AFTER DELETE ON court_retained_memberships
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=OLD.user_id OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_retained_insert;
--> statement-breakpoint
CREATE TRIGGER court_office_retained_insert AFTER INSERT ON court_retained_memberships
BEGIN
 INSERT INTO court_rank_terms(user_id,term_id,started_at) VALUES(NEW.user_id,NEW.term_id,NEW.joined_at)
  ON CONFLICT(user_id) DO UPDATE SET term_id=excluded.term_id,started_at=excluded.started_at;
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_retained_update;
--> statement-breakpoint
CREATE TRIGGER court_office_retained_update AFTER UPDATE ON court_retained_memberships
BEGIN
 INSERT INTO court_rank_terms(user_id,term_id,started_at)
  SELECT NEW.user_id,NEW.term_id,NEW.joined_at WHERE NEW.term_id<>OLD.term_id
  ON CONFLICT(user_id) DO UPDATE SET term_id=excluded.term_id,started_at=excluded.started_at;
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_staff_delete;
--> statement-breakpoint
CREATE TRIGGER court_office_staff_delete AFTER DELETE ON staff_members
BEGIN
  DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
    OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
    OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
    OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
  UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_staff_insert;
--> statement-breakpoint
CREATE TRIGGER court_office_staff_insert AFTER INSERT ON staff_members
BEGIN
 INSERT INTO court_rank_terms(user_id,term_id,started_at) VALUES(NEW.user_id,COALESCE(NEW.term_id,'legacy:'||NEW.appointed_at),NEW.appointed_at)
  ON CONFLICT(user_id) DO UPDATE SET term_id=excluded.term_id,started_at=excluded.started_at;
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
  OR user_id IN (SELECT user_id FROM court_retained_memberships)
  OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_office_staff_update;
--> statement-breakpoint
CREATE TRIGGER court_office_staff_update AFTER UPDATE ON staff_members
BEGIN
 INSERT INTO court_rank_terms(user_id,term_id,started_at)
  SELECT NEW.user_id,COALESCE(NEW.term_id,'legacy:'||NEW.appointed_at),NEW.appointed_at
  WHERE COALESCE(NEW.term_id,'legacy:'||NEW.appointed_at)<>COALESCE(OLD.term_id,'legacy:'||OLD.appointed_at)
  ON CONFLICT(user_id) DO UPDATE SET term_id=excluded.term_id,started_at=excluded.started_at;
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM staff_members)
  OR user_id IN (SELECT user_id FROM court_retained_memberships)
  OR user_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_rank_ban_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_ban_delete BEFORE DELETE ON player_bans
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_ban_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_ban_insert BEFORE INSERT ON player_bans
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_ban_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_ban_update BEFORE UPDATE ON player_bans
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_leader_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_leader_delete BEFORE DELETE ON court_leader
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_leader_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_leader_insert BEFORE INSERT ON court_leader
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_leader_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_leader_update BEFORE UPDATE ON court_leader
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_merit_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_merit_delete BEFORE DELETE ON court_contributions
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_merit_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_merit_insert BEFORE INSERT ON court_contributions
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_merit_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_merit_update BEFORE UPDATE ON court_contributions
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_operator_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_operator_delete BEFORE DELETE ON settings WHEN OLD.key='adminUserId'
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_operator_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_operator_insert BEFORE INSERT ON settings WHEN NEW.key='adminUserId'
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_operator_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_operator_update BEFORE UPDATE ON settings WHEN NEW.key='adminUserId' OR OLD.key='adminUserId'
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_regent_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_regent_delete BEFORE DELETE ON court_regent
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_regent_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_regent_insert BEFORE INSERT ON court_regent
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_regent_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_regent_update BEFORE UPDATE ON court_regent
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_retained_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_retained_delete BEFORE DELETE ON court_retained_memberships
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_retained_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_retained_insert BEFORE INSERT ON court_retained_memberships
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_retained_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_retained_update BEFORE UPDATE ON court_retained_memberships
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_retirement_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_retirement_delete BEFORE DELETE ON court_retired_emperors
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_retirement_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_retirement_insert BEFORE INSERT ON court_retired_emperors
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_retirement_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_retirement_update BEFORE UPDATE ON court_retired_emperors
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_staff_delete;
--> statement-breakpoint
CREATE TRIGGER court_rank_staff_delete BEFORE DELETE ON staff_members
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_staff_insert;
--> statement-breakpoint
CREATE TRIGGER court_rank_staff_insert BEFORE INSERT ON staff_members
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_rank_staff_update;
--> statement-breakpoint
CREATE TRIGGER court_rank_staff_update BEFORE UPDATE ON staff_members
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id IN (SELECT user_id FROM court_retained_memberships)
  OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
END;
--> statement-breakpoint
DROP TRIGGER court_regency_delete;
--> statement-breakpoint
CREATE TRIGGER court_regency_delete AFTER DELETE ON court_regent
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_regency_state SET revision=revision+1 WHERE id=1;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_regency_insert;
--> statement-breakpoint
CREATE TRIGGER court_regency_insert AFTER INSERT ON court_regent
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_regency_state SET revision=revision+1 WHERE id=1;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_regency_update;
--> statement-breakpoint
CREATE TRIGGER court_regency_update AFTER UPDATE ON court_regent
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id OR office_id IN (SELECT office_id FROM court_kyoto_offices)))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_regency_state SET revision=revision+1 WHERE id=1;
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_retirement_insert;
--> statement-breakpoint
CREATE TRIGGER court_retirement_insert AFTER INSERT ON court_retired_emperors
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
--> statement-breakpoint
DROP TRIGGER court_retirement_update;
--> statement-breakpoint
CREATE TRIGGER court_retirement_update AFTER UPDATE ON court_retired_emperors
BEGIN
 DELETE FROM court_office_appointments WHERE (grant_authority='chancellor' AND (user_id=NEW.user_id))
  OR user_id IN (SELECT user_id FROM player_bans WHERE active=1);
 UPDATE court_office_state SET revision=revision+1 WHERE id=1;
END;
