# RoadTrip — Collaborative Road-Trip Navigation

A two-app system that lets the **driver** run turn-by-turn navigation on their
car's screen while **passengers** suggest stops from their own phones, without
ever needing to unplug the driver's device from the car.

- **host-mobile** — the driver's app (React Native / Expo).
- **passenger-web** — the co-pilot app (React + Vite, on Vercel).
- **Supabase** — the shared realtime brain.

---

## The problem this solves

When a phone is plugged into a car's screen for Google Maps navigation, it's
awkward for anyone else to interact with it — you can't hand it around to add a
gas stop, a food stop, or a restroom break without breaking the connection or
the driver's focus.

RoadTrip splits the job:

- The driver **hosts** a trip and keeps the phone locked into car navigation.
- Passengers **join** via a lightweight web page (no install), suggest stops,
  and see them approved or rejected in real time.
- The driver retains **veto power** — every suggestion is pending until they
  approve it.

---

## How it works (user journey)

1. **Driver** opens host-mobile → types a destination → taps **Start New Trip**.
   A new `sessions` row is created in Supabase with a random 6-digit PIN. The
   dashboard displays the PIN, a QR code, and a **Share Link** button.
2. **Passenger** scans the QR (or opens the shared link). The URL carries the
   PIN as `?room=<PIN>`. passenger-web reads that PIN, joins the session, and
   shows the trip destination.
3. **Passenger** searches Google Places for a stop, picks one, and the exact
   `place_name` + `latitude` + `longitude` are inserted into `waypoints` with
   `status='pending'`. An optimistic **Pending** card appears immediately.
4. **Driver's dashboard** receives the new row over a Supabase Realtime channel
   and shows an **Approve / Reject** card.
5. **Driver approves** → the row's `status` flips to `approved`, the passenger's
   card flips **Pending → Approved** live, *and* host-mobile hands off to the
   native Google Maps app with a full route that goes **through every approved
   stop, in the order they were approved**, on the way to the destination.
6. **Driver rejects** → passenger's card flips to **Rejected**. No routing
   change.

The driver never builds a route themselves — RoadTrip owns the *coordination*,
Google Maps owns the *navigation*.

---

## Architecture

```
┌────────────────────┐        ┌───────────────────────┐
│  host-mobile       │        │  passenger-web        │
│  (Expo SDK 56)     │        │  (React 19 + Vite,    │
│                    │        │   deployed on Vercel) │
└─────────┬──────────┘        └──────────┬────────────┘
          │                              │
          │   INSERT/UPDATE waypoints    │  INSERT waypoints
          │   INSERT sessions            │  (place_name + lat/lng)
          │                              │
          │      ┌───────────────────────▼─────┐
          └──────►         Supabase            │
                 │  Postgres + Realtime WS     │
                 │  Tables: sessions, waypoints│
                 │  (stops = legacy, unused)   │
                 └───────────────┬─────────────┘
                                 │
                 Realtime channel: waypoints:<sessionId>
                                 │
      ┌──────────────────────────┼──────────────────────────┐
      │  Both apps subscribe. INSERT → passenger's card     │
      │  shows on host dashboard. UPDATE(status) → status   │
      │  badge on passenger flips. DELETE → row disappears  │
      │  on both.                                           │
      └─────────────────────────────────────────────────────┘

              After Approve, host-mobile calls
              openMapsNavigation(destination, approvedWaypoints)
                                 │
                                 ▼
              Deep link → Google Maps app
              (via https://www.google.com/maps/dir/?api=1&
                    destination=…&waypoints=lat,lng|lat,lng)
```

**Why two frontends, not one?** The driver's app needs native map rendering
(`react-native-maps`), native deep-link handoff to Google Maps, and a QR
generator — reasons to be a native app. The passenger's app needs to run on
any phone with **zero install** from a scanned QR — reasons to be a web page.

**Why not build our own turn-by-turn?** Turn-by-turn nav is a solved,
battery-intensive, regulatory-sensitive problem. RoadTrip's value is the
*collaboration layer*; Google Maps owns the actual driving.

---

## Tech stack

### host-mobile (`host-mobile/`)

- **Expo SDK 56**, React Native 0.85, React 19
- **`expo-router`** for file-based routing (`src/app/*.tsx`)
- **`react-native-maps`** for the map view
- **`react-native-qrcode-svg`** for the invite QR
- **`expo-linking`** + `Linking.openURL` for the Google Maps handoff
- **`@supabase/supabase-js`** for DB + Realtime

> **Note:** `host-mobile/AGENTS.md` requires that any code touching Expo APIs
> is checked against the SDK 56 versioned docs
> (`https://docs.expo.dev/versions/v56.0.0/`). Don't rely on training-cutoff
> knowledge for Expo — the API surface has shifted.

### passenger-web (`passenger-web/`)

