/**
 * Build a UPI deep link.
 *
 * Encoded by hand on purpose: URLSearchParams writes a space as "+", and several UPI
 * apps reject the whole intent when they see one ("something went wrong"). Everything
 * here is percent-encoded, so spaces become %20.
 */
export function upiLink(input: {
  vpa: string;
  name: string;
  amountPaise?: number;
  note?: string;
  currency?: string;
  ref?: string;
}): string {
  const enc = (value: string) => encodeURIComponent(value);
  const parts = [`pa=${enc(input.vpa)}`, `pn=${enc(input.name)}`, `cu=${enc(input.currency ?? "INR")}`];

  if (input.amountPaise && input.amountPaise > 0) {
    parts.push(`am=${(input.amountPaise / 100).toFixed(2)}`);
  }
  if (input.note) {
    // NPCI caps the note at 50 characters; longer notes are truncated by apps anyway.
    parts.push(`tn=${enc(input.note.slice(0, 45))}`);
  }
  parts.push(`tr=${enc(input.ref ?? `TS${Date.now()}`)}`);

  return `upi://pay?${parts.join("&")}`;
}

/** True on phones, where a upi:// link actually opens an app. */
export function canOpenUpi(): boolean {
  if (typeof navigator === "undefined") return false;
  return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}
