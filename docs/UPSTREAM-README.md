# TripSplit


## Video Demo
https://github.com/user-attachments/assets/bd9cf280-d47f-43e8-8449-56488601cee2



Multi-stop trip planner with late joiners, partial splits, live balances, and a settlement plan that
balances to the paisa. Built solo for GDG IIT Patna × Hack2Skill, 7–8 Dec 2026.

**Live:** https://tripsplit-h2s.vercel.app
**Repo:** https://github.com/BanothSidharth/tripsplit-h2s
**Spec checklist:** every line of the brief mapped to code and tests — [`docs/SPEC-CHECKLIST.md`](docs/SPEC-CHECKLIST.md)
**Demo trip:** open the site and press **Try the demo trip →** at the bottom of the *Start a trip* card —
it clones the problem statement's worked example into your own session so you can mutate it without
stepping on anyone else.

Light is the default; dark is one tap away and persists. The first paint is theme-correct either way —
no flash, because the theme is set by an inline script before the body renders.

---

## Extra features — all live on the deployed site

Every row below is something beyond the brief that works right now at
**https://tripsplit-h2s.vercel.app**. The third column is how to see it in under a minute.

| Feature | What it does | How to see it |
| --- | --- | --- |
| **Demo sandbox** | Clones the brief's Rajasthan trip, isolated per browser, so nobody steps on anyone | Home → **Try the demo trip** (bottom of *Start a trip*) |
| **Way out of the sandbox** | The demo is labelled and offers a one-tap exit | Demo trip → banner at the top → **Create a real trip** |
| **QR to join** | Scannable code drawn in the browser — the invite link never leaves the device | Trip header → **QR** beside the join code |
| **Join by PIN** | Same name + PIN re-attaches you instead of creating a duplicate "Aman" | Trip → join screen → name + PIN (demo PIN is **1234**) |
| **Switch seats / log out** | Takes another seat with their PIN, leaving yours intact | Trip header → people icon → *Switch user* / *Log out* |
| **Split by shares** | A third split mode: weights like 2 : 1 : 1, still adding to the paisa | **Add expense** → *Shares* → bump a weight |
| **Pay by UPI** | Opens any UPI app with payee + amount prefilled; payer-only, so it never nags | Settle → **Pay** on a transfer that is yours (demo UPI is `example@upi`) |
| **Trip activity** | Who joined, left, edited a stop, logged an expense, closed the trip | Trip header → clock icon |
| **Admin member controls** | Rename anyone, set their UPI ID, set a last day, or remove them | Balances → pencil / × on a member card |
| **Leavers paid out** | A member who left stays in the settlement as a creditor | Balances → set a **Last day** |
| **Admin inclusion override** | Add a late joiner to a bill from before they arrived, visibly marked | Expense → edit → include them |
| **Analytics** | Animated category donut, category bars, day-by-day bars | Settle → scroll |
| **CSV export** | Every expense and per-person share | Settle → **Export CSV** |
| **Trip settings** | Rename the trip or move its dates, with the same version guard | Settle → **Dates** |
| **Copy anything** | Join code, invite link, paste-ready settlement, UPI ID | The copy buttons on each |
| **Light / dark** | Light by default, persisted, no flash on first paint | Header → sun / moon |
| **Installable (PWA)** | Manifest, maskable icons, service worker; `/api` is never cached | Browser → *Install app* / *Add to Home Screen* |
| **Your trips** | Every trip this browser belongs to, newest first | Home, below the two cards |
| **Live updates** | 2.5s polling that pauses when the tab is hidden | Open the same trip in two windows |
| **Closed means closed** | A closed trip rejects writes server-side, not just in the UI | Settle → **Close the trip**, then try to add an expense |
| **Per-trip currency** | INR, USD, EUR, GBP, AED, SGD through `Intl` | Create a trip → currency |

### Notes on the interesting ones

- **The PIN is a seat, not an account.** 4 digits, scrypt-hashed with the trip id and name as salt, and
  a sealed AES-GCM copy so its owner can see it again in *Balances*. Five wrong attempts lock that name
  for five minutes, because 10,000 guesses is not a secret.
- **The QR is generated locally** with `qrcode` and rendered as inline SVG — no image service, so a guest
  never sends the trip URL to a third party to get a picture. The test suite rasterises it and decodes it
  back to the exact URL.
