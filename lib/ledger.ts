import { settlementPlan } from "./settlement";
import type {
  Category,
  Day,
  ExpenseLedgerRow,
  ExpenseWithLinks,
  Ledger,
  Member,
  PersonLedger,
  Snapshot,
  Transfer,
} from "./types";

export type { ExpenseLedgerRow, Ledger, PersonLedger, Transfer };

/**
 * The ledger is a pure function over a snapshot. Nothing here touches a database,
 * a clock, or `fetch`. That is deliberate: the whole Section 5 edge-case table is
 * testable without a browser, and money never depends on the order rows came back.
 */

/** Membership is an interval: both ends inclusive, so a Day-4 joiner pays for Day 4. */
export function activeOn(member: Member, day: Day, occurredAt?: string | null): boolean {
  if (member.joinedDay > day) return false;
  if (member.leftDay !== null && day > member.leftDay) return false;
  // The creator is a participant from the trip's start, even if they entered
  // a historical trip later. Date-only expenses keep the inclusive-day rule.
  if (occurredAt && member.role !== "admin" && member.joinedDay === day &&
      Date.parse(occurredAt) < Date.parse(member.joinedAt)) return false;
  return true;
}

/** Stable order used for the rounding remainder, so every client agrees to the paisa. */
export function bySeniority(a: Member, b: Member): number {
  if (a.joinedDay !== b.joinedDay) return a.joinedDay < b.joinedDay ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}

/** Split an integer amount of paise across n people without losing a single paisa. */
export function splitEqual(totalPaise: number, count: number): number[] {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error("amount must be a non-negative integer number of paise");
  }
  if (count <= 0) return [];
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

/**
 * Split by weight, using the largest remainder so the parts still add up to the total.
 * A 2:1:1 split of 100 paise gives 50/25/25; of 101 it gives 51/25/25, never 100.99.
 */
export function splitShares(totalPaise: number, weights: number[]): number[] {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error("amount must be a non-negative integer number of paise");
  }
  if (weights.length === 0) return [];
  const clean = weights.map((w) => (Number.isFinite(w) && w > 0 ? Math.floor(w) : 0));
  const totalWeight = clean.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) return clean.map(() => 0);

  const denominator = BigInt(totalWeight);
  const numerators = clean.map((weight) => BigInt(totalPaise) * BigInt(weight));
  const out = numerators.map((value) => Number(value / denominator));
  let remainder = totalPaise - out.reduce((sum, value) => sum + value, 0);
  const order = numerators.map((value, index) => ({ index, remainder: value % denominator }))
    .sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (let i = 0; remainder > 0; i += 1, remainder -= 1) out[order[i % order.length].index] += 1;
  return out;
}

/**
 * Who shares this expense.
 * - audience "auto": everyone active on the expense day, plus explicit includes, minus explicit excludes.
 * - audience "explicit": exactly the people marked include, whoever they are.
 */
export function resolveParticipants(
  expense: ExpenseWithLinks,
  members: Member[],
): Member[] {
  const includes = new Set(
    expense.participants.filter((p) => p.role === "include").map((p) => p.memberId),
  );
  const excludes = new Set(
    expense.participants.filter((p) => p.role === "exclude").map((p) => p.memberId),
  );

  if (expense.audience === "explicit") {
    return members.filter((m) => includes.has(m.id)).sort(bySeniority);
  }

  const chosen = new Map<string, Member>();
  for (const member of members) {
    if (activeOn(member, expense.occurredOn, expense.occurredAt)) chosen.set(member.id, member);
  }
  for (const member of members) {
    if (includes.has(member.id)) chosen.set(member.id, member);
  }
  for (const member of members) {
    if (excludes.has(member.id)) chosen.delete(member.id);
  }
  return [...chosen.values()].sort(bySeniority);
}

export function shareMap(
  expense: ExpenseWithLinks,
  members: Member[],
): Map<string, number> {
  const participants = resolveParticipants(expense, members);
  const shares = new Map<string, number>();

  if (expense.splitMode === "exact") {
    let sum = 0;
    for (const link of expense.participants) {
      if (link.role !== "include") continue;
      const paise = link.paise ?? 0;
      shares.set(link.memberId, paise);
      sum += paise;
    }
    if (sum !== expense.totalPaise) {
      throw new Error(
        `exact split for "${expense.title}" adds to ${sum} paise, not ${expense.totalPaise}`,
      );
    }
    return shares;
  }

  if (expense.splitMode === "shares") {
    const weights = participants.map((member) => {
      const link = expense.participants.find(
        (row) => row.memberId === member.id && row.role === "include",
      );
      return link?.weight ?? 1;
    });
    const amounts = splitShares(expense.totalPaise, weights);
    participants.forEach((member, index) => shares.set(member.id, amounts[index]));
    return shares;
  }

  const amounts = splitEqual(expense.totalPaise, participants.length);
  participants.forEach((member, index) => shares.set(member.id, amounts[index]));
  return shares;
}

