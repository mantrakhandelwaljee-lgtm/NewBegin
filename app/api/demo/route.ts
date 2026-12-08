import type { NextRequest } from "next/server";
import { route, sessionKeyFor } from "@/lib/api";
import { cloneDemo } from "@/lib/service";
import { getRepo } from "@/lib/store";

/** One click turns the PDF's worked example into the caller's own mutable trip. */
export async function POST(req: NextRequest) {
  const { key } = sessionKeyFor(req);
  return route(async () => {
    const { trip, member } = await cloneDemo(getRepo(), key);
    return { code: trip.code, trip, member };
  }, key);
}
