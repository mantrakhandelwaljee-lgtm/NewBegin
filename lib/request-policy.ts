/** Browser mutations must come from this origin; non-browser API clients may omit Origin. */
export function mutationAllowed(request: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) return true;
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin && origin !== "null"; }
  catch { return false; }
}
