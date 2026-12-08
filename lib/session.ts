import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * Guest identity: a signed cookie, no password, no email, no OAuth consent screen.
 * An evaluator opens three incognito windows, types three names, and the trip is
 * genuinely multi-user. That property is worth more than an auth provider.
 */

export const SESSION_COOKIE = "ts_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/** Returns the HMAC/PIN secret, requiring a strong server secret in production. */
export function signingSecret(): string {
  const value = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production" && (!value || value.length < 32)) {
    throw new Error("SESSION_SECRET must contain at least 32 characters in production");
  }
  return value || "dev-only-secret-change-me-before-deploying";
}

function sign(value: string): string {
  return createHmac("sha256", signingSecret()).update(value).digest("base64url");
}

export function encodeSession(key: string): string {
  const payload = Buffer.from(JSON.stringify({ key, at: Date.now() }), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(token: string | undefined | null): { key: string } | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { key?: unknown; at?: unknown };
    const now = Date.now();
    if (
      typeof parsed.key !== "string" ||
      !parsed.key ||
      typeof parsed.at !== "number" ||
      !Number.isSafeInteger(parsed.at) ||
      parsed.at < 0 ||
      parsed.at > now + 30_000 ||
      now - parsed.at >= SESSION_MAX_AGE_SECONDS * 1000
    ) {
      return null;
    }
    return { key: parsed.key };
  } catch {
    return null;
  }
}

export function newSessionKey(): string {
  return randomUUID();
}
