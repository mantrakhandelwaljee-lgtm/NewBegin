import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PgRepo, db } from "../lib/store/pg";
import * as service from "../lib/service";
import { buildLedger } from "../lib/ledger";
import { today } from "../lib/dates";

// Explicit opt-in hosted integration check. Creates isolated QA trips; no existing trip is changed.
async function main() {
  if (!process.env.DATABASE_URL || !process.env.SESSION_SECRET) throw new Error("Configure server environment first");
  const repo = new PgRepo();
  const actor = randomUUID();
  const demo = await service.cloneDemo(repo, actor);
  const snapshot = await service.snapshotByCode(repo, demo.trip.code);
  const ledger = buildLedger(snapshot);
  assert.equal(ledger.totalPaise, 1_260_000);
  assert.equal(ledger.settlement.length, 3);
  console.log("PASS: demo clone persists and matches the worked example");

  const created = await service.createTrip(repo, {
    name: "Database verification", origin: "Delhi", destination: "Goa",
    startDay: today(), endDay: today(), adminName: "Database tester", adminPin: "4821",
  }, actor);
  const { code } = created.trip;
  const stops = await repo.stops(created.trip.id);
  await Promise.all(["Jaipur", "Ajmer", "Pushkar"].map((name) => service.addStop(repo, code, actor, { name, afterStopId: stops[0].id })));
  const route = await repo.stops(created.trip.id);
  assert.deepEqual(route.map((row) => row.position), [1, 2, 3, 4, 5]);
  assert.equal(new Set(route.map((row) => row.id)).size, 5);
  console.log("PASS: concurrent insertions serialize through separate pooled transactions");

  const input = { title: "Pooled transaction bill", amount: "100.01", category: "food" as const,
    occurredOn: today(), occurredAt: new Date().toISOString(), paidByMemberId: created.member.id, splitMode: "shares" as const,
    shareWeights: { [created.member.id]: 2 } };
  const expense = await service.addExpense(repo, code, actor, input);
  assert.equal((await repo.expenses(created.trip.id))[0].occurredAt, input.occurredAt);
  console.log("PASS: optional expense instant survives the hosted timestamp round trip");
  const writes = await Promise.allSettled(["First", "Second"].map((title) => service.patchExpense(repo, code, actor, expense.id, { ...input, title, version: expense.version })));
  assert.equal(writes.filter((row) => row.status === "fulfilled").length, 1);
  const rejected = writes.find((row) => row.status === "rejected") as PromiseRejectedResult;
  assert.equal(rejected.reason.status, 409);
  console.log("PASS: simultaneous expense edits preserve one winner and reject a stale write");

  await Promise.all(["Independent A", "Independent B"].map((title) => service.addExpense(repo, code, actor, { ...input, title })));
  assert.equal((await repo.expenses(created.trip.id)).length, 3);
  await service.patchTrip(repo, code, actor, { status: "closed" });
  await assert.rejects(service.addExpense(repo, code, actor, input), /closed/);
  assert.equal((await repo.expenses(created.trip.id)).length, 3);
  console.log("PASS: independent bills compose and closure blocks subsequent writes");

  const peer = randomUUID();
  await service.joinTrip(repo, code, "Database tester", peer, "4821");
  const beforeLogout = buildLedger(await service.snapshotByCode(repo, code)).totalPaise;
  await repo.revokeSession(actor);
  assert.equal(await service.memberFor(repo, code, actor), null);
  assert.equal(await service.memberFor(repo, demo.trip.code, actor), null);
  assert.equal((await service.memberFor(repo, code, peer))!.id, created.member.id);
  assert.equal(buildLedger(await service.snapshotByCode(repo, code)).totalPaise, beforeLogout);
  console.log("PASS: server logout revokes all matching trip keys, preserving other devices and history");

  const role = await db()`select current_user as name, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls from pg_roles where rolname=current_user`;
  assert.equal(role[0].name, "tripsplit_app");
  assert.ok(!role[0].rolsuper && !role[0].rolcreatedb && !role[0].rolcreaterole && !role[0].rolbypassrls);
  const grants = await db()`select has_table_privilege('anon', 'public.trips', 'SELECT') as anon_read, has_table_privilege('authenticated', 'public.trips', 'SELECT') as member_read`;
  assert.equal(grants[0].anon_read, false);
  assert.equal(grants[0].member_read, false);
  console.log("PASS: dedicated runtime role has no admin privileges; browser roles have no table access");
  console.log("Hosted Postgres integration checks passed");
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => db().end({ timeout: 5 }));
