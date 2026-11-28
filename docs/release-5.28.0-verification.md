# Ver.5.28.0 verification

Release: `5.28.0-20261129`  
Baseline: `589568db3fd58e1aa7e2f1b29810c6661cd2459d` (Ver.5.27.0)

## Changes and preserved behavior

- Remove the 8px entrance translation of headings and toolbars. A scroll snapshot taken during that animation could otherwise turn its remaining movement into an incorrect scroll correction. Entrance opacity and decorative effects remain.
- Share one scroll snapshot through nested patches in a preserved update. Retain connected input nodes, focus, selection, user-scroll cancellation, viewport checks and render-error cleanup. Skip delayed scroll restoration when all captured panes are at the origin.
- Render cyan, gold and violet network/asanoha decoration behind the interface. Only transform and opacity animate. Admission is limited to eight visible UI backgrounds on desktop or four with a coarse pointer, with no overlapping ancestor/descendant layers. Hidden tabs, offscreen panels and quiet-motion preferences stop the applicable animation.
- Carry forward collision-free label candidates in the town layout search. Candidate ordering, search limits, exact placements and the compact-list fallback remain unchanged.
- Pack contiguous groups of roster records even when their optional fields differ. Preserve all 281 records, property presence/order and independent mutable nested data. No game data, API contract or server logic changed.

## Deterministic work comparisons

These are operation counts from the same fixtures, not frame-rate or device-speed estimates.

| Fixture | Before | After |
| --- | ---: | ---: |
| Scroll geometry reads in a preserved render with 12 nested patches | 28 | 4 |
| Full descendant scroll scans in that render | 2 | 1 |
| Town label collision checks, 375px compact | 6,862,379 | 451,999 |
| Town label collision checks, 440px with larger labels and list fallback | 7,016,079 | 476,289 |
| Town label collision checks, 440px normal compact | 39,024 | 30,353 |
| Town label collision checks, 819px desktop | 154,979 | 101,886 |

The two tight-layout fixtures perform 93.4% and 93.2% fewer collision checks. Tests retain the previous exact placement and fallback results; the new budget guards against repeating the expensive search.

## Distribution size

The six initial CSS/JavaScript bundles, measured with the existing asset-budget test (gzip default level):

| Bytes | Ver.5.27.0 | Ver.5.28.0 | Reduction |
| --- | ---: | ---: | ---: |
| Uncompressed | 4,128,593 | 4,084,383 | 44,210 |
| gzip | 1,126,585 | 1,123,659 | 2,926 |

Existing limits of 4,130,000 raw and 1,127,000 gzip bytes are unchanged. The main improvement is reduced repeated computation and animated surfaces; compressed transfer savings are modest.

## Local validation

- `npm run build` and `npm run check:build`.
- `npm run test:entry`, including the new mixed-roster packing parity test.
- `tests/test-asset-budget.cjs` and `tests/test-minified-runtime.cjs`: 78 public APIs and 62 gameplay/save checkpoints match the source build.
- Client suite: 287 of 288 files passed in the initial run. The remaining `test-roaming-dom.cjs` failed because the environment's system Chromium wrapper had no installed binary; it passed when rerun with an actual Chromium executable. All 288 files therefore passed, with that environment-specific rerun. The final entrance-motion regression also passed separately after the last motion correction.
- Server suite: all 136 test files passed.
- Public asset audit: 124 references across 11 changed HTML pages, including 23 content hashes, match their files and release. Offline entry covers nine fingerprinted code references and 31 required resources.
- `git diff --check`.

## Browser checks

Chromium 158 browser emulation against the production bundles, with local fixture saves and external services blocked. No production player data was used or changed.

| Viewport | Touch | Repeated cloud-save updates | Scroll/content position | Input node, value and focus |
| --- | --- | ---: | --- | --- |
| 1440 × 900 | No | 8 | Unchanged | Retained |
| 390 × 844 | Yes | 8 | Unchanged | Retained |
| 820 × 1180 | Yes | 8 | Unchanged | Retained |
| 1180 × 820 | Yes | 8 | Unchanged | Retained |

Each check starts at scroll position 480 and applies the real `SengokuBridge.applyCloudSave` path while retaining an input containing `入力途中`. All 32 updates retain scroll position 480 and the same content anchor. No uncaught JavaScript errors or page-width overflow were observed. Title, town and settings screenshots were also visually inspected for decoration, clipping and text readability.

This verifies the reproduced update/animation interaction and the tested layouts; it is not a physical-device or network-latency benchmark. CI and GitHub Pages publication results are recorded on the release pull request.
