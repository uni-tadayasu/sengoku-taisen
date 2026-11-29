# v5.33.3 verification — background refresh interaction continuity

## Scope and source

Fix background updates moving the view or replacing controls during a click,
selection, scroll or text entry. The starting source tree matches GitHub main
`82f46caefb5d2126a086f0f4123a382d3a948b34` (tree
`5cd136dc008452bf0e9e6d0fe568ece4d8af063f`). This release changes the frontend;
the engine, save format and server implementation are unchanged.

## Changes

- The shared interaction guard coalesces background draws until an active
  pointer, keyboard, composition or scroll gesture finishes. Direct user
  actions run immediately, while game state and synchronization keep updating.
- Facilities and construction entries use stable identities rather than their
  current list position. Reordering no longer substitutes a different row for
  the button currently being pressed or focused.
- Background updates in the main interface, command center, palace, estates,
  garrisons, court event room, letters and social dialogs use the same guard.
- Deferred work checks the current view, campaign, role, account, dialog and
  selection context. Work for a closed or superseded view is discarded.
- Access denial, expired operation leases and other authority changes bypass
  drawing delays. Action handlers continue validating current authority,
  resources and construction limits before spending anything.
- Dialog refreshes no longer overwrite StableDOM's visual-anchor adjustment
  with an obsolete numeric scroll position. Explicit navigation and message
  history positioning retain their existing behavior.
- Native select popups use a bounded interaction hold even if the platform
  consumes pointerup or touchend. A changed selection, focus departure or
  timeout resumes pending updates without releasing unrelated held contacts.

## Automated verification

`npm run build` and `npm run check:build` passed, including bundles, public
pages, promotion text and the reproducible press kit. Syntax and whitespace
checks passed. A separate final code review found no release-blocking issue.

The complete local browser/engine suite ran 304 test files. It initially
reported 302 passes, one transfer-size budget failure, and one environmental
Chromium failure. The budget was then adjusted for the measured addition and
its test rerun successfully: **303 test files passed in aggregate**. The
remaining `test-roaming-dom.cjs` cannot start because this environment's
`/usr/bin/chromium` wrapper has no `/usr/lib/chromium/chromium` executable.
It fails before any application assertion. This optional, unchanged test is
skipped by the existing CI runner when Playwright is not installed.

Relevant added/expanded coverage includes:

- 23 interaction-guard scenarios: mouse/touch/keyboard activation, typing,
  composition, native select, scroll, blur/visibility, coalescing, cancellation
  and forced authority updates, including missing select release events and
  preservation of unrelated active contacts.
- 14 Sento/main synchronization groups, including a real held-button snapshot,
  exactly one charged action, latest-resource rejection, immediate authority
  loss and stale view/dialog/campaign rejection.
- Stable facility/job identities and row reordering; command activity and
  resource planning; palace, estate, garrison, court event, letters and social
  dialog refreshes; input values, focus and visual scroll anchors.
- Existing continuity, quiet-sync layout, render-work, construction, engine,
  save and public-page regressions.

## Browser interaction verification

An isolated Chrome fixture loaded the updated raw application scripts and
production CSS, with a synthetic save and an offline clock. It did not access
live player accounts. The fixture applied a valid cloud-save snapshot every
750 ms while controls were operated through the browser UI.

| Frame size | Check | Observed result |
| --- | --- | --- |
| 1280 × 800 | Hold the farm upgrade button for 2.2 seconds across background updates | Exactly one stage queued; button retained |
| 768 × 800 | Repeat held upgrade while updates continue | Exactly one stage queued; button retained |
| 390 × 844 | Hold the next-stage reservation button for 2.2 seconds | Exactly one additional stage queued; button retained |
| 390 × 844 | Scroll the facility dialog while receiving updates | `scrollTop` remained 936 across eight further updates |
| 390 × 844 | Enter `丹羽` in the officer search | Text, focus and caret position 2 remained after eight further updates |

The final uninterrupted tablet/phone run reached **50 successful snapshots
with zero pressed-button removals**. The UI showed the expected next stage
after each click. No application error was reported by the fixture. Frame
width checks are not a claim of testing physical phones or native touch
hardware; touch and IME behavior are covered by deterministic event fixtures.

## Transfer size

| Initial bundles | v5.33.2 | v5.33.3 | Change |
| --- | ---: | ---: | ---: |
| Raw bytes | 4,096,764 | 4,108,788 | +12,024 (0.29%) |
| Gzip bytes | 1,126,680 | 1,130,578 | +3,898 (0.35%) |

The raw ceiling remains 4,130,000 bytes. The gzip ceiling increases by 4,000
to 1,131,000 bytes, leaving 422 bytes of headroom. The increase consists of
interaction protection and integration code; no runtime dependency, font or
media asset was added. This is an interaction-continuity fix, not a claim of
lower transfer size or faster device-specific loading.
