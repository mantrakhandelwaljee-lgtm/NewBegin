# TripSplit

**Good trips. Fair shares.** A collaborative group-trip planner with editable multi-stop routes, six travel modes, fair expense splitting, live balances, and deterministic settlement.

TripSplit adapts [RoadTrip](https://github.com/mantrakhandelwaljee-lgtm/road-trip-app), preserving its mint/teal web identity, dark/green Expo driver app, PIN/QR invitations, passenger suggestions, admin approvals, and optional Maps handoff. The complete hackathon flow is accessible in the web app without installing anything.

> Deployment status: source is Vercel-ready; configure the fresh Supabase project and the two required public environment variables before deploying. This repository does not claim an unverified live URL.

![Trip overview](docs/screenshots/overview-desktop.jpg)

## Features

- Create a trip with name, origin/destination, dates, base currency and timezone.
- Join with a six-digit code, shareable link or locally generated QR. Distinct persistent guest identities, admin/member roles, recorded join time and effective departure time.
- Shared itinerary: add/edit/delete/reorder any intermediate stops, insert in the middle, choose a mode per consecutive journey. Car/cab, bus, train, flight, bike/two-wheeler and walking. Arrival/departure, stay duration, notes. Keyboard-accessible reorder arrows alongside drag handles.
- Original passenger suggestion flow: pending, approved and rejected status. Approval inserts a real ordered stop exactly once. Native driving approval hands off to Maps.
- Expenses: title, amount, all six categories, time, one payer, selected participants, equal or exact amounts, fixed/prepaid bookings, optional stop and notes. Edit/delete with permissions and stale-revision detection.
- Late joiners and early leavers are excluded by default. Explicit admin overrides require a reason. Saved historical shares never change when membership changes.
- Integer-minor-unit arithmetic and deterministic rounding; saved shares always sum exactly to the expense total.
- Running balances and paid-versus-consumed analysis. Category chart, calendar-day spending trend (including zero days), per-person spend and exact debt minimization for ordinary trip groups.
- Closing atomically freezes the ledger. Reopening is an explicit admin correction action.
- Database persistence, RLS, transactional writes, duplicate-request protection and concurrent-edit conflicts. Realtime notifications plus five-second/refresh/reconnect fallback.
- Responsive mobile layouts, loading/saving feedback, empty/error/retry states, accessible controls, reduced-motion support and working browser zoom.

## Useful extras implemented

1. An individually cloned, database-backed Rajasthan demo with known financial results.
2. “Why this split?” explanations, including excluded participants and override reasons.
3. Trip activity history.
4. Expense search and category filtering.
5. CSV export with spreadsheet-formula injection protection.
6. Currency-aware minor units, trip timezone input and day grouping.
7. Optional Places search, map preview and per-leg navigation. No Maps/LLM API is needed for the required functionality.

## Local setup (no external accounts required)

Use Node **22 or newer**.

```sh
npm ci
npm ci --prefix passenger-web
npm run dev
```

Open `http://127.0.0.1:5173`. The local API runs on port 8787 and uses **PGlite PostgreSQL persisted under `.local/database`**, not browser-only fake storage. The same migration and domain/service logic are used for cloud deployment. Browser storage holds only the guest identity token.

To test two independent identities locally, use `127.0.0.1:5173` in one browser and `localhost:5173` in another, or use a private browser session. Join the same code. Changes appear after refresh or within five seconds. Keep the dev server running. The local API deliberately binds to loopback and is not a public deployment.

## Fresh Supabase setup

1. Create a fresh Supabase project. Keep the original RoadTrip project untouched.
2. In **Authentication → Providers / Sign In**, enable **anonymous sign-ins**. No email, OAuth or CAPTCHA is required for the demo flow; use project-appropriate abuse controls for public use.
3. Run `supabase/migrations/202612080001_tripsplit.sql` in the SQL editor, or use the CLI below. It creates only `tripsplit_*` tables/functions, RLS and the realtime publication entry.
4. Deploy the Edge Function **including both shared JavaScript modules**. The platform supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` inside the function automatically. Never put the service-role key in a Vite or Expo variable.

```sh
# Install/use the Supabase CLI through its official package or binary.
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
npx supabase functions deploy tripsplit --no-verify-jwt
```

`--no-verify-jwt` disables the legacy gateway JWT check only: the function still authenticates **every request** with `auth.getUser(token)` before reading/writing. Anonymous API keys are not accepted as user identity. Do not remove that check.

Copy `passenger-web/.env.example` to `passenger-web/.env.local` and fill:

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | Yes, cloud | Fresh project's URL |
| `VITE_SUPABASE_ANON_KEY` | Yes, cloud | Public publishable/anon key; RLS and backend permissions protect data |
| `VITE_GOOGLE_MAPS_API_KEY` | No | Optional Maps/Places preview; restrict origins and enable only needed APIs |
| `VITE_LOCAL_API` | No | Integration-test/local API override; **leave unset on Vercel** |
| `PORT` | No, local server | Defaults to 8787 |

`npm run dev` always targets the local API; it does not mutate the cloud project. For a production build using the fresh Supabase configuration:

```sh
npm run build
npm run preview --prefix passenger-web
```

A build without cloud configuration displays a useful setup error; it never pretends local-only storage is a shared database.

## Vercel deployment

Import the **TripSplit** GitHub repository into Vercel. Keep **Root Directory at the repository root**, not `host-mobile`. The committed root `vercel.json` installs/builds `passenger-web` and serves `passenger-web/dist`. Use Node 22+.

Set the two required `VITE_SUPABASE_*` variables in Vercel's Production and Preview environments. Add the optional Maps key only if wanted. Leave `VITE_LOCAL_API` unset. Deploy after the migration and Edge Function are ready; changing a Vite variable requires a rebuild.

Verify the public deployment in a clean browser: create a trip, join from a second identity, edit the route, save an expense, close the trip and inspect settlement. Disable deployment protection for the evaluator-facing production URL. Put the verified deployment URL in this README and keep the site live through evaluation.

## Native driver app (preserved)

```sh
npm ci --prefix host-mobile
cp host-mobile/.env.example host-mobile/.env
# Fill the same fresh Supabase project and stable Vercel domain.
npm run start --prefix host-mobile
```

Use the versioned Expo SDK 56 documentation in `host-mobile/AGENTS.md`. The native app retains origin picking/current location, destination autocomplete when configured, dark high-contrast UI, PIN/QR sharing, live pending suggestions, approve/reject, and Maps handoff. It now uses authenticated TripSplit API operations and explicit itinerary order rather than the original permissive tables. A browser opened from the native invitation has its own guest identity and joins as a member. All finance/admin requirements are available when the trip is created through the web application.

Mixed-mode routes use per-leg navigation in the web itinerary. Long native routes open the next journey rather than silently dropping saved stops. Flight is an itinerary mode, not turn-by-turn driving directions. Optional map failures never block the itinerary, ledger, invitations or settlement.

## Financial and participation rules

Store integer minor units. INR 100.00 = 10000 paise; JPY has zero decimal places and KWD has three. Parse decimal input as strings. An equal 100.00 split over three people becomes 33.34 + 33.33 + 33.33, with the remainder assigned by stable member-ID order. Exact shares must sum to the total.

Default participation: `joinedAt <= expenseTime`, and `expenseTime < leftAt` when a departure is recorded. Join/leave boundaries compare UTC instants. Input and day charts use the trip timezone. Admin participation corrections affect future defaults and do not rewrite already saved allocations. An admin's explicit out-of-window allocation requires an override reason.

Net balance = amount paid − allocated consumption. Positive is owed, negative owes. The payer's own share is already deducted. All reports use the same saved shares. Fixed/prepaid costs are real paid expenses counted once; estimates are not silently counted as paid.

Settlement nets circular debts and runs deterministic branch-and-bound to minimize transaction count. An initial feasible plan bounds search. Normal trip scenarios are checked against an independent exact subset-partition oracle. Pathologically large groups have a search budget to protect responsiveness: the UI explicitly labels a valid fallback “Simplified payments” instead of claiming a proven minimum. TripSplit only provides instructions; it does not transfer money.

## Demo / two-minute evaluation walkthrough

1. Select **Try the Rajasthan demo**. This creates your own database-backed trip; another evaluator gets a separate copy.
2. Inspect Delhi → Jaipur → Ajmer → Pushkar → Udaipur and the train/car/bus modes.
3. Open the hotel or dinner and **Why this split?** Neha is excluded because she joined on Day 4.
4. Invite a second browser identity with the QR/code. Confirm their historical share is zero.
5. Suggest a stop from that identity and approve it as admin. Or edit the itinerary, insert a middle stop, reorder and change a mode.
6. Add an equal expense with a non-divisible amount, then an exact expense. Try a backdated expense: out-of-window members are excluded. Admin overrides are explicit.
7. In **Manage group**, record an early departure; inspect participant defaults on a later expense.
8. Open **Summary**, inspect both charts and paid-versus-consumed, then **Close trip & settle**.

Unmodified fixture:

| Person | Paid | Consumed | Net |
|---|---:|---:|---:|
| Aman | INR 9,000 | INR 4,100 | +4,900 |
| Riya | INR 2,400 | INR 4,100 | -1,700 |
| Karan | INR 1,200 | INR 4,100 | -2,900 |
| Neha | INR 0 | INR 300 | -300 |

Total: **INR 12,600**. Riya pays Aman 1,700; Karan pays Aman 2,900; Neha pays Aman 300. Sample participants are explicitly labeled illustrative; joining creates a real new member rather than impersonating them.

## Verification and requirements

```sh
npm run check
# Native type check:
npm ci --prefix host-mobile
npx --prefix host-mobile tsc --noEmit -p host-mobile/tsconfig.json
```

The suite includes deterministic domain tests, currency/timezone tests, 200 generated optimal-settlement comparisons, and real PostgreSQL migration/RLS/concurrency integration tests. It covers all nine specified edge cases: late join, early departure, selected subsets, payer participation, rounding, circular debts, concurrent editing, middle insertion and travel-mode persistence. See [the requirement matrix](docs/REQUIREMENTS.md) and [architecture decisions](docs/ARCHITECTURE.md). GitHub Actions runs web/domain checks and native type checking.

Browser QA verified two guest identities, persistence across refresh, member-to-admin suggestions, approval synchronization, backdated participant defaults, middle insertion/mode changes, and closure visibility. Cloud configuration, provider realtime, native device navigation and the final public URL still need verification against the actual deployed accounts/devices.

## Repository layout

```text
passenger-web/                   React + Vite complete web app
host-mobile/                     Preserved Expo SDK 56 driver app
supabase/functions/_shared/       Shared deterministic domain and service logic
supabase/functions/tripsplit/     Authenticated cloud API
supabase/migrations/              PostgreSQL tables, RLS, atomic commit
server/                          Local PostgreSQL-backed development API
tests/                           Domain, timezone, security and concurrency tests
docs/                            Requirement matrix, architecture, screenshots
vercel.json                      Repository-root Vercel build configuration
```

## Attribution and competition disclosure

This is an adaptation of the pre-existing RoadTrip repository, baseline commit `c3eae6814dfe0a057a9fe0a07f33e5a83157097d`. Original functionality and design are intentionally preserved and extended. Expo's original MIT notice remains in `host-mobile/LICENSE`; third-party libraries retain their licenses. [The original README](docs/ROADTRIP-ORIGINAL.md) is retained as historical documentation, not the current setup guide.

If the event requires all application code to be authored during its window, confirm that adapting this pre-existing project is eligible and declare the reused work. Do not represent the original RoadTrip implementation as newly authored during the event.