- **The UPI intent is percent-encoded by hand.** `URLSearchParams` writes a space as `+`, and several UPI
  apps reject the whole intent when they see one — that was a real "something went wrong" on a phone.
- **The service worker never caches `/api`.** The shell and fonts are cached for instant repeat opens;
  balances must always be live, so money is excluded by path.
- **A non-member holding the code sees names, never money.** Expenses, balances and UPI IDs are redacted
  until you actually join.

## What it does

| Spec section | How it shows up in the app |
| --- | --- |
| 4.1 Trip & group | Create a trip, share a 6-character link/code, one-name join (no signup), join and leave dates per member, admin + member roles |
| 4.2 Multi-stop route | Any number of stops, insert in the middle, reorder, delete, per-journey travel mode (car/bus/train/flight/bike/walk), arrival/departure, notes |
| 4.3 Expenses | Title, amount, category, date, one payer, equal or exact split, fixed costs entered up front, per-expense overrides |
| 4.4 Live balances | Paid vs consumed vs net per person, polled every 2.5s |
| 4.5 Settlement | Total, per-person spend, category chart, day-by-day chart, paid-vs-consumed table, minimised transfers |
| 4.6 Frontend | Mobile-first, design tokens, light + dark themes, skeleton/empty/error states, an animated donut, staggered motion, count-up totals, a thumb-reachable add button |
| 4.7 Deployment | Vercel + Supabase Postgres, `.env.example`, no keys in the repo |

| Landing | Route | Expenses |
| --- | --- | --- |
| ![Landing](docs/screenshots/landing.jpg) | ![Route](docs/screenshots/route.jpg) | ![Expenses](docs/screenshots/expenses.jpg) |

| Settlement | Settlement, dark | Balances, dark |
| --- | --- | --- |
| ![Settlement](docs/screenshots/settlement.jpg) | ![Settlement, dark](docs/screenshots/settlement-dark.jpg) | ![Balances, dark](docs/screenshots/balances-dark.jpg) |

Real screenshots from the deployed site at 390×844 — phone viewport, not full-page scrolls.

---

## The two decisions the whole app hangs on

### 1. Participation is computed from membership windows, never stored as a roster

Membership is an **interval with inclusive ends**:

```
member.joined_day <= expense.occurred_on
AND (member.left_day IS NULL OR expense.occurred_on <= member.left_day)
```

`expense_participants` stores only the exceptions — an explicit include or exclude — plus exact
amounts. Everything else is derived on read.

Why it matters:

- A Day-4 joiner is not charged for Day 2, because Day 2 is outside their interval.
- A person who leaves after Day 4 stops being charged on Day 5, including for expenses that were
  added *before* they left, because nothing was frozen at write time.
- The admin can still pull a late joiner into an earlier bill: that writes an explicit include, which
  wins over the window.
- A leaver who paid but stopped consuming ends up **net positive** and is paid out by the settlement.

`expense.audience` is either `auto` (windows + overrides) or `explicit` (exactly the listed people),
which is what partial splits use.

### 2. Money is integer paise and rounding is a fixed law

`₹100 / 3` becomes `3334 + 3333 + 3333`, never `33.33 × 3 = 99.99`. The remainder (`total % n`) goes
to the first `total % n` people in a deterministic order: join day, then name, then id. Exact splits
are rejected server-side unless the parts sum to the total.

The ledger asserts `Σ net === 0` after every recompute and throws if it ever fails — a broken balance
is a crashing bug, not a display bug.

### Settlement

Greedy min-cash-flow: repeatedly match the largest creditor with the largest debtor, tie-breaking on
member id so the plan is reproducible. For a connected group that is at most `n − 1` transfers, and
the UI prints the net sum so you can see it is zero.

### Concurrent edits

Every mutable row carries `version`. Mutations send the version they read; the update is
`... WHERE id = ? AND version = ?`. Zero rows affected means **409**, the client refetches, and the
toast says "Someone else changed this a moment ago." No lost updates, no silent overwrite.

---

## Design language

The app is meant to look like a travel journal that happens to do arithmetic, not a dashboard.

- **Type**: `Fraunces` (variable serif, 67 KB) for display and money, `Manrope` (variable, 24 KB)
  for the interface. Both self-hosted in `public/fonts`, preloaded, no Google Fonts request, no
  layout shift. Fraunces has no rupee glyph, so money stacks `Fraunces, Manrope` and lets the rupee
  sign fall through to the sans — digits stay serif, the symbol stays clean.
