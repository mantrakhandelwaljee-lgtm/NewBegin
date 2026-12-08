<!-- coderabbit-ai-generated:v1 -->

# Evaluation walkthrough

## Try the sample

1. Open the deployed site and choose **Try the demo trip**. Each click creates an independent copy.
2. In Route, inspect Delhi → Jaipur → Ajmer → Pushkar → Udaipur and the modes between stops. Add or move a stop to see the shared route update.
3. In Expenses, inspect the ₹9,000 hotel, ₹2,400 dinner and ₹1,200 scooter rental. Neha joins on Day 4 and is excluded from the earlier bills.
4. In Settle, check the ₹12,600 total, category and day charts, and paid versus consumed. The demo recommends Karan → Aman ₹2,900, Riya → Aman ₹1,700 and Neha → Aman ₹300. Close the trip to lock edits.
5. To test collaboration, join the copied trip from another browser using its invite link and a new name and PIN. Edit a route or expense and observe the other browser refresh.

## Participation and concurrency

For an expense with an exact time, automatic participation begins at the member's recorded join instant. The creator participates from the trip start. Explicit earlier inclusion requires an admin. New expenses on the current trip day start with the current device time, which can be changed or cleared. Expense instants are interpreted in the device timezone; their calendar date must agree with the configured trip timezone (`APP_TZ`). Date-only expenses, including existing records, use inclusive join and last days. A last day currently has day-level precision.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:46f907d1e8e349bfcf0c9de87c5075fe09853869a9f1a773a4990b3256679847 -->

HTTP edits and deletes must include the version last read for the relevant trip, member, stop or expense; route reorders require each stop version. A stale version returns 409, while a missing or invalid version returns 400. Clients must send a JSON body containing the version for DELETE requests. Snapshots refresh by polling.

<!-- /coderabbit-ai-generated:v1 -->

## Verification

- `npm run check` runs the unit/service tests, TypeScript and production build.
- `npm run verify:live -- http://localhost:3000` creates a throwaway trip and exercises HTTP scenarios. Use a disposable local server.
- Start `npm run dev` in another terminal, install Chrome, and run `CHROME_PATH=/path/to/chrome npm run verify:browser` for the two-user browser scenarios. This creates an isolated demo trip in the target server's database.
- `npm run verify:database` exercises a configured PostgreSQL database and creates test data; run it only against a database intended for testing.

Before deploying this version, apply `db/schema.sql` with `npm run db:push` using the database-owner connection. The migration adds a nullable `expenses.occurred_at` column and preserves old rows. Deploy the application only after the migration succeeds, then verify the deployed version and persistence. The public URL and historical verification in the README do not prove that this branch has been deployed.

The repository is an adaptation of another project. See [source attribution](../THIRD_PARTY.md); obtain the organizers' decision on reuse and event-window eligibility before submission.
