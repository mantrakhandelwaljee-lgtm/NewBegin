import type { NextRequest } from "next/server";
import { route, sessionKeyOf } from "@/lib/api";
import { SESSION_COOKIE } from "@/lib/session";
import { getRepo } from "@/lib/store";

/** Revoke this browser's memberships before clearing its cookie; other devices retain access. */
export async function DELETE(request: NextRequest) {
  return route(async () => {
    const key = sessionKeyOf(request);
    if (key) await getRepo().revokeSession(key);
    return { ok: true };
  }).then((response) => {
    if (!response.ok) return response;
    response.cookies.set({
      name: SESSION_COOKIE, value: "", httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0,
    });
    return response;
  });
}
