# v5.46.0 — 攻撃画面での部隊選択

Date: 2026-11-30 (Asia/Tokyo)

## User-visible changes

- Shared-field attacks and campaign castle/branch attack dialogs now include the same formation picker.
- Three march slots show active destinations, troop counts and officers, or available capacity. The existing combined limit of three active marches remains authoritative.
- Players can choose a saved formation without leaving the target, automatically form a unit from available officers, or change the commander and two deputy slots individually.
- All five existing saved formation slots and their names are retained. Marching officers, governors and branch commanders are marked unavailable. Quick selection does not dismiss a governor or change a branch assignment.
- Troop controls offer full force and an equal split across the remaining march slots. Splitting changes only the next departure's troop input and leaves the other soldiers at home for subsequent departures.
- Choosing a formation does not launch an attack. The target, troop draft and tactic stay in place. Shared-field confirmation includes the officers and becomes invalid when the army changes.

## Persistence and update behavior

`applyAttackArmy` uses the existing writer/time gates and local save path. Failed saving restores the complete prior engine state, including formation, governor assignments and logs. An unchanged formation does not save or append a log. The existing attack transport flushes the selected formation before the authoritative departure request.

The picker uses existing `assignArmy`, army presets and `SengokuArmyPlanner`; no game-engine rules, Worker API, live database or migration changed. The selection is part of the existing save format. Each march continues to capture its own army snapshot.

The automatic search runs only when the player presses its button. Officer display data is reused while ownership, variants, role and roster remain unchanged; duty availability is read fresh. Unchanged dialog ticks skip HTML patching so native selects remain usable. A genuinely changed army reconciles the officer inputs while preserving troop and tactic drafts.

## Automated verification

| Check | Result |
| --- | --- |
| `tests/test-attack-army.cjs` | 8 scenarios passed |
| `tests/test-attack-army-surfaces.cjs` | 12 scenarios passed |
| `tests/test-multi-marches-engine.cjs` | 11 scenarios passed |
| `tests/test-field-bridge.cjs` | 54 scenarios passed |
| `tests/test-field-full-army.cjs` | 12 scenarios passed |
| `tests/test-field.cjs` | 37 scenarios passed |
| `tests/test-battle-advisor-surfaces.cjs` | 9 scenarios passed |
| `tests/test-field-marches-bridge.cjs` | 10 scenarios passed |
| `tests/test-field-territories.cjs` | 19 scenarios passed |
| `tests/test-officer-health-ui.cjs` | 5 scenarios passed with the actual army picker loaded |
| `server/test-concurrent-marches.mjs` | 12 scenarios / 156 isolated HTTP requests passed |
| `npm run build` / `npm run check:build` | Generated files match the source |
| `npm run test:entry` | Entry, fingerprint, map/catalog packing and offline checks passed |
| `npm run test:interface` | All included interface and integration checks passed |
| Asset budget / minified runtime parity | Passed within the measured release budget |

The new tests cover actual engine and mounted UI behavior: independent three-army departures, fourth-army rejection, stale confirmations, all five presets, no unsolicited attack, save rollback, input/scroll retention, individual selection and untouched pending native-select input during clock updates. The existing battle reserve and officer-health fixtures now include the writer/save context and actual helpers used by the expanded attack dialog; the original health assertions remain intact.

Both new test files are included in `npm run test:interface` and the repository's automatically discovered full test suite. GitHub Actions remains the final complete-suite publication gate.

## Visual verification

A local isolated fixture uses the actual field, picker, engine, officer roster, StableDOM and production CSS. It performs no production request, player save or real attack.

- Desktop: automatic selection from waiting officers, one-active/three-active march states, unavailable formations and equal troop split.
- 320-pixel iframe viewport: officer cards and controls wrap without horizontal page overflow; the individual selectors remain inside the panel.
- 820-pixel iframe viewport: formation cards and individual selectors fit the tablet layout without horizontal overflow.
- The fixture is separate from the shipped repository and is not published.

## Asset footprint

The shipped bundles total **4,223,761 raw bytes / 1,161,359 gzip bytes**. Compared with v5.45.0 this is **+20,352 raw / +5,793 gzip bytes**, about **0.48% / 0.50%**. No images, fonts, audio or runtime dependencies were added.

The entry budget is set to 4,225,000 raw / 1,162,500 gzip bytes, leaving 1,239 / 1,141 bytes of headroom for this measured change. Byte size is not a measured loading-time or FPS claim. The minified runtime parity check verifies the classic globals and initialization order.
