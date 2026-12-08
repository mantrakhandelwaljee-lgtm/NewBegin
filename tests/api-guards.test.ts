import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { readJson, requireVersion } from "../lib/api";
import { openPin, publicMember, publicMembers, requirePin, sealPin } from "../lib/member-pin";
import { signingSecret } from "../lib/session";
import { MemoryRepo } from "../lib/store/memory";
import { setRepo } from "../lib/store";
import { POST as postDemo } from "../app/api/demo/route";
import { GET as listTrips, POST as createTripRoute } from "../app/api/trips/route";
import { PUT as reorderStopsRoute } from "../app/api/trips/[code]/stops/route";
import type { Member } from "../lib/types";

describe("API guards and route contracts", () => {
  it("readJson enforces object bodies and 2 MB size limits", async () => {
    const tooBig = new NextRequest("https://tripsplit.example/api/trips", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(2_200_000) },
      body: JSON.stringify({ name: "Ok" }),
    });
    await assert.rejects(readJson(tooBig), (error: { status?: number }) => error.status === 413);

    const hugeBody = new NextRequest("https://tripsplit.example/api/trips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ note: "x".repeat(2_200_000) }),
    });
    await assert.rejects(readJson(hugeBody), (error: { status?: number }) => error.status === 413);

    for (const badBody of ["{invalid", "[]", '"hello"', "123", "null"]) {
      const req = new NextRequest("https://tripsplit.example/api/trips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: badBody,
      });
      await assert.rejects(readJson(req), (error: { status?: number }) => error.status === 400);
    }
  });

  it("requireVersion rejects invalid, fractional, and missing version tokens", () => {
    for (const bad of [undefined, null, 0, -1, 1.5, "1", Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => requireVersion(bad), (error: { status?: number }) => error.status === 400);
    }
    assert.doesNotThrow(() => requireVersion(1));
    assert.doesNotThrow(() => requireVersion(42));
  });

  it("handles demo creation, trip listing, and reorder version validation routes", async () => {
    setRepo(new MemoryRepo());

    const empty = await listTrips(new NextRequest("https://tripsplit.example/api/trips"));
    assert.deepEqual(await empty.json(), { trips: [] });

    const demoRes = await postDemo(new NextRequest("https://tripsplit.example/api/demo", { method: "POST" }));
    assert.equal(demoRes.status, 200);
    const demoJson = await demoRes.json();
    assert.ok(demoJson.code);
    const cookie = demoRes.headers.get("set-cookie")?.split(";")[0] ?? "";
    assert.ok(cookie.startsWith("ts_session="));

    const createdRes = await createTripRoute(
      new NextRequest("https://tripsplit.example/api/trips", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({
          name: "Spiti",
          origin: "Shimla",
          destination: "Kaza",
          startDay: "2026-05-01",
          endDay: "2026-05-06",
          adminName: "Aman",
          adminPin: "1234",
        }),
      }),
    );
    assert.equal(createdRes.status, 200);
    const createdJson = await createdRes.json();

    const listed = await listTrips(
      new NextRequest("https://tripsplit.example/api/trips", { headers: { cookie } }),
    );
    const listedJson = await listed.json();
    assert.equal(listedJson.trips.length, 2);

    const badReorder = await reorderStopsRoute(
      new NextRequest(`https://tripsplit.example/api/trips/${createdJson.code}/stops`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ order: ["s1", "s2"] }),
      }),
      { params: Promise.resolve({ code: createdJson.code }) },
    );
    assert.equal(badReorder.status, 400);
  });
});

describe("PIN cryptography and member redaction", () => {
  it("seals and opens 4-digit PINs while rejecting tampered payloads", () => {
    assert.equal(requirePin(" 4829 "), "4829");
    assert.throws(() => requirePin("123"), /4 digits/);
    assert.throws(() => requirePin("abcd"), /4 digits/);

    const sealed = sealPin("4829");
    assert.equal(openPin(sealed), "4829");
    assert.equal(openPin(null), null);
    assert.equal(openPin("not-valid"), null);

    const [iv, tag] = sealed.split(".");
    const tamperedBody = `${iv}.${tag}.${Buffer.from("xxxx").toString("base64")}`;
    assert.equal(openPin(tamperedBody), null);
  });

  it("redacts sensitive fields from publicMember and publicMembers", () => {
    const raw: Member = {
      id: "m1",
      tripId: "t1",
      name: "Aman",
      anonKey: "secret-key",
      joinedDay: "2026-01-01",
      joinedAt: "2026-01-01T00:00:00.000Z",
      leftDay: null,
      upiId: "aman@upi",
      pinHash: "hash",
      pinSealed: "sealed",
      altKeys: ["k2"],
      failedPins: 3,
      lockedUntil: "2026-01-02T00:00:00.000Z",
      role: "admin",
      version: 1,
    };

    const [clean] = publicMembers([raw]);
    assert.deepEqual(clean, publicMember(raw));
    assert.equal("anonKey" in clean, false);
    assert.equal("pinHash" in clean, false);
    assert.equal("pinSealed" in clean, false);
    assert.equal("altKeys" in clean, false);
    assert.equal("failedPins" in clean, false);
    assert.equal("lockedUntil" in clean, false);
    assert.equal(clean.name, "Aman");
  });

  it("requires a strong SESSION_SECRET in production", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      process.env.SESSION_SECRET = "too-short";
      assert.throws(() => signingSecret(), /at least 32 characters/);
      process.env.SESSION_SECRET = "a".repeat(32);
      assert.equal(signingSecret(), "a".repeat(32));
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });
});

