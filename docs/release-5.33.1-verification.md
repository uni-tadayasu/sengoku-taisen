# v5.33.1 verification — Sento layout, read efficiency and retired BGM

## Scope

Resume the unfinished Sento performance work, make the palace usable on PC,
phone and portrait/landscape tablet layouts, retain the prepared transparent
chrysanthemum crest, and remove the cloistered emperor's dedicated BGM.

## Behavior and continuity

- The 12 independent Sento facilities retain their levels and level-20 limit.
- Verified Kyoto enhancements, paid construction, role transitions, and retained
  Kagoshima ownership remain covered by existing engine and UI regressions.
- One income calculation builds one effective-facility snapshot rather than
  seven. The snapshot lives only for that synchronous read; it is not retained
  across actions, clock changes, roles, projection updates or construction.
- The castle portion of Kyoto's verified history is indexed when its projection
  is replaced. Its chronological completion boundaries are unchanged.
- Town rendering shares its main construction snapshot; nested helpers still
  account for three complete construction-list reads in the rendering fixture.
- Palace entry buttons wrap according to the actual overview width, including
  a narrow PC console. Facility columns adapt to their own container width.
- Insei uses the established visual-viewport measurement controller, safe-area
  gutters, a bounded scrolling body and retained header/footer controls.

## Saved local performance comparison

Measurements used the same fixed Sento save and court/world-rule projection,
Node v24.22.3, and median repetitions. These are local fixture timings, not an
FPS or whole-device speed claim.

| Operation | Previous median | Updated median | Reduction |
| --- | ---: | ---: | ---: |
| Income read | 0.2867 ms | 0.1115 ms | 61.1% |
| Economic/display read bundle | 0.8077 ms | 0.5759 ms | 28.7% |

Read-result and 60-second-advance result digests matched exactly before/after.
The retained UI comparison produced 36 identical markup results across
ordinary/Sento roles, initial/queued/completed facilities and expanded/collapsed
views. Frontend and server engine sources remain byte-identical.

## Browser layout checks

An isolated Chrome fixture used production town/facility/modal declarations,
engine, artwork, full production CSS order and layout modules. Synthetic data
and navigation glue prevented access to live player accounts.

| Viewport | Checked surfaces | Result |
| --- | --- | --- |
| 320 × 740 | 12 facilities, facility ledger, farm detail/queue | No document/modal horizontal overflow |
| 390 × 844 | 12 facilities, farm detail | No document/modal horizontal overflow |
| 768 × 1024 | 12 facilities, farm detail | No document/modal horizontal overflow |
| 820 × 1180 | Facility ledger, retained Kagoshima management | No document/modal horizontal overflow |
| 1024 × 768 | 12 facilities, farm detail | No document/modal horizontal overflow |
| 1180 × 820 | 12 facilities, Sento castle management | No document/modal horizontal overflow |
| 1440 × 900 | Town/entry layout, 12 facilities, farm detail | No document/modal horizontal overflow |

Visible modal bodies scrolled within the available area; header and footer
rectangles stayed within the frame. Actual queue creation updated the next
stage and cost display. Completion and save continuity are covered by engine/UI
regressions; the browser fixture's fixed court timestamp intentionally limits
its clock advancement.

The separate Insei fixture loaded the same complete CSS cascade and confirmed
bounded dialog/content/footer layouts at narrow phone, tablet and desktop
widths, duties/AI views and search. Simulated keyboard viewport tests cover
320/390/768/1366-pixel widths and height/offset changes, preserving inputs and
scroll. This is not a physical-device or mobile OS keyboard test.

## Dedicated BGM retirement

- The dedicated track metadata, ID lookup, global activity activation and native
  stream creation were removed. Stale active responses cannot re-enable it.
- Compatibility shutdown releases an old dedicated media element, decoded
  buffer, nodes and outstanding requests, then follows existing playback,
  pause, mute, hidden-page and voice-interruption rules.
- `/config` advertises `cloisteredEmperorMusic: false`; `/music` and `/config`
  always return the inactive compatibility object, including null holder/time
  fields, so already-open older clients can stop at their next poll.
- The dedicated 8,456,496-byte MP3 was removed. The updated service worker
  returns 410/no-store for its old URL variants before any cache/network/range
  lookup. Ordinary and operator audio caches retain offline range playback.
- The normal 20 selectable tracks and 21-track broadcast catalog are unchanged.

The targeted retirement suites cover new/old active payloads, stale responses,
paused/muted playback, direct old-ID playback, native/decoded cleanup, operator
broadcast continuity, active lawful holders, reconnects, zero extra activity
queries, and 20 retired-cache request variants. All passed before packaging.

## Release gates

The final build and generated-asset consistency check passed. All 147 isolated
Worker API test files passed. The frontend run passed 301 of 302 files; its
remaining roaming DOM test could not launch the environment's incomplete
`/usr/bin/chromium` installation. Re-running only that test with the existing
working browser (`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/tmp/chromium`) passed,
so all 302 frontend test files have passing results without source changes.

Publish the corresponding Sites API archive and GitHub Pages frontend together,
after repository checks validate the uploaded source. Publication status is
recorded by the deployment and pull request rather than asserted in this file.
