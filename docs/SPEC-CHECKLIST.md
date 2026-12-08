# Spec checklist

Requirements mapping for this adaptation. The public deployment at https://tripsplit-ochre.vercel.app passed 33/33 HTTP checks, alongside hosted PostgreSQL integration checks. Upstream authorship and deployment claims do not apply to this version.

Legend: `test:` a unit/service test, `live:` an HTTP check in `npm run verify:live`.

## 4.1 Trip and group management

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| 1 | Create a trip with name, origin, destination, dates, base currency | `lib/service.ts` `createTrip`, `app/Landing.tsx` | `test: 4.1.1`, `live: 4.1.1` |
| 2 | Invite via shareable link **or** join code | `/t/[code]` link, header invite/code/QR, landing join form | `live: home`, manual |
| 3 | Join an ongoing trip any time, join date/time recorded | `joinTrip` sets `joinedDay` + `joinedAt` | `test: 4.1.2/4.1.3`, `live: 4.1.3` |
| 4 | Mark someone left/inactive from a point, not charged after | `leftDay` interval, `patchMember` | `test: 4.1.4`, `live: 4.1.4` |
| 5 | Admin and Member roles, admin manages members and settings | role checks in service, `TripSettings` sheet | `test: 4.1.5`, `live: 4.1.5` |
| 6 | Everyone sees the same data (refresh minimum, realtime bonus) | 2.5s polling of `/api/trips/[code]` | `test: 4.1.6`, manual two tabs |

## 4.2 Route planning

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| 1 | Origin, destination, any number of intermediate stops | `stops` table + `RouteTab` | `test: 4.2.1`, `live: 4.2.1` |
| 2 | Add / remove / edit / reorder, including inserting mid-route | `addStop` with `afterStopId`, `reorderStops`, tap-to-edit sheet | `test: 4.2.2`, `live: 4.2.2` |
| 3 | Six travel modes, different mode per leg | `MODES` in `lib/types.ts` | `test: 4.2.3`, `live: 4.2.3` |
| 4 | Arrival/departure date-time, duration of stay, notes | stop fields; duration derived and shown | `test: 4.2.4` |
| 5 | Route shared by the group, changes visible to all | same snapshot endpoint | `test: 4.2.5`, `live: 4.2.5` |

## 4.3 Expense tracking

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| 1 | Title, amount, category, date, one payer, list of people | `expenses` + `expense_participants` | `test: 4.3.1`, `live: 4.3.1` |
| 2 | Equal split and exact amounts per person | `splitEqual`, exact-sum validation; **plus weighted shares** as an extra | `test: 4.3.2`, `test: splitShares`, `live: 4.3.2` |
| 3 | Late joiners not charged earlier; admin may include them; same for leavers | membership windows + explicit include override | `test: 4.3.3`, `live: 4.3.3a/4.3.3b` |
| 4 | Fixed costs up front with the people who must pay | `isFixed` + `audience: explicit` | `test: 4.3.4` |
| 5 | Rounding so splits always add to the total | integer paise + largest remainder | `test: rounding`, `test: 4.3.5`, `live: 4.3.5` |

## 4.4 Live balances

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| — | Running net balance at any point | `buildLedger`, `Balances` tab | `test: 4.4`, `live: 4.4` |

## 4.5 End-of-trip analysis and settlement

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| 1 | Total cost and per-person spend | settlement hero + `ledger.people` | `test: 4.5.1-4.5.5` |
| 2 | Category-wise breakdown with charts | animated donut + legend | `test` totals, `live: 4.5.2` |
| 3 | Day-wise spending trend | day bars | `test` totals, `live: 4.5.3` |
| 4 | Who paid how much vs what they consumed | paid/consumed rows with share bars | `live: 4.5.4` |
| 5 | Settlement plan with minimised transfers | bounded exact search with an explicitly unproven fallback; **UPI handoff** per transfer | `test: 6. circular debts`, `test: upi links`, `live: 4.5.5` |

## 4.6 Frontend and experience

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| 1 | Modern, clean UI with a consistent design system | `app/globals.css` tokens, Fraunces + Manrope | current local screenshots and browser checks |
| 2 | Fully responsive, mobile first | breakpoints 320→1280, 44px targets, 16px fields | `overflow 0` checked at 320/390/1280px |
| 3 | Loading, empty and error states | skeletons, `Empty`, toasts, inline errors | manual |
| 4 | Quick expense entry, easy route editing | FAB + sheet, tap-a-stop to edit | manual |

## 4.7 Deployment

