import { createHmac } from "node:crypto";
import { it } from "node:test";
import assert from "node:assert/strict";
import { decodeSession, encodeSession, SESSION_MAX_AGE_SECONDS } from "../lib/session";

function signed(payload: object) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", process.env.SESSION_SECRET || "dev-only-secret-change-me-before-deploying").update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

it("accepts current signed sessions and rejects expired, future, malformed, or tampered sessions", () => {
  const now = Date.now();
  assert.deepEqual(decodeSession(encodeSession("member-key")), { key: "member-key" });
  assert.deepEqual(decodeSession(signed({ key: "member-key", at: now - (SESSION_MAX_AGE_SECONDS - 60) * 1000 })), { key: "member-key" });
  assert.equal(decodeSession(signed({ key: "member-key", at: now - SESSION_MAX_AGE_SECONDS * 1000 })), null);
  assert.deepEqual(decodeSession(signed({ key: "member-key", at: now + 10_000 })), { key: "member-key" });
  assert.equal(decodeSession(signed({ key: "member-key", at: -1 })), null);
  assert.equal(decodeSession(signed({ key: "member-key", at: now + 60_000 })), null);
  assert.equal(decodeSession(signed({ key: "member-key" })), null);
  assert.equal(decodeSession(signed({ key: "member-key", at: "now" })), null);
  assert.equal(decodeSession(`${signed({ key: "member-key", at: now })}x`), null);
});
