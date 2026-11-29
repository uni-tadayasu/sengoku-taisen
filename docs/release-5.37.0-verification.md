# v5.37.0 verification — retained Kagoshima, cloistered appointments, and food-stock upkeep

Date: 2026-11-29.

Base: GitHub main `4011eca891acade91e5c8c7b49d47f8210f36505` (v5.36.0).

Status: the final frontend/engine suite passed 309 / 309 executed files, with
one optional file skipped. The combined server suite passed 156 / 156 before
the additional food-stock request; the affected API suites passed again after
that change. Final bundle smoke and packaging passed. Backend version 123
was published successfully; frontend publication follows the GitHub checks.

## Verified scope

### Retained Kagoshima domestic administration

An authenticated deputy operator who is also the current Sento resident and
still owns Kagoshima can select either residence for domestic administration.
The selection is transient; it does not change the player's protected roles,
canonical home (`sento_gosho`), or saved campaign identity.

Kagoshima uses the existing personal ledger with 64 facilities, each capped at
level 32. Sento retains its separate 12-facility development ledger. Facility
costs, queued upgrades, completion, walls, and manual or automatic governor
placement follow the selected residence. A completed wall upgrade updates the
corresponding castle. Reloading or synchronizing a save preserves paid work.

Resources, research, troops, command points, and construction capacity remain
shared. Both development queues count toward construction capacity, including
two simultaneous jobs with the same facility identifier in different
residences. Changing the displayed town cannot create extra construction slots
or bypass paid-queue validation. Shared economic and command calculations are
independent of the displayed residence; applicable completed facility effects
use the highest level rather than adding duplicate production. Monthly events,
garrisons, and campaign-boundary simulation produce the same result in either
view.

Role or ownership loss invalidates the transient domestic selection. Server
validation preserves completed levels and paid work against stale saves.
Automatic appointment in Sento also preserves governors assigned to built
Kagoshima-only facilities and reserves their officers from reassignment.

### Appointed offices granted by the cloistered emperor

The currently authenticated 法皇 can grant an appointed office to any other
non-banned player with an actual saved campaign. Eligible recipients include
the operator, Emperor, formal Kyoto members, Regent, deputy operator, and
players of other clans or bases. A lease-only row with a null saved campaign
is not a valid recipient. The actor cannot appoint or dismiss themselves.

The six existing appointed offices remain unique: one appointed holder per
office and one appointed office per player. A 法皇 grant can coexist with a
same-named formal Kyoto office and with the recipient's existing royal or
administrative role. It does not change the recipient's home, clan, formal
membership, or primary title. Public identity displays retain that primary
title and show the additional 任命官職 separately.

The dedicated `canAppointOffices` capability controls this UI and the
`/court/offices` route. It does not confer Emperor appointment, Regent
appointment, succession approval, or private Kyoto roster access. The office
section remains usable by an authorized 法皇 whose ordinary court admission
flag is false. Ordinary chat and audience permissions remain separate.

A persisted grant source distinguishes 法皇 appointments from legacy
administrator appointments. Existing administrator constraints remain in
place. A 法皇 appointment survives formal Kyoto admission, while the existing
administrator appointment rules still apply to legacy grants. Membership
review explains this difference and requires a new review if the continuation
policy changes before submission. Migration
`0074_cloistered_court_appointments.sql` supplies the grant-source distinction.

### Food-stock upkeep

A rice deficit no longer removes troops while any held rice remains. The
existing monthly settlement applies the rice troop allowance only when the
actual stock is zero and the rice balance remains negative. Exact zero with
nonnegative rice flow causes no rice-driven loss. A separate gold deficit
retains its existing allowance and cannot activate the rice limit while food
reserves remain.

Production and upkeep continue to accrue with elapsed time. Monthly settlement
uses the stock after completions, arrivals, garrison growth, and monthly events.
Offline progress checks each month in order. No new midmonth cut was added.
Reduction order, protected marching/external forces, and cumulative branch
receipts remain unchanged. Replenishing food does not erase a previous valid
receipt or apply it again. The upkeep log identifies exhausted rice and/or a
gold deficit, and the resource ledger, help, command briefing, and guide explain
the new condition. Browser and server engines are byte-identical.

