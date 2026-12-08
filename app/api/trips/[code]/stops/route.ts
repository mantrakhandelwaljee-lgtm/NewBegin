import type { NextRequest } from "next/server";
import { readJson, route, sessionKeyFor } from "@/lib/api";
import { addStop, reorderStops, type StopInput } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string }> };

export async function POST(req: NextRequest, context: Context) {
  const { code } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<StopInput>(req);
    const stop = await addStop(getRepo(), code, key, body);
    return { stop };
  }, key);
}

export async function PUT(req: NextRequest, context: Context) {
  const { code } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<{ order?: string[]; versions?: Record<string, number> }>(req);
    const stops = await reorderStops(getRepo(), code, key, body.order ?? [], body.versions);
    return { stops };
  }, key);
}
