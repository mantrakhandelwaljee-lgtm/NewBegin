# Evaluation walkthrough

1. Open [TripSplit](https://tripsplit-ochre.vercel.app) and choose **Try the demo trip**. It creates a disposable copy.
2. Inspect Delhi → Jaipur → Ajmer → Pushkar → Udaipur, with four journeys and their modes. Add a middle stop, edit a stay or move a stop. Open **Map view** to inspect numbered flags, the finish flag and the Jaipur–Ajmer car path. Click a stop to focus its flag.
3. In Expenses, check hotel ₹9,000, dinner ₹2,400 and scooter ₹1,200. Neha joins Day 4 and pays nothing for earlier bills. Try a participant subset, Exact amounts or Shares. Fixed bookings preserve their named audience.
4. In Settle, verify ₹12,600 total, category charts, zero-spend days, and paid versus consumed. Expected transfers: Karan → Aman ₹2,900; Riya → Aman ₹1,700; Neha → Aman ₹300. Close the trip and confirm editing is locked.
5. Join the copied trip in another browser with a new name/PIN. Verify updates appear on refresh/polling. Open the same bill in both browsers; save one edit, then save the other. The second edit must report a conflict rather than overwrite the first.

Optional date/time in an expense uses the device timezone, validated against the trip calendar day (`APP_TZ`, Asia/Kolkata here). Timed expenses exclude members who joined later that day. Date-only expenses and last days remain inclusive. Clear the time to retain day-level participation. The trip creator participates from the planned start. Only admins can explicitly include someone outside their window.

The free map resolves cities, showing the matched region/country. Unmatched places remain in the saved list and never cause a shortcut over that stop. Solid car/walking paths are OSRM results; dashed lines are connections for other modes or unavailable paths. Provider failure never blocks expenses or itinerary editing. Details and provider limits are in the README.

Run `npm run check`, `npm run verify:live -- URL`, and `npm run verify:database` for the unit/service, HTTP and hosted persistence/concurrency checks. The latter two create isolated QA trips. See [the audit](LIVE-AUDIT.md) and [requirements checklist](SPEC-CHECKLIST.md). Real-phone UPI handoff remains a manual check. Source provenance is documented in [THIRD_PARTY.md](../THIRD_PARTY.md).

Logout revokes this browser’s server access across its trips; other devices remain signed in. The acceptance suite also checks rejected foreign-origin/plaintext writes and replay of a logged-out cookie.
