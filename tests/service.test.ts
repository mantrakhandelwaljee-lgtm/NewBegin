import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "../lib/store/memory";
import * as service from "../lib/service";
import { ApiError } from "../lib/errors";
import { buildLedger } from "../lib/ledger";
import { addDays } from "../lib/dates";

const ADMIN = "session-admin";
const RIYA = "session-riya";
const NEHA = "session-neha";

async function freshTrip() {
  const repo = new MemoryRepo();
  const { trip } = await service.createTrip(
    repo,
    {
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      startDay: "2026-11-14",
      endDay: "2026-11-19",
      adminName: "Aman",
    },
    ADMIN,
  );
  const riya = await service.joinTrip(repo, trip.code, "Riya", RIYA, "1234");
  return { repo, trip, code: trip.code, riya: riya.member };
}

describe("concurrent edits (Section 5, row 7)", () => {
  it("rejects a stale write with a 409 instead of silently overwriting", async () => {
    const { repo, code } = await freshTrip();
    const expense = await service.addExpense(repo, code, ADMIN, {
      title: "Dinner",
      category: "food",
      amount: "2400",
      occurredOn: "2026-11-15",
      paidByMemberId: (await service.getSnapshot(repo, code))!.trip.adminMemberId,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });

    // Two browsers both start from version 1.
    await service.patchExpense(repo, code, ADMIN, expense.id, {
      title: "Dinner (Aman)",
      category: "food",
      amount: "2400",
      occurredOn: "2026-11-15",
      paidByMemberId: expense.paidByMemberId,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
      version: 1,
    });

    await assert.rejects(
      () =>
        service.patchExpense(repo, code, RIYA, expense.id, {
          title: "Dinner (Riya)",
          category: "food",
          amount: "2400",
          occurredOn: "2026-11-15",
          paidByMemberId: expense.paidByMemberId,
          splitMode: "equal",
          audience: "auto",
          participantIds: [],
          version: 1,
        }),
      (error: unknown) => error instanceof ApiError && error.status === 409,
    );

    const snapshot = (await service.getSnapshot(repo, code))!;
    assert.equal(snapshot.expenses.length, 1);
    assert.equal(snapshot.expenses[0].title, "Dinner (Aman)");
  });
});

describe("route editing (Section 5, rows 8 and 9)", () => {
  it("inserts a stop in the middle without disturbing the rest of the route", async () => {
    const { repo, code } = await freshTrip();
    const pushkar = await service.addStop(repo, code, ADMIN, { name: "Pushkar" });
    const snapshot = (await service.getSnapshot(repo, code))!;
    assert.deepEqual(snapshot.stops.map((stop) => stop.name), ["Delhi", "Pushkar", "Udaipur"]);
    const jaipur = snapshot.stops[0];

    const ajmer = await service.addStop(repo, code, ADMIN, {
      name: "Ajmer",
      afterStopId: jaipur.id,
      modeToNext: "bus",
    });

    const after = (await service.getSnapshot(repo, code))!;
    assert.deepEqual(
      after.stops.map((stop) => stop.name),
      ["Delhi", "Ajmer", "Pushkar", "Udaipur"],
    );
    assert.equal(after.stops[0].modeToNext, "train");
    assert.equal(after.stops.find((stop) => stop.id === ajmer.id)!.position, 2);
    assert.equal(after.stops.find((stop) => stop.id === pushkar.id)!.position, 3);
    assert.equal(after.stops.find((stop) => stop.id === jaipur.id)!.position, 1);
  });

  it("saves a changed travel mode and nothing about money moves", async () => {
    const { repo, code } = await freshTrip();
    const snapshot = (await service.getSnapshot(repo, code))!;
    const delhi = snapshot.stops[0];
    assert.equal(delhi.modeToNext, "train");

    await service.patchStop(repo, code, RIYA, delhi.id, { modeToNext: "flight", version: delhi.version });
    const after = (await service.getSnapshot(repo, code))!;
    assert.equal(after.stops[0].modeToNext, "flight");
    assert.equal(after.stops[0].name, "Delhi");
    assert.equal(after.expenses.length, 0);
  });
});

