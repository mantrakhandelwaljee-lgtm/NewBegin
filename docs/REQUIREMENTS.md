# TripSplit requirement and acceptance matrix

| Brief | Implementation | Acceptance evidence |
|---|---|---|
| 4.1 Trip name, origin/destination, dates, currency | Create form; versioned trip aggregate | Web creation + domain validation |
| Share link / join code | QR, share/copy, six-digit code | Two browser identities joined same trip |
| Join anytime, record time | Auth identity, membership timestamp | `late joiner` tests; new browser historical share zero |
| Leave/inactive from a point | Admin participation editor | `early departure` tests, exclusive boundary |
| Admin / member roles | Backend actor checks + RLS | Authorization and direct-write-denial tests |
| Shared persistent trip data | Postgres, realtime/refetch/poll | PostgreSQL integration + independent browser identities |
| 4.2 Multiple stops, arbitrary middle insert, CRUD/reorder | Explicit stable stop IDs and route revision | Route tests + browser middle insertion |
| Six modes, one per journey | Leg records validated against adjacent IDs | All-six-modes and mode-persistence tests |
| Arrival/departure/stay/notes | Route editor + duration display | Validation + browser controls |
| Shared route | Transactional save, RLS subscriptions | Concurrent reorder conflicts; other client refresh |
| 4.3 Expense fields and categories | Expense entry/edit/detail | Domain validation + browser save |
| Equal/exact splits | Integer allocation engine | Mismatch, duplicates, negative-share and rounding tests |
| Participation defaults/admin override | Saved shares and explicit reason | Join/leave/boundary/override tests |
| Upfront fixed costs | Fixed/prepaid flag + saved selected participants | Demo hotel and fixed-cost preservation test |
| Exact rounding | Quotient/remainder by stable ID | 100.00/3 and 0.01/3 fixtures |
| 4.4 Live net balances | `paid - consumed` from saved ledger | Conservation + browser totals |
| 4.5 Closure and full analysis | Frozen ledger, category/day charts, paid/consumed | Demo reconciliation + closure-race tests |
| Settlement / debt simplification | Deterministic exact search for normal groups | Independent minimum oracle over 200 generated cases |
| 4.6 Polished responsive experience | Original mint/teal world; mobile navigation; dialogs | Desktop/mobile browser review; keyboard/native controls |
| Loading/empty/error states | Save spinners, empty lists, errors/retry, sync status | Browser baseline and setup failure paths |
| No required external Maps/LLM API | Manual itinerary and deterministic finance | All core browser QA conducted without Maps key |
| 4.7 Public website + code | Root Vercel config, environment examples, clean repo | Requires fresh cloud provisioning and final live smoke test |

## Nine hidden-test scenarios

1. Late join: new membership is timestamped; older shares remain frozen. Backdated default selection excludes late joiners.
2. Early exit: `expenseTime >= leftAt` excludes the member; explicit admin override is possible with a reason.
3. Partial participation: only selected shares affect consumption; other members remain unchanged.
4. Payer in split: their own consumption offsets their payment; no self-transfer.
5. Uneven amounts: integer remainders are allocated deterministically and always reconcile.
6. Circular debts: netting cancels cycles; all-zero balances produce no payments.
7. Simultaneous editing: independent inserts are retried; stale edits conflict, preserving the user's draft. Close/write races serialize.
8. Middle stop: ordered IDs and adjacent legs update atomically; unrelated leg modes survive.
9. Mode change: persisted and displayed on every client's next sync/refresh.

## Remaining deployment/device gates

- Fresh Supabase project provisioned; anonymous auth enabled; migration and Edge Function deployed.
- Cloud RLS and provider realtime smoke-tested with two actual identities.
- Vercel production URL configured and publicly accessible.
- Expo build opened on a physical device; GPS permission, origin picking, QR and native Maps links checked.
- Optional Maps key tested for allowed origins and intentional API-failure fallback when supplied.

Passing local tests does not by itself claim these external gates have passed.
