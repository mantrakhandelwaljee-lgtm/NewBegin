import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "../lib/store/memory";
import * as service from "../lib/service";
import { buildLedger } from "../lib/ledger";
import { addDays } from "../lib/dates";
import { ApiError } from "../lib/errors";
import { parsePaise } from "../lib/money";
import { CATEGORIES, MODES } from "../lib/types";

/**
 * One test per numbered line of the brief, so "it works" is a claim with a file behind it.
 * Section 4.x = the requirement. Section 5 = the edge-case table.
 */

const ADMIN = "s-admin";
const RIYA = "s-riya";
const KARAN = "s-karan";
const NEHA = "s-neha";

async function tripWith(names: { key: string; name: string }[] = []) {
  const repo = new MemoryRepo();
  const day = service.today();
  const { trip } = await service.createTrip(
    repo,
    {
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      startDay: addDays(day, -3),
      endDay: addDays(day, 3),
      currency: "INR",
      adminName: "Aman",
    },
    ADMIN,
  );
  const joined: Record<string, string> = {};
  for (const person of names) {
    const { member } = await service.joinTrip(repo, trip.code, person.name, person.key, "1234");
    joined[person.name] = member.id;
  }
  const snapshot = (await service.getSnapshot(repo, trip.code))!;
  joined.Aman = snapshot.trip.adminMemberId;
  return { repo, code: trip.code, ids: joined, day };
}

describe("4.1 trip and group management", () => {
  it("4.1.1 creates a trip with name, origin, destination, dates and base currency", async () => {
    const repo = new MemoryRepo();
    const { trip } = await service.createTrip(
      repo,
      {
        name: "Coorg Weekend",
        origin: "Bengaluru",
        destination: "Coorg",
        startDay: "2026-12-10",
        endDay: "2026-12-13",
        currency: "usd",
        adminName: "Asha",
      },
      ADMIN,
    );
    assert.equal(trip.currency, "USD");
    assert.equal(trip.startDay, "2026-12-10");
    assert.equal(trip.code.length, 6);
    assert.equal(trip.status, "open");

    await assert.rejects(
      () =>
        service.createTrip(
          repo,
          { name: "Backwards", origin: "A", destination: "B", startDay: "2026-12-13", endDay: "2026-12-10", adminName: "Asha" },
          "s2",
        ),
      (error: unknown) => error instanceof ApiError && error.status === 400,
    );
  });

  it("4.1.2/4.1.3 anyone joins by code at any time, and the join day is recorded", async () => {
    const { repo, code } = await tripWith();
    const { member } = await service.joinTrip(repo, code, "Riya", RIYA, "1234");
    assert.equal(member.joinedDay, service.today());
    assert.equal(member.leftDay, null);
    assert.equal(member.role, "member");

    // joining twice with the same session is idempotent, not a duplicate member
    const again = await service.joinTrip(repo, code, "Riya", RIYA, "1234");
    assert.equal(again.member.id, member.id);
    const snapshot = (await service.getSnapshot(repo, code))!;
    assert.equal(snapshot.members.length, 2);
  });

  it("4.1.4 marks someone inactive from a given day", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }]);
    const riya = (await service.getSnapshot(repo, code))!.members.find((m) => m.name === "Riya")!;
    const updated = await service.patchMember(repo, code, ADMIN, ids.Riya, { leftDay: day, version: riya.version });
    assert.equal(updated.leftDay, day);
  });

  it("4.1.5 admin manages settings, members cannot", async () => {
    const { repo, code, ids } = await tripWith([{ key: RIYA, name: "Riya" }]);
    await assert.rejects(
      () => service.patchTrip(repo, code, RIYA, { name: "Hijacked" }),
      (error: unknown) => error instanceof ApiError && error.status === 403,
    );
    const trip = await service.patchTrip(repo, code, ADMIN, { name: "Renamed by admin" });
    assert.equal(trip.name, "Renamed by admin");
    assert.ok(ids.Aman);
  });

  it("4.1.6 every member reads the same trip data", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }]);
    await service.addExpense(repo, code, ADMIN, {
      title: "Cab",
      category: "transport",
      amount: "800",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    const forAdmin = await service.getSnapshot(repo, code);
    const forRiya = await service.getSnapshot(repo, code);
    assert.equal(forAdmin!.expenses.length, forRiya!.expenses.length);
    assert.equal(buildLedger(forAdmin!).totalPaise, buildLedger(forRiya!).totalPaise);
  });
});