- **React 19 + Vite** (`vite build` → `dist/`)
- **Tailwind CSS** via CDN in `index.html` (no local Tailwind build step)
- **`@react-google-maps/api`** — `<GoogleMap>`, `<DirectionsRenderer>`,
  `<Autocomplete>` (Places)
- **`@supabase/supabase-js`** for DB + Realtime
- **Deployed on Vercel** (auto-deploys from the `new-feature-update` branch —
  or whichever branch is wired in the Vercel project)

### Supabase

- Postgres, with Realtime WebSockets enabled on `waypoints`.
- Auth: **anon key only** — no user login flow. The 6-digit PIN is the shared
  secret that scopes a session.

---

## Database schema (source of truth)

```
sessions
  id          uuid  PK
  pin         varchar  NOT NULL   -- 6-digit code the passenger enters
  destination text     NOT NULL
  created_at  timestamptz NOT NULL

waypoints                             -- the canonical suggestions table
  id           uuid  PK
  session_id   uuid  NOT NULL  → sessions.id
  place_name   text  NOT NULL
  suggested_by text  NOT NULL          -- defaults to "Passenger" if no ?name
  latitude     numeric NOT NULL
  longitude    numeric NOT NULL
  status       text  NOT NULL          -- 'pending' | 'approved' | 'rejected'
  created_at   timestamptz NOT NULL

stops                                 -- LEGACY, do not use
  -- older table from an earlier iteration. Has no coordinates and
  -- description NOT NULL. Kept for now to avoid breaking older data;
  -- new code writes to waypoints.
```

**RLS reminder:** the `anon` role must have `select`/`insert`/`update` policies
on both `sessions` and `waypoints`, otherwise passenger reads return 0 rows and
show "No trip found." For MVP the policies are permissive (`using (true)`); a
production hardening step is to scope them by `session_id`.

---

## How the two apps connect

### 1. PIN handoff (host → passenger)

- On trip start, host-mobile generates a 6-digit PIN and stores it on the
  `sessions` row.
- host-mobile's dashboard renders a QR code encoding
  `${EXPO_PUBLIC_PASSENGER_WEB_URL}/?room=<PIN>`.
- passenger-web (`App.jsx`) reads `?room=` from `window.location.search` and
  looks up the session by PIN.

### 2. Realtime sync (both directions)

Both apps subscribe to `supabase.channel('waypoints:<sessionId>')` filtered by
`session_id`. Any INSERT/UPDATE/DELETE on that row set fires on every connected
client, so:

- Passenger inserts → driver sees the pending card instantly.
- Driver updates `status` → all passengers' badges flip instantly.

### 3. Navigation handoff (host → Google Maps)

`host-mobile/src/lib/openMapsNavigation.ts` builds a Google Maps directions URL
with the approved stops as intermediate waypoints:

```
https://www.google.com/maps/dir/?api=1
    &destination=<final>
    &waypoints=<lat1,lng1>|<lat2,lng2>|…
    &travelmode=driving
```

It tries `comgooglemaps://` (iOS) and the universal `https` URL in a try/catch
loop rather than `Linking.canOpenURL`, because on iOS `canOpenURL` rejects for
any scheme not declared in `LSApplicationQueriesSchemes`.

---

## What's been built (status)

**MVP handshake — done:**
- Host session creation + PIN + QR + Share Link.
- Passenger join by `?room=<PIN>`.
- Passenger Google Places search (real coordinates, not free-text).
- Driver dashboard receiving suggestions live.
- Approve / Reject flipping row status.

**Feature 1 — driver approve → routed navigation — done:**
- Approving a stop opens Google Maps with the full route:
  current location → each approved stop (in approval order) → destination.
- Rejects don't affect the route.

**Feature 2 — passenger live status — done:**
- Every suggestion the passenger makes shows as an optimistic **Pending** card.
- Realtime UPDATE flips it to **Approved** (emerald) or **Rejected** (red).
- List is per-session and survives page reload.

**Cleanup done alongside:**
- Consolidated on `waypoints` (killed the stale `stops` writes from the
  passenger app).
- Made the React `App.jsx` the actual deployed passenger app; deleted the
  vanilla-JS `index.html` app and 5 orphaned React components.
- Fixed the double-slash bug in the QR invite URL.
- Fixed the env-key mismatch (`VITE_GOOGLE_MAPS_API_KEY` vs
  `VITE_GOOGLE_PLACES_API_KEY` — code now accepts either).

---

## Design language

- **Passenger web:** mint / teal **glassmorphism** — light gradient background,
  translucent white cards with heavy `backdrop-blur`, amber focus glow. Chunky
  oversized buttons and inputs so the UI stays usable on a bumpy road. Status
  badges are pill-shaped, uppercase, with a subtle animated pulse on Pending.
- **Host mobile:** dark, high-contrast — near-black `#121212` background,
  neon-green `#00E676` PIN glow, oversized Approve (green) / Reject (red)
  buttons so the driver can hit them without looking closely.

