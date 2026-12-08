import type { NextRequest } from "next/server";
import { readJson, route, sessionKeyFor } from "@/lib/api";
import { deleteStop, patchStop, type StopPatch } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string; stopId: string }> };

export async function PATCH(req: NextRequest, context: Context) {
  const { code, stopId } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<StopPatch>(req);
    const stop = await patchStop(getRepo(), code, key, stopId, body);
    return { stop };
  }, key);
}

export async function DELETE(req: NextRequest, context: Context) {
  const { code, stopId } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const stops = await deleteStop(getRepo(), code, key, stopId);
    return { stops };
  }, key);
}