## Automated checks

Counts of cases or scenarios below are local checks within a test file; they
are not additional full-suite test files and should not be added to the
suite totals.

| Check | Recorded result |
| --- | --- |
| Final frontend/engine run with all three requests | 309 / 309 executed test files passed; 1 optional file skipped |
| Combined server run before the food-stock request | 156 / 156 test files passed, covering both domestic and appointment changes |
| Complete server suite before the additional appointment scope | 155 / 155 test files passed; historical domestic-work checkpoint, not the final combined server result |
| Retained domestic engine, `test-retained-domestic-engine.cjs` | 12 scenarios passed |
| Retained residence UI with actual application handlers, `test-retained-residence-ui.cjs` | 13 scenarios passed |
| Deputy/Sento Worker integration, `test-deputy-sento.mjs` | 13 scenarios, 406 local API calls; maximum 58 bound parameters |
| Sento save and upgrade integration, `test-sento-upgrades.mjs` | 20 scenarios, 232 local API calls passed |
| Automatic governor regression, `test-auto-governors.cjs` | 26 scenarios passed |
| Branch priority, `test-branch-priority.cjs` | 7 scenarios passed |
| Court UI, `test-court-ui.cjs` | 74 scenarios passed |
| Authenticated court transport, `test-court-api.cjs` | 62 scenarios passed |
| Membership UI, `test-court-membership-ui.cjs` | 42 scenarios passed |
| Public court identity UI / surfaces / self identity | 16 / 9 / 9 scenarios passed |
| 法皇 appointment Worker integration, `test-cloistered-court-offices.mjs` | Final focused rerun: 10 scenarios, 425 local API calls; maximum 62 bound parameters, including the lease-only null-save fix |
| Existing external office Worker integration, `test-court-offices.mjs` | 11 scenarios, 244 local API calls passed |
| Formal office Worker integration, `test-court-formal-offices.mjs` | 11 scenarios, 220 local API calls passed |
| Food-stock upkeep engine, `test-upkeep-rebalance.cjs` | 22 scenarios passed |
| Existing engine / economy balance | 60 / 9 scenarios passed |
| Cloud upkeep coordinator / maintenance engine | 21 scenarios / 14 groups passed |
| Food-stock Worker integration, `test-upkeep-balance.mjs` | 23 scenarios, 227 local API calls; maximum 43 bound parameters |
| Server economic integration after the food-stock rule | 17 scenarios, 148 local API calls passed |
| Maintenance timeline Worker integration | 13 scenarios, 144 local API calls passed |
| Court attack cancellation and escrow Worker integration | 9 scenarios, 191 local API calls passed |
| Resource ledger UI / command briefing | 12 / 10 scenarios passed |
| Final post-fix production-bundle smoke | 78 modules, 41 local API calls, 13 feature routes, zero external calls; passed |
| JavaScript syntax and scoped whitespace/diff checks | Passed |

The optional frontend skip is `test-roaming-dom.cjs`: its optional Playwright
dependency is not installed in the execution environment. The changed screens
were separately exercised through the actual browser scenarios below.

The final frontend log is `frontend-v5370-rice.log` and reports 309 / 309.
An earlier combined run had one asset-budget failure; its measured allowance
was corrected before this final complete rerun. `server-v5370-combined.log`
reports 156 / 156 before the food-stock request. The affected upkeep,
maintenance, and court-attack API suites above were rerun after that request;
this record does not describe them as a second complete local server run.
GitHub runs the complete suites again on the exact pull-request commit.
The first GitHub frontend run also passed 309 / 309, with the same optional
skip. Its server economy check exposed an outdated assertion that both rates
must be nonnegative even with rice reserves. The corrected test verifies the
exact gold-funded limit with positive rice and negative rice flow, and adds a
separate exhausted-food case that requires both rates to be nonnegative.
Adding one soldier must exceed an active budget in each case; the former
assertion was not simply removed. All 17 economic integration scenarios passed
in the focused rerun. This follow-up changed tests and this record only, with
no runtime or deployment-artifact changes.

