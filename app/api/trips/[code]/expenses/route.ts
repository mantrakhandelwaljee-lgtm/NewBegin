import type { NextRequest } from "next/server";
import { readJson, route, sessionKeyFor } from "@/lib/api";
import { addExpense, type ExpenseInput } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string }> };

export async function POST(req: NextRequest, context: Context) {
  const { code } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<ExpenseInput>(req);
    const expense = await addExpense(getRepo(), code, key, body);
    return { expense };
  }, key);
}
