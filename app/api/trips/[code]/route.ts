import type { NextRequest } from "next/server";
import { readJson, requireVersion, route, sessionKeyFor, sessionKeyOf } from "@/lib/api";
import { memberFor, outsiderView, patchTrip, snapshotByCode, withLedger, type TripPatch } from "@/lib/service";
import { getRepo } from "@/lib/store";

type Context = { params: Promise<{ code: string }> };

export async function GET(req: NextRequest, context: Context) {
  const { code } = await context.params;
  const key = sessionKeyOf(req);
  return route(async () => {
    const repo = getRepo();
    const snapshot = await snapshotByCode(repo, code);
    const me = key ? await memberFor(repo, code, key) : null;
    if (!me) return outsiderView(snapshot);
    const activity = await repo.activity(snapshot.trip.id, 60);
    return { ...withLedger(snapshot, me), activity };
  });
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
