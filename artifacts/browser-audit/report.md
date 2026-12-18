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

A controlled production probe reproduced this before release: dispatching a
resource-error event for an existing entry asset caused one recovery overlay
while its HEAD request returned HTTP 200. This is fault injection on the real
production page, not an assertion that the affected physical phone emitted that
event. Real production WebKit navigation separately recorded cancelled script
requests. See [before screenshot](recovery-overlay-before.png) and
[probe trace](webkit-overlay-before.json).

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
- Three further WebKit cases passed standalone-style storage denial, offline and
  reconnect handling, obsolete initial-module recovery with a retained sign-in
  cookie, and expired-session restoration plus background resume.
- Actual production WebKit navigation passed at 390px, 768px and 1440px,
  including episode Settings, Back/Forward and refresh. Cancelled asset requests
  were recorded separately from application exceptions.

Production clean-session probes returned HTTP 200 and hydrated Home, Books,
Cartoons, For You, Learn and Profile in all four engines. The same six routes
hydrated with no page exceptions in WebKit with Storage methods throwing
SecurityError. See the individual `*-before.json` files.

| Engine | Home TTFB | Home hydration from navigation |
| --- | ---: | ---: |
| WebKit | 732ms | 1,547ms |
| Chrome | 551ms | 939ms |
| Firefox | 188ms | 1,021ms |
| Edge | 586ms | 1,058ms |

These are single observations with changing server/cache state, not controlled
comparative benchmarks. The audit's `elapsed` value includes an intentional
two-second observation wait. TTFB and hydration traces are the performance
measurements. No speed improvement is inferred from different browsers' results.
The additional WebKit performance probe recorded no duplicate same-method/path
requests on Home during its observation window. Its largest measured resources
were the existing 296,692-byte Garamond font and 219,274-byte and 214,170-byte
decoded JavaScript chunks. Their measured download durations were 39ms, 113ms
and 47ms respectively. These observations did not reproduce slow initial loading.

The standalone-mode production probe reached hydration at 2,159ms and an
interactive menu at about 3,403ms. The ordinary-tab probe reached hydration at
1,668ms. Neither had a controlling service worker or registered service workers.
A YouTube origin-message warning was observed in standalone emulation. Decoded
video and audible playback need separate confirmation on the affected device.

Additional read-only production probes passed all six routes with a Chrome Pixel 7
device profile and a 768px WebKit tablet viewport. Both exercised touch-menu
startup. The Android-profile Home hydration observation was 861ms and the tablet
WebKit observation was 968ms. These are emulations, not physical Android/iPad tests.

Production response inspection found Home HTML uses `private, no-store`, the
manifest uses `max-age=0, must-revalidate`, and the root RSC response uses
`no-cache, no-store`. No service worker registrations or controller were found
in the clean startup contexts. The probes therefore did not establish stale
Home HTML or an active service-worker cache as the cause of the reported incident.

## Coverage limits and remaining investigation

### Worker resource investigation

The first post-deployment telemetry query covered only about five seconds and
returned no samples. A separate read-only workflow collected a longer window.
Between 16:25 and 17:25 UTC it reported 97 `exceededResources` outcomes, including
8 in the first minutes of the released version. Memory P99 in that current-version
error group was about 51.6MB. Successful current-version requests had CPU P99
about 282ms.

A bounded 24-hour log query subsequently confirmed 121 `exceededCpu` outcomes
at CPU P99 11ms, with 1,467 successful outcomes and successful CPU P99 517ms.
Four CPU failures were in the Books route family and eight in Cartoons. The
remaining failures require further route attribution; they are not all assumed
to be Home. Eight Books exceptions were also recorded. These aggregates do not
identify the affected phone or prove every invocation failed before sending HTML.

An explicit 30,000ms HTTP CPU budget is prepared in `cloudflare.config.ts` for
deployment validation. This is the documented Workers Paid default, not a billing
plan change. Account settings returned usage model `standard`; the subscription
list returned no products, so billing eligibility is not inferred from that list.
A plan upgrade, if required, needs explicit user approval. CPU/memory figures are
aggregates, not controlled per-route benchmarks.

Sources: [Cloudflare runtime limits](https://developers.cloudflare.com/workers/platform/limits/),
[read-only telemetry run](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/50349039732),
[route outcome run](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/50398693567).

| Requested browser/platform | Observed coverage |
| --- | --- |
| Safari on macOS | Physical macOS unavailable; desktop WebKit viewport coverage |
| Safari on iPhone | WebKit phone profiles, storage/offline/session recovery and standalone emulation; physical device unverified |
| Safari on iPad | WebKit 768px and 1024px layout/route coverage; physical device unverified |
| Chrome | Windows Chrome production probes, recovery regression, saved-book/PDF/feed flows |
| Firefox | Windows Firefox production probes and recovery regression |
| Edge | Windows Edge production probes and recovery regression |
| Chrome on Android | Pixel 7 browser-profile emulation and production touch-menu probe; physical device unverified |
| Installed iOS/Android apps | iOS standalone-style emulation plus manifest inspection; physical installations unverified |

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
- `e2e/home-startup.pw.ts` uses the configured fixture port and validates a
  refreshed ordinary session through Profile while retaining Grammar restrictions.
- `playwright.browser-audit.config.ts`
- `.github/workflows/deploy.yml`
- `scripts/audit-browser-live.mjs` and this directory's audit evidence

## Deployment

Pending release through the existing main-branch Cloudflare workflow, followed
by read-only production rechecks and after-release measurements.
