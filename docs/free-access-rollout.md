# Free-access rollout

## Product policy

`supabase/functions/_shared/membership.ts` disables membership globally for the
website and Edge Functions. Learning capabilities are independent of actual
subscription status and of account roles. Existing billing records, manual
grants, webhook reconciliation, checkout implementation and membership UI remain
in source for a future controlled restoration.

Signed-in ordinary users receive released-book PDF downloads and audiobooks,
unlimited Memory sessions and unlimited For You. Guests can use the public
For You feed without a membership or preview quota. Reading, saved vocabulary,
learning progress and private imports retain their existing authentication rules.
Shows, episodes, interactive subtitles, dictionary lookup, Word Search and
existing owned transcripts were already available without membership and retain
their publication, privacy and authentication rules.

Import generation gives every signed-in account the same former membership
allowance: three videos / thirty video-minutes daily, twelve minutes per video.
Provider throttling, concurrent-job limits, validation and ownership protections
remain. These are uniform resource controls, not paid access restrictions.

Both locales hide membership promotions, upgrade controls, payment dialogs,
membership profile sections/FAQ and Plus branding. Legacy membership profile
URLs fall back to Account. Optional one-time support contributions are separate
from membership and remain unchanged.

## Security boundaries

No role resolver, Admin/reviewer guard, Admin route, administrative API, Grammar
availability guard or publication policy is loosened. Learning access does not
change `account_has_premium`, `private.has_premium`, roles or historical grants.
The audiobook Edge Function still verifies JWTs and published chapters/released
books before signing private media. Transcript import ownership remains enforced.
The database reader continues requiring an authenticated caller, a completed
book and a published chapter. New database helpers are service-only.

## Database approval scope

The owner explicitly approved these two files; both were applied in this order
on 29 December 2026 after baseline, ACL, data-integrity and rollback checks:

1. `20261228120000_export_free_access_policy_baseline.sql`: production definitions
   captured read-only on 28 December, including the reader's live publication
   condition. Exports existing behavior before modification.
2. `20261228120100_free_learning_access.sql`: adds private product-policy helpers
   and updates the reader, Memory start, For You usage, five-argument
   import-registration function, legacy Memory/import helpers and the owned-group
   limit trigger. Ownership checks remain intact. Existing function ACLs are preserved by
   `CREATE OR REPLACE`. No table, column, policy, content or customer record is
   deleted or updated. No subscription agreement is changed.

The migration has a companion database product switch,
`private.membership_enabled()`, disabled to match the shared code flag. Release
these together; do not restore only one side. Local PostgreSQL tests exercise
free mode, owner/draft rejection, service-only access and restoration of the
database membership gate.

## Deployment order

1. Obtain approval for the exact two migrations above; apply and verify their
   definitions/ACLs and read-only smoke queries. Do not create real learning jobs
   or modify customer data during production verification.
2. Deploy `audiobook-library` and `transcript-library` from this revision through
  the existing Supabase deployment mechanism, retaining each function's existing
  authentication configuration (including the transcript worker's own token guard).
3. Commit/push the website change through the existing CI/Cloudflare workflow.
   Do not bypass CI or deploy an inconsistent website-only release.
4. Verify public EN/AR branding, published learning access, sign-in boundaries,
   ordinary-user Admin/Grammar rejection and a server-side blocked checkout.

For restoration, enable the shared code flag and the database companion in one
reviewed release. The underlying paid entitlement resolution remains intact.

## Billing audit and decisions

The read-only database audit found eight rows (five active and three incomplete),
including three active rows not marked to cancel. These are database lifecycle
records, not proof of payments. The owner confirmed there are no paying
subscribers and those five records do not represent customers. No notification,
refund or cancellation action is planned. No billing agreement has been changed.

Live Stripe credentials are unavailable; live charge/renewal status and any
previously issued hosted checkout links cannot be independently verified here.
This does not block preparing the release. New membership checkout and portal
creation fail before Stripe is called while membership is disabled. Historical
webhooks remain available for reconciliation. If later live verification shows
real paying customers, report securely and seek approval before changing any
billing agreements or issuing communications/refunds.

## Verification scope

The dedicated local PGlite suite exercises the proposed migration rather than
applying it to production. Free-access unit tests cover role/capability separation,
unreleased books, hidden membership UI and checkout blocking. Existing membership
tests explicitly enable membership mode so retained infrastructure is exercised.

`playwright.free-access.config.ts` covers guests, ordinary accounts, former
members and administrators at desktop and mobile widths, both EN and AR, using
Chrome, Edge, Firefox and WebKit plus a simulated YouTube player. It checks public
branding, For You, legacy Profile links, Admin navigation rejection and the
server-side Grammar API guard. Existing vertical-feed tests verify wheel/swipe,
previous/next controls and native-player interactions.

Windows WebKit is engine coverage, not native Safari/iPhone validation. Local
fixtures do not substitute for post-approval production verification or real
provider playback. Record final test counts and deployment status in the release
report; do not describe this staged work as live before approval/deployment.

### Release verification (29 December 2026)

- Full unit suite: 282 files passed, 6 skipped; 1,793 tests passed, 8 skipped.
- Migration/rollback regression: 7 passed. Shared CEFR palette/control tests: 5 passed.
- Four-engine free-access matrix on the integrated main-branch source: 36 passed.
- Both approved production migrations succeeded. Counts and row digests remained
  identical for books (25), chapters (211), subscriptions (8), and roles (10).
  Role-management, historical entitlement and security rate-limit functions
  retained their original definition digests. All 66 public RLS policies remain.
- Live read-only authorization checks confirmed an ordinary account with no
  historical membership can read published content; its role remains `user`.
  The sampled administrator remains `admin`. Authentication, ownership and
  publication guards and service-only helper privileges remain protected.
- Edge deployments are active: audiobook-library version 13 (gateway JWT on),
  transcript-library version 36 (existing worker token authorization preserved).
- Website deployment must still pass the protected PR/main workflow. Live
  before/after screenshots and computed CEFR colors belong in the final report.
  Native Safari/device validation and authenticated production browser sessions
  must not be inferred from local fixtures or read-only database checks.
