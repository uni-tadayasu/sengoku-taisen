# v5.47.0 — Campaign march animation and regional attack selection

Date: 2026-11-30 (Asia/Tokyo)

## User-visible changes

- The campaign map reuses the shared-field armored soldiers, banners, route lines, progress and arrival clock. It shows castle, branch and shared-field marches, with at most three formations.
- The map subscribes to the existing travel snapshots while mounted. Clock updates change the overlay only; they do not rebuild terrain, reset the camera, export a save or settle a battle. Leaving the map, replacing its container or returning to start selection disposes the subscription and rejects late callbacks.
- The campaign toolbar adds **進軍を見る** and **地域から出陣**. The first frames the routes only when pressed. The second groups castle and support-base targets under the nine existing geographic regions, including 東海 and 四国.
- The campaign regional dialog supports region and text filters, disabled reasons, an explicit **一覧を更新** action, and a shortcut to the shared field with the same region selected. It rechecks a selected target before opening the existing army, troop and tactic dialog.
- The shared field adds a regional panel with castle/lord/province search and twelve rows per page. Targets use the exact player ID, holding castle ID and optional branch ID. Occupied holdings are classified by their actual castle region. Partial loading is labeled and uses the existing additional-page request.
- Target selection does not assign an army or launch an attack. Formation selection and final departure continue through the established guarded paths, including the existing three-march limit and attack confirmation.

## Validation

New behavioral tests:

| Test | Result |
| --- | --- |
| `tests/test-campaign-marches.cjs` | 9 scenarios passed |
| `tests/test-campaign-regional-attacks.cjs` | 8 scenarios passed |
| `tests/test-field-regional-attacks.cjs` | 7 scenarios passed |

Existing march-layer tests cover mixed castle/branch/field formations, branch directions, duplicate IDs, malformed input, route projection, label avoidance, time pauses and disposal. Existing field, attack-army, territory, map-navigation, court-estate and input-continuity tests also pass.

The complete local test runner executed 324 test files. After correcting the event-listener scope and rerunning the five affected extraction fixtures, **323 test files passed**. The remaining optional `test-roaming-dom.cjs` could not launch its local Chromium executable in this environment; no browser was installed or substituted for that test. Actual browser inspection for the changed features used the supported cloud browser and the isolated fixture described below. GitHub Actions provides the complete-suite release gate in its normal environment.

`npm run build` and `npm run check:build` succeeded. Generated entry parity, asset fingerprints and offline shell checks succeeded. The three new tests are also included in `npm run test:interface` and automatically discovered by the full test suite.

## Visual and interaction verification

An isolated fixture loads the actual engine, map, march renderer, field module, army picker and production CSS. It extracts the actual campaign regional functions and supplies mock field GET responses. It performs no production request, save or battle settlement. The fixture is outside the shipped repository.

- Desktop: three separate routes and moving formations; the explicit route-focus control changes the camera.
- 390-pixel viewport: regional dialog changes from 東海 to 四国, selects 高知城, and opens the existing army-selection dialog. Choosing the saved 四国方面隊 updates the three officers and preserves the target.
- 320-pixel viewport: shared-field regional cards form one column; two lords at 駿府城 remain separate choices. Selecting the second lord opens that lord's attack/army panel.
- 820-pixel viewport: shared-field regional cards fit two columns and controls remain visible.
- Read-only DOM measurements showed no horizontal body overflow at 320px and 820px (305/305 and 805/805 content/client pixels after scrollbar space).

## Entry footprint

The shipped bundles total **4,242,819 raw bytes / 1,166,255 gzip bytes**. Compared with v5.46.1 this is **+19,317 raw / +4,975 gzip bytes**, approximately **0.46% / 0.43%**. No images, fonts, audio or runtime dependencies were added. The measured budget leaves 681 raw and 1,245 gzip bytes of headroom. Byte size is not a loading-time or frame-rate claim.

No game-engine rules, Worker API, live database, schema or save format changed.
