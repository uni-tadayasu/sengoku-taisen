# v5.35.0 verification — Player-specific written Insei rules

## Scope and compatibility

Starting GitHub main: `3b9d68ce3d2d3eea48f9ff7bb8509125726f3448`
(v5.34.0). This release adds one-player targets to the existing paid written
Insei adviser. A holder can search for a lord and select them, or name the
lord at the start of the instruction. The reviewed summary, confirmation,
current effects and history identify the target.

The supported fields remain gold, rice, wood and stone production, plus
construction, research and recruitment costs. Interpretation still costs
one authority per normalized Unicode code point, including a name written
in the original text, up to 4,000 characters. Applying a paid interpretation
does not charge again. The parser does not execute arbitrary instructions
or send text to an external model.

Global instructions and existing receipts retain their contracts. The
browser and Worker game engines are unchanged. A single additive migration,
`0073_insei_player_rules`, adds current target state and an association
between existing rule events and target IDs. It does not rewrite player
saves or enact any rule.

## Target identity, effects and consent

- Name lookup uses the existing normalized name key and then binds the
  instruction to an immutable user ID. A selected ID and a name in the
  text must identify the same player. An unknown, unavailable, ambiguous
  or conflicting target never becomes a global instruction.
- Only explicitly specified fields become individual overrides. Existing
  individual fields remain set; every other field follows the current
  global rule. Other players receive no individual effects.
- Explicitly setting an inherited value creates an override even when
  there is no immediate numeric difference. Resetting research to normal
  fixes that field at zero adjustment. The separate instruction
  `個別指定を解除して全体に従う` removes all individual overrides.
- The reviewed target, text, effects and override fields are bound to the
  paid receipt, plan ID and confirmation token. Changes to target or text
  invalidate the UI's review and confirmation. A renamed target must be
  reviewed again before a new adoption; already adopted rules continue
  to follow the same user ID after rename or name reuse.
- Charge and adoption transactions check target identity and current
  availability alongside existing role, succession, revision and clock
  guards. A conflicting rename, ban or expulsion rolls back the entire
  transaction. Exact retries recover the original receipt without a
  second charge or adoption, including when a target becomes unavailable
  after a successful adoption whose response was lost.
- Original prose remains in the author's private receipt. Public rules,
  history and activity identify the target and validated effects without
  publishing the source text or a player's private balances.

## Authoritative economic timeline

Global and individual changes share a monotonic revision and the sealed
world-clock boundary. Synchronization composes the global stream with only
the receiving player's individual stream. Both streams retain their last
state at the save anchor, so an offline player receives the correct effects
before and after each change. Unrelated players' events do not consume that
player's timeline paging budget.

The composed effects use the existing version-2 engine contract. Pages
contain at most 513 points and preserve the continuation boundary. New
rules do not change confirmed past production or already-paid jobs.

## Focused automated verification

| Suite | Observed result |
| --- | --- |
| New target-aware text parser | 8 groups / 72 proposals passed |
| Existing text parser | 17 groups / 141 proposals passed |
| New player-rule Worker suite | 19 scenarios / 302 local API calls passed |
| New target-selection and review UI suite | 15 scenarios passed |
| Actual Worker, SQLite and UI integration | 5 scenarios / 43 API calls passed, no external requests |
| Existing written-rule UI | 22 scenarios passed |
| Existing Insei UI | 41 scenarios passed |
| Existing global rule, interpretation, free-text and security suites | 8 + 25 + 13 + 17 groups passed |
| Existing profile-name suite | 9 groups / 143 API calls passed |

The new Worker suite exercises isolation and global inheritance, same-value
overrides, clearing, name resolution and name reuse, stale confirmation,
renames/bans/expulsions racing both payment and adoption, rollback, receipt
recovery, forged saves and bounded paging across 1,082 events. The largest
observed statement has 45 bound parameters.

The UI coverage includes account isolation, retained target-specific drafts,
stale search/read response rejection, invalidation after target changes,
name escaping, readonly recovered receipts and rejection of mismatched
scope metadata. The integration suite runs the real parser, Worker and
SQLite persistence through the browser-facing API contract.

The production Worker bundle was also imported directly and run through
the same 19-scenario target suite against SQLite and the publication
migrations: all 302 API calls passed. The bundle contains 78 modules and
is 2,130,540 bytes; SHA-256:
`a7c65c0c2547b8e785e18ccf4c32f8b4b95f87b26e7df63615914dd66d8482db`.

## Browser verification

Chrome loaded an isolated fixture using the production Insei scripts and
styles, the real parser and synthetic player/API data. It made no requests
to live player accounts. These are CSS viewport checks, not tests on
physical phones or tablets.

| Viewport | Dialog bounds | Observed result |
| --- | --- | --- |
| 320 × 740 | x=8, y=8, 304 × 716 | Target controls fit; no horizontal overflow |
| 390 × 844 | x=8, y=8, 374 × 820 | Search, input, summary and confirmation readable |
| 768 × 1024 | x=16, y=16, 736 × 992 | Target and seven-field effects fit |
| 1024 × 768 | x=16, y=16, 992 × 736 | Controls stay within dialog width |
| 1280 × 900 | x=120, y=16, 1040 × 868 | Desktop layout and confirmation fit |

The browser flow searched for a synthetic lord, selected them and interpreted
`兵糧生産を50%増やす。研究費を無料にする。`. Its 22-character cost
reduced a synthetic authority balance from 10,000 to 9,978. The summary and
confirmation named the selected target and showed rice production +50%
and research cost −100%. Confirming the rule retained the 9,978 balance.

## Release gates

The complete Worker suite runs locally before API publication. Generated
public pages, release notes, entry bundles and the press kit are rebuilt and
checked for reproducibility. Existing entry budgets and source/minified
runtime parity remain release gates. No new dependencies or media are added;
the Insei dialog continues to load on demand.

The generated initial entry measures 4,114,378 raw / 1,131,977 gzip bytes,
only 6 bytes more in each measurement than v5.34.0. The existing ceilings of
4,130,000 raw and 1,132,600 gzip bytes are unchanged. Target selection and
review code remain in the separately loaded Insei module.

The existing public Sites API receives the additive migration and matching
Worker code before the frontend is merged. Its D1 `DB`, R2 `BUCKET` and
audience are preserved. GitHub pull-request workflows run the complete
browser/engine and Worker suites as well as existing focused checks before
merge. Production verification uses deployment state, public API health
and public frontend assets; no live account is used to spend authority or
adopt a rule for release testing.