Both apps target thumb-friendly touch targets and readable-at-arm's-length
type sizes.

---

## Roadmap

- **Content expansion.** Shared Spotify queue; shared trip notes (hotel codes,
  reservation confirmations).
- **Resilience.** Offline queue + retry for cellular dead zones. Optimistic UI
  is already in place; a durable outbox is the next step.
- **Cost control.** The `@react-google-maps/api` `<Autocomplete>` widget is
  simple but not the cheapest billing path — moving to session-tokened
  `AutocompleteService` would materially cut Places API cost at scale.
- **RLS hardening.** Scope `waypoints` policies by `session_id`; currently
  permissive for MVP simplicity.
- **UI polish.** Route preview on the passenger map; better handling of >9
  waypoints (Google Maps caps intermediate stops).

---

## Repo layout

```
road-trip-navigator/
├── host-mobile/               # Expo SDK 56 driver app
│   ├── AGENTS.md              # ← "read Expo 56 versioned docs before coding"
│   ├── src/app/               # expo-router screens
│   │   ├── index.tsx          # Welcome / create session
│   │   ├── dashboard.tsx      # PIN + QR + suggestions + Approve/Reject
│   │   ├── map.tsx            # (legacy) map view of approved stops
│   │   └── suggest.tsx        # (legacy) driver's own text suggestion
│   ├── src/lib/
│   │   ├── supabase.ts
│   │   └── openMapsNavigation.ts   # ← Feature 1 lives here
│   └── src/types/database.ts
│
├── passenger-web/             # React + Vite passenger app (Vercel)
│   ├── index.html             # Vite entry — loads /src/main.jsx
│   ├── src/App.jsx            # ← entire passenger UI + Feature 2
│   ├── src/supabaseClient.js
│   └── vite.config.js
│
└── README.md                  # (this file)
```

---

## Local dev

### Prereqs

- Node 18+, npm.
- Expo Go on your phone (or a dev client build for `react-native-maps`).
- A Supabase project with `sessions` and `waypoints` tables (see schema above)
  and the anon-key RLS policies described.

> Use the **same** Supabase project for both apps, otherwise the passenger
> looks for a PIN in a different DB than the host created it in.

### Run it

```bash
# Terminal 1 — passenger
cd passenger-web
npm install
npm run dev
# open the printed URL with ?room=<a-real-PIN-from-the-host>

# Terminal 2 — host
cd host-mobile
npm install
npx expo start
# press "a" or "i" to open in a simulator, or scan the QR in Expo Go
```

### Deploy passenger-web

Push to the branch Vercel is watching. Set the three `VITE_*` env vars in the
Vercel project settings for **Production, Preview, and Development**, then
redeploy — Vite bakes env vars at build time, so a change without a rebuild
does nothing.

---

## Known caveats / gotchas

- **Two nested git repos.** The outer `Project RoadTrip/` folder is also a
  git repo pointing at a **non-existent** GitHub remote. The real repo is
  `road-trip-navigator/` → `road-trip-app.git`. Always run git commands
  inside `road-trip-navigator/`.
- **Legacy screens still reference `stops`.** `host-mobile/src/app/suggest.tsx`
  and `host-mobile/src/app/map.tsx` predate the consolidation on `waypoints`
  and are not part of either shipped feature. Treat them as dead until
  actively repointed.
- **QR URL must be a stable domain.** Vercel branch-preview URLs
  (`…-git-<hash>-…vercel.app`) change on every branch. Set
  `EXPO_PUBLIC_PASSENGER_WEB_URL` to the stable production domain, not a
  preview URL.
- **Google Maps waypoint cap.** The universal Maps URL supports ~9
  intermediate waypoints. Beyond that, extra stops silently drop off the route.
- **Anon key is public by design.** RLS protects the data, not the key.
  The Google Maps key, however, is *not* self-protecting — restrict it by
  HTTP referrer (Places / Maps JS) or bundle ID (host-mobile) in Google Cloud
  Console.

---

## For AI agents reading this

If you're being asked to add features or fix bugs here, the mental model is:

1. **The canonical suggestions table is `waypoints`.** Do not write to `stops`.
2. **Cross-client state travels via Supabase Realtime**, not polling or
   `fetch`. Subscribe to `waypoints:<sessionId>` and rely on `postgres_changes`.
3. **The two apps have separate build systems** — Vite (passenger) and Expo
   (host). Don't share JSX between them; the imports and JSX runtimes differ.
4. **Expo APIs shift between SDKs.** Before writing anything against
   `expo-linking`, `expo-router`, `react-native-maps`, etc., read the versioned
   docs at `https://docs.expo.dev/versions/v56.0.0/` (as instructed by
   `host-mobile/AGENTS.md`).
5. **The driver never types anything, mid-drive.** Any driver-facing UI must
   assume glance-only interaction — huge tap targets, high contrast, minimal
   text.
