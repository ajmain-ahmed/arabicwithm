# Profile navigation performance and independent Reading Shelf

## Diagnosis

The Profile buttons called `router.push` for a `tab` query change even though all panels were already mounted. Each change requested a new React Server Component render and repeated authenticated identity/profile reads, the Auth Admin identity lookup, membership lookup, learning statistics and catalogue/shelf work. The selected panel waited for this response. Optional shelf reads could each consume a 4-second deadline; the resulting shelf warning was promoted to a global Profile banner.

Measured before changing the implementation: Chrome public production Support navigation took 952ms on first entry and 873ms on return, with four Profile render GETs for two Support/Account round trips. A separate authenticated fixture with 900ms injected into the learning-history RPC reproduced first-tab waits of 1.4–1.5 seconds. These are measured response/UI times, not assumed network speed or Worker CPU measurements.

Read-only production `pg_stat_statements` inspection of PostgREST RPC calls showed cumulative mean SQL execution of 8.571ms for account_has_premium, 7.685ms for learning_xp_totals, 16.343ms for website_learning_history, and 2.908ms for website_memory_totals. Maxima were higher (up to 682ms); these are cumulative database aggregates, not a trace of one Profile visit. The observed request waterfall and repeated rendering remain the concrete navigation bottleneck. Per-route Cloudflare CPU was not available in this session. New server timing/error logs record Profile and shelf wall time; tab changes now issue no Profile request to the Worker.

## Implementation

- `app/profile/ProfileView.tsx`: native History API for local tab state and URLs, preserving Back/Forward and refresh; identity-keyed existing premium snapshot reuse with short expiry and event/focus verification; server billing checks unchanged; 18px status indicator; defer support/contact dialogs; check username availability only while editing a changed username; remove shelf warnings from global alerts.
- `app/profile/[user]/page.tsx`: exclude the shelf from the Profile shell's blocking fetch.
- `app/actions/profiles.ts`: parallel independent username/account reads; load only the learning-history data the displayed streak needs instead of learning_profiles plus five dashboard RPCs; retain fallbacks and log optional failures; add a separately privacy-checked shelf read.
- `app/api/profile/[user]/shelf/route.ts`: independent GET, private/no-store response, 6-second data deadline and server duration/error diagnostics. It does not use the serialized Server Action queue.
- `app/profile/ProfileReadingShelf.tsx`: independent loading skeleton, reading links, local failure state and local retry. No full-page refresh is needed. Empty accounts skip catalogue reads. Ownership and public/share-reading checks remain on the server.
- `app/lib/localisation/messages.ts`: Arabic strings for the local shelf states.
- Tests, reproducible live probe, and a Profile browser gate in `.github/workflows/deploy.yml`.

## Authenticated timings

Same isolated Next development fixture, Chrome, with 900ms controlled backend delay. Milliseconds include Playwright click/actionability and visible-panel checks; these are individual samples, not latency percentiles or signed-in production timings.

| Layout | Section | First before | First after | Return before | Return after |
|---|---|---:|---:|---:|---:|
| Mobile 390px | AWM+ | 1519 | 282 | 278 | 97 |
| Mobile 390px | Settings | 1417 | 119 | 139 | 102 |
| Mobile 390px | Support | 1417 | 109 | 147 | 123 |
| Desktop 1440px | AWM+ | 1429 | 125 | 164 | 121 |
| Desktop 1440px | Settings | 1402 | 116 | 144 | 128 |
| Desktop 1440px | Support | 1408 | 104 | 135 | 109 |

An additional measurement waits for actual confirmed subscription content, not just the AWM+ section label. Chrome first-entry full-content times were 293ms mobile and 135ms desktop. Browser event-to-panel-paint measurements were 49–81ms on desktop Chrome. iPhone 13 WebKit emulation recorded 97–187ms event-to-panel-paint, while automation-inclusive timings were 656–1194ms; those include emulated touch/actionability and test-driver overhead and are retained in `after-iphone-safari-390.json`.

Before: six tab render GETs across the six measured switches. After: zero tab render GETs in all four tested browsers. Background authenticated POSTs remain for independent account services; the optimisation does not remove required verification. Cold Profile opening and browser refresh still perform the necessary authenticated reads.

## Verification and limits

20 focused browser cases passed across Chrome, Playwright WebKit, Firefox and Edge: desktop/mobile timings, first/return navigation, Back/Forward, refresh, an expired session with a valid refresh token, held-open shelf requests, local shelf failure/retry, delayed route-response conditions and Arabic RTL persistence. The delayed-route test makes any unnecessary Profile GET wait 1500ms and confirms no such request occurs. This is controlled latency testing, not a physical cellular-network throughput measurement.

37 targeted unit tests passed, including shelf ownership/sharing boundaries, stored reading position, hidden shelf entries, local endpoint error diagnostics, subscription confirmation and expired-session presentation. TypeScript and changed-source lint passed. Local Next development logs emitted aborted-stream diagnostics during refreshes in both the before and after runs; its development toolbar also overlapped Account, so the outage test clicks the unobstructed portion of the tab. Production has no development toolbar.

Five further Contact/Support dialog checks passed across Chrome, desktop WebKit, iPhone 13 WebKit emulation, Firefox and Edge, without sending messages or starting checkout. Separate iPhone emulation checks also passed for delayed shelf/retry, RTL and refreshed authentication. Phone measurements are stored separately from desktop WebKit measurements.

Physical iPhone Safari was not tested; WebKit coverage is engine emulation. Per the user's instruction, authenticated production tests are restricted to the isolated fixture; public live checks are used after deployment. No production account, subscription, settings, profile, or reading-progress data was written or deleted. No migration was introduced.

## Deployment

Application commit `53096a6908177e23a0779f4b5e7422cdbf10e20f` deployed successfully at 12:00 UTC on December 15, 2026. Active Cloudflare Worker version `c48b0aa6-6a4e-46dd-b47a-e783fda23001` serves 100% of traffic. All pre-deployment gates passed, including 1,725 unit tests (8 skipped), source lint, typecheck, and the new authenticated Profile browser gate.

Workflow: https://github.com/ajmain-ahmed/arabicwithm/actions/runs/49531310976

The workflow's overall status is failure because the post-deployment Learn probe received a Cloudflare HTTP 403 security challenge from the GitHub runner. The Worker deployment itself succeeded. No security protection was disabled or bypassed.

Independent public live checks passed in all eight browser/layout combinations. Each verified zero tab-render GETs, refresh, removal of the old shelf banner, and HTTP 200 with `Cache-Control: private, no-store` from the independent shelf endpoint. Probes explicitly wait for hydration and select visible streaming content. An initial probe without that readiness check encountered hidden streaming copies/early clicks and was corrected; this is not counted as a passing run.

| Browser/layout | First Support after (ms) | Return Support after (ms) | Tab render GETs |
|---|---:|---:|---:|
| Chrome mobile | 187 | 51 | 0 |
| Chrome desktop | 62 | 50 | 0 |
| iPhone Safari/WebKit emulation | 318 | 501 | 0 |
| Desktop WebKit | 338 | 236 | 0 |
| Firefox mobile layout | 144 | 87 | 0 |
| Firefox desktop | 143 | 82 | 0 |
| Edge mobile layout | 251 | 64 | 0 |
| Edge desktop | 56 | 56 | 0 |

Chrome mobile public live comparison: first Support 952 → 187ms; return 873 → 51ms; four tab render requests → zero. These single-sample measurements concern a public profile's Support tab. Authenticated AWM+ and Settings production timings are not claimed; the user selected isolated authenticated tests plus public live verification.
