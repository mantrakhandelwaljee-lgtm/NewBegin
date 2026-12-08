import { it } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "../lib/store/memory";
import * as service from "../lib/service";
import { buildLedger, splitShares } from "../lib/ledger";
import { settlementPlan } from "../lib/settlement";
import { buildDemo } from "../lib/seed";
import { addDays, today } from "../lib/dates";

async function fixture() {
  const repo = new MemoryRepo();
  const { trip, member } = await service.createTrip(repo, {
    name: "Konkan coast", origin: "Mumbai", destination: "Goa", startDay: "2026-01-01",
    endDay: "2027-01-01", adminName: "Aman", adminPin: "1234",
  }, "admin-secret");
  const riya = await service.joinTrip(repo, trip.code, "Riya", "riya-secret", "4321");
  return { repo, trip, member, riya: riya.member, code: trip.code };
}

it("never discloses primary or linked session credentials, hashes or PIN limiter data", async () => {
  const { repo, code } = await fixture();
  await service.joinTrip(repo, code, "Riya", "another-secret", "4321");
  const snapshot = await service.snapshotByCode(repo, code);
  const json = JSON.stringify(service.withLedger(snapshot, await service.memberFor(repo, code, "admin-secret")));
  for (const secret of ["admin-secret", "riya-secret", "another-secret", "anonKey", "altKeys", "pinHash", "pinSealed", "failedPins", "lockedUntil"]) {
    assert.equal(json.includes(secret), false, secret);
  }
});

it("a failed switch leaves the original seat signed in", async () => {
  const { repo, code, member } = await fixture();
  await assert.rejects(service.joinTrip(repo, code, "Riya", "admin-secret", "0000"), /PIN/);
  assert.equal((await service.memberFor(repo, code, "admin-secret"))!.id, member.id);
});

it("renaming preserves PIN recovery and refuses duplicate names", async () => {
  const { repo, code, riya } = await fixture();
  await service.patchMember(repo, code, "admin-secret", riya.id, { name: "Riya Sharma", version: riya.version });
  const recovered = await service.joinTrip(repo, code, "Riya Sharma", "new-phone", "4321");
  assert.equal(recovered.member.id, riya.id);
  await assert.rejects(service.patchMember(repo, code, "admin-secret", riya.id, { name: "Aman" }), /already/);
});

it("closed trips reject balance-changing member edits and removal", async () => {
  const { repo, code, riya } = await fixture();
  await service.patchTrip(repo, code, "admin-secret", { status: "closed" });
  await assert.rejects(service.patchMember(repo, code, "admin-secret", riya.id, { leftDay: today() }), /closed/);
  await assert.rejects(service.removeMember(repo, code, "admin-secret", riya.id), /closed/);
});

it("implicitly included consumers cannot be deleted and silently redistribute past bills", async () => {
  const { repo, code, riya, member } = await fixture();
  await service.addExpense(repo, code, "admin-secret", { title: "Lunch", amount: "100", category: "food", occurredOn: today(), paidByMemberId: member.id });
  await assert.rejects(service.removeMember(repo, code, "admin-secret", riya.id), /last day/);
});

it("only the admin can override participation, for all three split modes", async () => {
  const { repo, code, riya, member } = await fixture();
  const base = { title: "Hotel", amount: "100", category: "stay" as const, occurredOn: "2026-01-01", paidByMemberId: member.id };
  for (const split of [
    { splitMode: "equal" as const, audience: "explicit" as const, participantIds: [riya.id] },
    { splitMode: "exact" as const, exactAmounts: { [riya.id]: "100" } },
    { splitMode: "shares" as const, shareWeights: { [riya.id]: 1 } },
  ]) await assert.rejects(service.addExpense(repo, code, "riya-secret", { ...base, ...split }), /admin/);
  await service.addExpense(repo, code, "admin-secret", { ...base, audience: "explicit", participantIds: [riya.id] });
});

it("rejects empty resolved audiences, duplicate links and fractional weights", async () => {
  const { repo, code, member } = await fixture();
  const base = { title: "Snack", amount: "1.01", category: "food" as const, occurredOn: today(), paidByMemberId: member.id };
  await assert.rejects(service.addExpense(repo, code, "admin-secret", { ...base, occurredOn: "2025-01-01" }), /No one/);
  await assert.rejects(service.addExpense(repo, code, "admin-secret", { ...base, splitMode: "shares", shareWeights: { [member.id]: 1.5 } }), /whole/);
  const bill = await service.addExpense(repo, code, "admin-secret", { ...base, audience: "explicit", participantIds: [member.id, member.id] });
  assert.equal(bill.participants.length, 1);
});

it("simultaneous middle insertions compose without missing or duplicate route positions", async () => {
  const { repo, code } = await fixture();
  const start = (await repo.stops((await repo.tripByCode(code))!.id))[0];
  await Promise.all(["Alibag", "Ratnagiri", "Malvan"].map((name) => service.addStop(repo, code, "admin-secret", { name, afterStopId: start.id })));
  const snapshot = await service.snapshotByCode(repo, code);
  assert.equal(snapshot.stops.length, 5);
  assert.deepEqual(snapshot.stops.map((row) => row.position), [1, 2, 3, 4, 5]);
  assert.equal(new Set(snapshot.stops.map((row) => row.id)).size, 5);
});

