# TripSplit

A multi-stop group trip planner with participation-aware expenses, live balances and a deterministic settlement plan. This version builds on [BanothSidharth/tripsplit-h2s](https://github.com/BanothSidharth/tripsplit-h2s), preserving its look, typography, animations, responsive layouts and existing features. See [source attribution](THIRD_PARTY.md).

**Live:** https://tripsplit-ochre.vercel.app

**Repository:** [mantrakhandelwaljee-lgtm/TripSplit](https://github.com/mantrakhandelwaljee-lgtm/TripSplit). Deployed on Vercel with a fresh Supabase database; functions and database are in Mumbai. The upstream deployment belongs to its author.

## Features

- Create trips, invite by code/link/QR, join midway and rejoin using name + PIN.
- Multi-stop itinerary with middle insertion, reordering, arrival/departure, stay duration, notes and six travel modes.
- Free map view with numbered flags in saved stop order, a finish flag, repeated-visit markers, car/walking paths, per-leg distances and Maps handoff. No API key or billing setup.
- Equal, exact and weighted splits; selected participants; prepaid fixed bookings.
- Participation windows exclude late joiners and early leavers by default. Optional expense times use the exact join instant; date-only expenses and leave days remain inclusive. Only an admin can explicitly include someone outside their window.
- Per-person paid/consumed/net balances, category charts, daily spending and simplified settlements.
- UPI handoff, activity, trip settings, close/reopen, CSV export, isolated demo, light/dark themes and PWA support.
- Multi-user polling every 2.5 seconds while visible. The core needs no Maps or LLM API.

## Improvements over the source

- Expense search across title, payer and participant, plus category filtering and a matching subtotal.
- Bounded exact settlement search replaces greedy-only simplification. Ordinary groups get a proven minimum; a larger/search-limited group gets a valid plan explicitly labelled “minimum not proven”. Payments go directly from net debtors to net creditors.
- Working Shares form: no unrelated Exact Amount fields, correct currency, accurate large-number rounding, and active participants selected when changing dates.
- Server-enforced admin participation overrides, fixed booking audiences, nonempty allocations and protected historical consumers.
- Transactional trip mutations and row locks serialize simultaneous changes. HTTP edits and deletes require the version originally read; missing versions return 400 and stale versions return 409. Route reorders require each stop version. Database writes and their activity entries commit together.
- Session identifiers and linked device keys never appear in member responses. Incorrect switch-user credentials retain the previous login; renaming preserves PIN recovery. Production requires a strong session secret.
- Browser mutations reject foreign origins, and JSON routes reject form/plaintext bodies. Logout revokes copied session access on the server. Remote database TLS verifies the certificate and hostname using Supabase’s official public root CA.
- Supabase Data API access is blocked with RLS and revoked browser-role grants. The weighted-split database constraint now accepts `shares`.
- CSV formula protection and currency-aware headers, valid stay times, and protection against relabelling existing bills in another currency.
- Live audit fixes: endpoint metadata and final-stop modes stay consistent; zero-spend days and individual zero balances remain visible; leaving cannot orphan an automatic split.
- Reviewed `coderabbit/improve-repo-quality/b740da2d` (reviewed through `78ad8fb`): signed-session expiry, stale-response guards, retryable loading errors, keyboard tabs and indexed ledger lookups. Polling cleanup also prevents requests from restarting after leaving a trip. Sheets trap keyboard focus and restore the opener.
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
4. For an existing database, rerun the schema before updating this app: it adds nullable `expenses.occurred_at` and leaves existing expenses date-only. Import this repository into Vercel as a **Next.js** project, root directory `.`. Set `DATABASE_URL`, `SESSION_SECRET`, `APP_TZ=Asia/Kolkata`, and `DATABASE_SSL=true` in its environment. Build command: `npm run build`.
5. Deploy, then run `npm run verify:live -- https://YOUR-DEPLOYMENT.vercel.app`. This creates a throwaway test trip. Verify multi-device updates and UPI handoff on real phones before submission.

Remote database connections verify TLS certificates and hostnames. `db/supabase-root.crt` is the public CA linked by Supabase’s dashboard, bundled into the server deployment. `DATABASE_SSL=false` is accepted only for loopback development databases.

Production uses a dedicated server role with CRUD access to the six app tables, no administrative privileges and no RLS bypass. Its explicit policies permit server access; the API enforces trip membership and admin rules. Browser roles remain denied. No Supabase browser Auth setup or client API key is needed. `DATABASE_URL` and `SESSION_SECRET` are Sensitive variables in the project's production and preview environments; `.env.local` and `.local` are excluded from Git and deployment uploads.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Server-only Postgres URI; required in production |
| `SESSION_SECRET` | Random cookie/PIN encryption key, at least 32 characters; required in production |
| `APP_TZ` | Calendar-day boundary; defaults to Asia/Kolkata |
| `DATABASE_SSL` | `true` for hosted DB; `false` only for local Postgres without TLS |
| `NEXT_PUBLIC_MAP_TILE_URL` | Optional public tile URL template; defaults to OpenStreetMap |
| `NEXT_PUBLIC_MAP_SEARCH_URL` | Optional public city-search endpoint; defaults to Open-Meteo (also accepts Photon-compatible GeoJSON) |

## Verification

```sh
npm run check          # tests, TypeScript and production build
npm run verify:live -- http://localhost:3000
npm run verify:database # explicit hosted checks using .env.local
npm audit
```

The tests include the nine brief edge cases, a Postgres schema/RLS test using PGlite, and an independent subset-partition oracle checking the minimum settlement count for 200 deterministic groups. Local HTTP checks cover create/join, route editing, all modes, split validation, stale writes, closure and PIN lockout. **Verified on 8 December 2026:** 91 tests, TypeScript, production build, hosted PostgreSQL concurrency/persistence/role checks and **33/33 HTTP checks against https://tripsplit-ochre.vercel.app** passed. Live browser checks confirmed demo creation, refresh persistence, the ₹12,600 settlement, QR invite and a 390px layout without horizontal overflow. Supabase security, performance and health checks report no warning/critical findings. Real-phone UPI handoff remains a manual check.

[Evaluation walkthrough](docs/EVALUATION.md) · [Live audit and branch review](docs/LIVE-AUDIT.md) · [Requirements and evidence](docs/SPEC-CHECKLIST.md) · [Architecture and limits](docs/ARCHITECTURE.md)

## Screenshots

The route/expense/desktop screenshots below were captured locally. This additional [production mobile screenshot](docs/screenshots/production-mobile.jpg) was captured from the public deployment.

| Route | Expenses | Settlement |
| --- | --- | --- |
| ![Route](docs/screenshots/route.jpg) | ![Expenses](docs/screenshots/expenses.jpg) | ![Settlement](docs/screenshots/settlement.jpg) |

![Desktop dark theme](docs/screenshots/desktop-dark.jpg)

Free map on the public deployment, with numbered stop flags and the finish marker:

![Production free route map](docs/screenshots/production-map.jpg)

## Free map

Choose **Route → Map view**. Leaflet displays OpenStreetMap tiles with the existing gradient flag styling. Open-Meteo/GeoNames matches city names; the matched region/country appears under every stop so ambiguous results are visible. Use a city and country for a more precise match. This is a city-level overview, not an address/POI search or GPS navigation tool.

OSRM/FOSSGIS supplies car and walking paths where available. Solid lines show returned paths and distances; dashed lines are connections for other modes or unavailable paths. Train, bus, flight and motorbike connections never pretend to be exact routes for those modes. Navigation links preserve each leg's mode, including two-wheelers rather than bicycles. A missing middle location is never silently skipped. Repeated visits share a flag displaying all visit numbers.

Lookups occur when the map is opened or its route changes, not on every poll. City matches are cached for 24 hours in the browser session; routing requests are cached and spaced by at least 1.1 seconds per browser. Provider timeouts, errors and limits leave the itinerary and money features usable. The free services are best effort: [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/), [OSRM/FOSSGIS policy](https://routing.openstreetmap.de/about.html), [Open-Meteo terms](https://open-meteo.com/en/terms). Open-Meteo's free hosted API is for non-commercial use (10,000 calls/day); choose a suitable provider or self-host before commercial/high-volume use. No Google key is shipped.

## Limits

A browser guest session plus a four-digit PIN is convenient trip access, not high-assurance account authentication. Keep invite codes private. PIN attempts are rate-limited per member; shared-device logout clears the browser session. Losing the server secret invalidates sessions and sealed PIN recovery. Settlement entries are recommendations, not confirmation that a real payment occurred. UPI handoff is INR-only. One base currency per trip; no FX conversion. Synchronization uses polling, not websocket realtime. Date-only expenses and last days use inclusive calendar days; optional expense times use the join instant. Logout revokes this browser key across all trips before clearing the cookie; other devices and financial history remain.

Upstream feature descriptions and screenshots are retained separately in [the upstream README](docs/UPSTREAM-README.md); its authorship, event, test-count and deployment statements describe that source version, not this adaptation.
