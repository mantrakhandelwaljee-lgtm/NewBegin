import type { NextRequest } from "next/server";
import { readJson, route, sessionKeyFor, sessionKeyOf } from "@/lib/api";
import { createTrip, type CreateTripInput } from "@/lib/service";
import { getRepo } from "@/lib/store";

/** The trips this browser is already part of, so the home page can offer a way back in. */
export async function GET(req: NextRequest) {
  const key = sessionKeyOf(req);
  return route(async () => {
    if (!key) return { trips: [] };
    const repo = getRepo();
    const trips = await repo.tripsBySession(key);
    const summaries = await Promise.all(
      trips.map(async (trip) => {
        const members = await repo.members(trip.id);
        return {
          code: trip.code,
          name: trip.name,
          origin: trip.origin,
          destination: trip.destination,
          startDay: trip.startDay,
          endDay: trip.endDay,
          status: trip.status,
          currency: trip.currency,
          members: members.length,
        };
      }),
    );
    return { trips: summaries };
  });
}

export async function POST(req: NextRequest) {
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const body = await readJson<Partial<CreateTripInput> & { adminName?: string }>(req);
    const { trip, member } = await createTrip(
      getRepo(),
      {
        name: body.name ?? "",
        origin: body.origin ?? "",
        destination: body.destination ?? "",
        startDay: body.startDay ?? "",
        endDay: body.endDay ?? "",
        currency: body.currency,
        adminName: body.adminName ?? "",
        adminPin: body.adminPin,
      },
      key,
    );
    return { code: trip.code, trip, member };
  }, key);
}
