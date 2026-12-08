import { it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { PgRepo } from "../lib/store/pg";
import { setRepo } from "../lib/store";
import { GET as getTrip } from "../app/api/trips/[code]/route";
import { encodeSession, SESSION_COOKIE } from "../lib/session";
import { addExpense, addStop, cloneDemo, patchExpense, patchStop, snapshotByCode, withLedger } from "../lib/service";

// Explicitly opt in to a disposable local PostgreSQL database; never target a remote database.
it("loads and edits trips before photo migration, then accepts uploads after migration", { skip: process.env.TRIPSPLIT_TEST_POSTGRES !== "1" }, async () => {
  const sql = postgres({ host: "/var/run/postgresql", database: "tripsplit_local_check", username: process.env.USER, max: 1 });
  const schema = `test_${randomUUID().replaceAll("-", "")}`;
  await sql`create schema ${sql(schema)}`;
  try {
    await sql`set search_path to ${sql(schema)}`;
    await sql.unsafe(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
    await sql`alter table stops drop column photo`;
    await sql`alter table expenses drop column photo`;
    await assert.rejects(sql`select photo from stops`, (error: unknown) => (error as { code?: string }).code === "42703");
    const repo = new PgRepo(sql);
    setRepo(repo);
    const { trip, member } = await cloneDemo(repo, "local-test");
    let snapshot = await snapshotByCode(repo, trip.code);
    assert.equal(withLedger(snapshot, member).ledger.totalPaise, 1_260_000);
    const req = new NextRequest(`http://localhost/api/trips/${trip.code}`, { headers: { cookie: `${SESSION_COOKIE}=${encodeSession("local-test")}` } });
    const response = await getTrip(req, { params: Promise.resolve({ code: trip.code }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ledger.totalPaise, 1_260_000);
    assert.ok(snapshot.stops.every((stop) => stop.hasPhoto === false));
    assert.ok(snapshot.expenses.every((expense) => expense.hasPhoto === false));
    const stop = await addStop(repo, trip.code, "local-test", { name: "New stop" });
    const expenseInput = { title: "Meal", category: "food" as const, amount: "10", occurredOn: trip.startDay, paidByMemberId: member.id };
    const expense = await addExpense(repo, trip.code, "local-test", expenseInput);
    await patchStop(repo, trip.code, "local-test", stop.id, { name: "Updated stop", version: stop.version });
    await patchExpense(repo, trip.code, "local-test", expense.id, { ...expenseInput, title: "Updated meal", version: expense.version });
    const photo = (await sharp({ create: { width: 8, height: 8, channels: 3, background: "#abcdef" } }).png().toBuffer()).toString("base64");
    await assert.rejects(addStop(repo, trip.code, "local-test", { name: "Photo stop", photo }), /database update/i);
    await assert.rejects(addExpense(repo, trip.code, "local-test", { ...expenseInput, photo }), /database update/i);
    assert.equal((await snapshotByCode(repo, trip.code)).stops.length, snapshot.stops.length + 1);
    await sql`alter table stops add column photo bytea`;
    await sql`alter table expenses add column photo bytea`;
    const savedStop = await addStop(repo, trip.code, "local-test", { name: "Photo stop", photo });
    const savedExpense = await addExpense(repo, trip.code, "local-test", { ...expenseInput, photo });
    snapshot = await snapshotByCode(repo, trip.code);
    assert.equal(snapshot.stops.find((row) => row.id === savedStop.id)?.hasPhoto, true);
    assert.equal(snapshot.expenses.find((row) => row.id === savedExpense.id)?.hasPhoto, true);
    assert.ok((await repo.photo("stops", trip.id, savedStop.id))?.length);
    assert.ok((await repo.photo("expenses", trip.id, savedExpense.id))?.length);
  } finally {
    await sql`set search_path to public`;
    await sql`drop schema ${sql(schema)} cascade`;
    await sql.end();
  }
});
