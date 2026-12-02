-- Preserve every existing reservation. The ordinary three-army limit remains;
-- only members of a committed Edo salvo receipt can use additional slots.
DROP TRIGGER IF EXISTS battle_marches_limit_insert;
--> statement-breakpoint
DROP TRIGGER IF EXISTS battle_marches_limit_update;
--> statement-breakpoint
CREATE TRIGGER battle_marches_limit_insert BEFORE INSERT ON battle_marches
WHEN NEW.status='marching' AND (
 (SELECT COUNT(*) FROM battle_marches WHERE actor_id=NEW.actor_id AND status='marching')>=147
 OR (
  ((SELECT COUNT(*) FROM battle_marches WHERE actor_id=NEW.actor_id AND status='marching')>=3
   OR json_extract(NEW.payload_json,'$.marker.edoSalvoId') IS NOT NULL)
  AND NOT (
   NEW.kind IN ('castle','branch') AND NEW.source_castle_id='edo' AND NEW.command_cost=1
   AND NEW.actor_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
   AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=NEW.actor_id
    AND json_extract(save_json,'$.state.home')='edo'
    AND json_extract(save_json,'$.state.walking.campaignId')=NEW.campaign_id)
   AND EXISTS(SELECT 1 FROM reward_requests receipt
    WHERE receipt.actor_id=NEW.actor_id AND receipt.kind='edo_salvo'
    AND receipt.campaign_id=NEW.campaign_id
    AND receipt.request_id=json_extract(NEW.payload_json,'$.edoSalvoRequestId')
    AND receipt.commit_token=json_extract(NEW.payload_json,'$.edoSalvoToken')
    AND json_extract(receipt.result_json,'$.edoSalvoId')=json_extract(NEW.payload_json,'$.marker.edoSalvoId')
    AND json_extract(receipt.result_json,'$.commandCost') BETWEEN 1 AND 35
    AND EXISTS(SELECT 1 FROM json_each(receipt.result_json,'$.marchIds') member WHERE member.value=NEW.id))
  )
 )
)
BEGIN
 SELECT RAISE(ABORT,'battle_marches_limit');
END;
--> statement-breakpoint
CREATE TRIGGER battle_marches_limit_update BEFORE UPDATE OF actor_id,status ON battle_marches
WHEN NEW.status='marching' AND (
 (SELECT COUNT(*) FROM battle_marches WHERE actor_id=NEW.actor_id AND status='marching' AND id<>OLD.id)>=147
 OR (
  ((SELECT COUNT(*) FROM battle_marches WHERE actor_id=NEW.actor_id AND status='marching' AND id<>OLD.id)>=3
   OR json_extract(NEW.payload_json,'$.marker.edoSalvoId') IS NOT NULL)
  AND NOT (
   NEW.kind IN ('castle','branch') AND NEW.source_castle_id='edo' AND NEW.command_cost=1
   AND NEW.actor_id=COALESCE((SELECT value FROM settings WHERE key='adminUserId'),'')
   AND EXISTS(SELECT 1 FROM player_saves WHERE user_id=NEW.actor_id
    AND json_extract(save_json,'$.state.home')='edo'
    AND json_extract(save_json,'$.state.walking.campaignId')=NEW.campaign_id)
   AND EXISTS(SELECT 1 FROM reward_requests receipt
    WHERE receipt.actor_id=NEW.actor_id AND receipt.kind='edo_salvo'
    AND receipt.campaign_id=NEW.campaign_id
    AND receipt.request_id=json_extract(NEW.payload_json,'$.edoSalvoRequestId')
    AND receipt.commit_token=json_extract(NEW.payload_json,'$.edoSalvoToken')
    AND json_extract(receipt.result_json,'$.edoSalvoId')=json_extract(NEW.payload_json,'$.marker.edoSalvoId')
    AND json_extract(receipt.result_json,'$.commandCost') BETWEEN 1 AND 35
    AND EXISTS(SELECT 1 FROM json_each(receipt.result_json,'$.marchIds') member WHERE member.value=NEW.id))
  )
 )
)
BEGIN
 SELECT RAISE(ABORT,'battle_marches_limit');
END;
