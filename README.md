# TourneyBirdie

Golf-trip tournaments on your phone - live hole-by-hole scoring, team matches,
awards and a Trip Wrapped at the end. Live at https://www.tourneybirdie.com.

## Stack

- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind
- Supabase: Postgres, Auth, Storage, Realtime, row-level security, RPCs
- Vercel hosting - `main` deploys to production
- Web push (VAPID), Anthropic API for award lines and scorecard photos,
  Stripe for payments (REST, no SDK)

## Run it

```
npm install
npm run dev        # http://localhost:3000
npm test           # engine tests (node:test via tsx)
npx tsc --noEmit   # type check
npm run build      # what Vercel runs
```

## Where things live

- `src/app` - pages and API routes (`api/cron/reminders` is the 10-minute heartbeat,
  `api/billing/*` is payments, `api/rounds/*` closes rounds, `watch/[token]` is the
  public live board)
- `src/features/trip` - the tournament app: scoring, matches, standings, Clubhouse
- `src/features/awards` - automatic round awards (detectors, selection, copy)
- `src/lib/server` - server-only engines: round lifecycle, awards, billing, push
- `supabase/` - SQL and the branded auth email templates
- `tests/engines.test.ts` - scoring, draw, awards and billing tests

## Environment variables (Vercel)

Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
Site: `NEXT_PUBLIC_SITE_URL=https://www.tourneybirdie.com`
Push: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
Cron: `CRON_SECRET` (cron-job.org calls `/api/cron/reminders` every 10 minutes with `Authorization: Bearer <secret>`)
AI: `ANTHROPIC_API_KEY`
Payments (only when switching billing on): `BILLING_MODE=live`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BOSS`, optional `STRIPE_PRICE_BOSS_SETUP`

Without `BILLING_MODE=live` every upgrade is a free preview.

The full guide and roadmap live in the TourneyBirdie project docs
(`TOURNEYBIRDIE_MASTER_GUIDE.md`, `TOURNEYBIRDIE_PENDING.md`).
