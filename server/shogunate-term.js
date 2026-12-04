// A government lasts fifteen real days from its recorded opening instant.
// Game months, cycle resets and imported saves never change this deadline.
export const SHOGUNATE_TERM_MS = 15 * 24 * 60 * 60 * 1000;

export function shogunateExpiresAt(openedAt) {
  if (openedAt == null || !Number.isSafeInteger(Number(openedAt)) || Number(openedAt) < 0) return null;
  return Number(openedAt) + SHOGUNATE_TERM_MS;
}

export function isShogunateActive(openedAt, now) {
  const expiresAt = shogunateExpiresAt(openedAt);
  return expiresAt !== null && Number.isSafeInteger(now) && Number(openedAt) <= now && now < expiresAt;
}

// Internal SQL fragments only. The default form requires two `now` bindings.
export function activeShogunateSql(alias, nowSql = '?') {
  const column = alias ? alias + '.opened_at' : 'opened_at';
  return `${column} IS NOT NULL AND ${column} <= ${nowSql} AND ${column} > (${nowSql} - ${SHOGUNATE_TERM_MS})`;
}
