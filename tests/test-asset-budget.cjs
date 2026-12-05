'use strict';
// Guard the actual shipped entry, including compression, against accidental
// growth. These byte budgets do not claim a device-specific loading time.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {gzipSync} = require('node:zlib');
const root = path.resolve(__dirname, '..');
const groups = require('../tools/game-entry.json');
const rows = [...Object.keys(groups), 'game-title.bundle.css'].map(file => {
  const bytes = fs.readFileSync(path.join(root,file));
  return {file,bytes:bytes.length,gzipBytes:gzipSync(bytes).length};
});
const totalBytes = rows.reduce((sum,row)=>sum+row.bytes,0);
const totalGzipBytes = rows.reduce((sum,row)=>sum+row.gzipBytes,0);
// v5.6 adds formation comparison, multi-goal plans, the operations board,
// independent effects volume, aspect-preserving facility artwork, the cyber
// theme and locally hosted calligraphic font declarations.
// Allow their measured footprint explicitly while keeping a bounded entry;
// runtime work reductions are measured separately, not inferred from bytes.
// v5.6.2 adds exact variant font ranges, visible update discovery and the
// stronger cyber theme. Glyph files remain lazy and are measured separately
// in the font manifest. v5.7 adds the read-only defense ledger and scoped local
// plan persistence: 3,283,130 raw / 942,953 gzip bytes, +48,194 / +14,346 from
// v5.6.2. Keep modest headroom without treating byte size as loading latency.
// v5.9 adds direct operation/plan destinations, persistent reading position,
// construction blockers and confirmation-time preset validation. Measured:
// 3,309,958 raw / 950,478 gzip (+11,264 / +3,341 from v5.8.1).
// The watchlist, reserve planning and battle reports add 20,358 raw / 5,871
// gzip bytes to the v5.9.1 entry. The map's deferred payload is measured separately.
// v5.9.4 adds the luminous title/command surfaces and persistent FX controls.
// Measured against v5.9.3: +16,284 raw / +4,083 gzip. Hero images are separate
// responsive files; the smallest is 47,724 bytes and fits the offline art budget.
// v5.9.5 uses named-function-preserving minification and a compact officer
// roster. Keep the previous raw ceiling and tighten the shipped gzip ceiling.
// v5.9.12 synthesizes 21 scene-specific effects, routes intentional input
// and confirmed game results, and provides in-game audition controls. The
// entry adds 12,648 raw / 4,793 gzip bytes over v5.9.11 and no audio samples.
// v5.9.13 adds town phase switching and operator-only template launchers.
// The catalog and dialog are lazy. Measured entry delta: +3,772 raw / +1,464 gzip.
// v5.9.16 adds the shared candidate dialog and connects the individual editors.
// Lists use existing game catalogs and on-demand online lookups.
// v5.10 adds resumable server-owned summons, login-reward status, the paid
// reroll/choice interface, seasonal supporter catalog and operator payment/
// retention metrics. Final shipped bundles measure 3,475,095 raw / 967,511
// gzip bytes, up 74,760 / 20,640 from v5.9.17. Keep only 2,905 raw /
// 1,489 gzip bytes of headroom; the new
// SVG artwork is a separate lazy resource and is not hidden in this allowance.
// v5.10.1 adds shared BGM playback, the operator controls and revision-aware
// public configuration polling. Measured: 3,498,292 raw / 973,909 gzip bytes,
// +23,197 / +6,398 from v5.10.0. Keep 2,708 raw / 1,391 gzip bytes of headroom.
// The supplied MP3 is fetched on demand, outside these initial bundles.
// v5.11 adds imperial approvals, succession/regency controls and the private
// court event workshop. Twenty presets and the planning AI stay on the Worker;
// the entry includes the reviewed draft interface and authorization handling.
// Preserve a bounded footprint with less than 6 KB raw / 2 KB gzip headroom.
// v5.11.1 adds nomination, Chancellor certification/history, cancellation and
// identity-safe receipt recovery. Measured entry: 3,604,849 raw / 1,000,627 gzip,
// +19,564 / +4,364 from v5.11.0. Keep less than 5 KB raw / 2 KB gzip headroom.
// v5.12 adds distinct expulsion/reentry controls and the protected Kagoshima
// deputy role, including receipt recovery and canonical role-change sync.
// Measured entry: 3,640,347 raw / 1,009,482 gzip before the small legacy-home
// restoration fix (+35,498 raw / +8,855 gzip from v5.11.1). Keep less than
// 3 KB raw / 2 KB gzip headroom; no images, samples or new packages are added.
// v5.12.1 adds free-name selection to unban/readmission, preserves the exact
// name through lost-response receipts, and explains released names. Measured
// entry growth is 4,398 raw / 1,855 gzip bytes; no dependencies/assets added.
// Retain a tight allowance for this reviewed UI rather than an open-ended cap.
// v5.12.3 adds the deputy's all-100 commander, authenticated art routing,
// restoration and deployment controls. Measured entry: 3,656,797 raw /
// 1,014,785 gzip bytes, +8,867 / +2,438 from v5.12.2. Keep under 2.3 KB /
// 1.3 KB headroom. The three on-demand portrait resolutions are separate.
// v5.12.4 adds touch-tablet portrait detection and scoped reflow rules. The
// shipped entry is 3,670,170 raw / 1,016,759 gzip bytes (+13,373 / +1,974
// from v5.12.3), with no new images, fonts or dependencies. Retain less than
// 2 KB raw / 1.3 KB gzip headroom for this measured layout-only addition.
// v5.12.5 shares the tablet readability rules and adds landscape composition
// and screen-aware orientation detection. Measured: 3,680,208 raw / 1,017,724
// gzip bytes (+10,038 / +965 from v5.12.4), without new assets/dependencies.
// Keep less than 2 KB raw / 1.3 KB gzip headroom for this measured addition.
// v5.13 adds the Kagoshima scene selector/preview and half-resource battle
// receipts across field and covert views. Measured entry: 3,688,804 raw /
// 1,020,551 gzip bytes (+8,596 / +2,827 from v5.12.5). Keep less than
// 2.2 KB raw / 1.5 KB gzip headroom. The responsive artwork is separate;
// its compact offline variants are covered by the release-asset budget.
// v5.13.2 adds completed castle growth labels, the phone action row and the
// current deputy crest. Measured against v5.13.1: +2,996 raw / +777 gzip
// (3,691,862 / 1,021,342). Retain the existing gzip ceiling and 2.1 KB raw
// headroom. The 3,282-byte SVG crest is a separate, lazy image.
// v5.13.3 adds a transient, deliberate operator-recovery entry and its
// dialog/account/file-read cancellation guards. Measured against v5.13.2:
// +4,191 raw / +1,016 gzip (3,696,053 / 1,022,358). Keep 1.9 KB raw / 642 gzip bytes of
// headroom; no dependencies, images or server code are added.
// v5.14 separates delegated operational access from personal role identity and
// neutralizes public role wording while retaining crests and portraits.
// Measured: 3,699,092 raw / 1,023,091 gzip bytes (+2,001 / +536 from
// v5.13.4), with no new runtime dependencies or media assets. Keep less than
// 2 KB raw / 1 KB gzip of measured headroom.
// v5.15 adds transient court ownership protection and formal/appointed office
// designations. Measured: 3,703,283 raw / 1,024,283 gzip, +4,191 / +1,192
// over v5.14. No runtime dependencies or media assets are added. Retain
// less than 1.8 KB raw / 0.8 KB gzip of headroom for this reviewed feature.
// v5.16 adds per-castle scene routing, target-owner appearance propagation,
// the castle selector and the tenth product. Measured: 3,724,434 raw /
// 1,030,119 gzip bytes, +21,151 / +5,836 over v5.15. The 128 responsive
// scenes remain on-demand images; they are not fetched as part of this entry.
// Retain less than 1.2 KB raw / 1 KB gzip headroom for the reviewed change.
// v5.17 adds per-device consent/status/test controls and safe message/court
// notification entry. Measured: 3,735,337 raw / 1,032,941 gzip bytes
// (+10,903 / +2,822 from v5.16), including deferred court navigation.
// Keep under 1.8 KB raw / 0.8 KB gzip headroom; no new media or dependencies.
// v5.18 adds observer-limited ambient decoration and its display-setting copy.
// Measured: 3,745,557 raw / 1,035,751 gzip (+10,220 / +2,810 from v5.17).
// No new images, fonts, libraries or animation-frame loop are introduced.
// Retain less than 1.7 KB raw / 0.9 KB gzip headroom for this reviewed addition.
// v5.19 adds the shogunate government: policies, public works, daily duties,
// renown, milestones and account-safe receipt recovery. Measured entry:
// 3,783,957 raw / 1,045,513 gzip bytes (+38,400 / +9,762 from v5.18),
// including compact phone/tablet layouts. No media or dependencies are added.
// Keep 1,043 raw / 687 gzip bytes of headroom for this reviewed feature.
// v5.20 adds court shared holdings, ordinary-castle economic projection with
// appointment windows, shared construction UI and save-proof recovery.
// Measured: 3,834,645 raw / 1,059,272 gzip (+50,688 / +13,759 from v5.19).
// No new media, font or runtime dependency. Keep 1,355 raw / 728 gzip headroom.
// v5.21 adds public-lord labels, identity-safe ownership reads, owner search
// and readable field cards. Measured: 3,855,799 raw / 1,064,565 gzip bytes,
// +21,154 / +5,293 over v5.20. No media, font or runtime dependency is added.
// Keep 1,701 raw / 935 gzip bytes of headroom for this reviewed feature.
// v5.22 reduces repeated runtime work and adds occupied-territory/viewer-court
// controls. Measured: 3,860,260 raw / 1,065,852 gzip bytes (+4,461 / +1,287
// from v5.21, about 0.12%). This is a runtime/response optimization, not an
// entry-download reduction. No new media, fonts or dependencies. Keep only
// 940 raw / 648 gzip bytes of headroom for the reviewed field controls.
// v5.23 adds reviewed Kyoto admission and receipt recovery, regional territory
// inheritance, shared ownership/attack controls and the six-item touch dock.
// Measured: 3,881,312 raw / 1,071,019 gzip bytes, +21,052 / +5,167 from v5.22
// (about 0.55% / 0.48%). No media, fonts or runtime dependencies are added.
// Keep 1,188 raw / 681 gzip bytes of headroom for this reviewed feature set.
// v5.23.1 pairs the desktop rail utilities on short windows, reveals the
// current destination in the rail and starts blocked BGM on a completed click.
// Measured: 3,882,543 raw / 1,071,169 gzip bytes, +1,231 / +150 from v5.23.0
// (about 0.03% / 0.01%). No media, fonts or runtime dependencies are added.
// Keep 957 raw / 631 gzip bytes of headroom for these reviewed fixes.
// v5.24 adds permanent regional protection, voluntary castle release, court
// families and negotiated vassalage, alongside a durable community inbox,
// stable reading/input positions and reduced synchronous click work.
// Measured: 3,991,852 raw / 1,099,812 gzip bytes (+109,309 / +28,643 from
// v5.23.1, about 2.82% / 2.67%). No media, fonts or runtime dependencies.
// Keep 148 raw / 1,188 gzip bytes of headroom for the reviewed changes.
// v5.25 adds 24 fixed-rank noble records, their verified exchange/recovery UI,
// the formal-member town shortcut, explicit formal-admission status and
// compact house-symbol metadata (the SVGs are fetched on demand).
// Measured: 4,083,435 raw / 1,114,221 gzip bytes (+91,583 / +14,409 from
// v5.24, about 2.29% / 1.31%). No fonts or runtime dependencies were added.
// The 24 independent WebP portraits are loaded only on visible cards and are
// separately bounded by test-court-noble-artwork.cjs, never entry preloads.
// v5.26 adds shared-seat imperial retirement, the Sento residence, verified
// palace enhancement projection and succession/ordination confirmations.
// Measured: 4,116,235 raw / 1,122,924 gzip bytes (+32,800 / +8,703 from
// v5.25, about 0.80% / 0.78%). Sento reuses the existing palace illustration;
// no images, fonts or runtime dependencies are added. Retain 1,765 raw /
// 776 gzip bytes of headroom for this reviewed feature set.
// v5.27 limits the Sento catalogue to 12/20, adds the fixed-U ordination reward,
// preserves interaction during court refreshes and eliminates duplicate lease
// reads. The final build measures 4,128,593 raw / 1,126,585 gzip bytes,
// +12,358 / +3,661 from v5.26 (about 0.30% / 0.33%), with shared dedicated-
// portrait markup. Keep 1,407 raw / 415 gzip bytes of headroom against that
// measurement. The single new WebP remains lazy and is
// separately capped at 120 KB by test-cloistered-artwork.cjs; no fonts or runtime
// dependencies are added. These bounds still measure transfer size, not speed.
// v5.33.3 protects active pointer, keyboard, composition and scroll gestures,
// coalesces background view updates, retains keyed facilities/jobs and preserves
// reading anchors across the existing dialogs. Measured against v5.33.2:
// 4,108,722 raw / 1,130,548 gzip bytes, +11,958 / +3,868 (0.29% / 0.34%).
// The existing raw ceiling still covers this change. Increase only the gzip
// ceiling by 4,000 bytes, retaining 452 bytes of compressed headroom. No new
// media, fonts or runtime dependencies are included; this is a continuity fix,
// not a claim of smaller downloads or device-specific loading speed.
// v5.34 adds uncapped Sento validation and a real retained Kagoshima town.
// The paid Insei editor remains lazy. Measured entry: 4,114,372 raw /
// 1,131,971 gzip, +5,584 / +1,393 from v5.33.3 (about 0.14% / 0.12%).
// No new media or dependencies. Keep the raw ceiling and 629 gzip bytes
// of headroom for this reviewed addition.
// v5.37 adds independent retained-base domestic controls, scope-safe saves,
// all-player cloistered appointments, secondary office identity and food-stock
// upkeep. Against v5.36: 4,126,401 raw / 1,135,371 gzip, +11,073 / +3,106
// (about 0.27% / 0.27%). Keep the existing raw ceiling and 629 gzip bytes
// of headroom. No new media, fonts or runtime dependencies are added; this
// is the measured feature allowance, not a claim about loading speed.
// v5.38 adds persistent recipient consent, receipt recovery, notification
// destinations and independent Sento presentation. Measured entry: 4,158,773
// raw / 1,141,591 gzip, +32,372 / +6,220 from v5.37 (0.78% / 0.55%).
// Keep less than 4 KB raw / 2 KB gzip of headroom. No media, fonts or
// runtime dependencies are added; this allowance is not a latency claim.
// v5.40 adds Sento negotiation entry points, lord selection and role-neutral
// consent/payment labels while reusing the existing court negotiation flow.
// Measured entry: 4,163,312 raw / 1,142,885 gzip, +3,114 / +920 over v5.39
// (about 0.075% / 0.081%). No media, fonts or runtime dependencies are added.
// Keep 688 raw bytes of headroom and the unchanged gzip ceiling (115 bytes
// of headroom). This measured feature allowance is not a loading-time claim.
// v5.43 adds exact full-army controls, current/recommended/full-force comparisons
// and explicit input adoption. Measured: 4,169,803 raw / 1,144,847 gzip bytes,
// +6,979 / +1,863 over v5.42 (about 0.17% / 0.16%). No media or dependencies
// are added. Keep under 1.2 KB of headroom in each measured budget.
// v5.44 adds three independent march slots, arrival-order settlement and
// per-army progress while preserving legacy single-march saves. Measured:
// 4,179,087 raw / 1,147,771 gzip bytes, +9,284 / +2,924 over v5.43
// (about 0.22% / 0.25%). No media or runtime dependencies are added.
// Keep under 1.3 KB of headroom; this is a measured feature allowance,
// not a claim about loading speed.
// v5.45 adds the read-only shared-field march layer, armored SVG formations,
// shortest-route progress, and label avoidance for castles and map controls.
// Measured entry: 4,203,409 raw / 1,155,566 gzip bytes, +24,322 / +7,795
// from v5.44 (about 0.58% / 0.68%). No media, fonts or runtime dependencies
// are added. Keep 591 raw / 1,434 gzip bytes of headroom for this measured
// feature allowance; these bytes do not establish a loading-time claim.
// v5.46 adds attack-time formation selection, three march slots and troop
// splitting in the field and CPU dialogs. Measured: 4,223,761 raw / 1,161,359
// gzip bytes, +20,352 / +5,793 from v5.45 (about 0.48% / 0.50%).
// No media, fonts or runtime dependencies are added. Keep 1,239 raw /
// 1,141 gzip bytes of headroom; byte growth does not measure loading latency.
// v5.47 reuses the march layer on the campaign map and adds regional target
// selection to both maps. Measured: 4,242,819 raw / 1,166,255 gzip bytes,
// +19,317 / +4,975 over v5.46.1 (about 0.46% / 0.43%). No media, fonts or
// runtime dependencies are added. Keep 681 raw / 1,245 gzip bytes of
// headroom; these measurements do not establish a loading-time claim.
// v5.48 fixes the responsive header/dock stacking, measures dock clearance,
// tracks resized input viewports, adjusts the existing surplus curve and
// adds the derived Inji role through the shared office renderer.
// Measured: 4,246,356 raw / 1,167,095 gzip (+3,537 / +840 from v5.47).
// No media or runtime dependencies are added. Retain only 644 raw / 405 gzip
// bytes of headroom; this budget does not imply device loading latency.
// v5.50.1 adds owned-castle departure selectors and exact-target march status,
// including duplicate dispatch guards and source-aware battle previews.
// Measured against v5.49.0 with the same compressor: 4,263,843 raw /
// 1,172,189 gzip bytes, +17,028 / +4,962 (about 0.40% / 0.43%).
// No media, fonts or runtime dependencies are added. Keep 1,157 raw /
// 811 gzip bytes of headroom; this is a measured feature allowance,
// not a claim about device-specific loading latency.
// v5.51.0 adds atomic territory troop recall, confirmed-plan binding and
// accessible army/map review controls. Measured 4,275,338 raw / 1,175,068 gzip,
// +11,495 / +2,879 bytes over v5.50.1; no new media or dependencies.
// Keep less than 1.2 KB headroom in each measured bundle budget.
// v5.52 removes repeated march, pricing, ownership and synchronization work.
// Measured: 4,279,385 raw / 1,176,377 gzip bytes, +4,047 / +1,309 over v5.51.
// No media or runtime dependency is added. Keep under 1 KB of raw/compressed
// headroom. These are CPU-work improvements, not smaller initial downloads.
// v5.53 adds the all-map recall quote/action and the shared map/army review UI.
// Measured: 4,296,802 raw / 1,181,014 gzip bytes, +17,417 / +4,637 over v5.52
// (about 0.41% / 0.39%). No media, fonts or runtime dependencies are added.
// Keep under 1 KB raw/gzip headroom for this explicit feature allowance;
// byte growth does not establish a device-specific loading-time claim.
// v5.54 bounds map/layout DOM updates, batches advisor reads, shares in-flight
// GETs, reuses search text, and reflects confirmed recalls without repeat reads.
// Measured: 4,303,388 raw / 1,183,085 gzip, +6,586 / +2,071 over v5.53
// (0.15% / 0.18%), no new media or dependencies. Keep less than 1.2 KB raw /
// 1 KB gzip headroom for this explicit small runtime-work allowance.
// v5.55 trades stylesheet bytes for style work: game-layout.bundle.css files
// each rightmost :is()/:where() list under keyed selectors
// (tools/index-css-selectors.cjs), so browsers stop testing about 550 rules
// against every element on every style recalculation. Page-level state flags
// replace document-wide :has() rules, and the ambient network no longer moves.
// Measured: 4,368,176 raw / 1,188,684 gzip, +64,385 / +5,436 over v5.54.1
// (1.5% / 0.46%), all in the stylesheet; no media or dependencies are added.
// Keep under 1.2 KB raw / 1 KB gzip headroom. Bytes are not a latency claim.
// v5.56 adds Muromachi authority, eight unlimited facilities, timed production,
// the retired-emperor screen and appointment controls on the v5.55 renderer.
// Measured: 4443199 raw / 1204539 gzip, +75023 / +15855 bytes
// over v5.55. The on-demand SVG crest is separate; no runtime dependency added.
// Keep modest measured headroom without claiming device loading latency.
// v5.59 defers optional rooms, adds an on-demand tax dialog, and preserves
// direct, guarded receipts. Measured against v5.58.2: -78,457 raw / -22,099
// gzip bytes (4,348,757 / 1,178,820 total). Retain under 1.3 KB headroom.
// v5.60 removes repeated map/engine/connection work. The explicit scoped
// caches and invalidation checks add 5,030 raw / 1,780 gzip bytes (0.12% /
// 0.15%). Measured totals: 4,353,787 / 1,180,600. No assets or dependencies
// are added; leave less than 1 KB headroom. This is a runtime CPU change.
// v5.60.2 refreshes the authenticated title/domain identity and settles the
// accepted clock before a tax confirmation. Measured against v5.60.1:
// +2,002 raw / +550 gzip bytes, totals 4,356,240 / 1,181,369. The expanded
// tax recovery UI stays on demand. No media or dependencies are added;
// retain less than 1 KB of headroom in each entry budget.
// v5.60.3 shares current court/family affiliation across player surfaces and
// preserves authoritative clears when older identity responses arrive late.
// Measured against v5.60.2: +7,553 raw / +1,937 gzip bytes (0.17% / 0.16%),
// totals 4,363,793 / 1,183,306. Only the campaign, interface and community
// bundles grow; no media, dependencies or build/minification changes.
// Retain 207 raw / 694 gzip bytes of headroom for this measured correction.
// These byte budgets do not establish device-specific loading latency.
// v5.60.4 adds capped-production accounting, the five-asset Insei ledger and
// receipt-aware sync merging. Measured against v5.60.3: +11,497 raw / +3,466
// gzip bytes (0.26% / 0.29%); totals 4,375,290 / 1,186,772. No dependencies,
// media or extra polling are added. Retain 710 raw / 228 gzip bytes of room.
// v5.60.5 confirms the exact saved snapshot before returning to title and adds
// the sovereign's supplemental military appointments, receipts and role guards.
// Measured against v5.60.4: +32,341 raw / +7,566 gzip bytes (0.74% / 0.64%);
// totals 4,407,631 / 1,194,338. No media, dependencies or polling are added.
// Retain 369 raw / 662 gzip bytes of room for this measured feature addition.
// v5.60.6 adds five military ranks, confirmed promotion/demotion and current
// rank badges. Measured: 4,416,946 raw / 1,197,236 gzip bytes, +9,315 / +2,898
// against v5.60.5 (0.21% / 0.24%). No media, dependencies or polling added.
// Keep under 1 KB of explicit headroom; this is not a latency measurement.
// v5.62 adds facility growth/construction radars, the network command layout
// and continuous decoration bounded by one shared viewport animation budget.
// Measured against restored v5.60.7 (a4e4621): 4,451,718 raw / 1,205,886 gzip,
// +35,620 / +7,898 bytes (0.81% / 0.66%) from 4,416,098 / 1,197,988.
// No media or runtime dependencies are added. Retain only 282 raw / 614 gzip
// bytes of headroom; these payload measurements are not a loading-time claim.
// v5.62.1 separates the title copy from its controls at every viewport and
// adds one bounded aurora while retaining the existing animation lifecycle.
// Measured against v5.62.0 main (86f2908): 4,455,753 raw / 1,206,461 gzip,
// +4,035 / +575 bytes (0.091% / 0.048%). Only the CSS bundle changes;
// there are no new images, dependencies, JavaScript bytes or polling loops.
// Keep 247 raw bytes of headroom and the unchanged gzip ceiling (39 bytes).
// v5.63 separates the title from the campaign. Report both phases: the
// initial code budget must shrink, while all complete-game code and the
// generated title subset remain honestly counted in the full-session budget.
// v5.64 adds the one-character model, bounded map markers and the lazy room
// entry, with its 3D renderer/shop still loaded on demand. Catalog column
// packing removes 7,201 raw / 390 gzip bytes from the same authored data.
// Measured complete-session bundles: 4,696,654 raw / 1,283,661 gzip;
// delta vs v5.63: +39,117 raw (0.840%) / +16,016 gzip (1.263%).
// Preserve the 4.7 MB raw ceiling and allow 1,339 gzip bytes of headroom for
// this measured feature addition. Initial-title 90% reduction gates below
// stay unchanged. This is a payload budget, never a whole-site speed claim.
// v5.65.1 adds detailed adult-proportion SVG miniatures and the single-row
// menu. Shared SVG path assembly preserves all 48 rendered variants while
// reducing duplication. Against v5.65.0 (330e1ee), final bundles add 1,795 raw
// and 1,135 gzip bytes: 4,699,794 raw / 1,285,244 gzip. Keep the 4.7 MB raw
// ceiling and explicitly allow 500 additional gzip bytes (256 bytes headroom).
// The detailed 3D renderer remains lazy; title and GPU-memory gates are unchanged.
// v5.78 adds refundable troop dismissal, city-to-branch quick reinforcement,
// Edo salvo selection/review and resumable authoritative receipts. Final
// bundles measure 4,724,929 raw / 1,283,577 gzip bytes, +62,459 / +16,241
// over v5.77.2 (1.34% / 1.28%). No media or dependencies are added. Allow
// 1,071 raw bytes of headroom; preserve the existing gzip and title budgets.
// v5.78.1 adds immediate committed troop paints and account-scoped field
// invalidation: 4,726,320 raw / 1,283,922 gzip (+1,391 / +345 bytes).
// Keep 680 raw bytes of headroom; gzip and initial-title budgets are unchanged.
// v5.79 adds fixed-route home reinforcement and immediate home/army counters.
// Measured: 4,735,053 raw / 1,285,454 gzip (+8,733 / +1,532 bytes).
// Reuse transfer styles and API; allow 947 raw bytes of headroom while
// preserving the existing compressed and initial-title budgets.
// v5.80 adds bounded read indexes and exact public-directory reuse. Measured
// 4,736,640 raw / 1,285,892 gzip (+1,587 / +438 from v5.79). No new media or
// dependencies. Keep 1,360 raw / 608 gzip bytes of headroom; title unchanged.
// v5.81 adds the shared ink/gold/vermilion presentation and shorter copy.
// Measured complete-session entry: 4,766,304 raw / 1,289,708 gzip bytes,
// +29,664 / +3,816 from v5.80. No new image, font, library or timer;
// the supplied broadcast remains on-demand media. Initial-title gates stay
// unchanged. Keep under 2 KB raw / 1 KB gzip of measured headroom.
// v5.82 adds the 64-facility deterministic model, clock-aware benefit runtime,
// public projection bridge and regional entry points. Measured first build:
// 4,804,976 raw / 1,301,178 gzip (+38,672 / +11,470 from v5.81).
// The construction room adds 56,126 raw / 16,677 gzip bytes only when opened;
// no new media,
// dependencies or initial-title scripts are added. Keep measured headroom
// below 4 KB raw / 1.5 KB gzip and retain the initial-title budgets unchanged.
// v5.83 adds real-time shogunate expiry, delegated-role entry points, exact
// governance receipt checks and reachable letter forms. Measured entry:
// 4,811,527 raw / 1,303,014 gzip (+3,799 / +932 from v5.82.1). The Gosanke
// room is loaded only when opened: 35,815 raw / 10,719 gzip bytes. No new
// media, dependencies or title scripts. Keep under 1 KB entry headroom.
// v5.84 adds the exact-account Nabeshima role flag and lazy hero hooks.
// Measured entry: 4,816,954 raw / 1,304,609 gzip bytes, exceeding the prior
// budgets by 4,454 / 609 bytes. Raise only the complete-session budgets by
// 5,000 / 1,000 bytes, leaving 546 / 391 bytes of measured headroom. The
// large supplied 3D model stays on demand; existing initial-title and preload
// gates remain unchanged.
// v5.84.3 adds the primary-operator-only cloistered account recovery UI,
// explicit target confirmation, idempotent retry and secret-lifetime guards,
// plus an identity-export action in the disconnect confirmation. Against
// v5.84.2 (7d01e32), only the community bundle changes: +11,784 raw /
// +3,173 gzip bytes. Complete-session bundles measure 4,829,205 raw /
// 1,307,945 gzip. Allow 795 raw / 555 gzip bytes of measured headroom;
// every initial-title bundle is byte-for-byte unchanged, and no media,
// fonts, dependencies or additional automatically loaded files are added.
// v5.85 adds the authoritative cloistered-role flag, curse/territory-save
// projection and letter/payment entry points. Against v5.84.3 (a9578ee),
// complete-session bundles measure 4,841,732 raw / 1,311,174 gzip bytes:
// +12,527 / +3,229 bytes (0.26% / 0.25%). Allow only 768 raw / 826 gzip
// bytes of measured headroom. All three initial-title bundles are identical;
// their reduction gates below remain unchanged. The four-deed room, hero UI
// and supplied 3.07 MB model stay on demand, with no new runtime dependency.
// v5.86 adds the tournament menu and authenticated lazy-room hooks. Measured
// entry: 4,843,351 raw / 1,311,619 gzip bytes, +1,619 / +445 over v5.85.
// Keep 649 raw / 381 gzip bytes of headroom; all initial-title bundles stay
// identical. The tournament and home-based Gosanke titles remain on demand:
// The 5.86.1 durability breakdown and legacy scoring validation add 1,514 raw
// / 383 gzip bytes to the tournament room (38,121 / 11,623 total). The title
// entry is unchanged; Gosanke stays at 38,596 / 11,470 raw/gzip bytes.
// No new media, fonts, runtime dependencies or background network polling.
const rawBudget=4844000,gzipBudget=1312000;
const gosankeRoom=['shogunate-gosanke.js','shogunate-gosanke.css'].map(file=>fs.readFileSync(path.join(root,file)));
assert(gosankeRoom.reduce((sum,buffer)=>sum+buffer.length,0)<=39000,'On-demand Gosanke room exceeds 39 KB');
assert(gosankeRoom.reduce((sum,buffer)=>sum+gzipSync(buffer).length,0)<=11750,'Compressed Gosanke room exceeds 11.75 KB');
const tenkaRoom=['tenka-battle.js','tenka-battle.css'].map(file=>fs.readFileSync(path.join(root,file)));
assert(tenkaRoom.reduce((sum,buffer)=>sum+buffer.length,0)<=38500,'On-demand tournament room exceeds 38.5 KB');
assert(tenkaRoom.reduce((sum,buffer)=>sum+gzipSync(buffer).length,0)<=11750,'Compressed tournament room exceeds 11.75 KB');
const infrastructureRoom=['national-infrastructure.js','national-infrastructure.css'].map(file=>fs.readFileSync(path.join(root,file)));
assert(infrastructureRoom.reduce((sum,buffer)=>sum+buffer.length,0)<=60000,'On-demand infrastructure room exceeds 60 KB');
assert(infrastructureRoom.reduce((sum,buffer)=>sum+gzipSync(buffer).length,0)<=17000,'Compressed infrastructure room exceeds 17 KB');
assert(totalBytes <= rawBudget, `Complete-session bundles exceed ${rawBudget} bytes: ${totalBytes}`);
assert(totalGzipBytes <= gzipBudget, `Complete-session bundles exceed ${gzipBudget} gzip bytes: ${totalGzipBytes}`);
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
for (const file of Object.keys(groups)) assert(html.includes(file+'?v='), 'Budget must cover the declared game code: '+file);
const initialURLs = new Set([...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"?]+)\?[^" ]+"/g)].map(match=>match[1]));
const initialRows = rows.filter(row=>initialURLs.has(row.file));
assert.deepEqual(initialRows.map(row=>row.file).sort(), ['game-entry.bundle.js','game-preferences.bundle.js','game-title.bundle.css']);
const initialBytes = initialRows.reduce((sum,row)=>sum+row.bytes,0);
const initialGzipBytes = initialRows.reduce((sum,row)=>sum+row.gzipBytes,0);
const previous = {version:'5.62.1',bytes:4455753,gzipBytes:1206461};
assert(initialBytes <= 300000 && initialBytes <= previous.bytes*.1, `Title bundles exceed the 90% reduction budget: ${initialBytes}`);
assert(initialGzipBytes <= 100000 && initialGzipBytes <= previous.gzipBytes*.1, `Title bundles exceed the compressed reduction budget: ${initialGzipBytes}`);
console.log(JSON.stringify({initialBundles:initialRows,initialBytes,initialGzipBytes,
 initialRawReductionPercent:(1-initialBytes/previous.bytes)*100,initialGzipReductionPercent:(1-initialGzipBytes/previous.gzipBytes)*100,
 baseline:previous,completeSessionBundles:rows,totalBytes,totalGzipBytes,rawBudget,gzipBudget}));
