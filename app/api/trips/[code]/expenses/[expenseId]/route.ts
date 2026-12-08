import type { NextRequest } from "next/server";
import { readJson, requireVersion, route, sessionKeyFor } from "@/lib/api";
import { deleteExpense, patchExpense, type ExpenseInput } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string; expenseId: string }> };

export async function PATCH(req: NextRequest, context: Context) {
  const { code, expenseId } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<ExpenseInput & { version?: number }>(req);
    requireVersion(body.version);
    const expense = await patchExpense(getRepo(), code, key, expenseId, body);
    return { expense };
  }, key);
}

export async function DELETE(req: NextRequest, context: Context) {
  const { code, expenseId } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<{ version?: number }>(req);
    requireVersion(body.version);
    await deleteExpense(getRepo(), code, key, expenseId, body.version);
    return { ok: true };
  }, key);
}
