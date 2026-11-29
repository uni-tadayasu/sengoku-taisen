# v5.34.0 verification — Insei rules, taxation and Sento residence updates

## Scope

Starting GitHub main: `87b8250435b17e71c4d911efcb07d08a9ddf63fc`, tree
`0bea16bb91ec91c7efc139c274ec72cebb933a72`.

This release adds unrestricted repeat taxation for the current Cloistered
Emperor and replaces the Insei AI preset interface with written proposals,
reviewed summaries and concrete rules. Written interpretation consumes one
point of Insei authority per normalized Unicode code point. Applying an
already paid interpretation does not charge authority again.

The twelve Sento facilities now have no gameplay level cap. Their paid
queues, saved progress, commands and effects continue above levels 20, 32 and
100. Successful government actions and completed construction reach the
public activity feed. Qualified holders can switch directly between Sento
and Kagoshima town views.

The existing Sites API source initially matched every GitHub `server/*.js`
module. The deployment preserves its D1 `DB` and R2 `BUCKET` bindings and
public access policy. Migrations 0071 and 0072 add receipt and rule-definition
tables; publishing the code does not itself levy taxes or enact a rule.

## Tax behavior and verification

- Only the current verified Cloistered Emperor may levy a tax. The retired
  Emperor cannot. Authority and succession are checked when committing.
- All other eligible saved accounts participate, including offline players,
  operators and holders of other roles. Unsaved, banned, expelled/pending and
  malformed saved accounts are excluded; individual balances remain private.
- A levy chooses all assets or one of gold, rice, wood, stone and magatama,
  with an integer rate from 1 to 100%. Each account/asset debit is rounded down.
- The preview is an estimate. Confirmation binds the selected asset and rate;
  the transaction calculates actual debits from current saved balances.
- The recipient must have room for the entire result. An overflow aborts the
  complete levy before any debit, so the transfer does not destroy assets.
- One D1 batch commits the receipt, recipient credit, every payer debit and the public activity event.
  A changed participant/revision/balance snapshot aborts the operation.
- Identical retries return the receipt once. New confirmed requests have no
  daily count, lifetime count or tax-specific cooldown.

The dedicated tax route suite verifies 23 groups using 515 local API calls.
It includes 95 successful levies at the same timestamp, 151 participants in
a constant four-statement batch, rollback, concurrent changes, authority
loss, caps, stale saves and lost-response recovery. The largest observed bind
count is 40. The dedicated UI suite contains 14 scenarios.

An independent fixture check also confirmed 37% conservation across all five
assets, participation of offline/operator accounts, preservation of non-asset
save state and fractional production remainders, idempotency, and rejection
of malformed saved JSON.

## Written rules and game calculations

The shared parser handles explicit Japanese percentage changes, percentages
as final amounts, decimal multipliers, half/free values, kanji numerals and
normal-rule resets. It distinguishes the usual baseline from an explicitly
named current baseline and preserves fields that were not specified.

The seven effect fields are gold/rice/wood/stone production, construction
cost, research cost and recruitment cost. Research is independently
controllable in new rules. Historical preset research costs retain their
original construction-cost adjustment. Effects range from -100% to +10,000%.

Unsupported clauses, absent targets, contradictory values, negation and
non-integral or out-of-range effects prevent application of the whole
proposal. Recognizing one supported clause does not discard the rest. No
supplied text executes as code or goes to an external model.

The engine tests verify real production and costs, including doubled gold,
half construction cost and independently free research/recruitment. The
browser engine and Worker engine are byte-identical. Rule changes start
strictly after the last confirmed world-clock interval and do not reprice
completed payments or rewrite historical production.

Custom effects use verified version-2 timelines. Version-1 clients cannot
overwrite a save that requires custom effects. A later legacy neutral rule
still retains version 2 while an earlier custom interval is required. A
schema-only version-1 to version-2 transition does not discard local progress.

