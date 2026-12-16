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

Released commit `5e731bc6162f16b03aec6f698a85a0930872de68` through the
[existing production workflow](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/49868481315).
Cloudflare Worker version `c989177d-3ea9-4f2c-855c-ff78439c1bb0` was confirmed at
100% traffic on 16 December 2026 at 18:31 UTC. All pre-deployment gates passed:
1,746 unit tests, type checking, lint and every existing browser regression suite.
Worker deployment and production presentation-asset verification passed. The
overall workflow is red because the separate public `/learn` check received a
Cloudflare HTTP 403 challenge after deployment; this was not a Worker upload
failure.

The read-only `scripts/verify-for-you-vertical-live.mjs` passed against the actual
`https://www.arabicwithm.com/explore?view=foryou` page at 390px and 1440px widths.
It uses no fixtures, route interception or replacement player. Both sessions
verified down/next, up/back to the original source, browser touch swipe, and the
existing Previous/Next buttons. The source IDs matched in each direction, one
source remained mounted, horizontal overflow was absent, and `scrollY` remained
zero. No application exceptions or HTTP errors were observed during these runs.
See [mobile source trace](live-390.json) and [desktop source trace](live-1440.json).

| Actual production action | Mobile | Desktop |
| --- | --- | --- |
| Down / next | [Mobile](live-390-down.png) | [Desktop](live-1440-down.png) |
| Up / previous | [Mobile](live-390-up.png) | [Desktop](live-1440-up.png) |
| Touch swipe | [Mobile](live-390-swipe.png) | [Desktop](live-1440-swipe.png) |
| Toolbar buttons | [Mobile](live-390-button.png) | [Desktop](live-1440-button.png) |

**Playback limitation:** these production checks prove navigation, not decoded
video playback or audible sound. The real YouTube media element was still at
`readyState: 0`, `currentTime: 0` during desktop captures, so the production
screenshots show a black player area. This automated environment had also
encountered YouTube playback error 5 during the preceding Spotlight investigation.
No live playback-success claim is made here. Playback handoff, teardown, timeline
and mute/unmute behavior passed the isolated player-control browser tests. Physical
iPhone Safari, Android Chrome and a hardware trackpad were not available.
