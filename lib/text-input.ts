import { badRequest } from "./errors";

export function cleanName(raw: unknown, label = "name"): string {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 1) throw badRequest(`Please enter a ${label}`);
  if (name.length > 40) throw badRequest(`That ${label} is too long`);
  return name;
}

export function cleanText(raw: unknown, max = 400): string | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  return text.slice(0, max);
}
