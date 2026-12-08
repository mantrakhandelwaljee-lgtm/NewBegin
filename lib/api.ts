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

// Leaves room for the largest supported base64 photo plus the expense fields.
const MAX_JSON_BYTES = 2 * 1024 * 1024;

export async function readJson<T>(req: NextRequest): Promise<T> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")?.trim() ?? "")) {
    throw new ApiError(415, "Send this request as application/json");
  }
  const tooLarge = () => new ApiError(413, "This request is too large");
  if (Number(req.headers.get("content-length")) > MAX_JSON_BYTES) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new ApiError(400, "Invalid request body");
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_JSON_BYTES) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
    const value: unknown = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks, size)));
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new ApiError(400, "Invalid request body");
    }
    return value as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Invalid request body");
  } finally {
    reader.releaseLock();
  }
}

/** A client must edit the version it actually read, not silently overwrite it. */
export function requireVersion(version: unknown): asserts version is number {
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
    throw new ApiError(400, "A valid version is required. Refresh and try again.");
  }
}
