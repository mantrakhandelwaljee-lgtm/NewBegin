import { it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { MemoryRepo } from "../lib/store/memory";
import { setRepo } from "../lib/store";
import { cloneDemo, createTrip, joinTrip, patchStop, patchTrip } from "../lib/service";
import { encodeSession, SESSION_COOKIE } from "../lib/session";
import { GET as getPhoto } from "../app/api/trips/[code]/photos/[kind]/[id]/route";
import { GET as getTrip } from "../app/api/trips/[code]/route";
import { POST as addStop } from "../app/api/trips/[code]/stops/route";
import { PATCH as editStop } from "../app/api/trips/[code]/stops/[stopId]/route";
import { POST as addExpense } from "../app/api/trips/[code]/expenses/route";
import { PATCH as editExpense } from "../app/api/trips/[code]/expenses/[expenseId]/route";

it("keeps saved stop and receipt images private, versioned, and out of snapshots", async () => {
  const repo = new MemoryRepo();
  setRepo(repo);
  const input = { name: "Photo trip", origin: "Delhi", destination: "Jaipur", startDay: "2026-01-01", endDay: "2027-01-01", adminName: "Aman", adminPin: "2468" };
  const { trip, member } = await createTrip(repo, input, "owner");
  const other = await createTrip(repo, input, "other-owner");
  const { code } = trip;
  await joinTrip(repo, code, "Riya", "member", "4321");
  const context = { params: Promise.resolve({ code }) };
  const request = (key?: string, method = "GET", body?: object) => new NextRequest("http://localhost:3000", {
    method,
    headers: { "content-type": "application/json", ...(key ? { cookie: `${SESSION_COOKIE}=${encodeSession(key)}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const pixels = { create: { width: 8, height: 12, channels: 3 as const, background: "#84619a" } };
  const photo = (await sharp(pixels).png().toBuffer()).toString("base64");
  const reject = await addStop(request("owner", "POST", { name: "Invalid", photo: Buffer.from("<svg/>").toString("base64") }), context);
  assert.equal(reject.status, 400);
  assert.equal((await repo.stops(trip.id)).length, 2);
  const added = await addStop(request("owner", "POST", { name: "Ajmer", photo }), context);
  assert.equal(added.status, 200);
  const { stop } = await added.json();
  const bill = { title: "Hotel", category: "stay", amount: "100", occurredOn: "2026-02-01", paidByMemberId: member.id };
  const billed = await addExpense(request("owner", "POST", { ...bill, photo }), context);
  assert.equal(billed.status, 200);
  const { expense } = await billed.json();
  const snapshot = await (await getTrip(request("member"), context)).json();
  for (const item of [stop, expense, snapshot.stops.find((s: { id: string }) => s.id === stop.id), snapshot.expenses[0]]) {
    assert.equal(item.hasPhoto, true);
    assert.ok(!Object.hasOwn(item, "photo"));
  }

  const stopPhoto = { params: Promise.resolve({ code, kind: "stops", id: stop.id }) };
  const receipt = { params: Promise.resolve({ code, kind: "expenses", id: expense.id }) };
  assert.equal((await getPhoto(request(), stopPhoto)).status, 401);
  assert.equal((await getPhoto(request("other-owner"), stopPhoto)).status, 401);
  assert.equal((await getPhoto(request("other-owner"), {
    params: Promise.resolve({ code: other.trip.code, kind: "stops", id: stop.id }),
  })).status, 404);
  const delivered = await getPhoto(request("member"), stopPhoto);
  assert.equal(delivered.headers.get("content-type"), "image/jpeg");
  assert.match(delivered.headers.get("cache-control") ?? "", /no-store/);
  assert.equal((await sharp(Buffer.from(await delivered.arrayBuffer())).metadata()).format, "jpeg");

  const billContext = { params: Promise.resolve({ code, expenseId: expense.id }) };
  assert.equal((await editExpense(request("owner", "PATCH", { ...bill, version: expense.version }), billContext)).status, 200);
  assert.equal((await getPhoto(request("member"), receipt)).status, 200);
  const stopContext = { params: Promise.resolve({ code, stopId: stop.id }) };
  assert.equal((await editStop(request("owner", "PATCH", { version: stop.version - 1, photo: null }), stopContext)).status, 409);
  assert.equal((await getPhoto(request("member"), stopPhoto)).status, 200);
  assert.equal((await editStop(request("owner", "PATCH", { version: stop.version, photo: null }), stopContext)).status, 200);
  assert.equal((await getPhoto(request("member"), stopPhoto)).status, 404);

  const demo = await cloneDemo(repo, "demo-owner");
  const demoStop = (await repo.stops(demo.trip.id))[0];
  await patchStop(repo, demo.trip.code, "demo-owner", demoStop.id, { version: demoStop.version, photo });
  assert.equal((await getPhoto(request(), { params: Promise.resolve({ code: demo.trip.code, kind: "stops", id: demoStop.id }) })).status, 401);

  await patchTrip(repo, code, "owner", { status: "closed" });
  assert.equal((await getPhoto(request("member"), receipt)).status, 200);
  assert.equal((await editExpense(request("owner", "PATCH", { ...bill, version: expense.version + 1, photo: null }), billContext)).status, 409);
});
