import type { NextRequest } from "next/server";
import { readJson, requireVersion, route, sessionKeyFor, sessionKeyOf } from "@/lib/api";
import { patchTrip, readTripView, type TripPatch } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string }> };

export async function GET(req: NextRequest, context: Context) {
  const { code } = await context.params;
  const key = sessionKeyOf(req);
  return route(() => readTripView(getRepo(), code, key));
}

export async function PATCH(req: NextRequest, context: Context) {
  const { code } = await context.params;
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<TripPatch>(req);
    requireVersion(body.version);
    const trip = await patchTrip(getRepo(), code, key, body);
    return { trip };
  }, key);
}