The isolated Worker tests make no production API requests. The reported
maximum statement sizes, 58 and 62 bound parameters, are below the existing
D1 test limit of 100.

## Initial asset budget

The initial bundles were measured against the stated v5.36.0 source baseline:

| Measurement | v5.37.0 | Change from baseline | Budget |
| --- | ---: | ---: | ---: |
| Raw bytes | 4,126,401 | +11,073 | 4,130,000, unchanged |
| Gzip bytes | 1,135,371 | +3,106 | 1,136,000 |

The original gzip ceiling of 1,132,600 bytes caused the single full frontend
run failure. The allowance now records the measured feature increase, with
3,599 raw bytes and 629 gzip bytes of remaining headroom; the final full
frontend suite includes the passing budget check. No new media, fonts, or runtime dependencies are part
of this allowance. These byte measurements do not establish device loading
speed.

## Actual browser checks

The browser fixtures used the current production application, engine, court,
styles, and public-identity code with synthetic local accounts and saves.
Network connections were blocked. They did not read or modify live player
accounts. Fixture clock controls advanced only local simulated time.

### Domestic administration

The browser followed the actual town controls from Sento to Kagoshima.
Kagoshima farm level 8 → 9 charged exactly 1,342 gold, 826 wood, 310 stone,
and one command, once. Reloading the saved snapshot retained the paid queued
job. Sento farm level 1 → 2 used its separate ledger and charged 350 gold,
215 wood, 81 stone, and one command.

Advancing the visible fixture clock completed both jobs. The saved farm levels
were `[9, 2]` for Kagoshima and Sento respectively, and the canonical home
remained `sento_gosho`. Automatic governor placement used the Kagoshima scope
and appointed nine governors, including the Kagoshima-only gold mine. The
fixture reported zero console errors and zero network calls.

The real town UI was checked at CSS viewport widths of 390, 768, 1024, and
1280 pixels. Each reported zero horizontal overflow. These are CSS viewport
checks in an iframe, not tests on physical phones or tablets.

### Appointed offices

The actual `Court.mount` flow performed and checked these transitions:

- Granting 中納言 to the Emperor displayed both 天皇 and the appointed 中納言.
  Dismissing that appointment retained the Emperor's primary title.
- A formal Kyoto 参議 and a same-named appointed 参議 were both visible.
- Revoking the actor's appointment capability removed an already reviewed
  confirmation without issuing a POST.
- A 法皇 with `eligible:false` granted 左大臣 to the operator while using a
  390-pixel CSS viewport, with zero horizontal overflow.
- Private Emperor appointment, Regent appointment, and Kyoto roster controls
  remained absent from the 法皇 appointment screen.

These checks validate the real UI flow against local synthetic request
handlers. Server authorization, transaction races, recipient eligibility,
receipt handling, and persistence are covered by the separate Worker tests.

## Build and finalization record

The final backend bundle passed its post-fix smoke check: 78 modules,
41 local API calls, 13 feature routes, and zero external calls. The source
helper was pushed at commit
`f68e8b1c24a532faa08db2686e9ccbdf527b7434`, and Sites version **123** was
saved and published successfully at 2026-11-29 13:15:59 JST. The native
deployment result returned status `succeeded` and the existing public URL
<https://sengoku-tento.hisa-0128-1996.chatgpt.site>. The audience and storage
bindings (`DB`, `BUCKET`) were preserved. This verifies publication through
the hosting operation; no live player account was modified for testing.

| Prepared artifact | Value |
| --- | --- |
| Backend archive size | 2,457,600 bytes |
| Packaged files | 78 |
| Archive SHA-256 | `0d5130dc6c0bf00ccc1ae2ca50220f1f8f52de0f812c19766e67447028f4c0e5` |
| Published Sites version | 123 |

The previous 121 / 122 prepared backend versions were superseded before
publication. The latest bundle includes all three requests and the
`riceStockUpkeep`, `retainedKagoshimaDomestic`, and
`cloisteredEmperorAppointments` health capabilities. Final frontend deployment
and complete GitHub checks are tracked on the pull request for this release.
