# TripSplit narrated demo

**Duration:** 1 minute 54 seconds · **Format:** 1920×1080, 30 fps, H.264 video / AAC English voiceover.

[Watch on the live deployment](https://tripsplit-ochre.vercel.app/demo/index.html) · [Download MP4](../../public/demo/tripsplit-demo.mp4) · [Captions](captions.srt)

An edited, captioned walkthrough of actual production screens captured on 8 December 2026. It uses an isolated Rajasthan demo, not private user records. This is a screen-based tour with chapter cuts, not a continuous recording of pointer gestures. The unsaved rounding illustration does not change the ₹12,600 worked example.

## Transcript and chapters

### 00:00 — One trip. One shared ledger.

Meet TripSplit: a shared trip planner and expense ledger. Start a trip with your route, dates and currency, then invite friends by code, link or QR.

### 00:10 — Every stop, in the right order.

The Rajasthan example follows Delhi, Jaipur, Ajmer, Pushkar and Udaipur. Edit stays and notes, insert a middle stop, or reorder the route while keeping each journey's travel mode.

### 00:23 — A free map. A clearer journey.

Open Map view for numbered flags and a finish marker. Car and walking paths follow available roads. Dashed lines clearly identify other connections. No map API key is required.

### 00:36 — Add the bill. Choose who shares it.

Track the hotel, dinner and scooter rental with one payer and the right participants. Use equal splits, exact amounts or weighted shares. Fixed bookings preserve the named people responsible.

### 00:49 — Late joiners. Fair shares.

Neha joins on day four, so earlier bills exclude her by default. One hundred rupees splits into thirty-three thirty-four, thirty-three thirty-three, and thirty-three thirty-three. Every paisa reconciles.

### 01:03 — Paid minus consumed. Always explainable.

Balances show what each traveller paid, consumed, owes or gets back. Aman is owed four thousand nine hundred rupees. Neha owes only her three hundred rupee share of the scooter.

### 01:15 — 12,600 rupees. Three transfers.

The example totals twelve thousand six hundred rupees. The proven minimum is three transfers to Aman: Karan pays twenty-nine hundred, Riya seventeen hundred, and Neha three hundred.

### 01:28 — See where the money went.

The summary explains spending by category and day, including days with no spending. Compare paid versus consumed and export the ledger as CSV for an independent review.

### 01:40 — Close the trip. Keep the record.

Close the trip to lock edits, with admin reopening when needed. The release passed ninety-one tests and thirty-three live acceptance checks. Try the deployed demo, and explore the evidence linked in the README.

## Sources and rebuild

- Screens: `screens/`, captured through the browser from the deployed TripSplit app.
- Voice: installed macOS Rishi English voice, generated locally with `say`; no cloned personal voice or music.
- Visual cards: warm-paper palette and Georgia/Arial fallbacks inspired by the app; product screenshots preserve its original typography.
- Editable narration and chapter facts: `scenes.json`. Timing: `chapters.json`.
- Captions are sentence-level estimates based on each measured narration clip, not forced word alignment.

From the repository root on macOS, install Pillow and imageio-ffmpeg in a local Python environment, then run `python3 docs/demo/build.py`. The script uses the installed Rishi voice and ffmpeg, writes intermediates under ignored `.local/demo-render`, and produces `public/demo/tripsplit-demo.mp4`. It needs no database credentials. The committed MP4 additionally contains a selectable English subtitle stream.

The product is adapted from the source credited in [THIRD_PARTY.md](../../THIRD_PARTY.md). Map data/provider attribution remains visible inside the map screen. No claim of comprehensive security certification or recorded payment confirmation is made.