describe("home page trip list", () => {
  it("lists only the trips this session actually belongs to", async () => {
    const { repo, code } = await freshTrip();
    const mine = await repo.tripsBySession(ADMIN);
    const riyas = await repo.tripsBySession(RIYA);
    const strangers = await repo.tripsBySession("session-nobody");

    assert.equal(mine.length, 1);
    assert.equal(mine[0].code, code);
    assert.equal(riyas.length, 1);
    assert.equal(riyas[0].code, code);
    assert.equal(strangers.length, 0);
  });
});

describe("joining twice with a PIN", () => {
  it("re-attaches the same traveller instead of creating a duplicate", async () => {
    const { repo, code, trip } = await freshTrip();
    const first = await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    const membersAfterFirst = (await repo.members(trip.id)).length;
    const again = await service.joinTrip(repo, code, "Meera", "device-b", "4821");
    assert.equal(again.member.id, first.member.id);
    assert.equal(again.rejoined, true);
    assert.equal((await repo.members(trip.id)).length, membersAfterFirst);
  });

  it("keeps the first device signed in after a rejoin from another device", async () => {
    const { repo, code } = await freshTrip();
    const first = await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    await service.joinTrip(repo, code, "Meera", "device-b", "4821");

    const a = await service.memberFor(repo, code, "device-a");
    const b = await service.memberFor(repo, code, "device-b");
    assert.equal(a?.id, first.member.id);
    assert.equal(b?.id, first.member.id);
    assert.equal((await repo.tripsBySession("device-b")).length, 1);
  });

  it("reveals the PIN to its owner and nobody else", async () => {
    const { repo, code } = await freshTrip();
    const joined = await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    const snapshot = await service.snapshotByCode(repo, code);

    const asMeera = service.withLedger(snapshot, await repo.memberById(joined.member.id));
    assert.equal(asMeera.myPin, "4821");
    assert.equal(JSON.stringify(asMeera).includes("pinSealed"), false);

    const asStranger = service.withLedger(snapshot, null);
    assert.equal(asStranger.myPin, null);
  });

  it("switches seats when a signed-in member enters another name", async () => {
    const { repo, code, trip } = await freshTrip();
    const meera = await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    assert.equal((await service.memberFor(repo, code, "device-a"))?.id, meera.member.id);

    // same browser, someone else's credentials
    const switched = await service.joinTrip(repo, code, "Zoya", "device-a", "9090");
    assert.equal(switched.switched, true);
    assert.equal(switched.member.name, "Zoya");

    const now = await service.memberFor(repo, code, "device-a");
    assert.equal(now?.name, "Zoya");

    // the seat they left is still on the trip, waiting for its PIN
    const all = await repo.members(trip.id);
    assert.equal(all.some((m) => m.name === "Meera"), true);
    // admin + Riya (joined by freshTrip) + Meera + Zoya
    assert.equal(all.length, 4);
  });

  it("gives every demo trip the same 1234 PIN", async () => {
    const repo = new MemoryRepo();
    const demo = await service.cloneDemo(repo, "device-demo");
    const member = await service.memberFor(repo, demo.trip.code, "device-demo");
    const snapshot = await service.snapshotByCode(repo, demo.trip.code);
    assert.equal(service.withLedger(snapshot, member).myPin, "1234");

    // and it really is the way back in
    const back = await service.joinTrip(repo, demo.trip.code, demo.member.name, "device-new", "1234");
    assert.equal(back.member.id, demo.member.id);

    // the sandbox is labelled, and its members can be paid
    assert.equal(snapshot.trip.isDemo, true);
    assert.equal(snapshot.members.every((m) => m.upiId === "example@upi"), true);
  });

  it("refuses the name when the PIN is wrong", async () => {
    const { repo, code } = await freshTrip();
    await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    await assert.rejects(() => service.joinTrip(repo, code, "Meera", "device-c", "0000"), /PIN does not match/);
  });

  it("needs exactly four digits", async () => {
    const { repo, code } = await freshTrip();
    await assert.rejects(() => service.joinTrip(repo, code, "Meera", "device-a", "12"), /4 digits/);
  });

  it("never sends the PIN hash to the client", async () => {
    const { repo, code } = await freshTrip();
    await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    const snapshot = await service.snapshotByCode(repo, code);
    const viewer = service.withLedger(snapshot, null);
    assert.equal(JSON.stringify(viewer).includes("pinHash"), false);
  });

  it("lets an admin remove a member who never touched money, and refuses once they have", async () => {
    const { repo, code, trip, riya } = await freshTrip();
    const ghost = await service.joinTrip(repo, code, "Ghost", "device-g", "1111");
    await service.removeMember(repo, code, ADMIN, ghost.member.id);
    assert.equal((await repo.members(trip.id)).some((m) => m.id === ghost.member.id), false);

    await service.addExpense(repo, code, ADMIN, {
      title: "Dinner", category: "food", amount: "600", occurredOn: "2026-11-15",
      paidByMemberId: riya.id, splitMode: "equal",
    });
    await assert.rejects(() => service.removeMember(repo, code, ADMIN, riya.id), /last day/);
  });
});

