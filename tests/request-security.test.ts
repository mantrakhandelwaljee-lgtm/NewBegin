import { it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";
import { readJson } from "../lib/api";
import { MemoryRepo } from "../lib/store/memory";
import { setRepo } from "../lib/store";
import { addExpense, createTrip, joinTrip, memberFor, snapshotByCode, withLedger } from "../lib/service";
import { encodeSession, SESSION_COOKIE } from "../lib/session";
import { GET as getTrip } from "../app/api/trips/[code]/route";
import { DELETE as logout } from "../app/api/session/route";

it("rejects foreign-origin and cross-site browser mutations before any API handler", () => {
  const foreignHeaders: Record<string, string>[] = [{ origin: "https://attacker.invalid" }, { origin: "null" }, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }];
  for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
    for (const headers of foreignHeaders) {
      const request = new NextRequest("https://tripsplit.example/api/trips", { method, headers });
      assert.equal(middleware(request).status, 403);
    }
    assert.equal(middleware(new NextRequest("https://tripsplit.example/api/trips", { method, headers: { origin: "https://tripsplit.example", "sec-fetch-site": "same-origin" } })).status, 200);
    assert.equal(middleware(new NextRequest("https://tripsplit.example/api/trips", { method })).status, 200);
  }
  assert.equal(middleware(new NextRequest("https://tripsplit.example/api/trips", { headers: { origin: "https://attacker.invalid" } })).status, 200);
});

it("rejects form/plaintext JSON while allowing the app's JSON content type", async () => {
  for (const contentType of ["text/plain", "application/x-www-form-urlencoded"]) {
    await assert.rejects(readJson(new NextRequest("https://tripsplit.example/api/trips", { method: "POST", headers: { "content-type": contentType }, body: '{"name":"Aman"}' })), (error: any) => error.status === 415);
  }
  assert.deepEqual(await readJson(new NextRequest("https://tripsplit.example/api/trips", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: '{"name":"Aman"}' })), { name: "Aman" });
});

it("logout revokes a copied cookie across trips, retaining PIN recovery, other devices and financial history", async () => {
  const repo = new MemoryRepo(); setRepo(repo);
  const owner = "owner-device", other = "other-device";
  const input = { name: "Private fixture", origin: "A", destination: "B", startDay: "2026-01-01", endDay: "2027-01-01", adminName: "Aman", adminPin: "1234" };
  const a = await createTrip(repo, input, owner);
  const b = await createTrip(repo, input, owner);
  await addExpense(repo, a.trip.code, owner, { title: "Private bill", amount: "10", category: "food", occurredOn: "2026-01-01", paidByMemberId: a.member.id });
  await joinTrip(repo, a.trip.code, "Aman", other, "1234");
  const cookie = `${SESSION_COOKIE}=${encodeSession(owner)}`;
  const response = await logout(new NextRequest("https://tripsplit.example/api/session", { method: "DELETE", headers: { cookie } }));
  assert.equal(response.status, 200);
  assert.ok(response.headers.get("set-cookie")?.includes("Max-Age=0"));
  assert.equal(await memberFor(repo, a.trip.code, owner), null);
  assert.equal(await memberFor(repo, b.trip.code, owner), null);
  assert.equal((await memberFor(repo, a.trip.code, other))!.id, a.member.id);
  const replay = await getTrip(new NextRequest(`https://tripsplit.example/api/trips/${a.trip.code}`, { headers: { cookie } }), { params: Promise.resolve({ code: a.trip.code }) });
  const denied = await replay.json();
  assert.equal(denied.me, null); assert.equal(denied.ledger.totalPaise, 0); assert.deepEqual(denied.expenses, []);
  assert.equal(withLedger(await snapshotByCode(repo, a.trip.code), await memberFor(repo, a.trip.code, other)).ledger.totalPaise, 1000);
  const recovered = await joinTrip(repo, b.trip.code, "Aman", "recovered-device", "1234");
  assert.equal(recovered.member.id, b.member.id);
  assert.equal((await repo.members(b.trip.id)).length, 1);
  await repo.revokeSession(other);
  assert.equal(await memberFor(repo, a.trip.code, other), null);
});

import { databaseTls } from "../lib/database-tls";
it("remote database TLS verifies certificates and cannot be disabled by URL substrings", () => {
  assert.deepEqual(databaseTls("postgres://localhost:password@database.example/db"), { rejectUnauthorized: true });
  assert.deepEqual(databaseTls("postgres://user:127.0.0.1@localhost.evil.invalid/db?sslmode=no-verify"), { rejectUnauthorized: true });
  assert.throws(() => databaseTls("postgres://user:password@database.example/db", "false"), /loopback/);
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
    assert.equal(databaseTls(`postgres://user:password@${host}/db`, "false"), false);
    assert.deepEqual(databaseTls(`postgres://user:password@${host}/db`, "true"), { rejectUnauthorized: true });
  }
});

it("bounds JSON bodies even when the request has no length header", async () => {
  const body = JSON.stringify({ note: "a".repeat(2 * 1024 * 1024) });
  const request = new NextRequest("https://tripsplit.example/api/trips", {
    method: "POST", headers: { "content-type": "application/json" }, body,
  });
  assert.equal(request.headers.get("content-length"), null);
  await assert.rejects(readJson(request), { status: 413 });
});
