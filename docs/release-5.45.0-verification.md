# v5.45.0 — 共通フィールドの進軍演出

Date: 2026-11-30 (Asia/Tokyo)

## User-visible behavior

- The shared field displays the player's active field marches as up to three colored formations of armored, humanoid soldiers with spears and banners.
- Each formation follows the shortest geographic arc between the recorded source and destination. Branch destinations use the same two-kilometer directional offset as the travel planner.
- Position is calculated from the authoritative departure/arrival times and the existing travel clock. World-clock speed and pause are respected; reopening the field restores the current position.
- Route lines distinguish completed travel from the remaining path. Compact labels show the destination and progress, avoiding castle labels and map controls where space allows.
- `進軍を見る · N隊` explicitly fits active routes into the map. Clock updates do not move the camera or rebuild terrain and castle markers.
- Reaching 100% displays `確認中` until the existing travel system reports the result. Resolved or canceled marches disappear from this visual layer.

## Implementation boundaries

This is a read-only frontend layer over `SengokuTravelUI.subscribe`. It adds no polling endpoint, battle resolution, troop/resource mutation, enemy march disclosure, or server deployment. The shared-field subscription is isolated by player identity and disposed when the field closes.

The layer uses a single animation loop capped at 30 paints per second, retains its DOM nodes, and stops when hidden, offscreen, paused, or no longer moving. Reduced-motion preference disables interpolated animation. Terrain, map controls, and castle interactions retain their existing lifecycle.

## Automated verification

- `tests/test-field-marches.cjs`: geographic interpolation, branch offsets, time bases, bounded input, army artwork, lifecycle, pause, reduced motion, label placement, and multiple armies.
- `tests/test-field-marches-bridge.cjs`: existing travel-store integration, optional route metadata, own-player filtering, stale callback protection, identity changes, focus control, and teardown.
- `tests/test-field-marches-map.cjs`: actual map mounting, explicit camera fitting, overlay-only clock updates, stable time anchors during unrelated field refreshes, label exclusion rectangles, and cleanup.
- Existing regression checks: `test-world-map`, `test-field`, `test-travel-ui`, `test-travel-performance`, `test-field-territories`, `test-field-bridge`, and `test-field-advice-performance`.
- Production checks: `npm run build`, `npm run check:build`, and `npm run test:entry`, including generated-file parity and offline entry assets.
- Asset footprint and minified runtime: `test-asset-budget` and `test-minified-runtime`. The shipped entry is 4,203,409 raw / 1,155,566 gzip bytes, an increase of 24,322 raw / 7,795 gzip bytes from v5.44 (about 0.58% / 0.68%). The existing per-release allowance is updated to 4,204,000 raw / 1,157,000 gzip bytes, retaining 591 / 1,434 bytes of headroom. No media, fonts, or runtime dependencies were added; byte size is not a measured loading-time claim.

## Visual verification

The local browser preview uses the actual field, map, travel UI, geography, castle artwork, and production styles with isolated fixture marches. It does not dispatch an army against a live player.

- Desktop, 820-pixel tablet, and 390-pixel phone layouts.
- Three simultaneous routes, compact humanoid formations, readable destination/progress labels, and explicit route focus.
- Paused shared time, halfway progress, reopening the field, arrival pending, result removal, and cancellation removal.

GitHub Actions provides the final complete regression and server-fixture checks before publication. Production publication is verified separately after merging.