describe("security", () => {
  it("hides the money from someone who only holds the code", async () => {
    const { repo, code } = await freshTrip();
    await service.addExpense(repo, code, ADMIN, {
      title: "Secret dinner", category: "food", amount: "5000", occurredOn: "2026-11-15",
      paidByMemberId: (await repo.members((await repo.tripByCode(code))!.id))[0].id, splitMode: "equal",
    });
    const snapshot = await service.snapshotByCode(repo, code);
    const outsider = service.outsiderView(snapshot);

    const json = JSON.stringify(outsider);
    assert.equal(json.includes("Secret dinner"), false);
    assert.equal(json.includes("5000"), false);
    assert.equal(outsider.ledger.totalPaise, 0);
    assert.equal(outsider.expenses.length, 0);
    assert.equal(outsider.stops.length, 0);
    assert.equal(outsider.me, null);
    // names are public on the join screen, so they survive
    assert.equal(outsider.members.length, snapshot.members.length);
    assert.equal(outsider.members.every((m) => m.upiId === null), true);
  });

  it("locks a name after five wrong PINs", async () => {
    const { repo, code } = await freshTrip();
    await service.joinTrip(repo, code, "Meera", "device-a", "4821");

    for (let i = 0; i < 5; i += 1) {
      await assert.rejects(() => service.joinTrip(repo, code, "Meera", `device-${i}`, "0000"), /PIN does not match/);
    }
    // the sixth attempt is refused before the PIN is even compared
    await assert.rejects(() => service.joinTrip(repo, code, "Meera", "device-z", "0000"), /Too many wrong PINs/);
    // and the right PIN waits too
    await assert.rejects(() => service.joinTrip(repo, code, "Meera", "device-y", "4821"), /Too many wrong PINs/);
  });

  it("forgets failures after a correct PIN", async () => {
    const { repo, code } = await freshTrip();
    await service.joinTrip(repo, code, "Meera", "device-a", "4821");
    for (let i = 0; i < 3; i += 1) {
      await assert.rejects(() => service.joinTrip(repo, code, "Meera", `wrong-${i}`, "0000"), /PIN does not match/);
    }
    const ok = await service.joinTrip(repo, code, "Meera", "device-b", "4821");
    assert.equal(ok.member.name, "Meera");
    const after = (await repo.members((await repo.tripByCode(code))!.id)).find((m) => m.name === "Meera");
    assert.equal(after?.failedPins ?? 0, 0);
  });

  it("refuses to touch an expense that belongs to another trip", async () => {
    const { repo, code, trip } = await freshTrip();
    const other = await service.createTrip(
      repo,
      { name: "Other", origin: "A", destination: "B", startDay: "2026-11-14", endDay: "2026-11-16", adminName: "Sam", adminPin: "1111" },
      "other-admin",
    );
    const members = await repo.members(other.trip.id);
    const theirs = await service.addExpense(repo, other.trip.code, "other-admin", {
      title: "Their bill", category: "food", amount: "300", occurredOn: "2026-11-15",
      paidByMemberId: members[0].id, splitMode: "equal",
    });

    await assert.rejects(
      () => service.patchExpense(repo, code, ADMIN, theirs.id, {
        title: "Hijacked", category: "food", amount: "300", occurredOn: "2026-11-15",
        paidByMemberId: members[0].id,
      }),
      /No such expense/,
    );
    assert.equal((await repo.expenses(trip.id)).length, 0);
  });

  it("refuses writes from someone who is not a member", async () => {
    const { repo, code, trip } = await freshTrip();
    await assert.rejects(
      () => service.addExpense(repo, code, "stranger-session", {
        title: "Nope", category: "food", amount: "100", occurredOn: "2026-11-15",
        paidByMemberId: trip.adminMemberId, splitMode: "equal",
      }),
      /member|Join/i,
    );
    assert.equal((await repo.expenses(trip.id)).length, 0);
  });
});

