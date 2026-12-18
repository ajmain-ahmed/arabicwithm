# Browser reliability investigation — 18 December 2026

## Confirmed findings and fixes

Startup recovery treated a script resource error as a confirmed application
failure before its HEAD check completed. Even when that check returned HTTP 200,
the `failed` flag and fixed overlay remained. A regression test reproduced the
incorrect overlay before the fix. Recovery now confirms an HTTP failure before
changing recovery state for resource errors. Dynamic-import exceptions still
trigger recovery immediately, and the startup watchdog still handles stalled
hydration. Original errors remain available to diagnostics. Cookies and stored
session data are preserved.

The previous reader deployment was blocked by three My List tests. They reloaded
after optimistic selection appeared but before persistence finished. The tests
now wait for the existing busy state to finish before refreshing. This change
retains the database persistence assertion and restores a valid deployment gate.

Website-wide tests also contained obsolete expectations for public Grammar
access, an obsolete reader close button, a removed English-source feed switch,
and mobile Settings placement. The tests now exercise the current restrictions
and menus. Application access restrictions were not changed.

## Completed verification before release

- Full unit suite passed 1,747 tests, with 8 skipped.
- Startup recovery tests passed all 11 cases, including missing assets, bounded
  retries, storage denial, navigation cancellation and watchdog recovery.
- The recovery-overlay browser regression passed in WebKit, Chrome, Firefox and
  Edge against an isolated production build.
- WebKit public-route coverage passed direct loads and refreshes at 390px and
  1440px for the public route inventory in `e2e/full-reliability.pw.ts`.
- WebKit connected learner flows passed at 320px. Profile/Settings/AWM Plus
  Back/Forward/refresh checks passed for free, premium and Admin fixture accounts
  at mobile and desktop widths. Protected route denial and Admin reads passed.
- Ten additional WebKit/Chrome cases passed saved-book persistence, PDF download,
  Explore/For You navigation, settings, filters, history and refresh behavior.
- TypeScript and changed-source lint passed.

Production clean-session probes returned HTTP 200 and hydrated Home, Books,
Cartoons, For You, Learn and Profile in all four engines. The same six routes
hydrated with no page exceptions in WebKit with Storage methods throwing
SecurityError. See the individual `*-before.json` files.

| Engine | Home TTFB | Home hydration from navigation |
| --- | ---: | ---: |
| WebKit | 732ms | 1,547ms |
| Chrome | 551ms | See trace in chrome-before.json |
| Firefox | 188ms | See trace in firefox-before.json |
| Edge | 586ms | See trace in edge-before.json |

These are single observations with changing server/cache state, not controlled
comparative benchmarks. The audit's `elapsed` value includes an intentional
two-second observation wait. TTFB and hydration traces are the performance
measurements. No speed improvement is inferred from different browsers' results.

The standalone-mode production probe reached hydration at 2,159ms and an
interactive menu at about 3,403ms. The ordinary-tab probe reached hydration at
1,668ms. Neither had a controlling service worker or registered service workers.
A YouTube origin-message warning was observed in standalone emulation. Decoded
video and audible playback need separate confirmation on the affected device.

## Coverage limits and remaining investigation

All Safari coverage so far uses Playwright WebKit. Physical macOS Safari, iPhone,
iPad, Android Chrome and installed device apps have not been exercised. The user
identified “iOS iphone 16”; model/version, failure symptom and browser versus
Home Screen app remain unconfirmed. The reported physical-device failure has not
yet been reproduced. The confirmed recovery-overlay defect is a contributor that
can be fixed independently; it is not proof of the cause of that specific report.

Existing authenticated production sessions are not available to the automated
tests. Authenticated coverage uses isolated fixture accounts. Registration and
live billing mutations are excluded from read-only production probes.

Cloudflare credentials are held by CI and are unavailable locally. The authorised
deployment workflow now also runs the existing read-only startup/firewall/resource
diagnostic with CI credentials. CPU/memory findings and deployed version remain
pending that workflow. No production database mutations or migrations were made.

## Files changed

- `app/lib/startupRecoveryScript.ts` and its regression test
- `e2e/book-actions-quality.pw.ts` and `e2e/full-reliability.pw.ts`
- `playwright.browser-audit.config.ts`
- `.github/workflows/deploy.yml`
- `scripts/audit-browser-live.mjs` and this directory's audit evidence

## Deployment

Pending release through the existing main-branch Cloudflare workflow, followed
by read-only production rechecks and after-release measurements.
