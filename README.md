<p align="center"><img src="docs/readme-banner.svg" alt="TripSplit — Plan together. Split fairly. Settle clearly." width="100%"></p>

<p align="center">
  <a href="https://tripsplit-ochre.vercel.app"><strong>Open live app</strong></a> ·
  <a href="https://tripsplit-ochre.vercel.app/demo/index.html"><strong>Watch narrated demo</strong></a> ·
  <a href="docs/SPEC-CHECKLIST.md">Requirements evidence</a> ·
  <a href="docs/EVALUATION.md">Evaluation walkthrough</a>
</p>

<p align="center">
  <a href="https://github.com/mantrakhandelwaljee-lgtm/TripSplit/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/mantrakhandelwaljee-lgtm/TripSplit/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js-15-292321">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6">
  <img alt="Supabase Postgres" src="https://img.shields.io/badge/Supabase-Postgres-317b60">
</p>

TripSplit connects a shared multi-stop itinerary to a participation-aware expense ledger. Friends can join halfway, leave early, split only selected bills, and finish with an explainable settlement that reconciles to the paisa. The interface retains the source project's warm ember/rose/violet palette, Fraunces display typography and Manrope UI.

**Deployment:** Vercel + fresh Supabase PostgreSQL, both configured for Mumbai. **Core requirement:** a database and server session secret. No LLM or paid Maps key participates in expense calculations.

