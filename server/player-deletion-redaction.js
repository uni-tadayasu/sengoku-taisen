import {deletionSchema} from './player-deletion-schema.js';

// Rewrite identity-bearing fields in retained history inside the deletion batch.
// Values are read by SQLite when the transaction executes, never copied from a
// pre-deletion snapshot. User-authored body/text/reason/title fields are not
// searched for display-name substrings. Live player saves and shared resource
// values are excluded; shared construction only needs its starter reference fixed.
const LABEL='削除済みの領主';
const ID_KEYS=[
 'id','userId','playerId','actorId','actorPlayerId','targetId','targetPlayerId',
 'ownerId','authorId','attackerId','attackerPlayerId','defenderId','defenderPlayerId',
 'requesterId','emperorId','successorId','successorPlayerId','retiredPlayerId','regentId','lordId','lordPlayerId',
 'vassalId','senderId','recipientId','previousLordId','castleOwnerId',
 // Tournament match endpoints and the winner are identity references too.
 'winnerId','aId','bId',
 'appointedBy','resolvedBy','proposedBy','createdBy',
 'user_id','player_id','actor_id','target_id','target_player_id','owner_id',
 'author_id','attacker_id','defender_id','requester_id','emperor_id','successor_id',
 'regent_id','lord_id','vassal_id','sender_id','recipient_id','previous_lord_id',
 'appointed_by','resolved_by','proposed_by','created_by'
];
const ARRAY_KEYS=['playerIds','userIds','memberIds','participantIds','actorIds','targetIds','recipientIds','players','members','participants','assignees','assignments'];
const PAIRS=[];
const pair=(id,field,type='label',unless=null)=>PAIRS.push({id,field,type,unless});
for(const id of ['id','userId']){
 pair(id,'name');
 for(const field of ['avatarVersion','evaluation','appearance','commander'])pair(id,field,'null');
}
// Covert targets use `name` for a castle and `playerName` for its lord.
pair('playerId','name','label','playerName');pair('playerId','playerName');
for(const field of ['avatarVersion','evaluation','appearance','commander','playerAvatarVersion','playerEvaluation','playerAppearance'])pair('playerId',field,'null');
for(const [id,prefix] of [
 ['actorId','actor'],['actorPlayerId','actor'],['targetId','target'],['targetPlayerId','target'],
 ['ownerId','owner'],['authorId','author'],['attackerId','attacker'],['attackerPlayerId','attacker'],
 ['defenderId','defender'],['defenderPlayerId','defender'],['requesterId','requester'],
 ['emperorId','emperor'],['successorId','successor'],['regentId','regent'],
 ['lordId','lord'],['lordPlayerId','lord'],['vassalId','vassal'],['senderId','sender'],
 ['recipientId','recipient'],['previousLordId','previousLord'],['castleOwnerId','lord'],
 ['appointedBy','appointedBy'],['resolvedBy','resolvedBy']
]){
 pair(id,prefix+'Name');
 for(const suffix of ['AvatarVersion','Evaluation','Appearance'])pair(id,prefix+suffix,'null');
}
for(const key of ID_KEYS.filter(key=>key.endsWith('_id')))pair(key,key.slice(0,-3)+'_name');
for(const id of ['successorPlayerId','retiredPlayerId'])pair(id,id.slice(0,-2)+'Name');

const EXTRA_JSON={
 alliance_operations:['assignments_json'],
 battle_marches:['payload_json'],
 court_event_room_events:['source_json'],
 covert_requests:['march_target_residency_json'],
 insei_interpretation_requests:['plan_json'],
 insei_world_rule_plans:['plan_json'],
 roaming_deployment_proposals:['config_json'],
 timed_events:['plan_json']
};
const EXCLUDED=new Set(['player_saves','staff_base','covert_states','branch_states','player_deletion_requests']);
const quote=identifier=>'"'+identifier+'"';
const validIdentifier=identifier=>/^[a-z][a-z0-9_]*$/.test(identifier);
const CTE='WITH deletion_identity(target_id,surrogate_id,label,id_keys,array_keys,pairs) AS (VALUES(?,?,?,?,?,?)) ';
const target='(SELECT target_id FROM deletion_identity)';
const alias='(SELECT surrogate_id FROM deletion_identity)';
const hasTarget=column=>`(json_valid(${column}) AND instr(${column},${target})>0)`;

