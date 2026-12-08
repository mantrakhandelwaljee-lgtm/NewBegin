import { it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { MemoryRepo } from "../lib/store/memory";
import { setRepo } from "../lib/store";
import { createTrip, addExpense, addStop } from "../lib/service";
import { encodeSession, SESSION_COOKIE } from "../lib/session";
import { PATCH as patchTrip } from "../app/api/trips/[code]/route";
import { PATCH as patchStop, DELETE as deleteStop } from "../app/api/trips/[code]/stops/[stopId]/route";
import { PATCH as patchMember, DELETE as deleteMember } from "../app/api/trips/[code]/members/[memberId]/route";
import { PATCH as patchExpense, DELETE as deleteExpense } from "../app/api/trips/[code]/expenses/[expenseId]/route";
import { PUT as reorder } from "../app/api/trips/[code]/stops/route";

it("HTTP edits require the version read and reject stale changes", async () => {
  const repo = new MemoryRepo();
  setRepo(repo);
  const { trip, member } = await createTrip(repo, { name: "Trip", origin: "A", destination: "B", startDay: "2026-01-01", endDay: "2027-01-01", adminName: "Aman", adminPin: "1234" }, "admin");
  const stop = await addStop(repo, trip.code, "admin", { name: "Middle" });
  const input = { title: "Meal", category: "food" as const, amount: "10", occurredOn: "2026-02-01", paidByMemberId: member.id };
  const expense = await addExpense(repo, trip.code, "admin", input);
  const request = (body: object, method = "PATCH") => new NextRequest(`http://localhost/api/trips/${trip.code}`, {
    method, headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${encodeSession("admin")}` }, body: JSON.stringify(body),
  });
  const base = { code: trip.code };
  assert.equal((await patchTrip(request({ name: "Unversioned" }), { params: Promise.resolve(base) })).status, 400);
  assert.equal((await patchMember(request({ name: "Unversioned" }), { params: Promise.resolve({ ...base, memberId: member.id }) })).status, 400);
  assert.equal((await patchStop(request({ name: "Unversioned" }), { params: Promise.resolve({ ...base, stopId: stop.id }) })).status, 400);
  assert.equal((await patchExpense(request(input), { params: Promise.resolve({ ...base, expenseId: expense.id }) })).status, 400);
  assert.equal((await reorder(request({ order: [] }), { params: Promise.resolve(base) })).status, 400);
  assert.equal((await deleteMember(request({}, "DELETE"), { params: Promise.resolve({ ...base, memberId: member.id }) })).status, 400);
  assert.equal((await deleteStop(request({}, "DELETE"), { params: Promise.resolve({ ...base, stopId: stop.id }) })).status, 400);
  assert.equal((await deleteExpense(request({}, "DELETE"), { params: Promise.resolve({ ...base, expenseId: expense.id }) })).status, 400);
  const context = { params: Promise.resolve({ ...base, expenseId: expense.id }) };
  assert.equal((await patchExpense(request({ ...input, title: "First", version: expense.version }), context)).status, 200);
  assert.equal((await patchExpense(request({ ...input, title: "Stale", version: expense.version }), context)).status, 409);
  assert.equal((await deleteExpense(request({ version: expense.version }, "DELETE"), context)).status, 409);
  assert.equal((await repo.expenses(trip.id))[0].title, "First");
});