- **Icons**: one hand-drawn 24px stroke set (`app/components/icons.tsx`) — six travel modes, six
  expense categories, arrows, copy, check, sun/moon, download. No emoji anywhere in the interface.
- **Colour**: a sunset gradient (ember → rose → violet) on one axis and a mint gradient for money that
  is owed to you. Every surface is a paper warm off-white, or near-black with the same gradients
  pushed brighter.
- **Depth**: cards are gradient-bordered (padding-box / border-box trick), lit from the top with an
  inset highlight, and float on a long soft shadow. The Start / Join cards lift their contents on a
  `translateZ` plane and tilt with `perspective` + `rotateX/rotateY` from the pointer. On touch, the
  plane collapses so nothing fights the scroll.
- **Composition**: a desktop-only "how it works" panel balances the hero against the copy, and the
  Start / Join cards are equal height by grid stretch, so the two columns read as one object.
- **Scroll scene**: the landing page floats a 3D backdrop — a perspective grid that slides away, two
  parallax orbs and a wireframe ring that rotates with page progress. Transform-only, rAF-throttled,
  hidden under `prefers-reduced-motion`.
- **Texture**: an SVG turbulence grain multiplies over the whole page so the gradients never look
  like flat CSS, plus a slow aurora drifting behind everything.
- **Motion**: mask-revealed headline, staggered card entry, a sliding segmented tab pill, a rail that
  fills with trip progress, count-up totals, an animating donut, a press wash on every button, one
  confetti burst when the trip closes. All of it collapses under `prefers-reduced-motion`.

## Built for a phone first

The grading note says trip members will use phones, so the phone is the target:

- **No tap flash.** `-webkit-tap-highlight-color: transparent` everywhere, plus real `:active`
  feedback (scale + a radial press wash) so a tap still feels like a tap.
- **No 300ms zoom wait.** `touch-action: manipulation` on every control, so tapping twice quickly
  never zooms the page.
- **No accidental form zoom.** Every field is 16px on mobile, which is the threshold below which iOS
  zooms the whole viewport on focus.
- **44px targets.** Buttons, chips, tabs and mode pills are all at least 42–46px tall on a phone.
- **A stop row is a tap target, not a toolbar.** Tapping a stop opens its editor, and reordering lives
  inside that sheet — no up/down/edit buttons eating a third of the row on a 320px screen. Stop rows
  are 74px at 320px and 390px wide.
- **Sheets never overflow.** `min(100%, 640px)` wide, `min(90dvh, 90vh)` tall, `overflow-x: hidden`, and
  flex rows inside a sheet wrap their fields instead of pushing the modal wider than the phone.
- **Notched screens.** `viewport-fit=cover` and `env(safe-area-inset-*)` padding on the page, the
  sticky tabs, the sheet and the toast.
- **Sheets stay full width.** The bottom sheet is portalled to `<body>`, so an animated ancestor can
  never become its containing block and quietly shrink it to the page padding. For the same reason the
  stacking rule only lifts `main` / `.app` — never every body child, which would strip `position:
  fixed` from the portalled sheet, toast and confetti.
- **Native pickers follow the theme.** Date inputs use `color-scheme`, so the picker doesn't flash white
  in dark mode.
- Everything animates with transforms/opacity only and stops dead under `prefers-reduced-motion`.

## Stack

- **Next.js 15** (App Router) + TypeScript, no UI framework, ~1.9k lines of hand-written CSS tokens
  with a full light/dark theme pair (including `prefers-color-scheme` and a persisted toggle)
- **Supabase Postgres** used as *plain Postgres*. The browser never talks to the database: every query
  runs in a route handler with the service-role connection string, so there is no RLS policy to get
  wrong and no auth provider to configure.
- **Guest session**: signed, httpOnly cookie with a random key; the key maps to a `trip_members` row.
  That is what makes a cold evaluator able to test three identities in three incognito windows in
  under a minute.
- **Polling** every 2.5s (paused when the tab is hidden) instead of realtime subscriptions. The spec
  makes realtime a bonus and refresh the minimum; polling costs ~40 lines and behaves like realtime
  in a demo.
- **Deployed on Vercel.** Charts are CSS bars — no chart library, no bundle weight, no failure mode.

