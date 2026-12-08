import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildLedger, splitEqual, splitShares, type Ledger } from "../lib/ledger";
import { buildDemo } from "../lib/seed";
import type { Category, ExpenseWithLinks, Member, Snapshot } from "../lib/types";
import { formatPaise, parsePaise } from "../lib/money";

const TRIP_ID = "t1";

function member(id: string, name: string, joinedDay: string, leftDay: string | null = null): Member {
  return { id, tripId: TRIP_ID, name, anonKey: id, joinedDay, joinedAt: `${joinedDay}T09:00:00.000Z`, leftDay, upiId: null, role: "member", version: 1 };
}

let counter = 0;
function expense(
  paidBy: string,
  totalPaise: number,
  occurredOn: string,
  options: Partial<ExpenseWithLinks> & {
    include?: { memberId: string; paise?: number; weight?: number }[];
    exclude?: string[];
    category?: Category;
  } = {},
): ExpenseWithLinks {
  counter += 1;
  const id = `e${counter}`;
  const participants = [
    ...(options.include ?? []).map((row, index) => ({
      id: `${id}-i${index}`,
      expenseId: id,
      memberId: row.memberId,
      paise: row.paise ?? null,
      weight: row.weight ?? 1,
      role: "include" as const,
    })),
    ...(options.exclude ?? []).map((memberId, index) => ({
      id: `${id}-x${index}`,
      expenseId: id,
      memberId,
      paise: null,
      weight: 1,
      role: "exclude" as const,
    })),
  ];
  return {
    id,
    tripId: TRIP_ID,
    title: `expense ${id}`,
    category: options.category ?? "food",
    totalPaise,
    occurredOn,
    paidByMemberId: paidBy,
    splitMode: options.splitMode ?? "equal",
    audience: options.audience ?? (options.include ? "explicit" : "auto"),
    isFixed: false,
    note: null,
    version: 1,
    createdAt: `${occurredOn}T12:00:00.000Z`,
    participants,
  };
}

function snapshot(members: Member[], expenses: ExpenseWithLinks[]): Snapshot {
  return {
    trip: {
      id: TRIP_ID, code: "TEST", name: "Test trip", origin: "A", destination: "B",
      startDay: "2026-11-01", endDay: "2026-11-10", currency: "INR",
      status: "open", adminMemberId: members[0].id, version: 1, createdAt: "2026-11-01T00:00:00.000Z",
    },
    members,
    stops: [],
    expenses,
  };
}

function person(ledger: Ledger, id: string) {
  const found = ledger.people.find((p) => p.memberId === id);
  if (!found) throw new Error(`no person ${id}`);
  return found;
}

describe("rounding", () => {
  it("splits ₹100 three ways without losing a paisa", () => {
    assert.deepEqual(splitEqual(10_000, 3), [3334, 3333, 3333]);
    assert.deepEqual(splitEqual(100, 3), [34, 33, 33]);
    assert.deepEqual(splitEqual(0, 3), [0, 0, 0]);
  });

  it("always sums to the total, for every awkward amount", () => {
    for (let total = 0; total <= 5_000; total += 7) {
      for (let count = 1; count <= 7; count += 1) {
        const parts = splitEqual(total, count);
        assert.equal(parts.length, count);
        assert.equal(parts.reduce((a, b) => a + b, 0), total);
        assert.ok(Math.max(...parts) - Math.min(...parts) <= 1);
      }
    }
  });

  it("parses and formats money as integer paise", () => {
    assert.equal(parsePaise("1,250.5"), 125_050);
    assert.equal(parsePaise("₹72,400"), 7_240_000);
    assert.throws(() => parsePaise("12.345"));
    assert.equal(formatPaise(7_240_000), "₹72,400");
    assert.equal(formatPaise(33_334), "₹333.34");
  });
});

