# v5.38.0 verification — reaccession consent and independent Sento

Date: 2026-11-29 (JST).

Base: GitHub main `7aadb4d3a7f55956a86c9a8b39d189a5e1e9b4dd` (v5.37.0).

Status: local verification is complete. All 310 executed frontend test files
passed (one optional Playwright file was skipped). The full server run passed
157 of 160 files; its three remaining files assumed immediate reappointment
without recipient consent. Only those fixtures were updated to explicitly
accept their invitations, retaining every existing assertion. All three then
passed individually: interim Insei (3 checks / 80 calls), Insei (23 / 400),
and retired Emperor (14 / 372). Production code was unchanged during those
fixture corrections. Focused API/UI, migration, actual browser integration
and exact backend bundle checks also passed. Publication is gated on the
GitHub checks for the final commit.

## Recipient consent before reaccession

The current 上皇 or 法皇 is invited to become Emperor when the Chancellor
appoints them directly. The same consent requirement applies when the
Chancellor approves the Emperor's nomination of the retiree. Both kinds of
retirement, including interim abdication and subsequent ordination, use the
same server-owned consent record.

Creating an invitation changes neither the crown nor the retiree's title,
membership, home, assets or development queues. Non-staff retirees can be
invited without first restoring their Kyoto membership. The recipient must
review the request and explicitly accept or decline. Only its requesting,
currently authorized Chancellor can cancel it. Reading a notification is not
acceptance; requests have no automatic acceptance or time-based expiry.

Acceptance validates the recipient, requesting Chancellor, retirement and
ordination identity, membership/deputy terms, current crown, moderation
epochs, source nomination and world-clock revision. Receipt, acceptance,
necessary membership restoration, retirement exit and coronation commit in
one database batch. An intervening authority change permanently invalidates
the request, even if the original state is subsequently restored. Ordinary
appointments and the recipient's existing self-accession route retain their
established rules.

All mutations have actor-scoped receipts. After an uncertain response, the UI
first performs receipt-only lookup and requires an explicit retry when no
receipt exists. Replayed acceptance cannot apply another coronation. Pending
invitations appear before resolved history, with a limit of 20 per incoming
or outgoing list. A declined or cancelled succession invitation leaves the
original nomination available for its existing cancel/reject operations.

The app, social inbox and service worker recognize `courtReaccession` as a
navigation destination. It opens a freshly loaded overview and never accepts
an invitation. Low-rank recipients can see and answer their request. No new
polling loop was introduced.

## Independent Sento base

The current retiree's Sento is their personal independent holding. Current
Sento status excludes shared Kyoto ownership/development before dormant
staff, regency, formal-membership or external-office entitlements are checked.
Both `/court/estate` and the legacy `/staff/base` construction routes enforce
the exclusion. The court overview omits the shared-estate entry and both
full/owners field projections omit the retiree's extra shared Kyoto holding.
The map and town identify Sento as an independent base.

Sento's 12 personal facilities, castle, garrison, paid construction and
development ledger remain separate. Already paid shared Kyoto work retains
its receipt and completes exactly once. Existing Kyoto enhancement and
economic projections remain inherited benefits; they confer no development
access. The update does not rebalance those benefits or migrate existing
player assets. Protected-base battle rules are unchanged.

## Focused verification

| Suite | Result |
| --- | --- |
| Reaccession API | 28 scenarios, 697 local API calls, maximum 55 SQL binds |
| Reaccession notification | 9 scopes, 198 local API calls |
| Migration and health | 4 scenarios, 5 health calls |
| Independent Sento | 3 scopes, 103 local API calls |
| Existing succession approval | 27 scenarios, 816 local API calls |
| Existing retirement/ordination | 17 scenarios, 406 local API calls |
| Interim abdication | 15 scenarios, 368 local API calls |
| Sento construction/save | 20 scenarios, 234 local API calls |
| Shared Kyoto estate | 22 scopes, 514 local API calls |
| Inherited palace enhancements | 7 scopes, 174 local API calls |
| Recipient consent UI | 17 cases |
| Existing court UI / transport / membership | 74 / 71 / 42 cases |
| App notification / service worker / social inbox | 9 / 8 / 10 cases |
| Field presentation/action guards | 34 cases |

The API tests include unauthorized answers, legacy request bodies, account
switches, retirement/ordination changes, ABA authority changes, competing
answers, rollback, lost responses and idempotent recovery. The combined
deputy/retiree case preserves Kagoshima and Sento development while pending,
and restores the existing retained development after a later retirement.

All 77 migrations are exercised. Migration 0075 adds the consent/receipt
tables and 39 permanent invalidation triggers. Migration 0076 extends the
notification destination constraint while preserving existing rows, receipts,
sequence high-water mark and the original dependent trigger definition. A
populated pre-upgrade database retains its crown, retirement, staff, personal
saves and shared ledger. Health is unavailable after 0075 alone, available
after 0076, and unavailable if a required invalidation trigger is missing.

## Actual browser and Worker integration

The managed preview mounts the production `SengokuCourt` UI against the
actual Worker and isolated SQLite/R2 fixtures. External network requests are
disabled in the fixture server; no live player's account or save is used.

- Chancellor invitation to 法皇: current crown, Sento and all four resource
  balances remain unchanged.
- 法皇 declines: title, home and assets remain; no coronation occurs.
- A new invitation is explicitly accepted by 法皇: the crown changes once;
  the ordinary cloud-sync path stores `kyoto_gosho` and retains assets.
- 上皇 follows the same invitation/confirmation/acceptance flow and the same
  authoritative home transition.
- The retiree overview shows its personal independent Sento and no shared
  Kyoto construction entry.
- Desktop (1280), tablet (768) and phone (390) iframe viewports were inspected.
  The confirmation text and buttons wrap and remain usable at narrow widths.

## Build and footprint

`npm run build` regenerates public documents, search/feed, promotion text,
initial bundles and the press kit. `npm run check:build` checks exact generated
content against source. Versioned references and service-worker release use
`5.38.0-20261129`.

Initial bundles measure **4,158,773 raw / 1,141,591 gzip bytes**: +32,372 raw
and +6,220 gzip from v5.37.0 (about 0.78% and 0.55%). The explicit measured
budget is 4,162,000 raw / 1,143,000 gzip, leaving less than 4 KB raw / 2 KB
gzip headroom. No new media, font files or runtime dependencies are added.
This measures download footprint, not device-specific loading latency.

## Backend distribution bundle

The backend build contains 80 modules. All 80 source modules and 78 migration
files match the repository byte-for-byte (158 compared files). The bundled
Worker passes 15 existing feature-route groups and six new isolated cases,
with 241 local API calls, a maximum of 55 SQL binds and zero external
requests. The new cases cover both titles, unauthorized answers, acceptance,
decline/cancel, receipt recovery, succession approval, independent Sento and
ordination invalidation.

The Worker entry is 2,169,893 bytes; SHA-256:
`375c0ce3646974b90298a7d22c5a1cf890b0511e6d6a2a54d47bbcb68f27d6b5`.
The official source workflow pushed commit
`9db3a5b8df1f7d227a9b5316521fbc6a8e966dea` and packaged the unchanged build.
The saved backend version is 124; deployment status is recorded below.

## Release checks

The release uses the exact reviewed source for GitHub and the backend Site.
Backend Worker modules and Drizzle migrations are compared byte-for-byte.
The backend keeps its existing public audience and `DB`/`BUCKET` bindings.
GitHub checks and Pages deployment must finish successfully for the final
published commit. Live backend interaction is not used as a substitute for
isolated regression and exact bundle verification.