## Run it locally

```bash
npm install
npm run dev          # http://localhost:3000
```

With no `DATABASE_URL` the app uses an in-memory store, so the demo works with zero setup. Data is
lost on restart — that is the point.

```bash
npm test                        # 56 tests: rounding, nine edge cases, every numbered 4.x requirement,
                                #   plus PINs, weighted splits, UPI links and the security cases
npm run typecheck
npm run build
npm run verify:live http://localhost:3000   # 29 checks over HTTP, against a running server
```

`verify:live` is the one to run against the deployed URL before submitting: it creates a throwaway
trip and walks the brief over the same API an evaluator would touch — joins, route insertion, modes,
equal/exact splits, the late-joiner override, a 409 on a stale write, the closed-trip lock, and the
settlement invariants.

## Deploy it

1. Create a Supabase project, then copy the **transaction pooler** connection string
   (Project Settings → Database → Connection string → URI, port 6543).
2. Put it in `.env.local`, then apply the schema:
   ```bash
   cp .env.example .env.local   # fill DATABASE_URL and SESSION_SECRET
   npm run db:push              # or paste db/schema.sql into the Supabase SQL editor
   ```
3. Deploy to Vercel and set `DATABASE_URL`, `SESSION_SECRET`, `APP_TZ=Asia/Kolkata`.
   `DATABASE_SSL=true` unless you are on a local Postgres.

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | deployed | Supabase pooler URI. Missing in dev = in-memory store |
| `SESSION_SECRET` | deployed | HMAC key for the guest cookie. Rotating it logs everyone out |
| `APP_TZ` | no | Day boundary for joins/leaves; defaults to `Asia/Kolkata` |
| `DATABASE_SSL` | no | Set `false` only for a local Postgres without TLS |

## Data model

```
trips(id, code, name, origin, destination, start_day, end_day, currency, status,
      admin_member_id, is_demo, version)
trip_members(id, trip_id, name, anon_key, alt_keys[], joined_day, joined_at, left_day,
             role, upi_id, pin_hash, pin_sealed, failed_pins, locked_until, version)
stops(id, trip_id, name, position, mode_to_next, arrive_on, depart_on, note, version)
expenses(id, trip_id, title, category, total_paise, occurred_on, paid_by_member_id,
         split_mode, audience, is_fixed, note, version)
expense_participants(id, expense_id, member_id, paise, weight, role)  -- includes/excludes, exact amounts, share weights
activity(id, trip_id, member_id, actor_name, kind, summary, created_at)
```

Route segments are implicit: stop *i* carries `mode_to_next`, so inserting Ajmer between Jaipur and
Pushkar renumbers positions and leaves Delhi→Jaipur's train untouched.

## The nine edge cases

`tests/ledger.test.ts`, `tests/service.test.ts` and `tests/acceptance.test.ts` cover the Section 5
table directly, plus one test per numbered 4.x requirement (56 tests total):

1. Mid-trip join — Neha is not charged for the hotel or the Day 2 dinner
2. Early leave — a leaver is not charged after their last day, and becomes a creditor
3. Partial split — only the listed people are affected
4. Self-pay — your own share is never owed back to you
5. Uneven amounts — totals always match, remainder is deterministic
6. Circular debts — collapse to at most n−1 transfers
7. Concurrent edit — stale version gets a 409, first write survives
8. Stop inserted mid-route — order updates, neighbours untouched
9. Travel mode changed — persists, and moves no money

## Checkpoints and branches

- `check01` — annotated tag on the last verified pre-redesign commit (mobile hardening, dark theme,
  35 tests, 23 live checks green). Roll back any time with `git checkout check01`.
- `ui-v2` — the branch this redesign lives on, checked out in a separate worktree at
  `.agents/worktrees/ui-v2` so `check01` was never disturbed.

To fold the redesign into your main checkout:

```bash
git checkout main
git merge ui-v2          # or: git checkout ui-v2
```

To throw the redesign away and be exactly where you were:

```bash
git checkout main        # main is still at check01's commit
```

## Known limits

- Realtime is polling, not websockets. Fine for a demo, not for 50 concurrent editors.
- Stops are reordered with up/down buttons rather than drag and drop.
- One base currency per trip (chosen at creation); displayed values follow it, but there is no FX
  conversion between currencies.
- The demo clone always names the admin Aman; rename in the People tab.
