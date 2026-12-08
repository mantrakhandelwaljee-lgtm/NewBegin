import { createCipheriv, createDecipheriv, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { badRequest } from "./errors";
import { signingSecret } from "./session";
import type { Member } from "./types";

const deriveKey = promisify(scrypt);

export const PIN_RE = /^\d{4}$/;

/**
 * The hash verifies a rejoin; this sealed copy lets the owner see their own PIN again.
 * AES-GCM keeps a database dump from handing out everyone's rejoin token.
 */
let encryptionKey: Buffer | undefined;
function pinKey() {
  // Preserve existing sealed PINs. Validate production configuration at request time.
  if (!encryptionKey) {
    const secret = process.env.NODE_ENV === "production" ? signingSecret() : process.env.SESSION_SECRET ?? "tripsplit-dev-pin";
    encryptionKey = scryptSync(secret, "tripsplit-pin-v1", 32);
  }
  return encryptionKey;
}

function sealPin(pin: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", pinKey(), iv);
  const body = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64")).join(".");
}

export function openPin(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  try {
    const [iv, tag, body] = sealed.split(".").map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", pinKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

async function hashPin(tripId: string, name: string, pin: string) {
  const derived = await deriveKey(pin, `${tripId}|${name.trim().toLowerCase()}`, 32);
  return derived as Buffer;
}

export async function pinFields(tripId: string, name: string, pin: string) {
  const clean = requirePin(pin);
  return { pinHash: (await hashPin(tripId, name, clean)).toString("hex"), pinSealed: sealPin(clean) };
}

export async function pinMatches(member: Member, tripId: string, name: string, pin: string) {
  if (!member.pinHash) return false;
  const candidate = await hashPin(tripId, name, pin);
  const stored = Buffer.from(member.pinHash, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

export function requirePin(value: unknown): string {
  const pin = String(value ?? "").trim();
  if (!PIN_RE.test(pin)) throw badRequest("Your PIN has to be 4 digits");
  return pin;
}