function rewrittenJSON(column){
 return `(
  WITH RECURSIVE
  nodes AS (SELECT * FROM json_tree(${column})),
  edits AS (
   SELECT node.fullkey AS path,identity.surrogate_id AS replacement
   FROM nodes node CROSS JOIN deletion_identity identity
   LEFT JOIN nodes parent ON parent.id=node.parent
   WHERE node.type='text' AND node.atom=identity.target_id AND
    (node.key IN (SELECT value FROM json_each(identity.id_keys)) OR
     (parent.type='array' AND parent.key IN (SELECT value FROM json_each(identity.array_keys))))
   UNION
   SELECT object.fullkey||'.'||json_extract(spec.value,'$.field'),
    CASE WHEN json_extract(spec.value,'$.type')='label' THEN identity.label ELSE NULL END
   FROM nodes object CROSS JOIN deletion_identity identity CROSS JOIN json_each(identity.pairs) spec
   WHERE object.type='object'
    AND json_extract(object.value,'$.'||json_extract(spec.value,'$.id'))=identity.target_id
    AND json_type(object.value,'$.'||json_extract(spec.value,'$.field')) IS NOT NULL
    AND (json_extract(spec.value,'$.unless') IS NULL OR
      json_type(object.value,'$.'||json_extract(spec.value,'$.unless')) IS NULL)
  ),
  patches AS (SELECT ROW_NUMBER() OVER (ORDER BY path) AS step,path,replacement FROM edits),
  rewritten(step,document) AS (
   SELECT 0,${column}
   UNION ALL
   SELECT patch.step,json_replace(rewritten.document,patch.path,patch.replacement)
   FROM rewritten JOIN patches patch ON patch.step=rewritten.step+1
  )
  SELECT document FROM rewritten ORDER BY step DESC LIMIT 1
 )`;
}

const SCALAR_LABELS={
 achievement_events:[['target_id','target_name']],
 battle_marches:[['target_player_id','target_name']],
 trades:[['sender_id','sender_name'],['recipient_id','recipient_name']],
 court_reaccession_consents:[['requester_id','requester_name'],['target_id','target_name'],['emperor_id','emperor_name']],
 court_succession_nominations:[['emperor_id','emperor_name'],['successor_id','successor_name']],
 insei_world_rule_state:[['actor_id','actor_name']],
 insei_player_rule_state:[['actor_id','actor_name']]
};

