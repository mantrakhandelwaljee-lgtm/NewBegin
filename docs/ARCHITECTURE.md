# Architecture and decisions

TripSplit extends RoadTrip's React/Vite web app, Expo driver app, invitation flow, stop suggestions, approval/rejection, live status, and native Maps handoff. It preserves the mint/teal web surfaces and dark/green driver controls.

## Deployment boundaries

- Vercel serves the static Vite application from `passenger-web/dist`.
- Supabase Auth issues a distinct identity for each guest. Guest sessions persist in this browser/device; clearing storage or using a different device creates a new identity. No email is needed for evaluation.
- One Supabase Edge Function authenticates every request with `auth.getUser`. The public key alone does not authorize an action.
- `supabase/functions/_shared/domain.js` contains deterministic input validation, permissions, membership defaults, splitting, closure, and settlement. `service.js` orchestrates database operations and retries.
- Supabase Postgres persists a trip as one versioned aggregate document. This deliberately keeps the itinerary, membership, shares, audit history and closure consistent in a single atomic commit. Relational `tripsplit_access` rows authorize subscriptions and reads. All direct client writes are revoked.
- The service-role key exists only in the Edge Function's environment. Neither frontend receives it.
- The browser refetches on realtime notifications, reconnection, tab visibility and every five seconds. A failed realtime connection therefore retains refresh-based synchronization.

## Why a versioned aggregate

A route insertion replaces one leg with two. An expense saves both its payer and all shares. Closing freezes the same ledger everyone reads. A single compare-and-swap transaction is a small and testable way to preserve these invariants for hackathon-sized groups.

The database `tripsplit_commit` function updates only the expected aggregate revision and commits membership access alongside it. The backend retries independent changes against the latest revision. Edits also carry the entity revision or route revision, so a retry never silently overwrites another person's edit. Request IDs make retries idempotent. No frontend performs a read/modify/write against the database directly.

This is intended for ordinary group trips, not high-throughput enterprise accounting. Documents and history grow with the trip. For very large deployments, normalize expenses and activity into separate tables while retaining atomic mutation boundaries.

## Money

- Amounts use safe integer minor units, with currency-specific precision (JPY 0, INR 2, KWD 3).
- Decimal input is parsed as strings; floating-point division is never persisted.
- Equal splitting uses quotient/remainder distribution, ordered by stable member ID.
- Exact splitting rejects negative, duplicate, foreign-member, fractional-minor-unit, or mismatched shares.
- Default eligibility is `joinedAt <= expenseTime < leftAt`, with no upper bound when active. Dates are compared as UTC instants; input and grouping use the trip timezone.
- Expense allocations are saved, not recalculated when someone joins or leaves. An admin can explicitly include an ineligible participant with a reason.
- Fixed/prepaid costs are real expenses counted once with explicit participants. The UI does not treat unpaid estimates as money spent.
- A person's net is `paid - consumed`. Positive means owed; negative means owes. The payer's own consumption cancels without self-debt.
- All reports use the same saved allocations. Closing serializes with writes and freezes the aggregate; reopening is an explicit admin correction operation.

## Settlement

Netting cancels circular debts. A deterministic feasible settlement is the initial upper bound. Branch-and-bound searches for fewer payments, with repeated-state/symmetry pruning and a lower bound on remaining transactions. The normal trip fixtures and 200 generated seven-person examples are checked against an independent subset-partition oracle. A bounded search prevents very large pathological groups from freezing the browser. The result explicitly distinguishes proven minimum from a valid simplified plan if that budget is reached. No LLM computes money and no payments are transferred.

## Routes and original navigation

Actual route stops have independent stable IDs and explicit order. Legs refer to consecutive stop IDs, carry one of six modes and are reconciled when order changes. Unaffected legs retain their mode; new legs default visibly to car/cab. Arrival/departure produces stay duration; notes are retained. Manual stop entry and all required operations work without Maps, Places, GPS, exchange-rate or LLM services.

Suggestions remain a separate pending/approved/rejected flow. Approval inserts a route stop exactly once. Native approval still launches the Maps handoff for a driving route. Mixed-mode journeys use the web itinerary's per-leg navigation. Long native driving routes hand off the next journey rather than silently truncate saved itinerary stops.

## Security and test coverage

See `tests/domain.test.mjs`, `tests/time.test.mjs`, and `tests/integration.test.mjs`. Integration tests run the real migration against PGlite PostgreSQL, including row-level security, denied client writes, compare-and-swap, simultaneous expense additions, stale edits, mode persistence and closure races. Local session tokens are opaque and their database lookup values are hashed. Local testing does not share credentials with the cloud project.

Sample demo participants are labeled illustrative; only the current demo owner's guest identity is bound. Joining the invitation adds a real new member rather than impersonating a sample person.