| # | Requirement | Where | Proof |
| --- | --- | --- | --- |
| 1 | Live on a public URL with GitHub linked | https://tripsplit-ochre.vercel.app · GitHub linked in the app and Vercel | 33/33 HTTP checks passed on production |

## 5 Edge cases

| Scenario | Handling | Proof |
| --- | --- | --- |
| Person joins mid-trip | not charged before their join day | `test: 1. mid-trip join` |
| Person leaves early | not charged after their last day, stays a creditor | `test: 2. early leave` |
| Split among only some people | explicit audience | `test: 3. partial split` |
| Same person pays and is in the split | their own share never owed back | `test: 4. self-pay` |
| Amounts that don't divide evenly | remainder to the first, deterministic | `test: 5. uneven amounts` |
| Circular debts | collapse to ≤ n−1 transfers | `test: 6. circular debts` |
| Two people edit at once | required HTTP versions → 400 if missing; stale edits/deletes → 409 + refetch | `test: concurrent edits`, `live: 5.7` |
| New stop between two existing stops | position renumber in one write | `test: insert a stop in the middle` |
| Travel mode changed | persisted, money untouched | `test: travel mode` |

## 7 Technical guidelines

| Requirement | Where |
| --- | --- |
| Stack of choice | Next.js 15 + TypeScript + Postgres |
| Database for persistence | Supabase Postgres, `db/schema.sql` |
| LLM/maps optional | No LLM; optional free map, with provider errors isolated from the core |
| No keys committed | `.env.example` only, `.env*` git-ignored |
| Money logic deterministic, not LLM | `lib/ledger.ts`, pure functions |
| Handle API limits gracefully | no external API in the money path |

## 8 Deliverables

| Deliverable | Status |
| --- | --- |
| Deployed URL | https://tripsplit-ochre.vercel.app |
| GitHub repo with source + README | https://github.com/mantrakhandelwaljee-lgtm/TripSplit |
| README covers overview, features, stack, setup, env, late-joiner + settlement logic, extras | done |
| `.env.example` | done |
| Narrated demo video | [1:54 product walkthrough](demo/README.md), English voiceover + captions |

## 10 Rules and provenance

This adaptation uses a substantial third-party codebase. It is **not** represented as new solo work written entirely during an event window. No license file was supplied upstream; author permission and competition reuse eligibility must be resolved before submission. See `THIRD_PARTY.md`.

## Improvements verified locally

- Search by title/payer/participant and category, with a filtered subtotal.
- Weighted split form and real database constraint fixed; BigInt largest-remainder math.
- Session and linked-device credentials redacted from member JSON.
- Failed user switches keep the original seat; renames preserve PIN recovery.
- Closed trips protect membership changes; implicit historical consumers cannot be deleted.
- Only admins may override participation, across equal/exact/weighted splits.
- Fixed bookings keep an explicit named audience.
- Transactional operations, simultaneous insertion tests, stale reorder versions and rollback on a missing anchor.
- Independent minimum-transfer oracle over 200 deterministic groups.
- PostgreSQL schema and Data API denial tested using PGlite; current screenshot checks at 320/390/1280px.
- CSV formula neutralization, valid stay times, and frozen currency after expenses exist.

## Release verification and remaining manual checks

- Fresh Supabase provisioning, runtime role grants and hosted postgres.js concurrency/persistence checks: complete.
- Public Vercel deployment and 33/33 `verify:live` checks against that URL: complete.
- Real-phone UPI handoff remains manual; a narrated demo with transcript and captions is included.
- Realtime remains polling; reordering uses buttons; FX and recorded payment confirmation are not implemented.

## Additional audit and map coverage

- Destination saves preserve exactly one mode per adjacent pair. Route operations synchronize endpoint metadata atomically.
- A last-day change cannot leave an automatic expense without consumers.
- Zero-spend calendar days are included, with bounded pagination for long trips and prepaid dates outside the planned window.
- Zero-expense trips retain individual balance rows. Sheets trap/restore focus; tabs support Arrow/Home/End keys; network errors can be retried.
- Free city map with ordered flags, finish flag, repeated visits, car/walking paths and mode-aware navigation links. Missing locations never create a shortcut over the saved order.
- See [live audit](LIVE-AUDIT.md) for reviewed branch changes, provider limits and browser evidence.

- Optional expense instants enforce same-day join-time eligibility; old/date-only bills retain inclusive day behavior. The nullable column was migrated on Supabase before release.

- Request security: same-origin mutation guards, JSON-only bodies, server-side logout revocation and verified database TLS; covered by `tests/request-security.test.ts` and HTTP/hosted integration checks.
