import { createCipheriv, createDecipheriv, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ApiError, badRequest } from "./errors";
import { signingSecret } from "./session";
import type { Repo } from "./store";
import type { Member } from "./types";

const deriveKey = promisify(scrypt);

export const PIN_RE = /^\d{4}$/;
export const MAX_PIN_FAILS = 5;
export const PIN_LOCK_MS = 5 * 60 * 1000;

/**
 * The hash verifies a rejoin; this sealed copy lets the owner see their own PIN again.
 * AES-GCM keeps a database dump from handing out everyone's rejoin token.
 */
let cachedSecret: string | undefined;
let encryptionKey: Buffer | undefined;

function pinKey(): Buffer {
  const secret =
    process.env.NODE_ENV === "production"
      ? signingSecret()
      : process.env.SESSION_SECRET ?? "tripsplit-dev-pin";
  if (!encryptionKey || cachedSecret !== secret) {
    encryptionKey = scryptSync(secret, "tripsplit-pin-v1", 32);
    cachedSecret = secret;
  }
  return encryptionKey;
}

/** Seals a 4-digit PIN with AES-256-GCM so only the owner can recover it from server state. */
export function sealPin(pin: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", pinKey(), iv);
  const body = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64")).join(".");
}

/** Decrypts a sealed PIN for its owner; returns null if missing or tampered. */
export function openPin(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  try {
    const parts = sealed.split(".");
    if (parts.length !== 3) return null;
    const [iv, tag, body] = parts.map((part) => Buffer.from(part, "base64"));
    if (iv.length !== 12 || tag.length !== 16) return null;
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

/** Validates a 4-digit PIN and builds its stored hash and sealed recovery payload. */
export async function pinFields(tripId: string, name: string, pin: string) {
  const clean = requirePin(pin);
  return { pinHash: (await hashPin(tripId, name, clean)).toString("hex"), pinSealed: sealPin(clean) };
}

/** Constant-time verification of a member's 4-digit PIN. */
export async function pinMatches(member: Member, tripId: string, name: string, pin: string): Promise<boolean> {
  if (!member.pinHash) return false;
  const candidate = await hashPin(tripId, name, pin);
  const stored = Buffer.from(member.pinHash, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

/** Validates that a PIN is exactly 4 numeric digits. */
export function requirePin(value: unknown): string {
  const pin = String(value ?? "").trim();
  if (!PIN_RE.test(pin)) throw badRequest("Your PIN has to be 4 digits");
  return pin;
}

/** Rejects rejoin attempts while a member's PIN lockout window is active. */
export function assertNotLocked(member: Member): void {
  if (!member.lockedUntil) return;
  const until = new Date(member.lockedUntil).getTime();
  if (Number.isFinite(until) && until > Date.now()) {
    const seconds = Math.ceil((until - Date.now()) / 1000);
    throw new ApiError(429, `Too many wrong PINs. Try again in ${seconds}s`);
  }
}

/** A 4-digit PIN is 10,000 guesses; without a counter it is a formality. */
export async function noteFailedPin(repo: Repo, member: Member): Promise<void> {
  const failed = (member.failedPins ?? 0) + 1;
  if (failed >= MAX_PIN_FAILS) {
    await repo.updateMember(member.id, {
      failedPins: 0,
      lockedUntil: new Date(Date.now() + PIN_LOCK_MS).toISOString(),
    });
    return;
  }
  await repo.updateMember(member.id, { failedPins: failed });
}

/** Public member fields exclude every credential and PIN limiter field. */
export function publicMember<T extends Member>(member: T): T {
  const {
    pinHash: _pinHash,
    pinSealed: _pinSealed,
    anonKey: _anonKey,
    altKeys: _altKeys,
    failedPins: _failedPins,
    lockedUntil: _lockedUntil,
    ...rest
  } = member;
  return rest as T;
}

/** Redacts private credential and limiter fields across a member list. */
export function publicMembers<T extends Member>(members: T[]): T[] {
  return members.map((member) => publicMember(member));
}
