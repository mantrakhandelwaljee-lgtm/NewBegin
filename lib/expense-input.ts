import { randomUUID } from "node:crypto";
import { isDay } from "./dates";
import { badRequest } from "./errors";
import { activeOn } from "./ledger";
import { formatPaise, parsePaise } from "./money";
import { cleanName, cleanText } from "./text-input";
import { CATEGORIES, type Audience, type Category, type Day, type Expense, type ExpenseWithLinks, type Member, type SplitMode } from "./types";

export interface ExpenseInput {
  photo?: string | null;
  title: string;
  category: Category;
  amount: string | number;
  occurredOn: Day;
  occurredAt?: string | null;
  paidByMemberId: string;
  splitMode?: SplitMode;
  audience?: Audience;
  participantIds?: string[];
  exactAmounts?: Record<string, string | number>;
  /** shares-mode weights per member, e.g. { m1: 2, m2: 1 } */
  shareWeights?: Record<string, string | number>;
  isFixed?: boolean;
  note?: string | null;
}

export function buildExpensePayload(
  currency: string,
  members: Member[],
  input: ExpenseInput,
): { payload: Omit<Expense, "id" | "tripId" | "version" | "createdAt">; participants: ExpenseWithLinks["participants"] } {
  const title = cleanName(input.title, "title");
  if (!CATEGORIES.some((category) => category.id === input.category)) throw badRequest("Pick a category");
  if (!isDay(input.occurredOn)) throw badRequest("Pick a valid expense date");

  let occurredAt: string | null = null;
  if (input.occurredAt != null && input.occurredAt !== "") {
    if (typeof input.occurredAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(input.occurredAt) ||
        !Number.isFinite(Date.parse(input.occurredAt))) throw badRequest("Pick a valid expense time");
    occurredAt = new Date(input.occurredAt).toISOString();
    const tripDay = new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TZ || "Asia/Kolkata" }).format(new Date(occurredAt));
    if (tripDay !== input.occurredOn) throw badRequest("Expense time must fall on its date in the trip timezone");
  }

  let totalPaise: number;
  try { totalPaise = parsePaise(input.amount); } catch (error) {
    throw badRequest(error instanceof Error ? error.message : "Invalid amount");
  }
  if (totalPaise > 2_147_483_647) throw badRequest("Amount exceeds the database limit");
  if (totalPaise <= 0) throw badRequest("An expense has to be more than zero");

  const known = new Set(members.map((member) => member.id));
  if (!known.has(input.paidByMemberId)) throw badRequest("Who paid? Pick a member of this trip");

  const splitMode: SplitMode =
    input.splitMode === "exact" ? "exact" : input.splitMode === "shares" ? "shares" : "equal";

  const base = {
    title, category: input.category, totalPaise, occurredOn: input.occurredOn, occurredAt,
    paidByMemberId: input.paidByMemberId, splitMode, isFixed: Boolean(input.isFixed), note: cleanText(input.note),
  };

  if (splitMode === "exact") {
    const rows = Object.entries(input.exactAmounts ?? {})
      .filter(([, value]) => value !== "" && value !== null && value !== undefined)
      .map(([memberId, value]) => {
        if (!known.has(memberId)) throw badRequest("Exact split includes someone outside the trip");
        const paise = parsePaise(value);
        if (paise < 0) throw badRequest("Shares cannot be negative");
        return { memberId, paise };
      })
      .filter((row) => row.paise > 0);
    const sum = rows.reduce((total, row) => total + row.paise, 0);
    if (rows.length < 1) throw badRequest("Exact split needs at least one person");
    if (sum !== totalPaise) {
      throw badRequest(`Exact shares add up to ${formatPaise(sum, currency)}, not ${formatPaise(totalPaise, currency)}`);
    }
    return {
      payload: { ...base, audience: "explicit" },
      participants: rows.map((row) => ({
        id: randomUUID(),
        expenseId: "",
        memberId: row.memberId,
        paise: row.paise,
        weight: 1,
        role: "include" as const,
      })),
    };
  }

  if (splitMode === "shares") {
    const rows = Object.entries(input.shareWeights ?? {})
      .map(([memberId, value]) => {
        if (!known.has(memberId)) throw badRequest("Weighted split includes someone outside the trip");
        const weight = Number(value);
        if (!Number.isSafeInteger(weight) || weight < 0 || weight > 1_000_000) throw badRequest("Weights must be whole numbers");
        return { memberId, weight };
      })
      .filter((row) => row.weight > 0);
    if (rows.length < 1) throw badRequest("Give at least one person a share");
    return {
      payload: { ...base, audience: "explicit" },
      participants: rows.map((row) => ({
        id: randomUUID(),
        expenseId: "",
        memberId: row.memberId,
        paise: null,
        weight: row.weight,
        role: "include" as const,
      })),
    };
  }

  if (input.participantIds != null && !Array.isArray(input.participantIds)) throw badRequest("Choose participants from this trip");
  const participants = new Set(input.participantIds ?? []);
  for (const memberId of participants) {
    if (!known.has(memberId)) throw badRequest("Split includes someone outside the trip");
  }
  const audience: Audience = input.audience === "explicit" || input.isFixed ? "explicit" : "auto";
  if (input.isFixed && input.audience !== "explicit") {
    for (const person of members) if (activeOn(person, input.occurredOn, occurredAt)) participants.add(person.id);
  }
  if (audience === "explicit" && participants.size < 1) {
    throw badRequest("Choose at least one person for this split");
  }

  return {
    payload: { ...base, audience },
    participants: [...participants].map((memberId) => ({
      id: randomUUID(),
      expenseId: "",
      memberId,
      paise: null,
      weight: 1,
      role: "include" as const,
    })),
  };
}
