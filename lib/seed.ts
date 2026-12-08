import { addDays, today } from "./dates";
import type { ExpenseWithLinks, Member, Snapshot, Stop, Trip } from "./types";

/**
 * The PDF's worked example, seeded so an evaluator can mutate a real trip in one click:
 * Delhi → Jaipur → Ajmer (inserted mid-route) → Pushkar → Udaipur, with Neha joining Day 4.
 * Every amount is integer paise and every split is reproducible by `lib/ledger.ts`.
 */
export function buildDemo(code = "RAJASTHAN", anchor = today()): Snapshot {
  const tripId = "demo-trip";
  const start = addDays(anchor, -3);
  const day2 = addDays(anchor, -2);
  const nehaJoin = anchor;
  const end = addDays(anchor, 2);
  const trip: Trip = {
    id: tripId,
    code,
    name: "Rajasthan Trip",
    origin: "Delhi",
    destination: "Udaipur",
    startDay: start,
    endDay: end,
    currency: "INR",
    status: "open",
    adminMemberId: "m_aman",
    version: 1,
    createdAt: `${start}T09:00:00.000Z`,
  };

  const members: Member[] = [
    { id: "m_aman", tripId, name: "Aman", anonKey: "", joinedDay: start, joinedAt: `${start}T10:00:00.000Z`, leftDay: null, upiId: null, role: "admin", version: 1 },
    { id: "m_riya", tripId, name: "Riya", anonKey: "", joinedDay: start, joinedAt: `${start}T10:00:00.000Z`, leftDay: null, upiId: null, role: "member", version: 1 },
    { id: "m_karan", tripId, name: "Karan", anonKey: "", joinedDay: start, joinedAt: `${start}T10:00:00.000Z`, leftDay: null, upiId: null, role: "member", version: 1 },
    { id: "m_neha", tripId, name: "Neha", anonKey: "", joinedDay: nehaJoin, joinedAt: `${nehaJoin}T09:15:00.000Z`, leftDay: null, upiId: null, role: "member", version: 1 },
  ];

  const stops: Stop[] = [
    { id: "s_delhi", tripId, name: "Delhi", position: 1, modeToNext: "train", arriveOn: null, departOn: `${start}T06:00`, note: "Board the 6am train from New Delhi station.", version: 1 },
    { id: "s_jaipur", tripId, name: "Jaipur", position: 2, modeToNext: "car", arriveOn: `${start}T12:30`, departOn: `${addDays(start, 2)}T08:00`, note: "Hotel check-in, dinner at Handi.", version: 1 },
    { id: "s_ajmer", tripId, name: "Ajmer", position: 3, modeToNext: "bus", arriveOn: `${addDays(start, 2)}T10:30`, departOn: `${addDays(start, 2)}T15:00`, note: "Added on Day 3 — a quick stop at the dargah.", version: 1 },
    { id: "s_pushkar", tripId, name: "Pushkar", position: 4, modeToNext: "bus", arriveOn: `${addDays(start, 2)}T17:00`, departOn: `${anchor}T09:00`, note: "Camel ride at sunset.", version: 1 },
    { id: "s_udaipur", tripId, name: "Udaipur", position: 5, modeToNext: null, arriveOn: `${anchor}T14:00`, departOn: null, note: "Last dinner by the lake.", version: 1 },
  ];

  const expenses: ExpenseWithLinks[] = [
    { id: "e_hotel", tripId, title: "Jaipur hotel booking", category: "stay", totalPaise: 900_000,
      occurredOn: start, paidByMemberId: "m_aman", splitMode: "equal", audience: "explicit", isFixed: true,
      note: "Prepaid hotel for the three original travellers.", version: 1, createdAt: `${start}T13:00:00.000Z`,
      participants: ["m_aman", "m_riya", "m_karan"].map((memberId, i) => ({ id: `hotel-${i}`, expenseId: "e_hotel", memberId, paise: null, weight: 1, role: "include" as const })) },
    { id: "e_dinner", tripId, title: "Dinner in Jaipur", category: "food", totalPaise: 240_000,
      occurredOn: day2, paidByMemberId: "m_riya", splitMode: "equal", audience: "auto", isFixed: false,
      note: "Day 2: Neha has not joined yet.", version: 1, createdAt: `${day2}T20:00:00.000Z`, participants: [] },
    { id: "e_scooter", tripId, title: "Scooter rental", category: "transport", totalPaise: 120_000,
      occurredOn: nehaJoin, paidByMemberId: "m_karan", splitMode: "equal", audience: "auto", isFixed: false,
      note: "Day 4: shared by all four travellers.", version: 1, createdAt: `${nehaJoin}T10:00:00.000Z`, participants: [] },
  ];

  return { trip, members, stops, expenses };
}