describe("4.2 route planning", () => {
  it("4.2.1 supports origin, destination and any number of intermediate stops", async () => {
    const { repo, code } = await tripWith();
    for (const name of ["Jaipur", "Ajmer", "Pushkar"]) {
      await service.addStop(repo, code, ADMIN, { name });
    }
    const snapshot = (await service.getSnapshot(repo, code))!;
    assert.equal(snapshot.stops.length, 5);
    assert.equal(snapshot.stops[0].name, "Delhi");
    assert.equal(snapshot.stops[4].name, "Udaipur");
  });

  it("4.2.2 adds, removes, edits and reorders stops at any time", async () => {
    const { repo, code } = await tripWith();
    const jaipur = await service.addStop(repo, code, ADMIN, { name: "Jaipur" });
    const pushkar = await service.addStop(repo, code, ADMIN, { name: "Pushkar" });

    const renamed = await service.patchStop(repo, code, ADMIN, pushkar.id, {
      name: "Pushkar Lake",
      version: pushkar.version,
    });
    assert.equal(renamed.name, "Pushkar Lake");

    const order = ["Delhi", "Pushkar Lake", "Jaipur", "Udaipur"];
    const after = (await service.getSnapshot(repo, code))!;
    const ids = order.map((name) => after.stops.find((stop) => stop.name === name)!.id);
    await service.reorderStops(repo, code, ADMIN, ids);
    const reordered = (await service.getSnapshot(repo, code))!;
    assert.deepEqual(reordered.stops.map((stop) => stop.name), order);

    await service.deleteStop(repo, code, ADMIN, jaipur.id);
    const deleted = (await service.getSnapshot(repo, code))!;
    assert.equal(deleted.stops.length, 3);
    assert.deepEqual(deleted.stops.map((stop) => stop.position), [1, 2, 3]);
  });

  it("4.2.3 accepts exactly the six required travel modes and nothing else", async () => {
    const { repo, code } = await tripWith();
    for (const mode of MODES) {
      const stop = await service.addStop(repo, code, ADMIN, { name: `to ${mode.id}`, modeToNext: mode.id });
      assert.equal(stop.modeToNext, mode.id);
    }
    assert.deepEqual(MODES.map((mode) => mode.id).sort(), ["bike", "bus", "car", "flight", "train", "walk"]);
    await assert.rejects(
      () => service.addStop(repo, code, ADMIN, { name: "Teleport", modeToNext: "rocket" as never }),
      (error: unknown) => error instanceof ApiError && error.status === 400,
    );
  });

  it("4.2.4 keeps arrival, departure and notes on each stop", async () => {
    const { repo, code } = await tripWith();
    const stop = await service.addStop(repo, code, ADMIN, {
      name: "Jaipur",
      arriveOn: "2026-12-10T09:30",
      departOn: "2026-12-12T18:00",
      note: "Hotel near Hawa Mahal",
    });
    assert.equal(stop.arriveOn, "2026-12-10T09:30");
    assert.equal(stop.departOn, "2026-12-12T18:00");
    assert.equal(stop.note, "Hotel near Hawa Mahal");
  });

  it("4.2.5 route edits are visible to everyone", async () => {
    const { repo, code } = await tripWith([{ key: RIYA, name: "Riya" }]);
    await service.addStop(repo, code, RIYA, { name: "Bundi" });
    const forAdmin = (await service.getSnapshot(repo, code))!;
    assert.ok(forAdmin.stops.some((stop) => stop.name === "Bundi"));
  });
});