/** Compatibility helper for callers that only need the payments. */
export function settle(net: Map<string, number>) { return settlementPlan(net).payments; }

export function buildLedger(snapshot: Snapshot): Ledger {
  const { trip, members, expenses } = snapshot;
  const paid = new Map<string, number>();
  const consumed = new Map<string, number>();
  const memberById = new Map(members.map((member) => [member.id, member]));
  for (const member of members) {
    paid.set(member.id, 0);
    consumed.set(member.id, 0);
  }

  const rows: ExpenseLedgerRow[] = [];
  const categoryTotals = new Map<Category, number>();
  const dayTotals = new Map<Day, number>();

  for (const expense of [...expenses].sort((a, b) =>
    a.occurredOn === b.occurredOn ? (a.id < b.id ? -1 : 1) : (a.occurredOn < b.occurredOn ? -1 : 1),
  )) {
    const shares = shareMap(expense, members);
    if (!memberById.has(expense.paidByMemberId) ||
        [...shares].some(([id, value]) => !memberById.has(id) || !Number.isSafeInteger(value) || value < 0) ||
        [...shares.values()].reduce((sum, value) => sum + value, 0) !== expense.totalPaise) {
      throw new Error(`Invalid allocation for "${expense.title}"`);
    }
    const payer = memberById.get(expense.paidByMemberId);
    const paidByName = payer ? payer.name : "Someone who left";

    paid.set(expense.paidByMemberId, (paid.get(expense.paidByMemberId) ?? 0) + expense.totalPaise);

    const participants = [...shares.entries()]
      .map(([memberId, paise]) => ({
        memberId,
        name: memberById.get(memberId)?.name ?? "Unknown",
        paise,
      }))
      .sort((a, b) => b.paise - a.paise || (a.memberId < b.memberId ? -1 : 1));

    for (const [memberId, paise] of shares) {
      consumed.set(memberId, (consumed.get(memberId) ?? 0) + paise);
    }

    rows.push({
      id: expense.id,
      title: expense.title,
      category: expense.category,
      occurredOn: expense.occurredOn,
      totalPaise: expense.totalPaise,
      paidByName,
      paidByMemberId: expense.paidByMemberId,
      isFixed: expense.isFixed,
      splitMode: expense.splitMode,
      participants,
    });

    categoryTotals.set(expense.category, (categoryTotals.get(expense.category) ?? 0) + expense.totalPaise);
    dayTotals.set(expense.occurredOn, (dayTotals.get(expense.occurredOn) ?? 0) + expense.totalPaise);
  }

  const net = new Map<string, number>();
  const people: PersonLedger[] = members
    .map((member) => {
      const paidPaise = paid.get(member.id) ?? 0;
      const consumedPaise = consumed.get(member.id) ?? 0;
      net.set(member.id, paidPaise - consumedPaise);
      return {
        memberId: member.id,
        name: member.name,
        role: member.role,
        joinedDay: member.joinedDay,
        leftDay: member.leftDay,
        paidPaise,
        consumedPaise,
        netPaise: paidPaise - consumedPaise,
      };
    })
    .sort((a, b) => {
      if (a.joinedDay !== b.joinedDay) return a.joinedDay < b.joinedDay ? -1 : 1;
      if (a.name !== b.name) return a.name < b.name ? -1 : 1;
      return a.memberId < b.memberId ? -1 : 1;
    });

  const totalPaise = rows.reduce((sum, row) => sum + row.totalPaise, 0);
  const netSum = people.reduce((sum, person) => sum + person.netPaise, 0);
  if (netSum !== 0) {
    throw new Error(`ledger does not balance: net sum is ${netSum} paise`);
  }

  const plan = settlementPlan(net);
  return {
    totalPaise,
    settlementOptimal: plan.optimal,
    people,
    settlement: plan.payments
      .map((transfer) => ({
        fromMemberId: transfer.from,
        fromName: memberById.get(transfer.from)?.name ?? "Unknown",
        toMemberId: transfer.to,
        toName: memberById.get(transfer.to)?.name ?? "Unknown",
        paise: transfer.paise,
      }))
      .filter((transfer) => transfer.paise > 0),
    expenses: rows,
    categoryTotals: [...categoryTotals.entries()]
      .map(([category, paise]) => ({ category, paise }))
      .sort((a, b) => b.paise - a.paise),
    dayTotals: [...dayTotals.entries()]
      .map(([day, paise]) => ({ day, paise }))
      .sort((a, b) => (a.day < b.day ? -1 : 1)),
  };
}

/** Everyone who owes or is owed money, for the balances tab. */
export function balancesOf(ledger: Ledger): PersonLedger[] {
  return ledger.people.filter((p) => p.paidPaise !== 0 || p.consumedPaise !== 0);
}
