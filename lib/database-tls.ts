import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Remote PostgreSQL connections must authenticate the TLS peer, not just encrypt traffic. */
export function databaseTls(connectionUrl: string, setting?: string): false | { rejectUnauthorized: true; ca?: string } {
  const host = new URL(connectionUrl).hostname.toLowerCase();
  const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  if (setting === "false" && !local) throw new Error("DATABASE_SSL=false is allowed only for a loopback database");
  if (local && setting !== "true") return false;
  // Public root downloaded from Supabase's dashboard link; never disable verification.
  const supabase = host.endsWith(".pooler.supabase.com") || /^db\.[a-z0-9]+\.supabase\.co$/.test(host);
  return supabase ? { rejectUnauthorized: true, ca: readFileSync(join(process.cwd(), "db/supabase-root.crt"), "utf8") } : { rejectUnauthorized: true };
}
