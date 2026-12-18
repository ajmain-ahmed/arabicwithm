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

| Engine | Home TTFB before → after | Home hydration before → after |
| --- | ---: | ---: |
| WebKit | 732 → 768ms | 1,547 → 1,970ms |
| Chrome | 551 → 603ms | 939 → 1,268ms |
| Firefox | 188 → 556ms | 1,021 → 1,493ms |
| Edge | 586 → 597ms | 1,058 → 1,165ms |

These are single observations with changing server/cache state, not controlled
comparative benchmarks. The audit's `elapsed` value includes an intentional
two-second observation wait. TTFB and hydration traces are the performance
measurements. No speed improvement is established by these observations. The
after column measures the startup-recovery release, before the CPU-budget release.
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

An explicit 30,000ms HTTP CPU budget was tested in `cloudflare.config.ts`.
Cloudflare rejected deployment at 22:33 UTC with HTTP 400, code 100328:
"CPU limits are not supported for the Free plan." This establishes the account's
Free-plan constraint despite its `standard` usage-model field. The Free plan's
documented CPU allowance is 10ms; the observed failures cluster at 10–11ms.
The proposed 30-second budget is the documented Workers Paid default. Workers
Paid has a $5 USD/month minimum plus usage above included allowances. No billing
plan was changed. The user explicitly chose to keep Free and leave the CPU fix
pending. The setting is retained in `pending-cpu-budget.patch`, removed from
active configuration so it cannot block future Free-plan releases. CPU/memory
figures are aggregates, not controlled per-route benchmarks.

Sources: [Cloudflare runtime limits](https://developers.cloudflare.com/workers/platform/limits/),
[pricing](https://developers.cloudflare.com/workers/platform/pricing/),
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
diagnostic with CI credentials. No production database mutations or migrations
were made.

## Files changed

- `app/lib/startupRecoveryScript.ts` and its regression test
- `e2e/book-actions-quality.pw.ts` and `e2e/full-reliability.pw.ts`
- `e2e/home-startup.pw.ts` uses the configured fixture port and validates a
  refreshed ordinary session through Profile while retaining Grammar restrictions.
- `playwright.browser-audit.config.ts`
- `.github/workflows/deploy.yml`
- `pending-cpu-budget.patch` retains the tested, inactive paid-plan CPU setting
- `scripts/diagnose-learn-worker.mjs` adds bounded aggregate resource evidence
- `scripts/audit-browser-live.mjs` and this directory's audit evidence

## Deployment

The startup-recovery fix was deployed at 17:22 UTC through
[run 50344529861](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/50344529861),
commit `db7c10dd2ad7109bf684df459508cc4b1a1f2411`, Worker version
`9c2d8344-0644-4803-83b0-8c50bb4d4059` at 100%. All pre-deployment gates passed.
The overall run was red because a post-deployment Learn check received a
Cloudflare 403 challenge from CI. Separate production browser checks returned
200 for Learn and the other audited public routes.

The same controlled available-asset probe after deployment returned HTTP 200
with zero recovery overlays. See [after screenshot](recovery-after.png) and
[WebKit trace](webkit-after.json). All six public routes passed clean-session
checks in WebKit, Chrome, Firefox and Edge after this release. The production
navigation checks also passed at 390px, 768px and 1440px. Android-profile and
tablet touch-menu probes passed again.

The additional explicit CPU-budget change, commit
`1a23f7439649aa5063649a21bf5401deff902467`, passed every pre-deployment gate in
[run 50399378766](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/50399378766).
Cloudflare then rejected the upload with API error 100328. This CPU configuration
has not been deployed. The read-only deployment check at 22:35 UTC confirmed
the startup-fix version `9c2d8344-0644-4803-83b0-8c50bb4d4059` remains active at
100%, with no explicit CPU limit. See `post-rejection-worker.json` and
[telemetry run 50402785970](https://github.com/ajmain-ahmed/arabicwithm/actions/runs/50402785970).
A subsequent WebKit production recheck passed
all six routes with HTTP 200, hydration and no page exceptions or failed HTTP
requests. The available-asset probe again produced zero recovery overlays.
See `webkit-budget-rejected.json` and `recovery-budget-rejected.png`.

The user declined Workers Paid and requested that the CPU fix remain pending.
The site's Free-plan CPU-limit failures therefore remain an open production issue.
The latest quiet-hour telemetry sample reported 243 successful requests and zero
errors; this does not overturn the 121 CPU failures observed in the 24-hour
window or establish that the resource issue is resolved. The active repository
configuration again matches the deployed Free-compatible configuration, so future
releases are not blocked by the pending patch. No further runtime deployment is
needed for this reversion of an undeployed setting. This is a Cloudflare platform rejection,
not an automatic approval-review rejection. A request to rerun the read-only
telemetry job through the GitHub connector also received an integration-permission
403; a diagnostic-only push was used instead, without redeploying the website.