describe("Section 5 edge cases", () => {
  it("1. mid-trip join: Neha is not charged for the hotel or the Day 2 dinner", () => {
    const ledger = buildLedger(buildDemo("RAJASTHAN", "2026-11-18"));
    const neha = person(ledger, "m_neha");
    const aman = person(ledger, "m_aman");

    assert.equal(neha.joinedDay, "2026-11-18");
    assert.equal(neha.consumedPaise, 30_000); // Day 4 scooter only
    assert.equal(aman.consumedPaise, 410_000);
    assert.equal(ledger.totalPaise, 1_260_000);
    assert.equal(ledger.people.reduce((sum, p) => sum + p.netPaise, 0), 0);

    const dinner = ledger.expenses.find((row) => row.id === "e_dinner")!;
    assert.deepEqual(dinner.participants.map((p) => p.memberId).sort(), ["m_aman", "m_karan", "m_riya"]);
  });

  it("2. early leave: a leaver pays nothing after their exit day, and becomes a creditor", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const karan = member("m_karan", "Karan", "2026-11-01", "2026-11-03");
    const neha = member("m_neha", "Neha", "2026-11-04");
    const ledger = buildLedger(
      snapshot([aman, karan, neha], [
        expense("m_aman", 300_000, "2026-11-01"), // hotel, Aman + Karan
        expense("m_karan", 400_000, "2026-11-02"), // dinner, Aman + Karan
        expense("m_aman", 100_000, "2026-11-05"), // after Karan left, Aman + Neha
      ]),
    );

    assert.equal(person(ledger, "m_karan").consumedPaise, 350_000);
    assert.equal(person(ledger, "m_karan").netPaise, 50_000);
    assert.equal(person(ledger, "m_neha").consumedPaise, 50_000);
    assert.deepEqual(ledger.settlement, [
      { fromMemberId: "m_neha", fromName: "Neha", toMemberId: "m_karan", toName: "Karan", paise: 50_000 },
    ]);
  });

  it("3. partial split: only the people in the split are affected", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const riya = member("m_riya", "Riya", "2026-11-01");
    const neha = member("m_neha", "Neha", "2026-11-01");
    const ledger = buildLedger(
      snapshot([aman, riya, neha], [
        // Aman and Riya only: Neha's balance must stay untouched by this one.
        expense("m_aman", 300_000, "2026-11-01", { include: [{ memberId: "m_aman" }, { memberId: "m_riya" }] }),
        expense("m_riya", 60_000, "2026-11-02", { include: [{ memberId: "m_riya" }, { memberId: "m_neha" }] }),
      ]),
    );

    assert.equal(person(ledger, "m_aman").consumedPaise, 150_000);
    assert.equal(person(ledger, "m_riya").consumedPaise, 180_000);
    assert.equal(person(ledger, "m_neha").consumedPaise, 30_000);
    assert.equal(ledger.totalPaise, 360_000);
  });

  it("4. self-pay: your own share is never owed back to you", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const riya = member("m_riya", "Riya", "2026-11-01");
    const ledger = buildLedger(snapshot([aman, riya], [expense("m_aman", 300_000, "2026-11-01")]));

    assert.equal(person(ledger, "m_aman").netPaise, 150_000);
    assert.equal(person(ledger, "m_riya").netPaise, -150_000);
    assert.equal(ledger.settlement.length, 1);
    assert.equal(ledger.settlement[0].fromMemberId, "m_riya");
    assert.equal(ledger.settlement.some((t) => t.fromMemberId === "m_aman"), false);
  });

  it("5. uneven amounts: totals match exactly and remainders are deterministic", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const karan = member("m_karan", "Karan", "2026-11-01");
    const riya = member("m_riya", "Riya", "2026-11-01");
    const ledger = buildLedger(snapshot([riya, karan, aman], [expense("m_aman", 10_000, "2026-11-01")]));

    const shares = ledger.expenses[0].participants;
    assert.equal(shares.reduce((sum, row) => sum + row.paise, 0), 10_000);
    // seniority order is Aman, Karan, Riya: the extra paisa goes to Aman
    assert.equal(shares.find((row) => row.memberId === "m_aman")!.paise, 3334);
    assert.equal(shares.find((row) => row.memberId === "m_karan")!.paise, 3333);
    assert.equal(shares.find((row) => row.memberId === "m_riya")!.paise, 3333);
  });

  it("6. circular debts collapse to at most n-1 transfers", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const b = member("m_b", "Bela", "2026-11-01");
    const c = member("m_c", "Chirag", "2026-11-01");
    const ledger = buildLedger(
      snapshot([aman, b, c], [
        expense("m_aman", 300, "2026-11-01", { include: [{ memberId: "m_b" }, { memberId: "m_c" }] }),
        expense("m_b", 100, "2026-11-02", { include: [{ memberId: "m_c" }] }),
        expense("m_c", 50, "2026-11-03", { include: [{ memberId: "m_aman" }] }),
      ]),
    );

    assert.equal(person(ledger, "m_aman").netPaise, 250);
    assert.equal(person(ledger, "m_b").netPaise, -50);
    assert.equal(person(ledger, "m_c").netPaise, -200);
    assert.equal(ledger.settlement.length, 2);
    assert.equal(ledger.settlement.reduce((sum, t) => sum + t.paise, 0), 250);
  });

  it("refuses an exact split whose parts do not add up", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const riya = member("m_riya", "Riya", "2026-11-01");
    const bad = expense("m_aman", 10_000, "2026-11-01", {
      splitMode: "exact",
      include: [{ memberId: "m_aman", paise: 4_000 }, { memberId: "m_riya", paise: 5_000 }],
    });
    assert.throws(() => buildLedger(snapshot([aman, riya], [bad])), /adds to 9000/);
  });

  it("splits by weight without losing a paisa", () => {
    assert.deepEqual(splitShares(10_000, [2, 1, 1]), [5_000, 2_500, 2_500]);
    assert.deepEqual(splitShares(10_001, [2, 1, 1]), [5_001, 2_500, 2_500]);
    assert.deepEqual(splitShares(1_000, [3, 2]), [600, 400]);
    assert.deepEqual(splitShares(100, [1, 1, 1]), [34, 33, 33]);
    assert.deepEqual(splitShares(0, [5, 5]), [0, 0]);
    assert.deepEqual(splitShares(500, [0, 0]), [0, 0]);

    for (let total = 1; total < 400; total += 7) {
      const weights = [1, 2, 3, 5, 7];
      const parts = splitShares(total, weights);
      assert.equal(parts.reduce((sum, value) => sum + value, 0), total, `total ${total}`);
      assert.equal(parts.every((value) => value >= 0), true);
    }
  });

  it("charges a weighted expense in proportion on the ledger", () => {
    const aman = member("m_aman", "Aman", "2026-11-01");
    const riya = member("m_riya", "Riya", "2026-11-01");
    const karan = member("m_karan", "Karan", "2026-11-01");
    const weighted = expense("m_aman", 90_000, "2026-11-02", {
      splitMode: "shares",
      include: [
        { memberId: "m_aman", weight: 2 },
        { memberId: "m_riya", weight: 1 },
        { memberId: "m_karan", weight: 1 },
      ],
    });
    const ledger = buildLedger(snapshot([aman, riya, karan], [weighted]));
    assert.equal(person(ledger, "m_aman").consumedPaise, 45_000);
    assert.equal(person(ledger, "m_riya").consumedPaise, 22_500);
    assert.equal(person(ledger, "m_karan").consumedPaise, 22_500);
    assert.equal(ledger.totalPaise, 90_000);
    assert.equal(ledger.people.reduce((sum, row) => sum + row.netPaise, 0), 0);
  });

  it("keeps the demo trip balanced and settles it in three transfers", () => {
    const ledger = buildLedger(buildDemo("RAJASTHAN", "2026-11-18"));
    assert.equal(ledger.settlement.length, 3);
    assert.equal(ledger.settlement.every((t) => t.toMemberId === "m_aman"), true);
    assert.equal(ledger.totalPaise, 1_260_000);
    assert.equal(person(ledger, "m_neha").netPaise, -30_000);
    assert.equal(person(ledger, "m_aman").netPaise, 490_000);
  });
});
