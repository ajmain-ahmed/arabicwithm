# For You vertical navigation — 16 December 2026

## Implementation

Only the For You feed and its gesture adapter changed. Wheel down / swipe up and
the existing Down button call the same next-clip function. Wheel up / swipe down
and Up call the previous-clip function. The gesture adapter now works on desktop
as well as mobile. A 60px threshold, 700ms transition lock and consumed wheel
sequence prevent trackpad momentum from advancing several clips. Horizontal and
pinch/zoom gestures do not navigate.

The viewport uses virtual one-item paging: one snap-aligned item and one mounted
player, with a short directional transition. It cannot rest between cards. This
avoids mounting adjacent YouTube players or downloading their media. Native
video header/timeline/audio controls and independently scrollable transcripts
retain their own input. The page beneath the feed cannot scroll. Reduced-motion
preferences are respected.

The existing five-clip metadata batches, maximum 60 retained clips, ordering,
filters, allowance checks and playback rules remain. Exhaustion now stops at the
last clip instead of restarting the catalogue. Unused next-source full-transcript
prefetch was removed. Player teardown remains in the existing YouTube hook;
navigation replaces the keyed player rather than adding another player.

No Homepage, Explore-feed, Watch, Featured, database, transcript or metadata
changes are included. Admin preview layout and controls remain independent.

## Local verification

- TypeScript and changed-source ESLint: passed.
- Focused component regression tests: 23 passed in 3 files.
- Production-build browser tests: 8 passed, Chrome / Edge / Firefox / WebKit,
  each at 390px and 1440px widths.
- Checked wheel down/up, repeated inertial wheel events, vertical touch sequences,
  first/final boundaries, toolbar synchronisation, one surviving player, no
  underlying-page or horizontal scrolling, native timeline access, mute/unmute
  and playback handoff.
- Chrome and Edge use browser-level CDP touch input; Firefox and WebKit use
  dispatched touch sequences. These are browser tests, not physical iPhone Safari
  or Android hardware results. A physical trackpad was not available; inertial
  wheel sequences and line-mode deltas are covered automatically.

The local screenshots below use an explicitly synthetic YouTube control fixture
with real application rendering and navigation:

| Action | Mobile | Desktop |
| --- | --- | --- |
| Down / next | [Mobile](vertical-chrome-390-down.png) | [Desktop](vertical-chrome-1440-down.png) |
| Up / previous | [Mobile](vertical-chrome-390-up.png) | [Desktop](vertical-chrome-1440-up.png) |
| Swipe | [Mobile](vertical-chrome-390-swipe.png) | [Desktop](vertical-chrome-1440-swipe.png) |
| Toolbar buttons | [Mobile](vertical-chrome-390-button.png) | [Desktop](vertical-chrome-1440-button.png) |

## Production verification

Pending deployment through the existing main-branch Cloudflare workflow. The
read-only `scripts/verify-for-you-vertical-live.mjs` checks the actual production
feed without fixtures, route interception or replacing the YouTube player and
saves screenshots plus a source-ID navigation trace. Production results will be
recorded after the Worker release is active.
