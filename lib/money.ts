export class MoneyError extends Error {}

/** Parses "1,234.5" or 1234.5 into integer paise. Rejects anything finer than a paisa. */
export function parsePaise(input: string | number): number {
  if (typeof input !== "string" && typeof input !== "number") throw new MoneyError("Enter a numeric amount");
  const raw = typeof input === "number" ? String(input) : input.trim().replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new MoneyError("Enter an amount like 1250 or 1250.50");
  }
  const [whole, fraction = ""] = raw.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) throw new MoneyError("That amount is too large");
  return paise;
}

export function formatPaise(paise: number, currency = "INR"): string {
  const value = paise / 100;
  const whole = paise % 100 === 0;
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(whole ? 0 : 2)}`;
  }
}

/** Formats integer minor units as a plain decimal string suitable for number inputs. */
export function paiseToInput(paise: number): string {
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}
