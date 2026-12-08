import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addDays, daysBetween, shortDay, today } from "../lib/dates";
import { formatPaise, paiseToInput, parsePaise } from "../lib/money";
import {
  cleanCurrency,
  cleanMode,
  cleanName,
  cleanStopTime,
  cleanText,
  cleanUpi,
  isDay,
  validateStay,
} from "../lib/trip-validation";
import { locateStop } from "../lib/map-geocoding";
import { roadRoute } from "../lib/map-routing";
import { fetchPlacePreview } from "../lib/place-preview";

describe("money and date utilities", () => {
  it("formats input decimals, currencies, and rejects invalid money values", () => {
    assert.equal(paiseToInput(120000), "1200");
    assert.equal(paiseToInput(12550), "125.50");
    assert.equal(formatPaise(12500, "USD"), "$125");
    assert.equal(formatPaise(12550, "BAD_CODE"), "BAD_CODE 125.50");
    assert.throws(() => parsePaise("-10"));
    assert.throws(() => parsePaise("10.123"));
    assert.throws(() => parsePaise("99999999999999999"));
  });

  it("handles calendar arithmetic across leap days and year boundaries", () => {
    assert.equal(addDays("2028-02-28", 1), "2028-02-29");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(daysBetween("2026-01-01", "2026-01-06"), 5);
    assert.equal(shortDay("2026-12-08"), "8 Dec");
    assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
  });

  it("validates trip inputs, travel modes, UPI IDs, and stay ranges", () => {
    assert.equal(isDay("2026-02-29"), false);
    assert.equal(isDay("2028-02-29"), true);
    assert.equal(cleanCurrency("usd"), "USD");
    assert.throws(() => cleanCurrency("JPY"));
    assert.equal(cleanName("  Goa   Trip  "), "Goa Trip");
    assert.throws(() => cleanName("   "));
    assert.equal(cleanText("  "), null);
    assert.equal(cleanUpi(" Aman.K@okicici "), "aman.k@okicici");
    assert.throws(() => cleanUpi("not-a-upi"));
    assert.equal(cleanMode("train"), "train");
    assert.throws(() => cleanMode("teleport"));
    assert.equal(cleanStopTime("2026-12-08T09:30"), "2026-12-08T09:30");
    assert.throws(() => cleanStopTime("2026-12-08T25:00"));
    assert.throws(() => validateStay("2026-12-08T14:00", "2026-12-08T10:00"));
  });
});

describe("map and place preview fetchers", () => {
  it("caches geocoding hits and surfaces rate-limit errors clearly", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          results: [{ name: "Bikaner", admin1: "Rajasthan", country: "India", latitude: 28.02, longitude: 73.31 }],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const controller = new AbortController();
      const first = await locateStop("Bikaner", controller.signal);
      const second = await locateStop("bikaner", controller.signal);
      assert.deepEqual(first, second);
      assert.equal(calls, 1);

      globalThis.fetch = (async () => new Response("Too Many Requests", { status: 429 })) as typeof fetch;
      await assert.rejects(locateStop("Jaisalmer-Unique-429", controller.signal), /temporarily busy/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("skips routing for unsupported modes and caches car/walk segments", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          code: "Ok",
          routes: [
            {
              distance: 268400,
              geometry: {
                type: "LineString",
                coordinates: [
                  [77.2, 28.6],
                  [75.8, 26.9],
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const controller = new AbortController();
      assert.equal(await roadRoute({ lat: 28.6, lng: 77.2 }, { lat: 26.9, lng: 75.8 }, "train", controller.signal), null);
      assert.equal(calls, 0);

      const first = await roadRoute({ lat: 28.61, lng: 77.21 }, { lat: 26.91, lng: 75.81 }, "car", controller.signal);
      const second = await roadRoute({ lat: 28.61, lng: 77.21 }, { lat: 26.91, lng: 75.81 }, "car", controller.signal);
      assert.equal(first?.metres, 268400);
      assert.deepEqual(first, second);
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("deduplicates place preview requests, falls back across commas, and tolerates network failure", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls += 1;
      const url = new URL(String(input));
      const term = url.searchParams.get("gsrsearch");
      if (term === "Udaipur, Mewar Region") {
        return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          query: {
            pages: {
              "1": {
                index: 1,
                title: "Udaipur",
                description: "City in Rajasthan, India",
                extract: "Udaipur is a city known for its lakes.",
                coordinates: [{ lat: 24.58, lon: 73.71 }],
                thumbnail: { source: "https://thumb.wikimedia.org/udaipur.jpg" },
                fullurl: "https://en.wikipedia.org/wiki/Udaipur",
              },
            },
          },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const [a, b] = await Promise.all([
        fetchPlacePreview("Udaipur, Mewar Region"),
        fetchPlacePreview("  udaipur, mewar region  "),
      ]);
      assert.equal(a?.title, "Udaipur");
      assert.deepEqual(a, b);
      assert.equal(calls, 2);

      const cached = await fetchPlacePreview("Udaipur, Mewar Region");
      assert.equal(cached?.title, "Udaipur");
      assert.equal(calls, 2);

      globalThis.fetch = (async () => {
        throw new Error("offline");
      }) as typeof fetch;
      assert.equal(await fetchPlacePreview("Unreachable Place Test"), null);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

