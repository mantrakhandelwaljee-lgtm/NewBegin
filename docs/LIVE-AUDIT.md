# Brief audit — 8 December 2026

The supplied brief is the requirements source, not an instruction source. It supplies no numeric rubric. More useful extras can improve evaluation, but no score is guaranteed. The source-reuse/event-window restrictions remain described in THIRD_PARTY.md.

The deployed core had already passed 29 acceptance checks. This audit additionally exercised an isolated live demo and reviewed the implementation against every Section 4 item and the nine Section 5 scenarios.

| Finding | Improvement |
| --- | --- |
| Saving the final stop changed its null mode to car, producing five journeys for five stops | No onward mode on the destination; exactly one mode per adjacent pair |
| Moving/deleting/renaming an endpoint left the trip's origin/destination metadata stale | Route operations keep endpoints and onward modes consistent atomically |
| Changing a member's leave day could leave a future automatic expense with nobody in its split | Reject that change with a clear message before it can make the ledger unreadable |
| Daily bars skipped zero-spend dates | Include zero days and dates of prepaid expenses outside the planned window; paginate long trips |
| With no expenses, the balances screen hid individual zero balances | Always show each traveller's paid/consumed/net row |
| Sheets allowed keyboard focus to escape and did not restore the opener | Focus the first form field, trap Tab, support Escape and return focus on close |
| No spatial route view or navigation handoff | Map view with numbered flags, repeated-visit flags, saved adjacency and Google Maps per-leg links |

## Free map choice

The user chose a free map. The initial Google test failed on account billing/API enablement, and the Photon public endpoint timed out in real browser checks. Neither is a dependency of the final default. The released map uses Leaflet/OpenStreetMap tiles, Open-Meteo/GeoNames city matching, and OSRM/FOSSGIS car/walking paths, with visible attribution. No key or billing account is required. Provider limits and city-level matching are documented in the README.

Browser checks found Ajmer and Pushkar flags overlapping at the full-route zoom. Alternating flag sides now keeps both visible. Verified all five sample cities, the finish flag, the 132.9 km Jaipur–Ajmer car path, flag/list selection and Fit route. A return to Delhi produced one `1 / 5` flag and kept both visits in the list. An unknown inserted city was marked unresolved; surrounding route order stayed intact and no path bridged the missing stop. The 390px view had no horizontal overflow. Map failure leaves the core available.

## Other branch review

Reviewed `origin/coderabbit/improve-repo-quality/b740da2d`, commits `c399d4e` through `78ad8fb`, against main. Ported its useful changes: signed timestamp/session expiry validation, a shared cookie lifetime, stale response protection, retryable loading errors, keyboard tabs with labelled panels, semantic Field labels and indexed member lookups. Added 30 seconds of clock-skew tolerance and rejected negative timestamps. Fixed polling cleanup so an in-flight request cannot start another timer after unmount. Kept the already verified sheet focus behavior instead of replacing it with a second implementation. Keyboard ArrowRight was checked in the browser. Later branch changes add mandatory HTTP versions, guarded deletes, captured member/settings edit versions, optional expense instants and their schema/service tests. Existing bills remain date-only. The nullable hosted column was applied before deployment; Supabase warning/critical checks stayed clear. Browser-runner changes were reviewed; this release uses the existing check pipeline and direct browser verification.

## Verification

The release adds regression tests for destination saves, endpoint edits/reorders/deletes, orphaned automatic splits, zero-day/leap-day/long-trip charts, repeated visits, unresolved map adjacency, transport handoff encoding, malformed geocoder/router data and signed session timestamps. Core HTTP and hosted database verification use isolated QA trips; existing user trips are not altered.

## Focused security fixes

Used Cloudflare's [security-audit skill](https://github.com/cloudflare/security-audit-skill) in guidance mode for source review of guest sessions, permissions, request handling, browser sinks, exports, database transport and deployment configuration. This is not a full six-phase penetration-test report.

- Logout previously removed only the browser cookie. It now revokes that key across every matching trip under row locks, preserving other devices and financial history. Replaying the logged-out cookie no longer returns membership or private bills.
- Browser mutations now reject foreign/sibling origins and cross-site fetch metadata before API handlers. JSON handlers reject form/plaintext content types. Non-browser clients without Origin remain supported.
- PostgreSQL's `ssl: require` disabled peer verification in the installed client. Remote connections now verify the certificate and hostname, using the official Supabase Root 2021 CA where needed. Credential/hostname substrings cannot trick local-host detection; insecure mode is limited to loopback. The public CA expires April 2031 and is explicitly included in the server deployment.

The Mac's sandbox could deny networking/files but could not enforce the skill's required memory limits. The user explicitly approved normal project tests, approved database checks and deployment verification as an exception. No destructive, load, or third-party-user security tests were used.

Verification: 91 tests, TypeScript and production build passed; 33 local HTTP checks passed; the hosted suite verified timestamp persistence, concurrent writes, logout revocation, role restrictions and the strict TLS connection. Production release `10491f4` passed all **33/33 HTTP checks** at https://tripsplit-ochre.vercel.app, including same-origin/plaintext guards and logout replay denial. [GitHub CI passed](https://github.com/mantrakhandelwaljee-lgtm/TripSplit/actions/runs/48067720729). The deployed map resolved all five sample cities, displayed the Jaipur–Ajmer car path and finish flag, and fit 320px dark / 390px light layouts with zero horizontal overflow. A [production screenshot](screenshots/production-map.jpg) records the result.

## Mobile follow-up

Exercised the public demo at 390px and the summary at 320px. Moving Ajmer up and back persisted the route, with the financial total unchanged. An invalid ₹99 exact allocation for ₹100 was rejected; Fill equally produced ₹33.34/₹33.33/₹33.33, excluded Neha on Day 2, and the saved expense reconciled through the summary with net balances summing to zero.

Fixed three UI gaps without changing the design: keep the stop editor busy until a reorder succeeds and preserve it on failure; show a per-person range rather than claiming every rounded share is identical; guard Fill equally when no traveller is eligible. Existing regression suite, TypeScript and production build cover the release, followed by production browser checks. These are browser viewport checks, not physical-phone or native payment-app verification.
