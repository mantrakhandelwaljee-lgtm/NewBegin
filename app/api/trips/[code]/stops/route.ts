import type { NextRequest } from "next/server";
import { readJson, requireVersion, route, sessionKeyFor } from "@/lib/api";
import { ApiError } from "@/lib/errors";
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
    if (!body.versions || typeof body.versions !== "object" || Array.isArray(body.versions) || !Array.isArray(body.order)) {
      throw new ApiError(400, "Route order and versions are required. Refresh and try again.");
    }
    for (const id of body.order) requireVersion(body.versions[id]);
    const stops = await reorderStops(getRepo(), code, key, body.order ?? [], body.versions);
    return { stops };
  }, key);
}
