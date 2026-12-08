# TripSplit

A multi-stop group trip planner with participation-aware expenses, live balances and a deterministic settlement plan. This version builds on [BanothSidharth/tripsplit-h2s](https://github.com/BanothSidharth/tripsplit-h2s), preserving its look, typography, animations, responsive layouts and existing features. See [source attribution](THIRD_PARTY.md).

**Live:** https://tripsplit-ochre.vercel.app

**Repository:** [mantrakhandelwaljee-lgtm/TripSplit](https://github.com/mantrakhandelwaljee-lgtm/TripSplit). Deployed on Vercel with a fresh Supabase database; functions and database are in Mumbai. The upstream deployment belongs to its author.

## Features

- Create trips, invite by code/link/QR, join midway and rejoin using name + PIN.
- Multi-stop itinerary with middle insertion, reordering, arrival/departure, stay duration, notes and six travel modes.
- Equal, exact and weighted splits; selected participants; prepaid fixed bookings.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8484420e202b10140d197450318cad577b900669a02d211892a3bed0ca8a51dd -->

- Participation uses the recorded join instant when an expense has a time; an admin can override eligibility. Date-only expenses and last days use inclusive calendar days.

<!-- /coderabbit-ai-generated:v1 -->
- Per-person paid/consumed/net balances, category charts, daily spending and simplified settlements.
- UPI handoff, activity, trip settings, close/reopen, CSV export, isolated demo, light/dark themes and PWA support.
- Multi-user polling every 2.5 seconds while visible. The core needs no Maps or LLM API.

## Improvements over the source

- Expense search across title, payer and participant, plus category filtering and a matching subtotal.
- Bounded exact settlement search replaces greedy-only simplification. Ordinary groups get a proven minimum; a larger/search-limited group gets a valid plan explicitly labelled “minimum not proven”. Payments go directly from net debtors to net creditors.
- Working Shares form: no unrelated Exact Amount fields, correct currency, accurate large-number rounding, and active participants selected when changing dates.
- Server-enforced admin participation overrides, fixed booking audiences, nonempty allocations and protected historical consumers.
- Transactional trip mutations and row locks serialize simultaneous changes. Row version checks reject stale edits; route reorders also send stop versions. Database writes and their activity entries commit together.
- Session identifiers and linked device keys never appear in member responses. Incorrect switch-user credentials retain the previous login; renaming preserves PIN recovery. Production requires a strong session secret.
- Supabase Data API access is blocked with RLS and revoked browser-role grants. The weighted-split database constraint now accepts `shares`.
- CSV formula protection and currency-aware headers, valid stay times, and protection against relabelling existing bills in another currency.
- Demo corrected to the brief: hotel ₹9,000, dinner ₹2,400, scooter ₹1,200; Neha joins Day 4. Total ₹12,600; Karan pays Aman ₹2,900, Riya ₹1,700, Neha ₹300.

## Run locally

Use Node 22 or newer:

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and choose **Try the demo trip**. Without `DATABASE_URL`, development uses memory; restarting loses those local trips. Production refuses to run without a database. Demo members use PIN `1234`; create real trips with your own PIN.

## Persistent database and Vercel

1. Create a **fresh** Supabase project. Copy its transaction-pooler Postgres URI (port 6543), with the password URL-encoded.
2. Copy `.env.example` to `.env.local`. Set `DATABASE_URL` and a random `SESSION_SECRET` of at least 32 characters. Keep these server-only; never prefix them with `NEXT_PUBLIC_`.
3. Apply the schema using `npm run db:push`. This reads `.env.local` and applies `db/schema.sql` in a transaction. It is safe to rerun. Use the database-owner connection for schema setup. For runtime, provision a dedicated `tripsplit_app` LOGIN with a generated password and apply `db/runtime-access.sql` as the owner. Use that role’s pooler URI in Vercel; never commit either password.
4. Import this repository into Vercel as a **Next.js** project, root directory `.`. Set `DATABASE_URL`, `SESSION_SECRET`, `APP_TZ=Asia/Kolkata`, and `DATABASE_SSL=true` in its environment. Build command: `npm run build`.
5. Deploy, then run `npm run verify:live -- https://YOUR-DEPLOYMENT.vercel.app`. This creates a throwaway test trip. Verify multi-device updates and UPI handoff on real phones before submission.

Production uses a dedicated server role with CRUD access to the six app tables, no administrative privileges and no RLS bypass. Its explicit policies permit server access; the API enforces trip membership and admin rules. Browser roles remain denied. No Supabase browser Auth setup or client API key is needed. `DATABASE_URL` and `SESSION_SECRET` are Sensitive variables in the project's production and preview environments; `.env.local` and `.local` are excluded from Git and deployment uploads.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Server-only Postgres URI; required in production |
| `SESSION_SECRET` | Random cookie/PIN encryption key, at least 32 characters; required in production |
| `APP_TZ` | Calendar-day boundary; defaults to Asia/Kolkata |
| `DATABASE_SSL` | `true` for hosted DB; `false` only for local Postgres without TLS |

## Verification

```sh
npm run check          # tests, TypeScript and production build
npm run verify:live -- http://localhost:3000
npm run verify:database # explicit hosted checks using .env.local
npm audit
```

The tests include the nine brief edge cases, a Postgres schema/RLS test using PGlite, and an independent subset-partition oracle checking the minimum settlement count for 200 deterministic groups. Local HTTP checks cover create/join, route editing, all modes, split validation, stale writes, closure and PIN lockout. **Verified on 8 December 2026:** 74 tests, TypeScript, production build, hosted PostgreSQL concurrency/persistence/role checks and **29/29 HTTP checks against https://tripsplit-ochre.vercel.app** passed. Live browser checks confirmed demo creation, refresh persistence, the ₹12,600 settlement, QR invite and a 390px layout without horizontal overflow. Supabase security, performance and health checks report no warning/critical findings. Real-phone UPI handoff remains a manual check.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7d124c1083a6ca29906f8ad7573562302073c643a70cce25ef0e7877d9000719 -->

[Evaluation walkthrough](docs/EVALUATION.md) · [Requirements and evidence](docs/SPEC-CHECKLIST.md) · [Architecture and limits](docs/ARCHITECTURE.md)

<!-- /coderabbit-ai-generated:v1 -->

## Screenshots

The route/expense/desktop screenshots below were captured locally. This additional [production mobile screenshot](docs/screenshots/production-mobile.jpg) was captured from the public deployment.

| Route | Expenses | Settlement |
| --- | --- | --- |
| ![Route](docs/screenshots/route.jpg) | ![Expenses](docs/screenshots/expenses.jpg) | ![Settlement](docs/screenshots/settlement.jpg) |

![Desktop dark theme](docs/screenshots/desktop-dark.jpg)

## Limits

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:00a34e205ef76f55d0b49ef37572979227f0c5bdf08c162de9db1898577fa125 -->

Guest access uses a four-digit PIN and a signed browser session; it is not high-assurance authentication. Keep invite codes private. Logout clears the browser cookie but does not revoke a copied token. Settlement transfers are recommendations, not recorded payments; UPI handoff supports INR only. Trips use one currency and polling for updates. Expenses with a time use the join instant; date-only expenses and departures use inclusive calendar days.

<!-- /coderabbit-ai-generated:v1 -->

Upstream feature descriptions and screenshots are retained separately in [the upstream README](docs/UPSTREAM-README.md); its authorship, event, test-count and deployment statements describe that source version, not this adaptation.
