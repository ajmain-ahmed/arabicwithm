# Profile navigation performance and independent Reading Shelf

## Diagnosis

The Profile buttons called `router.push` for a `tab` query change even though all panels were already mounted. Each change requested a new React Server Component render and repeated authenticated identity/profile reads, the Auth Admin identity lookup, membership lookup, learning statistics and catalogue/shelf work. The selected panel waited for this response. Optional shelf reads could each consume a 4-second deadline; the resulting shelf warning was promoted to a global Profile banner.

Measured before changing the implementation: Chrome public production Support navigation took 952ms on first entry and 873ms on return, with four Profile render GETs for two Support/Account round trips. A separate authenticated fixture with 900ms injected into the learning-history RPC reproduced first-tab waits of 1.4–1.5 seconds. These are measured response/UI times, not assumed network speed or Worker CPU measurements.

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
| Mobile 390px | AWM+ | 1519 | 294 | 278 | 92 |
| Mobile 390px | Settings | 1417 | 424 | 139 | 107 |
| Mobile 390px | Support | 1417 | 111 | 147 | 98 |
| Desktop 1440px | AWM+ | 1429 | 129 | 164 | 112 |
| Desktop 1440px | Settings | 1402 | 119 | 144 | 108 |
| Desktop 1440px | Support | 1408 | 127 | 135 | 117 |

Before: six tab render GETs across the six measured switches. After: zero tab render GETs in all four tested browsers. Background authenticated POSTs remain for independent account services; the optimisation does not remove required verification. Cold Profile opening and browser refresh still perform the necessary authenticated reads.

## Verification and limits

20 focused browser cases passed across Chrome, Playwright WebKit, Firefox and Edge: desktop/mobile timings, first/return navigation, Back/Forward, refresh, an expired session with a valid refresh token, held-open shelf requests, local shelf failure/retry, delayed route-response conditions and Arabic RTL persistence. The delayed-route test makes any unnecessary Profile GET wait 1500ms and confirms no such request occurs. This is controlled latency testing, not a physical cellular-network throughput measurement.

37 targeted unit tests passed, including shelf ownership/sharing boundaries, stored reading position, hidden shelf entries, local endpoint error diagnostics, subscription confirmation and expired-session presentation. TypeScript and changed-source lint passed. Local Next development logs emitted aborted-stream diagnostics during refreshes in both the before and after runs; its development toolbar also overlapped Account, so the outage test clicks the unobstructed portion of the tab. Production has no development toolbar.

Physical iPhone Safari was not tested; WebKit coverage is engine emulation. Per the user's instruction, authenticated production tests are restricted to the isolated fixture; public live checks are used after deployment. No production account, subscription, settings, profile, or reading-progress data was written or deleted. No migration was introduced.

## Deployment

Pending production workflow and public live after measurements.