it("simultaneous member edits and a close cannot change a closed snapshot afterwards", async () => {
  const { repo, code, riya } = await fixture();
  await Promise.allSettled([
    service.patchTrip(repo, code, "admin-secret", { status: "closed" }),
    service.patchMember(repo, code, "admin-secret", riya.id, { leftDay: today() }),
  ]);
  assert.equal((await repo.memberById(riya.id))!.leftDay, null);
});

it("weighted rounding stays exact when multiplication exceeds Number's precision", () => {
  const parts = splitShares(2_147_483_647, [999_999, 1_000_000, 999_997]);
  assert.equal(parts.reduce((a, b) => a + b, 0), 2_147_483_647);
});

// Independent subset-partition oracle: maximum zero-sum groups implies n-groups transfers.
function minimumTransfers(values: number[]) {
  const n = values.length, size = 1 << n;
  const sum = new Array<number>(size).fill(0), groups = new Array<number>(size).fill(-Infinity);
  groups[0] = 0;
  for (let mask = 1; mask < size; mask++) {
    const bit = mask & -mask, i = Math.log2(bit);
    sum[mask] = sum[mask ^ bit] + values[i];
    for (let k = 0; k < n; k++) if (mask & (1 << k)) groups[mask] = Math.max(groups[mask], groups[mask ^ (1 << k)]);
    if (sum[mask] === 0) groups[mask]++;
  }
  return n - groups[size - 1];
}
it("settlement matches an independent optimum for 200 deterministic groups and clears each debt directly", () => {
  let seed = 62;
  for (let trial = 0; trial < 200; trial++) {
    const values = Array.from({ length: 6 }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % 21 - 10; });
    values.push(-values.reduce((a, b) => a + b, 0));
    const nonzero = values.filter(Boolean);
    const net = new Map(nonzero.map((v, i) => [`m${i}`, v]));
    const plan = settlementPlan(net);
    assert.equal(plan.optimal, true);
    assert.equal(plan.payments.length, minimumTransfers(nonzero));
    const remaining = new Map(net);
    for (const p of plan.payments) {
      assert.ok(net.get(p.from)! < 0 && net.get(p.to)! > 0 && p.paise > 0);
      remaining.set(p.from, remaining.get(p.from)! + p.paise);
      remaining.set(p.to, remaining.get(p.to)! - p.paise);
    }
    assert.ok([...remaining.values()].every((v) => v === 0));
  }
});
it("search-limit fallback is honest and balanced", () => {
  const net = new Map([["a", -8], ["b", -7], ["c", -6], ["d", 10], ["e", 11]]);
  const plan = settlementPlan(net, 0);
  assert.equal(plan.optimal, false);
  assert.equal(plan.payments.reduce((sum, row) => sum + row.paise, 0), 21);
});
it("the demo matches the brief's ₹12,600 worked example", () => {
  const ledger = buildLedger(buildDemo());
  assert.equal(ledger.totalPaise, 1_260_000);
  assert.deepEqual(Object.fromEntries(ledger.people.map((p) => [p.name, p.netPaise])), { Aman: 490_000, Karan: -290_000, Riya: -170_000, Neha: -30_000 });
  assert.equal(ledger.settlement.length, 3);
});

it("CSV quotes fields and neutralizes formulas, including leading whitespace", async () => {
  const { csvCell, toCsv } = await import("../lib/csv");
  assert.equal(csvCell('Dinner, "Jaipur"'), '"Dinner, ""Jaipur"""');
  for (const value of ['=HYPERLINK("x")', '  +SUM(1,2)', '@SUM(1,2)', '\t=1', '-1+1']) assert.ok(csvCell(value).startsWith('"\''));
  assert.ok(toCsv([["name", "INR"], ["Neha", "300"]]).startsWith('\uFEFF'));
});

