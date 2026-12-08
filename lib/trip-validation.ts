import { isDay } from "./dates";
import { badRequest } from "./errors";
import { cleanName, cleanText } from "./text-input";
import { MODES, type Mode } from "./types";

const STOP_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
const UPI_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const SUPPORTED_CURRENCIES = new Set(["INR", "USD", "EUR", "GBP", "AED", "SGD"]);

export { cleanName, cleanText, isDay };

/** Validates and normalizes a supported 3-letter currency code. */
export function cleanCurrency(value: unknown): string {
  const currency = String(value).toUpperCase();
  if (!SUPPORTED_CURRENCIES.has(currency)) throw badRequest("Choose a supported trip currency");
  return currency;
}

/** Validates an optional UPI Virtual Payment Address (name@bank). */
export function cleanUpi(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (!UPI_RE.test(text)) throw badRequest("That does not look like a UPI ID (name@bank)");
  return text.toLowerCase();
}

/** Validates an optional stop-to-stop travel mode. */
export function cleanMode(value: unknown): Mode | null {
  if (value === null || value === undefined || value === "") return null;
  if (!MODES.some((mode) => mode.id === value)) throw badRequest("Unknown travel mode");
  return value as Mode;
}

/** Validates an optional YYYY-MM-DDTHH:mm local stop arrival or departure timestamp. */
export function cleanStopTime(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !STOP_TIME_PATTERN.test(value) || !isDay(value.slice(0, 10))) {
    throw badRequest("Use a valid arrival/departure date and time");
  }
  return value;
}

/** Ensures a stop's departure does not precede its arrival. */
export function validateStay(arrival: string | null, departure: string | null): void {
  if (arrival && departure && arrival > departure) throw badRequest("Departure cannot be before arrival");
}

/** Formats integer paise in INR for concise activity log summaries. */
export function money(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