export async function preparePlayerDeletionRedaction(ctx,{targetId,surrogateId,gateSql,gateArgs}){
 const {db}=ctx,parameters=[targetId,surrogateId,LABEL,JSON.stringify(ID_KEYS),JSON.stringify(ARRAY_KEYS),JSON.stringify(PAIRS)],statements=[];
 for(const table of deletionSchema){
  if(EXCLUDED.has(table.name))continue;
  if(!validIdentifier(table.name))throw Error('Invalid deletion schema table');
  const jsonColumns=table.columns.filter(column=>['result_json','results_json'].includes(column)||(EXTRA_JSON[table.name]||[]).includes(column));
  const labels=(SCALAR_LABELS[table.name]||[]).filter(([id,name])=>table.columns.includes(id)&&table.columns.includes(name));
  if(!jsonColumns.length&&!labels.length)continue;
  const changes=[],filters=[];
  for(const name of jsonColumns){
   if(!validIdentifier(name))throw Error('Invalid deletion schema column');
   const column=quote(table.name)+'.'+quote(name);
   // An incoming army must retain its exact launch payload for normal guarded
   // cancellation/refund. Its public target label is anonymized separately.
   const eligible=hasTarget(column)+(table.name==='battle_marches'&&name==='payload_json'?" AND status<>'marching'":'');
   changes.push(`${quote(name)}=CASE WHEN ${eligible} THEN ${rewrittenJSON(column)} ELSE ${column} END`);filters.push('('+eligible+')');
  }
  for(const [id,name] of labels){
   const eligible=`${quote(id)} IN (${target},${alias})`;
   changes.push(`${quote(name)}=CASE WHEN ${eligible} THEN (SELECT label FROM deletion_identity) ELSE ${quote(name)} END`);filters.push(eligible);
  }
  statements.push(db.prepare(CTE+`UPDATE ${quote(table.name)} SET ${changes.join(',')} WHERE (${filters.join(' OR ')}) AND (${gateSql})`).bind(...parameters,...gateArgs));
 }
 // Construction completion credits startedBy.id through a users FK. Keep each
 // pending job and completed history entry intact, replacing only their starter
 // identity. A fresh revision/token fences an already-read settlement snapshot.
 const starterId="json_extract(CASE WHEN job.type='object' THEN job.value ELSE '{}' END,'$.startedBy.id')";
 const jobs="json_tree(CASE WHEN json_valid(staff_base.state_json) THEN staff_base.state_json ELSE '{}' END)";
 const matchingStarter=`job.type='object' AND job.path IN ('$.jobs','$.history') AND ${starterId}=${target}`;
 statements.push(db.prepare(CTE+`UPDATE "staff_base" SET state_json=(
  WITH RECURSIVE starters AS (
   SELECT ROW_NUMBER() OVER (ORDER BY job.fullkey) AS step,job.fullkey||'.startedBy' AS path
   FROM ${jobs} job WHERE ${matchingStarter}
  ),rewritten(step,document) AS (
   SELECT 0,staff_base.state_json
   UNION ALL
   SELECT starter.step,json_replace(rewritten.document,starter.path||'.id',${alias},starter.path||'.name',(SELECT label FROM deletion_identity))
   FROM rewritten JOIN starters starter ON starter.step=rewritten.step+1
  ) SELECT document FROM rewritten ORDER BY step DESC LIMIT 1
 ),revision=revision+1,commit_token=${alias}
 WHERE id='kyoto_gosho' AND EXISTS(SELECT 1 FROM ${jobs} job WHERE ${matchingStarter}) AND (${gateSql})`).bind(...parameters,...gateArgs));
 // Mentions are identity IDs, while the sender's prose is immutable.
 statements.push(db.prepare(`UPDATE messages SET mentions_json=(SELECT json_group_array(value) FROM json_each(messages.mentions_json) WHERE value<>?) WHERE json_valid(mentions_json) AND instr(mentions_json,?)>0 AND (${gateSql})`).bind(targetId,targetId,...gateArgs));
 // Only this server-controlled namespace can contain generated battle mail.
 // Anonymize its opponent sentence while retaining all outcomes and quantities.
 statements.push(db.prepare(CTE+`UPDATE mail_campaigns SET body='削除済みの領主との合戦記録です。'||CASE WHEN instr(body,char(10))>0 THEN substr(body,instr(body,char(10))) ELSE '' END
  WHERE (${gateSql}) AND EXISTS(SELECT 1 FROM field_battles battle
   WHERE battle.id=substr(mail_campaigns.request_id,14,35) AND
    ((mail_campaigns.request_id='system:field:'||battle.id||':attacker' AND battle.defender_id IN (${target},${alias})) OR
     (mail_campaigns.request_id='system:field:'||battle.id||':defender' AND battle.attacker_id IN (${target},${alias}))))`).bind(...parameters,...gateArgs));
 return statements;
}