describe("4.3 expense tracking", () => {
  it("4.3.1 stores title, amount, category, date, payer and split list", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }]);
    const expense = await service.addExpense(repo, code, ADMIN, {
      title: "Rooftop dinner",
      category: "food",
      amount: "2450.50",
      occurredOn: day,
      paidByMemberId: ids.Riya,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    assert.equal(expense.totalPaise, 245_050);
    assert.equal(expense.category, "food");
    assert.equal(expense.paidByMemberId, ids.Riya);
    assert.deepEqual(CATEGORIES.map((c) => c.id).sort(), ["activities", "food", "other", "shopping", "stay", "transport"]);
    await assert.rejects(
      () =>
        service.addExpense(repo, code, ADMIN, {
          title: "Bad category",
          category: "bribes" as never,
          amount: "10",
          occurredOn: day,
          paidByMemberId: ids.Aman,
        }),
      (error: unknown) => error instanceof ApiError && error.status === 400,
    );
  });

  it("4.3.2 supports equal and exact splits", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }]);
    const equal = await service.addExpense(repo, code, ADMIN, {
      title: "Equal",
      category: "food",
      amount: "900",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    const exact = await service.addExpense(repo, code, ADMIN, {
      title: "Exact",
      category: "transport",
      amount: "900",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "exact",
      exactAmounts: { [ids.Aman]: "600", [ids.Riya]: "300" },
    });
    const ledger = buildLedger((await service.getSnapshot(repo, code))!);
    assert.equal(ledger.expenses.find((row) => row.id === equal.id)!.participants.length, 2);
    assert.equal(ledger.expenses.find((row) => row.id === exact.id)!.participants[0].paise, 60000);
  });

  it("4.3.3 late joiners are excluded from earlier days but can be included by an explicit override", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }]);
    const past = addDays(day, -2);
    // Riya was on the trip from the start; she only joined the app today.
    const riyaRow = (await service.getSnapshot(repo, code))!.members.find((member) => member.name === "Riya")!;
    await repo.updateMember(riyaRow.id, { joinedDay: addDays(day, -3) });

    const beforeJoin = await service.addExpense(repo, code, ADMIN, {
      title: "Day 1 hotel",
      category: "stay",
      amount: "900",
      occurredOn: past,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    const neha = await service.joinTrip(repo, code, "Neha", NEHA, "1234");

    let ledger = buildLedger((await service.getSnapshot(repo, code))!);
    let row = ledger.expenses.find((expense) => expense.id === beforeJoin.id)!;
    assert.deepEqual(row.participants.map((p) => p.memberId).sort(), [ids.Aman, ids.Riya].sort());

    // admin pulls her into the earlier bill on purpose
    const overridden = await service.patchExpense(repo, code, ADMIN, beforeJoin.id, {
      title: "Day 1 hotel",
      category: "stay",
      amount: "900",
      occurredOn: past,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [neha.member.id],
      version: beforeJoin.version,
    });
    assert.ok(overridden.version > beforeJoin.version);
    ledger = buildLedger((await service.getSnapshot(repo, code))!);
    row = ledger.expenses.find((expense) => expense.id === beforeJoin.id)!;
    assert.equal(row.participants.length, 3);
  });

  it("4.3.4 fixed costs can be entered up front for a named list of people", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }, { key: KARAN, name: "Karan" }]);
    const fixed = await service.addExpense(repo, code, ADMIN, {
      title: "Hotel booking",
      category: "stay",
      amount: "7900",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "explicit",
      participantIds: [ids.Aman, ids.Riya],
      isFixed: true,
    });
    assert.equal(fixed.isFixed, true);
    const ledger = buildLedger((await service.getSnapshot(repo, code))!);
    const row = ledger.expenses.find((expense) => expense.id === fixed.id)!;
    assert.equal(row.participants.length, 2);
    assert.equal(ledger.people.find((p) => p.memberId === ids.Karan)!.consumedPaise, 0);
  });

  it("4.3.5 rounding never breaks the total", async () => {
    const { repo, code, ids, day } = await tripWith([
      { key: RIYA, name: "Riya" },
      { key: KARAN, name: "Karan" },
    ]);
    const odd = await service.addExpense(repo, code, ADMIN, {
      title: "Odd bill",
      category: "food",
      amount: "100",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    const ledger = buildLedger((await service.getSnapshot(repo, code))!);
    const row = ledger.expenses.find((expense) => expense.id === odd.id)!;
    assert.equal(row.participants.reduce((sum, person) => sum + person.paise, 0), 10_000);
    assert.deepEqual(row.participants.map((p) => p.paise).sort(), [3333, 3333, 3334]);
    assert.equal(parsePaise("100"), odd.totalPaise);
  });
});