describe("membership windows", () => {
  it("does not charge a member for days after they left", async () => {
    const { repo, code } = await freshTrip();
    const before = (await service.getSnapshot(repo, code))!;
    const adminId = before.trip.adminMemberId;
    const riyaId = before.members.find((member) => member.name === "Riya")!.id;
    const day = service.today();

    await service.addExpense(repo, code, ADMIN, {
      title: "Hotel",
      category: "stay",
      amount: "3000",
      occurredOn: day,
      paidByMemberId: adminId,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });

    const riya = (await service.getSnapshot(repo, code))!.members.find((member) => member.id === riyaId)!;
    await service.patchMember(repo, code, ADMIN, riyaId, { leftDay: day, version: riya.version });

    await service.addExpense(repo, code, ADMIN, {
      title: "Dinner",
      category: "food",
      amount: "1000",
      occurredOn: addDays(day, 1),
      paidByMemberId: adminId,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });

    const snapshot = (await service.getSnapshot(repo, code))!;
    const ledger = buildLedger(snapshot);
    const riyaRow = ledger.people.find((person) => person.memberId === riyaId)!;
    assert.equal(riyaRow.consumedPaise, 150_000); // only the hotel, not the later dinner
    assert.equal(riyaRow.netPaise, -150_000);
    assert.equal(ledger.people.reduce((sum, person) => sum + person.netPaise, 0), 0);
  });

  it("only the admin can close a trip, and a closed trip refuses new expenses", async () => {
    const { repo, code } = await freshTrip();
    const snapshot = (await service.getSnapshot(repo, code))!;

    await assert.rejects(
      () => service.patchTrip(repo, code, RIYA, { status: "closed" }),
      (error: unknown) => error instanceof ApiError && error.status === 403,
    );

    await service.patchTrip(repo, code, ADMIN, { status: "closed", version: snapshot.trip.version });

    await assert.rejects(
      () =>
        service.addExpense(repo, code, ADMIN, {
          title: "Late bill",
          category: "food",
          amount: "500",
          occurredOn: "2026-11-16",
          paidByMemberId: snapshot.trip.adminMemberId,
          splitMode: "equal",
          audience: "auto",
          participantIds: [],
        }),
      (error: unknown) => error instanceof ApiError && error.status === 409,
    );

    await service.patchTrip(repo, code, ADMIN, { status: "open", version: snapshot.trip.version + 1 });
    const reopened = await service.addExpense(repo, code, ADMIN, {
      title: "Late bill",
      category: "food",
      amount: "500",
      occurredOn: "2026-11-16",
      paidByMemberId: snapshot.trip.adminMemberId,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });
    assert.ok(reopened.id);
  });

  it("a joiner today is charged only from today, and never before", async () => {
    const { repo, code } = await freshTrip();
    const snapshot = (await service.getSnapshot(repo, code))!;
    const neha = await service.joinTrip(repo, code, "Neha", NEHA, "1234");
    assert.equal(neha.member.joinedDay, service.today());

    await service.addExpense(repo, code, ADMIN, {
      title: "Yesterday's dinner",
      category: "food",
      amount: "900",
      occurredOn: "2026-11-15",
      paidByMemberId: snapshot.trip.adminMemberId,
      splitMode: "equal",
      audience: "auto",
      participantIds: [],
    });

    const ledger = buildLedger((await service.getSnapshot(repo, code))!);
    const nehaRow = ledger.people.find((person) => person.memberId === neha.member.id)!;
    assert.equal(nehaRow.consumedPaise, 0);
  });
});
