-- Current retired sovereigns may initiate negotiated service without a noble
-- lineage. Change only the final admission guard; existing payments, accepted
-- relations, immutable receipts and relationship-ending rules remain intact.
DROP TRIGGER court_vassal_insert_guard;
--> statement-breakpoint
CREATE TRIGGER court_vassal_insert_guard BEFORE INSERT ON court_vassals
WHEN NEW.lord_id=NEW.vassal_id
 OR NOT (EXISTS(SELECT 1 FROM court_lineages WHERE user_id=NEW.lord_id)
  OR EXISTS(SELECT 1 FROM court_retirement_holders r WHERE r.user_id=NEW.lord_id
   AND r.kind IN ('retired-emperor','cloistered-emperor')
   AND r.retired_at<=NEW.created_at AND (r.ordained_at IS NULL OR r.ordained_at<=NEW.created_at)))
 OR NOT EXISTS(SELECT 1 FROM player_saves WHERE user_id=NEW.lord_id AND save_json IS NOT NULL)
 OR EXISTS(SELECT 1 FROM court_lineages WHERE user_id=NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM court_retained_memberships WHERE user_id=NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM court_retirement_holders WHERE user_id=NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM staff_members WHERE user_id=NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM deputy_operator_state WHERE user_id=NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM settings WHERE key='adminUserId' AND value=NEW.vassal_id)
 OR NOT EXISTS(SELECT 1 FROM player_saves ps WHERE ps.user_id=NEW.vassal_id AND ps.save_json IS NOT NULL AND COALESCE(json_extract(ps.save_json,'$.state.gameOver'),0)=0 AND json_extract(ps.save_json,'$.state.home') NOT IN ('edo','kyoto_gosho','kagoshima','sento_gosho'))
 OR EXISTS(SELECT 1 FROM court_vassals WHERE vassal_id IN (NEW.vassal_id,NEW.lord_id) OR lord_id=NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM castle_residents m JOIN castle_seats s ON s.castle_id=m.castle_id WHERE m.user_id=NEW.vassal_id AND s.lord_user_id IS NOT NULL AND s.lord_user_id<>NEW.vassal_id)
 OR EXISTS(SELECT 1 FROM player_bans WHERE user_id IN (NEW.lord_id,NEW.vassal_id) AND active=1)
 OR EXISTS(SELECT 1 FROM player_expulsions WHERE user_id IN (NEW.lord_id,NEW.vassal_id) AND pending=1)
 OR NOT EXISTS(SELECT 1 FROM court_negotiations n WHERE n.id=NEW.negotiation_id AND n.status='accepted' AND n.lord_id=NEW.lord_id AND n.warrior_id=NEW.vassal_id)
BEGIN
 SELECT RAISE(ABORT,'COURT_VASSAL_INELIGIBLE');
END;
