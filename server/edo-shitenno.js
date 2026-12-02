const statement = (db, sql, ...args) => db.prepare(sql).bind(...args);
const activePlayer = `u.id NOT GLOB 'system:deleted-player*'
  AND NOT EXISTS (SELECT 1 FROM player_bans b WHERE b.user_id=u.id AND b.active=1)
  AND NOT EXISTS (SELECT 1 FROM player_expulsions e WHERE e.user_id=u.id AND e.pending=1)`;
const rosterRevision = 'COALESCE((SELECT revision FROM edo_shitenno_roster WHERE id=1),0)';
const revisionQuery = 'SELECT '+rosterRevision+' AS revision';
const membersQuery = `SELECT u.id,u.name,m.slot,m.appointed_at AS appointedAt
  FROM edo_shitenno_members m JOIN users u ON u.id=m.user_id ORDER BY m.slot`;
const receiptQuery = `SELECT kind,request_hash,result_json,commit_token
  FROM reward_requests WHERE actor_id=? AND request_id=?`;
const receiptGate = 'EXISTS (SELECT 1 FROM reward_requests WHERE actor_id=? AND request_id=? AND commit_token=?)';
const kind = 'edo_shitenno';
const changed = '德川四天王の顔ぶれが変わりました。最新の一覧を確認してください。';

async function list({db, user, url, helpers: h}) {
  const params = url.searchParams;
  if ([...params.keys()].some(key => !['q','cursor'].includes(key) || params.getAll(key).length !== 1))
    h.fail(400, 'INVALID_INPUT', '候補の検索条件を確認してください。');
  const query = (params.get('q') || '').trim(), cursor = params.get('cursor') || '';
  if (query.length > 80) h.fail(400, 'INVALID_INPUT', '検索語は80文字以内にしてください。');
  if (cursor) h.idField(cursor, '次の候補');
  const [state, members, candidates] = await db.batch([
    statement(db, revisionQuery),
    statement(db, membersQuery),
    statement(db, `SELECT u.id,u.name FROM users u WHERE u.id<>? AND u.id>? AND ${activePlayer}
      AND NOT EXISTS (SELECT 1 FROM edo_shitenno_members m WHERE m.user_id=u.id)
      AND (instr(lower(u.name),lower(?))>0 OR instr(lower(u.id),lower(?))>0)
      ORDER BY u.id LIMIT 51`, user.id, cursor, query, query)
  ]);
  const page = candidates.results.slice(0, 50);
  return {ok:true, revision:state.results[0].revision, members:members.results, candidates:page,
    nextCursor:candidates.results.length > 50 ? page.at(-1).id : null};
}

function operation(body, h, giftField) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !['appoint','dismiss','gift'].includes(body.action) ||
      !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0)
    h.fail(400, 'INVALID_INPUT', '操作内容と四天王の更新番号を指定してください。');
  const {action, expectedRevision} = body;
  const scope = action === 'gift' ? body.scope : 'one';
  const allowed = ['action','expectedRevision','requestId'];
  if (scope === 'one') allowed.push('targetPlayerId');
  if (action === 'gift') allowed.push('scope','gift');
  if (!['one','all'].includes(scope) || Object.keys(body).some(key => !allowed.includes(key)))
    h.fail(400, 'INVALID_INPUT', '対象の領主と操作内容を確認してください。');
  const requestId = h.idField(body.requestId, '操作番号');
  const target = scope === 'one' ? h.idField(body.targetPlayerId, '対象の領主') : null;
  const gift = action === 'gift' ? giftField(body.gift) : null;
  if (action === 'gift' && !gift) h.fail(400, 'INVALID_GIFT', '贈る品を1つ以上指定してください。');
  return {action, expectedRevision, requestId, scope, target, gift};
}

function response(row, digest, h, idempotent) {
  if (row.kind !== kind || row.request_hash !== digest)
    h.fail(409, 'REQUEST_ID_REUSED', 'この操作番号は別の指示に使用されています。');
  return {ok:true, idempotent, receipt:JSON.parse(row.result_json)};
}

const letter = {
  appoint:['德川四天王への任命','江戸城領主から德川四天王に任命されました。'],
  dismiss:['德川四天王の解雇','江戸城領主があなたを德川四天王から解雇しました。'],
  gift:['德川四天王への贈り物','江戸城領主からの贈り物です。添付された品をお受け取りください。']
};