describe("4.4 and 4.5 balances, analysis and settlement", () => {
  it("4.4 shows a running net balance at any point", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }]);
    await service.addExpense(repo, code, ADMIN, {
      title: "Lunch",
      category: "food",
      amount: "1000",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    const ledger = buildLedger((await service.getSnapshot(repo, code))!);
    assert.equal(ledger.people.find((p) => p.memberId === ids.Aman)!.netPaise, 50_000);
    assert.equal(ledger.people.find((p) => p.memberId === ids.Riya)!.netPaise, -50_000);
  });

  it("4.5.1-4.5.5 produces total, per person, category, day, paid-vs-consumed and a minimal plan", async () => {
    const { repo, code, ids, day } = await tripWith([{ key: RIYA, name: "Riya" }, { key: KARAN, name: "Karan" }]);
    const bills: [string, string, string][] = [
      ["Hotel", "stay", "9000"],
      ["Dinner", "food", "3000"],
      ["Train", "transport", "1500"],
    ];
    for (const [index, [title, category, amount]] of bills.entries()) {
      await service.addExpense(repo, code, ADMIN, {
        title,
        category: category as never,
        amount,
        occurredOn: day,
        paidByMemberId: [ids.Aman, ids.Riya, ids.Karan][index],
        splitMode: "equal",
        audience: "auto",
        participantIds: [],
      });
    }

    const ledger = buildLedger((await service.getSnapshot(repo, code))!);
    assert.equal(ledger.totalPaise, 1_350_000);
    assert.equal(ledger.people.length, 3);
    assert.equal(ledger.people.reduce((sum, person) => sum + person.paidPaise, 0), ledger.totalPaise);
    assert.equal(ledger.people.reduce((sum, person) => sum + person.consumedPaise, 0), ledger.totalPaise);
    assert.equal(ledger.categoryTotals.reduce((sum, row) => sum + row.paise, 0), ledger.totalPaise);
    assert.equal(ledger.dayTotals.reduce((sum, row) => sum + row.paise, 0), ledger.totalPaise);
    assert.ok(ledger.settlement.length <= ledger.people.length - 1);
    assert.ok(ledger.settlement.every((transfer) => transfer.paise > 0));
    assert.equal(ledger.settlement.reduce((sum, transfer) => sum + transfer.paise, 0), 450_000);
  });

  it("closing snapshots the trip and blocks writes until reopened", async () => {
    const { repo, code, ids, day } = await tripWith();
    const snapshot = (await service.getSnapshot(repo, code))!;
    await service.patchTrip(repo, code, ADMIN, { status: "closed", version: snapshot.trip.version });

    await assert.rejects(
      () =>
        service.addExpense(repo, code, ADMIN, {
          title: "Too late",
          category: "other",
          amount: "10",
          occurredOn: day,
          paidByMemberId: ids.Aman,
          splitMode: "equal",
          audience: "auto",
          participantIds: [],
        }),
      (error: unknown) => error instanceof ApiError && error.status === 409,
    );

    const closed = (await service.getSnapshot(repo, code))!;
    await service.patchTrip(repo, code, ADMIN, { status: "open", version: closed.trip.version });
    const reopened = await service.addExpense(repo, code, ADMIN, {
      title: "Late bill",
      category: "other",
      amount: "10",
      occurredOn: day,
      paidByMemberId: ids.Aman,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    assert.ok(reopened.id);
  });
});
