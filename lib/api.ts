import { NextResponse, type NextRequest } from "next/server";
import { MoneyError } from "./money";
import { ApiError } from "./errors";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, decodeSession, encodeSession, newSessionKey } from "./session";

export function sessionKeyOf(req: NextRequest): string | null {
  return decodeSession(req.cookies.get(SESSION_COOKIE)?.value)?.key ?? null;
}

/** Returns the existing key, or mints one for a caller who is about to become a member. */
export function sessionKeyFor(req: NextRequest): { key: string; isNew: boolean } {
  const existing = sessionKeyOf(req);
  return existing ? { key: existing, isNew: false } : { key: newSessionKey(), isNew: true };
}

export function jsonResponse(data: unknown, status = 200, sessionKey?: string): NextResponse {
  const response = NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
  if (sessionKey) {
    response.cookies.set({
      name: SESSION_COOKIE,
      value: encodeSession(sessionKey),
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
  }
  return response;
}

export async function route<T>(fn: () => Promise<T>, sessionKey?: string): Promise<NextResponse> {
  try {
    const data = await fn();
    return data instanceof NextResponse ? data : jsonResponse(data, 200, sessionKey);
  } catch (error) {
    if (error instanceof MoneyError) return jsonResponse({ error: error.message }, 400);
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message, ...error.extra },
        { status: error.status, headers: { "cache-control": "no-store" } },
      );
    }
    console.error("[api]", error);
    return NextResponse.json({ error: "Something broke on our side. Try again." }, { status: 500 });
  }
}

export async function readJson<T>(req: NextRequest): Promise<T> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")?.trim() ?? "")) {
    throw new ApiError(415, "Send this request as application/json");
  }
  try {
    const value: unknown = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an object");
    return value as T;
  } catch {
    throw new ApiError(400, "Invalid request body");
  }
}

/** A client must edit the version it actually read, not silently overwrite it. */
export function requireVersion(version: unknown): asserts version is number {
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
    throw new ApiError(400, "A valid version is required. Refresh and try again.");
  }
}
