# v5.36.0 verification — Sento courtier dispatch

Base: GitHub main `a187771458daaa5da3388731194ddca712196eee` (v5.35.0).

## Scope

The current retired or cloistered emperor can hire and dispatch `kuge`
(公家) from `sento_gosho` through the existing private dispatch system.
The Sento town view links directly to that panel. Kuge use the existing
ashigaru recruitment cost (1 gold and 1 rice per person), capacity,
command costs, mission costs, travel, scouting, stationing, recall and
retaliation rules.

The new dispatch-source allowlist is separate from `MAJOR_CITY_IDS`.
The existing 129 destinations and Sento's capture/CPU-attack protections
are preserved. A real incoming field battle at Sento can provide the
usual one-use retaliation incident after the force is stationed.

Current role and ownership checks apply both in the engine and inside
the server transaction. Losing Sento authority blocks new hiring,
dispatch and retaliation while preserving free recall of existing forces.
The Sento reserve key is optional until used, preserving the saved shape
of existing campaigns. Private canonical state and immutable receipts
prevent save import or network retry from duplicating units or costs.
No database migration is needed.

## Automated checks

| Check | Result |
| --- | --- |
| Complete server suite | 155 / 155 test files passed |
| Complete browser/engine suite | 308 / 308 executed test files passed; 1 optional file skipped |
| New Sento engine tests | 5 cases passed |
| New Sento Worker tests | 8 cases, 111 isolated API calls passed |
| Existing dispatch Worker tests | 16 cases, 337 isolated API calls passed |
| Dispatch UI controller | 27 scenarios passed |
| Mounted DOM with production artwork | 6 scenarios passed |
| Mutation bridge / real social transport | 9 / 7 scenarios passed |
| Town links / menu navigation | 9 scenarios / 42 checks passed |
| Build and generated-file reproducibility | Passed |

The optional skip is the existing `test-roaming-dom.cjs` Playwright check;
the execution environment does not provide its optional browser dependency.
The actual browser checks below exercised the changed dispatch screen.

The Worker tests include both imperial titles, actual field attack and
one-use retaliation, renamed targets, outbound/return deadlines, save
rollback prevention, role revocation racing a write, free recall after
role loss and recovery after a lost successful response. The largest
observed statement has 55 bound parameters, within D1's limit of 100.

## Actual browser checks

Chrome loaded production engine, dispatch, travel, stable-DOM and artwork
scripts with synthetic local game data. The fixture blocked external
connections and did not operate live accounts.

Hiring 10 courtiers charged exactly 10 gold, 10 rice and one command.
A 10-person scout mission from Sento to Odawara charged 22 rice and one
command, moved outbound, produced its report, returned along the route,
and restored the reserve from 30 to 40. Arrival was advanced through
the fixture's visible local clock control.

The real panel was also rendered in same-origin iframe viewports of
320×740, 390×844, 768×1024, 1024×768 and 1280×900. Each reported zero
horizontal overflow. The 320px confirmation and recruitment controls,
desktop layout and selected-source labels were inspected. These are
CSS viewport checks, not physical-device tests.

## Deployment preparation

The frontend and server engine files are byte-identical. The corresponding
Sites Worker was built from the same source with the existing D1 `DB`,
R2 `BUCKET`, public audience and migration history preserved.

Worker bundle: 2,131,197 bytes, SHA-256
`83306f1762906baba524aae63a5353f224cf8ae7d4fde2d7cf5d51b1134abc40`.

Publish the compatible Worker before merging the frontend. Confirm
`/api/v1/health` reports version `5.36.0` and
`features.sentoKugeDispatch:true`, then require the PR checks and verify
the matching public frontend assets after Pages deployment.
