# ArabicWithM

ArabicWithM helps learners study Modern Standard Arabic through interactive cartoon transcripts, graded books, audiobooks, vocabulary practice, grammar activities, and word searches. The application also includes AWM+ subscriptions, personal libraries and progress, public profiles, and an administrator CMS.

## Stack

- Next.js 16 and React 19, with strict TypeScript
- Material UI and the design tokens in `app/theme.ts`
- Supabase Auth, Postgres, Storage, and Edge Functions
- Stripe Checkout, customer portal, and signed billing webhooks
- Cloudflare Workers through vinext
- Vitest and Playwright

## Local development

Requirements: Node.js 24 and npm.

```bash
npm install
npm run dev
```

The development server listens on `http://localhost:3000`.

Create `.env.local` directly and provide the values below. Never commit environment files or service credentials.

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_KEY=<service-role-key>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Optional integrations:

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` enable Cloudflare Turnstile. Configure both together.
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `STRIPE_PREMIUM_PRICE_ID` enable billing. Live keys additionally require `STRIPE_LIVE_ENABLED=true`.
- Transcript providers may use `SUPADATA_API_KEY`, `GLADIA_API_KEY`, or provider configuration stored by the Supabase transcript pipeline.

The service-role key is server-only. Administrator and reviewer permissions come from the `account_roles` table, not environment variables.

## Checks

```bash
npm run typecheck
npm run lint
npm run test:ci
npm run build:vinext
```

Browser tests require a running application and the relevant Playwright browsers:

```bash
npx playwright install chromium
npm run test:browser
```

Specialized Playwright configurations cover mobile layouts, localization, admin workflows, and production verification. Generated screenshots, traces, logs, and audit output are ignored by Git.

## Database

Schema changes belong in `supabase/migrations/`, with PGlite tests in `supabase/tests/` where behavior or permissions matter. Review the target database before applying migrations: this Supabase project also contains migrations for the mobile application.

Server actions use the service-role client only after deriving identity and access from the verified session. Public tables use row-level security. Private storage must remain behind entitlement checks and signed URLs.

## Deployment

Production deploys to the `arabicwithm` Cloudflare Worker. `.github/workflows/deploy.yml` validates the application on pull requests and pushes, then deploys successful pushes to `main`.

Manual deployment:

```bash
CLOUDFLARE_API_TOKEN=<token> CLOUDFLARE_ACCOUNT_ID=<account-id> npm run deploy:vinext
```

Production `NEXT_PUBLIC_*` values must be present at build time. Runtime secrets belong in Cloudflare Worker secrets and Supabase Edge Function secrets. The production domains are `arabicwithm.com` and `www.arabicwithm.com`.

## Project guide

See `AGENTS.md` for architecture, authorization conventions, localization rules, content-ingestion procedures, and the full project structure.
