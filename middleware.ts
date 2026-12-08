import { NextResponse, type NextRequest } from "next/server";
import { mutationAllowed } from "./lib/request-policy";

export function middleware(request: NextRequest) {
  if (!mutationAllowed(request)) {
    return NextResponse.json({ error: "This request must come from the TripSplit app." }, { status: 403, headers: { "cache-control": "no-store" } });
  }
  return NextResponse.next();
}
export const config = { matcher: "/api/:path*" };