async function change(ctx, authority, giftField) {
  const {db, user, request, now, helpers:h} = ctx;
  const {action, expectedRevision, requestId, scope, target, gift} = operation(await h.readBody(request), h, giftField);
  if (target === user.id) h.fail(400, 'INVALID_TARGET', '江戸城領主以外のプレイヤーを選んでください。');
  const digest = await h.hash(JSON.stringify([kind, action, expectedRevision, scope, target, gift]));
  const queries = [statement(db, receiptQuery, user.id, requestId), statement(db, revisionQuery), statement(db, membersQuery)];
  if (action === 'appoint') queries.push(statement(db, `SELECT u.id FROM users u WHERE u.id=? AND ${activePlayer}`, target));
  const [prior, state, roster, candidate] = await db.batch(queries);
  if (prior.results[0]) return response(prior.results[0], digest, h, true);
  if (expectedRevision !== state.results[0].revision) h.fail(409, 'SHITENNO_CHANGED', changed);
  const members = roster.results;
  const member = members.find(row => row.id === target);
  if (action === 'appoint') {
    if (!candidate.results.length) h.fail(404, 'PLAYER_NOT_FOUND', '任命できる領主が見つかりません。');
    if (member) h.fail(409, 'SHITENNO_ALREADY_APPOINTED', 'この領主は任命済みです。');
    if (members.length >= 4) h.fail(409, 'SHITENNO_FULL', '四天王は4人までです。席を空けてから任命してください。');
  } else if (scope === 'one' && !member) {
    h.fail(409, 'SHITENNO_NOT_MEMBER', '現在任命されている四天王を選んでください。');
  }
  const recipientIds = scope === 'one' ? [target] : members.map(row => row.id);
  if (!recipientIds.length) h.fail(409, 'SHITENNO_EMPTY', '先に四天王を任命してください。');

  await h.budget(db, 'edo-shitenno:' + user.id, 90, 60000, now);
  const token = crypto.randomUUID(), gateArgs = [user.id, requestId, token];
  const receipt = {action, requestId, recipientIds};
  // All writes depend on this transaction's unique receipt. A roster change,
  // a loss of authority, or a replay will leave both membership and mail alone.
  const write = [statement(db, `INSERT INTO reward_requests
    (actor_id,request_id,request_hash,kind,campaign_id,result_json,commit_token,created_at)
    SELECT ?,?,?,?,?,?,?,? WHERE ${authority.sql}
    AND ${rosterRevision}=?
    ${action === 'appoint' ? 'AND EXISTS (SELECT 1 FROM users u WHERE u.id=? AND '+activePlayer+')' : ''}
    ON CONFLICT(actor_id,request_id) DO NOTHING RETURNING kind,request_hash,result_json,commit_token`,
    user.id, requestId, digest, kind, 'edo', JSON.stringify(receipt), token, now,
    ...authority.args, expectedRevision, ...(action === 'appoint' ? [target] : []))];
  if (action === 'appoint') {
    const slot = [1,2,3,4].find(number => members.every(row => row.slot !== number));
    write.push(statement(db, `INSERT INTO edo_shitenno_members(slot,user_id,appointed_at)
      SELECT ?,?,? WHERE ${receiptGate}`, slot, target, now, ...gateArgs));
  } else if (action === 'dismiss') {
    write.push(statement(db, `DELETE FROM edo_shitenno_members WHERE user_id=? AND ${receiptGate}`, target, ...gateArgs));
  }
  const [title, body] = letter[action];
  for (const recipient of recipientIds) {
    const mailId = h.uid('m_');
    write.push(statement(db, `INSERT INTO mail_campaigns
      (id,sender_id,target_user_id,title,body,gift_json,request_id,payload_hash,created_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${receiptGate}`, mailId, user.id, recipient, title, body,
      gift ? JSON.stringify(gift) : null, 'system:edo-shitenno:'+mailId, digest, now, ...gateArgs));
  }
  const [inserted] = await db.batch(write);
  const accepted = inserted.results[0] || await statement(db, receiptQuery, user.id, requestId).first();
  if (!accepted) h.fail(409, 'SHITENNO_CHANGED', changed);
  return response(accepted, digest, h, accepted.commit_token !== token);
}

export async function handleEdoShitenno(ctx, giftField) {
  const {user, method, helpers:h} = ctx;
  if (!user.is_admin || user.expulsion_pending) h.fail(403, 'EDO_LORD_REQUIRED', '德川四天王の指揮は江戸城領主専用です。');
  const account = h.accountCommitGuard(user);
  const authority = {sql:account.sql+" AND EXISTS (SELECT 1 FROM settings WHERE key='adminUserId' AND value=?)",
    args:[...account.args, user.id], code:'EDO_LORD_REQUIRED', message:'江戸城領主の資格が変わりました。'};
  h.registerResponseGuard(authority);
  if (method === 'GET') return list(ctx);
  if (method === 'POST') return change(ctx, authority, giftField);
  h.fail(405, 'METHOD_NOT_ALLOWED', '対応していない操作です。');
}