it("fixed bookings keep their named audience when membership windows later change", async () => {
  const { repo, code, member, riya } = await fixture();
  const bill = await service.addExpense(repo, code, "admin-secret", { title: "Prepaid room", amount: "100", category: "stay", occurredOn: today(), paidByMemberId: member.id, isFixed: true });
  assert.equal(bill.audience, "explicit");
  assert.ok(bill.participants.some((p) => p.memberId === riya.id));
});
it("rejects stale reorders and rolls back insertion at a removed anchor", async () => {
  const { repo, code, trip } = await fixture();
  const stops = await repo.stops(trip.id);
  const versions = Object.fromEntries(stops.map((s) => [s.id, s.version]));
  await service.patchStop(repo, code, "admin-secret", stops[0].id, { modeToNext: "bus", version: stops[0].version });
  await assert.rejects(service.reorderStops(repo, code, "admin-secret", stops.map((s) => s.id), versions), /changed/);
  await assert.rejects(service.addStop(repo, code, "admin-secret", { name: "Nowhere", afterStopId: "removed" }), /removed/);
  assert.equal((await repo.stops(trip.id)).length, 2);
});
it("rejects impossible stay times and currency relabelling after spending", async () => {
  const { repo, code, member } = await fixture();
  await assert.rejects(service.addStop(repo, code, "admin-secret", { name: "Hotel", arriveOn: "2026-02-30T12:00" }), /valid/);
  await assert.rejects(service.addStop(repo, code, "admin-secret", { name: "Hotel", arriveOn: "2026-12-02T12:00", departOn: "2026-12-01T12:00" }), /before/);
  await service.addExpense(repo, code, "admin-secret", { title: "Breakfast", amount: "100", category: "food", occurredOn: today(), paidByMemberId: member.id });
  await assert.rejects(service.patchTrip(repo, code, "admin-secret", { currency: "USD" }), /Currency/);
});

it("timed expenses honor the join instant while date-only expenses stay inclusive", async () => {
  const { repo, code, trip, member, riya } = await fixture();
  const day = today();
  // Noon in the default trip timezone; both expense instants fall on the same day.
  await repo.updateMember(riya.id, { joinedDay: day, joinedAt: `${day}T06:30:00.000Z` });
  const base = { title: "Meal", amount: "100", category: "food" as const, occurredOn: day, paidByMemberId: member.id };
  const before = await service.addExpense(repo, code, "admin-secret", { ...base, occurredAt: `${day}T05:30:00.000Z` });
  const after = await service.addExpense(repo, code, "admin-secret", { ...base, occurredAt: `${day}T07:30:00.000Z` });
  const dayOnly = await service.addExpense(repo, code, "admin-secret", base);
  const rows = buildLedger(await service.snapshotByCode(repo, code)).expenses;
  const names = (id: string) => rows.find((row) => row.id === id)!.participants.map((p) => p.name).sort();
  assert.deepEqual(names(before.id), ["Aman"]);
  assert.deepEqual(names(after.id), ["Aman", "Riya"]);
  assert.deepEqual(names(dayOnly.id), ["Aman", "Riya"]);
  await assert.rejects(service.addExpense(repo, code, "riya-secret", { ...base, occurredAt: `${day}T05:30:00.000Z`, audience: "explicit", participantIds: [riya.id] }), /admin/i);
  const overridden = await service.addExpense(repo, code, "admin-secret", { ...base, occurredAt: `${day}T05:30:00.000Z`, audience: "explicit", participantIds: [riya.id] });
  assert.equal(overridden.participants[0].memberId, riya.id);
  const edited = await service.patchExpense(repo, code, "admin-secret", before.id, { ...base, version: before.version });
  assert.equal(edited.occurredAt, before.occurredAt);
  await assert.rejects(service.addExpense(repo, code, "admin-secret", { ...base, occurredAt: "not a date" }), /time/i);
  assert.equal((await repo.tripByCode(code))!.id, trip.id);
});

it("rejects a departure that would leave an automatic expense with no participants", async () => {
  const { repo, code, member, riya } = await fixture();
  const day = today();
  await service.addExpense(repo, code, "admin-secret", { title: "Tomorrow", amount: "10", category: "food", occurredOn: addDays(day, 1), paidByMemberId: member.id });
  await service.patchMember(repo, code, "admin-secret", member.id, { leftDay: day });
  await assert.rejects(service.patchMember(repo, code, "admin-secret", riya.id, { leftDay: day }), /nobody to split/i);
  assert.equal((await repo.memberById(riya.id))!.leftDay, null);
  assert.equal(buildLedger(await service.snapshotByCode(repo, code)).totalPaise, 1000);
});

it("serves a join preview without reading private trip data", async () => {
  const { repo, code } = await fixture();
  const unexpected = async (): Promise<never> => { throw new Error("private data read"); };
  repo.expenses = repo.stops = repo.activity = unexpected;
  for (const key of [null, "unrelated-device"]) {
    const view = await service.readTripView(repo, code, key);
    assert.equal(view.members.length, 2);
    assert.equal(view.me, null);
    assert.deepEqual(view.expenses, []);
    assert.equal(view.ledger.totalPaise, 0);
  }
});

it("uses the trip currency in expense history and exact-split feedback", async () => {
  const { repo, code, member } = await fixture();
  await service.patchTrip(repo, code, "admin-secret", { currency: "USD" });
  const bill = { title: "Lunch", category: "food" as const, amount: "10", occurredOn: "2026-01-02", paidByMemberId: member.id };
  await service.addExpense(repo, code, "admin-secret", bill);
  const history = await repo.activity(member.tripId);
  assert.ok(history.some((entry) => entry.summary.includes("Lunch · $10")));
  await assert.rejects(service.addExpense(repo, code, "admin-secret", {
    ...bill, splitMode: "exact", exactAmounts: { [member.id]: "9" },
  }), /\$9, not \$10/);
});
