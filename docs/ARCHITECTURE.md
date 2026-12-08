# Architecture

Next.js App Router serves the React interface and API routes. The server uses `postgres` with prepared statements disabled for the Supabase transaction pooler. Production uses the dedicated `tripsplit_app` login with CRUD access only to the six app tables, no superuser/role-management/database-creation privileges, and no RLS bypass. `db/runtime-access.sql` records its explicit role policies; create its LOGIN/password separately using privileged administration, never a committed password. `DATABASE_URL` and `SESSION_SECRET` remain server-only.

The service validates membership, admin permissions, trip state, dates, amounts and participants. Signed httpOnly cookies identify guest sessions; PINs are scrypt-hashed and separately AES-GCM sealed for owner recovery. Public member responses omit session keys, PIN material and limiter fields.

`Repo.withTrip` wraps each trip operation in a transaction. Postgres locks the trip row before reading/changing its aggregate; independent inserts compose and closing races are serialized. Expected row versions guard stale edits. Read snapshots acquire the same lock so expense rows and their participant links cannot come from different writes. PIN failures explicitly commit their limiter counters while returning an error. MemoryRepo serializes operations with rollback for local development/tests. Creation and demo cloning insert their aggregate atomically.

The six public tables have RLS enabled with no browser policies and browser-role privileges revoked. Only the trusted `tripsplit_app` connection receives the `server_runtime` policies. It can access app rows so the service can enforce guest membership and admin rules; it cannot bypass RLS or change the schema. Its password must never reach a browser.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:729643f5bbfcebaad6deead05af73939ba4191942636f56e5a3288dc15c3161e -->

Money is stored as integer minor units. Equal splits use a deterministic remainder order; weighted splits use BigInt and largest remainder, and exact amounts must reconcile. Automatic participation uses the join instant for timed expenses and inclusive calendar days for date-only expenses and departures. Explicit audiences preserve named participants, including fixed bookings; only admins may include someone outside their participation window.

<!-- /coderabbit-ai-generated:v1 -->

Settlement starts with a feasible plan, then performs bounded exhaustive search with pruning. Each zero-sum component is rebuilt into direct debtor-to-creditor payments. Exhausted search or more than 24 nonzero balances is labelled unproven. Tests compare counts against an independent subset-partition oracle. No LLM computes financial values.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:52c4de5e4d434a7c89ebb366aed799052f3c5fa6ad7dc3d65f87072712217102 -->

Guest identity, day-level departure dates, polling, one currency, recommended settlements and no offline writes are deliberate limits.

<!-- /coderabbit-ai-generated:v1 --> The fresh hosted Supabase project is provisioned in Mumbai, and Vercel functions are configured for `bom1`. `npm run verify:database` passed against the real pooled runtime login: demo persistence, simultaneous middle insertions, competing expense updates, independent expenses, closure enforcement and role restrictions. The production build also passed all 29 HTTP acceptance checks against that database. Public release results are recorded in the README.
