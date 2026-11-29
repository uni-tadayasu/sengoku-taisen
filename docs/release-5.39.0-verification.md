# v5.39.0 verification — Onmyoji resource transfer

Date: 2026-11-29 (JST). Base GitHub main: `3aa150c4aa255602b64950b259ecedc00a7a726a`.

## Delivered behavior

The current retired Emperor (上皇) or cloistered Emperor (法皇) opens 仙洞御所 →
院政庁 → 陰陽師, selects another lord's castle, specifies gold/rice/wood/stone,
reviews the castle, owner and quantities, then explicitly orders the transfer.
All resources are player-wide balances. Magatama is not part of this operation.
There is no new cost, cooldown, daily quota or random success roll.

The exact quantities transfer together or none transfer. Insufficient target
resources and receiving-cap overflow reject the entire request. Target identity
is the selected player+castle, not the castle name alone. The canonical field
ownership projection allows protected residences while leaving occupation rules
unchanged. Offline targets remain eligible; abandoned bases do not supply assets.

## Transaction and recovery

Migration0077 adds an immutable request ledger. Current holder/succession,
actor lease/revision, target save/revision and complete ownership projection,
and world-clock revision gate one D1 batch. A unique commit nonce gates actor
credit, target debit, target mailbox report and public achievement. The report
shows quantities privately; the public activity omits them.

The target's other progress is preserved. Resource JSON types remain integers
through explicit SQL casts. Target revision increments reject stale autosaves.
Replay recovers the original receipt, including after the holder loses their
role. The frontend persists the semantic command before sending, verifies the
receipt target and all four quantities, and reconciles the current authoritative
snapshot before clearing the bridge entry.

A reproduced postcommit role-change race originally returned a409 after assets
had moved. A request-local WeakSet marks accepted receipts; subsequent snapshot,
access and final response failures become503 INSEI_ONMYOJI_RESULT_PENDING.
Access checks still run. The bridge also retains unknown409 response failures,
clearing only explicit noncommit rejections for this operation.

## Verification

| Check | Result |
| --- | --- |
| New Worker transaction suite |17 scenarios passed,215 isolatedAPI calls |
| New onmyoji UI suite |14 scenarios passed |
| Real app/social/cloud/engine bridge |23 groups passed |
| Existing Insei UI |41 scenarios passed |
| Existing tax UI |14 scenarios passed |
| Existing free-text/player AI UI |22/15 scenarios passed |
| Existing tax Worker |23 scenarios,515API calls passed |
| Field owners |7 scenarios,76API calls passed |
| Sento achievements |7 groups,85API calls passed |
| Responsive conversation/insei viewport |10 behavior checks passed |
| Build and generated-source checks |Passed |
| Entry source parity and offline release assets |Passed |
| Existing initial asset budget |Passed without raising limits |
| Worker build |81 modules, syntax valid |
| SQL parameter ceiling |Maximum40; existing limit100 |
| Independent peer review |No remaining publication blocker |

The server tests cover both titles, exact conservation, repeated requests,
idempotent replay, unauthorized users, invalid quantities, shortage/capacity,
concurrent commits, ownership/authority/clock/writer changes, rollback, stale
saves, protected residences, search normalization, pagination and malformed
saves. UI tests cover pending recovery across reload, double click, malformed
receipts, account/role changes, input/scroll stability and stale-page cursors.

## Browser integration

The managed preview mounts production insei.js/css against the actual Worker
with isolated in-memory SQLite/R2 fixtures. No live account is used. An explicit
order for gold1234, rice5678, wood900 and stone321 succeeds and the exact four
quantities appear in the success message and receipt history.

PC layout and iframe viewport widths390,768 and1024 were inspected. The four
inputs, target selection and confirmation remain operable. Measured page
scrollWidth equals viewport width at390/768/1024; controls stay within the
modal. On phone the four inputs use two columns; tablet landscape uses four.
No new polling loop, media asset, font or runtime dependency is introduced.

## Footprint

Initial bundles:4,160,198 raw bytes /1,141,965 gzip bytes. Relative to v5.38.0
this is +1,425 raw and +374 gzip bytes. Existing budgets4,162,000 raw /
1,143,000 gzip remain unchanged. The new panel remains lazily loaded.

## Publication

The GitHub frontend and Sites Worker carry version5.39.0. Sites source mirrors
all81 Worker modules and the matching migration journal. Publication status
and final commit IDs are reported after the native deployments complete.
