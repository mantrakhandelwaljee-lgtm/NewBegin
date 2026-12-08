# Architecture

Next.js App Router serves the React interface and API routes. The server uses `postgres` with prepared statements disabled for the Supabase transaction pooler. `DATABASE_URL` and `SESSION_SECRET` remain server-only.

The service validates membership, admin permissions, trip state, dates, amounts and participants. Signed httpOnly cookies identify guest sessions; PINs are scrypt-hashed and separately AES-GCM sealed for owner recovery. Public member responses omit session keys, PIN material and limiter fields.

`Repo.withTrip` wraps each trip operation in a transaction. Postgres locks the trip row before reading/changing its aggregate; independent inserts compose and closing races are serialized. Expected row versions guard stale edits. Read snapshots acquire the same lock so expense rows and their participant links cannot come from different writes. PIN failures explicitly commit their limiter counters while returning an error. MemoryRepo serializes operations with rollback for local development/tests. Creation and demo cloning insert their aggregate atomically.

The six public tables have RLS enabled with no browser policies and browser-role privileges revoked. Requests go through server authorization. The privileged SQL connection can bypass RLS and must never be exposed to the browser.

Money is integer minor units (two decimal places for all six supported currencies). Equal splits distribute remainders deterministically by join day, name and ID. Weighted splits use BigInt multiplication and largest remainder. Exact shares must reconcile. Auto audiences follow inclusive join/last-day windows; explicit audiences preserve named inclusion, including fixed bookings. Only admins can include people outside their windows.

Settlement starts with a feasible plan, then performs bounded exhaustive search with pruning. Each zero-sum component is rebuilt into direct debtor-to-creditor payments. Exhausted search or more than 24 nonzero balances is labelled unproven. Tests compare counts against an independent subset-partition oracle. No LLM computes financial values.

Guest identity, calendar-day membership, polling, one currency, recommended rather than recorded settlements, and the lack of offline writes are deliberate limits. New hosted database creation and deployment remain external setup steps. PGlite schema tests do not prove hosted postgres.js transaction behavior; verify against the deployed database before release.