> **Provenance:** This is an adaptation of [BanothSidharth/tripsplit-h2s](https://github.com/BanothSidharth/tripsplit-h2s), with substantial fixes and additions. See [THIRD_PARTY.md](THIRD_PARTY.md) for attribution, source permission and competition eligibility considerations. No all-original or event-window authorship claim is made.

## Start here: a two-minute review

1. Open the [live app](https://tripsplit-ochre.vercel.app) and choose **Try the demo trip**. Each click creates a disposable copy; demo PINs are `1234`.
2. Inspect **Route**: Delhi → Jaipur → Ajmer → Pushkar → Udaipur. Edit or move a stop, then open **Map view** and check the numbered flags.
3. Inspect **Expenses**: ₹9,000 hotel + ₹2,400 dinner + ₹1,200 scooter = **₹12,600**. Neha joins on Day 4 and is excluded from earlier bills.
4. Inspect **Balances** and **Settle**. Verify the figures below, category/day charts and zero-spend days. Close the trip to lock edits.
5. For collaboration, open the invite in another browser, join under a new name/PIN, and watch changes arrive through polling. Attempt a stale edit: it must return a conflict instead of silently overwriting.

[Detailed steps](docs/EVALUATION.md) · [Narrated walkthrough](https://tripsplit-ochre.vercel.app/demo/index.html) · [Transcript and captions](docs/demo/README.md)

<a href="https://tripsplit-ochre.vercel.app/demo/index.html"><img src="docs/demo/poster.jpg" width="100%" alt="Watch the TripSplit narrated walkthrough: free map and numbered route flags"></a>

The video is an edited walkthrough of actual production screens with English synthetic voiceover, rather than a continuous screen recording. The transcript is available for text-based review.

## Required features and where to verify them

| Brief area | Implemented behavior | Source / evidence |
| --- | --- | --- |
| Trip and group management | Name, endpoints, dates, six base currencies; code/link/QR invites; name/PIN rejoin; join instant; last day; admin/member rules | [Service](lib/service.ts), [acceptance tests](tests/acceptance.test.ts) |
| Multi-stop route | Add/edit/remove, insert in the middle, reorder; car/cab, bus, train, flight, bike/two-wheeler, walking; arrivals, departures, derived stays and notes | [Route UI](app/components/RouteTab.tsx), [route regressions](tests/audit.test.ts) |
| Shared persistence | Supabase PostgreSQL; visible clients poll after each request plus a 2.5-second delay; refresh survives browser reloads | [Repository](lib/store/pg.ts), [trip UI](app/t/[code]/TripView.tsx), [hosted checks](scripts/verify-database.ts) |
| Expense tracking | Title, positive amount, one payer, date/optional instant, six categories, selected participants; equal/exact/weighted splits; named fixed bookings | [Expense UI](app/components/ExpensesTab.tsx), [validation](lib/service.ts) |
| Participation fairness | Automatic join/last-day eligibility; timed expenses respect same-day join instant; only admins can explicitly override | [Ledger](lib/ledger.ts), [hardening tests](tests/hardening.test.ts) |
| Running balances | Per-person paid, consumed and net; zero-expense individual rows; total net is zero | [Balances UI](app/components/BalancesTab.tsx), [ledger tests](tests/ledger.test.ts) |
| Analysis and settlement | Total/per-person spending, category chart, daily trend including zero days, paid vs consumed, bounded minimum-transfer search, close/reopen | [Summary UI](app/components/SettleTab.tsx), [settlement algorithm](lib/settlement.ts) |
| Mobile and UX | 320px/390px browser checks; light/dark themes; loading/empty/error states; focus-trapped sheets; keyboard tabs; retryable failures | [Live audit](docs/LIVE-AUDIT.md), [styles](app/globals.css) |
| Deployment and documentation | Public Vercel app, linked GitHub source, environment example, setup, architecture, screenshots and this demo | [Environment example](.env.example), [full checklist](docs/SPEC-CHECKLIST.md) |

The [full requirement matrix](docs/SPEC-CHECKLIST.md) maps every numbered requirement. The brief provides no numeric scoring rubric; these links make the implemented behavior independently inspectable.

## Worked example: independently check the money

| Traveller | Paid | Consumed | Net (paid − consumed) |
| --- | ---: | ---: | ---: |
| Aman | ₹9,000 | ₹4,100 | **+₹4,900** |
| Karan | ₹1,200 | ₹4,100 | −₹2,900 |
| Riya | ₹2,400 | ₹4,100 | −₹1,700 |
| Neha, joins Day 4 | ₹0 | ₹300 | −₹300 |
| **Total** | **₹12,600** | **₹12,600** | **₹0** |

**Settlement:** Karan → Aman ₹2,900; Riya → Aman ₹1,700; Neha → Aman ₹300. The example proves a minimum of **three transfers**. The displayed average, ₹3,150, is a summary statistic; it does not replace participation-based individual consumption.

### How the calculations work

- **Integer money:** rupees are parsed into integer paise. Equal splits assign the remainder deterministically by join day, name and ID. ₹100 among three people becomes ₹33.34 + ₹33.33 + ₹33.33.
- **Exact and weighted splits:** exact shares must sum to the bill; weights use BigInt largest-remainder allocation. No floating-point or LLM decision controls financial values.
- **Eligibility:** date-only bills use inclusive join/last days. An optional expense instant excludes people who joined later that day. The creator participates from the planned trip start. Fixed bookings preserve their explicit named audience.
- **Net:** `paid − consumed`. Net debtors pay net creditors directly, with no self-debt.
- **Transfers:** bounded exact search with a 250,000-node budget; more than 24 nonzero balances or an exhausted search uses a valid fallback labelled **minimum not proven**. Tests compare small-group counts with an independent subset-partition oracle over 200 deterministic groups.

## All nine brief edge cases

| Case | Handling |
| --- | --- |
| Mid-trip join | Earlier automatic bills exclude the joiner; admin-only explicit override |
| Early departure | Later bills exclude the leaver; historical amounts and creditor status remain |
| Participant subset | Explicit named audience; other members are unaffected |
| Payer also participates | Their share is consumed normally; no payment to themselves |
| Uneven division | Integer remainder allocation exactly reconciles the total |
| Circular debts | Net balances collapse the cycle into direct settlement payments |
| Concurrent edits | Trip row locks serialize mutations; required versions reject missing/stale writes with 400/409 |
| Middle stop insertion | Insertion and position updates commit together; missing/stale anchors roll back |
| Travel-mode change | Saved per leg, visible after refresh, with financial totals unchanged |

[Service and concurrency tests](tests/service.test.ts) · [ledger edge cases](tests/ledger.test.ts) · [HTTP version tests](tests/concurrency-api.test.ts)

Additional guards cover destination saves creating extra journeys, stale endpoint metadata, departure changes orphaning an automatic bill, empty eligible audiences, exact-total mismatch, zero balances, impossible stay times, currency relabelling after spending, CSV formulas, map repeats/unmatched cities and mobile reorder error feedback.

## Useful extras

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a36b942f417e5070b165cf3297c8425ccff88f79b374ba2761098abd5358bb81 -->

- **Free route map:** ordered flags, finish marker, shared flags for repeat visits, city matching, car/walking paths, distances, Fit route, stop focus and mode-aware navigation handoff.
- **Place photos and receipts:** Attach a private image to a stop or expense. Hover over a route stop for a photo and short description. The sample itinerary includes local illustrations; other stops without photos can show a Wikipedia preview. [Photo guide](docs/PHOTOS.md).

<!-- /coderabbit-ai-generated:v1 -->
- **Expense search:** title, payer or participant; category filtering with a matching subtotal.
- **Weighted shares**, prepaid bookings, activity history, QR invites and CSV export.
- **INR UPI handoff** per suggested payment; this does not record or confirm payment.
- **PWA shell support**, self-hosted fonts, light/dark themes and bounded daily-chart pagination.

### Free-map behavior and limits

Leaflet renders attributed OpenStreetMap tiles. Open-Meteo/GeoNames matches **cities** and displays the matched region/country. OSRM/FOSSGIS supplies car/foot paths where available. **Solid lines are returned paths; dashed lines are connections for unsupported modes or unavailable paths.** A motorbike is not silently treated as a bicycle. Unresolved middle locations are never skipped by a connecting path.

No map key or billing setup is required. Cached, abortable lookups do not repeat on every financial poll. Core itinerary and expense functionality remains usable if a map provider fails. Free services have fair-use limits and no availability guarantee; Open-Meteo's free hosted API is for non-commercial use. [Provider policies and details](docs/IMPLEMENTATION.md#free-map).

## Verification and reliability

**Verified 8 December 2026:** 91 automated tests; TypeScript; production build; **33/33 public HTTP acceptance checks**; hosted PostgreSQL concurrency, timestamp persistence, logout revocation, runtime-role and TLS checks. The [mobile-fix CI run passed](https://github.com/mantrakhandelwaljee-lgtm/TripSplit/actions/runs/48069509408). Browser checks covered 320px/390px layouts, map flags, reordered routes, late-join exclusion, exact-split rejection, rounding, charts and settlement.

```sh
npm run check
npm run verify:live -- https://tripsplit-ochre.vercel.app
npm run verify:database
```

`verify:live` and `verify:database` create isolated QA trips. Hosted checks need the configured server environment. Test counts and CI evidence are dated observations, not guarantees of exhaustive coverage. Physical-phone gestures and native UPI-app handoff remain manual checks.

### Security and consistency

Signed httpOnly sessions expire after 30 days. Four-digit PINs are scrypt-hashed, with failed-attempt lockout; sealed recovery material and device keys are redacted from public member data. Logout revokes this browser's key across trips, retaining other devices and financial history. API mutations reject foreign origins; JSON handlers reject form/plaintext bodies. Remote database TLS verifies the certificate and hostname with Supabase's official public root CA.

The dedicated server role has CRUD access only to the six app tables, no admin privileges or RLS bypass. Browser roles have no table access. The service enforces trip membership and admin rules. Read snapshots and writes use trip locks; financial writes and activity records commit together. This is convenient guest access, not high-assurance account authentication. [Architecture](docs/ARCHITECTURE.md) · [focused security review and limits](docs/LIVE-AUDIT.md#focused-security-fixes).

## Run locally

Requires **Node.js 22+** and npm.

```sh
git clone https://github.com/mantrakhandelwaljee-lgtm/TripSplit.git
cd TripSplit
npm ci
npm run dev
```

Open http://localhost:3000 and choose **Try the demo trip**. With no database URL, development uses memory and loses its trips on restart. Production requires a database.

### Configure Supabase and deploy to Vercel

1. Create a fresh Supabase project and copy its transaction-pooler Postgres URI, port 6543. URL-encode the password.
2. Copy `.env.example` to `.env.local`; set the variables below. Use a database-owner connection only while applying `npm run db:push`.
3. Provision a dedicated `tripsplit_app` LOGIN with a generated password; apply [runtime grants/policies](db/runtime-access.sql) as the owner. Replace the local runtime URI with that role's pooler connection.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e466dd7be7a2b8c911e7531e67ae44713e36126388a49fbce049af5e3ce00860 -->

4. For existing databases, apply the schema **before** deploying this version. Existing expenses keep their dates, and the nullable photo columns enable [stop photos, map previews and receipts](docs/PHOTOS.md).

<!-- /coderabbit-ai-generated:v1 -->
5. Import the repository into Vercel, root `.`, framework Next.js, build `npm run build`. Set server variables in production and preview. Keep `.env.local`, `.local`, and secrets out of Git/deployment uploads.
6. Deploy, run the acceptance command above, and verify another browser sees shared updates.

| Variable | Required? | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Production | Server-only runtime Postgres pooler URI |
| `SESSION_SECRET` | Production | Stable random secret, at least 32 characters; signs sessions and protects PIN recovery |
| `APP_TZ` | Optional | Calendar-day timezone; defaults to `Asia/Kolkata` |
| `DATABASE_SSL` | Hosted: `true` | Certificate/hostname validation; `false` allowed only on loopback |
| `NEXT_PUBLIC_MAP_TILE_URL` | Optional | Public tile URL template; defaults to OpenStreetMap |
| `NEXT_PUBLIC_MAP_SEARCH_URL` | Optional | Public geocoder URL; defaults to Open-Meteo, also accepts Photon-compatible GeoJSON |

Generate a server secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Never prefix database/session secrets with `NEXT_PUBLIC_`. The public Supabase root certificate is bundled; [certificate provenance](db/CERTIFICATE.md) documents its expiry and fingerprint.

## Architecture and project map

```mermaid
flowchart LR
  Browser[React interface] -->|Signed guest session| API[Next.js API]
  API -->|Validate membership and versions| Service[Trip service]
  Service -->|Transaction and trip lock| DB[(Supabase Postgres)]
  Service --> Ledger[Integer-paise ledger]
  Ledger --> Settlement[Bounded settlement search]
  Browser -->|Optional city map| Providers[OSM / GeoNames / OSRM]
```

| Path | Responsibility |
| --- | --- |
| `app/components/` | Route, map, expense, balances and summary UI |
| `app/api/` | HTTP endpoints; authorization delegates to the service |
| `lib/service.ts` | Validation, permissions, participation and atomic mutations |
| `lib/ledger.ts`, `lib/settlement.ts` | Deterministic allocation and transfer planning |
| `lib/store/` | PostgreSQL repository and development memory repository |
| `db/` | Schema, runtime access policies and public TLS certificate |
| `tests/`, `scripts/verify-*.ts` | Unit/service, HTTP and hosted database evidence |
| `docs/demo/` | Demo source screens, script, captions and rebuild instructions |

## Screenshots

| Itinerary | Expenses | Settlement |
| --- | --- | --- |
| ![Itinerary](docs/screenshots/route.jpg) | ![Expenses](docs/screenshots/expenses.jpg) | ![Settlement](docs/screenshots/settlement.jpg) |

[Production mobile map](docs/screenshots/production-map.jpg) · [Desktop dark theme](docs/screenshots/desktop-dark.jpg)

## Scope and honest limits

- Synchronization is polling, not websocket realtime. Reordering uses buttons, not drag-and-drop.
- One currency per trip; no FX conversion. Supported currencies use two decimal minor units.
- Last-day eligibility is day-level. Optional expense times use the exact join instant.
- Settlement recommendations are not recorded payments; native UPI handoff is INR-only.
- Free map matching is city-level; paths for unsupported modes remain explicitly approximate connections.
- Cached shell support does not enable offline financial writes.
- Source reuse and competition eligibility require the permissions described in [THIRD_PARTY.md](THIRD_PARTY.md).

[Full requirements](docs/SPEC-CHECKLIST.md) · [architecture](docs/ARCHITECTURE.md) · [audit](docs/LIVE-AUDIT.md) · [implementation history and provider policies](docs/IMPLEMENTATION.md)