Original prose and source excerpts remain in the author's private receipt.
Published current rules and history contain only the validated summary and
effects. The UI invalidates consent after edits, isolates accounts and keeps
drafts, selection, focus and reading positions across updates.

## Paid interpretation and residence regression checks

The paid interpretation API suite passed 25 groups / 262 local API calls,
including 4,000 Unicode emoji, insufficient authority, stale governance and
world-rule revisions, parallel retries, rollback, lost responses and
rejection of unpaid or other users' receipt IDs. Charging remains a two-
statement atomic batch with at most 40 bind parameters. The free-writing UI
suite passed 22 scenarios, and the parser passed 17 groups / 141 proposals.

The Sento engine suite passed 10 scenarios. All twelve facilities were
charged, queued, completed, reloaded and upgraded again above levels 20, 32
and 100. Dedicated API coverage passed 18 groups / 232 local calls, including
wall 32 to 34, published keep 100, command capacity 15 and preservation of
the independent construction ledger after role loss. Normal facilities
remain capped at 32; Sento castle construction remains capped at 128.

Public activity coverage passed 7 groups / 85 local API calls and the
existing 14 UI checks. It verifies construction, duties, policy start/end,
decrees, projects, taxes and adopted rules, with no duplicate events from
retries, failed transactions or reads and no disclosure of original prose
or individual taxpayers' balances.

## Browser layout checks

An isolated Chrome fixture loaded production styles and application scripts,
with the real text parser and synthetic API responses. It had no network
connection to player accounts. Frame sizes are CSS viewport tests, not tests
on physical phone/tablet hardware.

| Frame | Dialog bounds | Observed result |
| --- | --- | --- |
| 390 × 844 | x=8, y=8, 374 × 820 | No horizontal overflow; phone input and confirmation readable |
| 768 × 1024 | x=16, y=16, 736 × 992 | No horizontal overflow; unresolved instructions and disabled apply control visible |
| 1024 × 768 | x=16, y=16, 992 × 736 | No horizontal overflow; seven-effect comparison fits |
| 1280 × 900 | x=120, y=16, 1040 × 868 | Tax controls and repeated confirmations fit |

Two consecutive synthetic levies succeeded and created distinct receipts.
The phone paid written-rule flow accepted a 26-character paragraph requesting
double gold, free research and half recruitment cost. It displayed the cost
and resulting balance before use, charged exactly 26 from a synthetic
10,000-point balance, showed those exact changes, and updated the synthetic
current rule only after confirmation. Applying it left authority at 9,974.
The revised paid form also fit 768px tablet and 1280px desktop frames without
horizontal overflow. A mixed request
containing an unsupported castle-ownership instruction consumed the disclosed
interpretation charge, displayed the reason and disabled application.

## Kagoshima town navigation

Eight integrated DOM/engine checks cover both residence buttons, the castle
detail link, actual Kagoshima castle construction, the existing troop
transfer form (100 troops from Kagoshima to Sento), read-only retained
facility levels, daypart refresh, account/campaign/privilege changes,
and revoked access. Display navigation never changes the canonical home,
roles, resources or Sento construction ledger. Existing town art (4), Sento
drawing (4), level guide (6), governor (16) and deputy/Sento engine (8)
regression checks also pass.

## Build and publication gates

Public pages, promotion text, browser bundles, versioned entry references
and the reproducible press kit are generated together. Verification includes
build reproducibility, syntax/whitespace, source/minified runtime parity and
the initial-download size budget. The final entry measures 4,114,372 raw /
1,131,971 gzip bytes: +5,584 / +1,393 from v5.33.3 (about 0.14% / 0.12%).
The raw ceiling remains 4,130,000; the gzip ceiling is 1,132,600, leaving
629 compressed bytes of headroom. No media or dependencies are added.
GitHub pull-request checks cover
the complete browser/engine and Worker suites before merging.

Production verification uses deployment status and public read-only pages.
No real player account is used for taxation, authority spending or rule
adoption during this release's verification.
