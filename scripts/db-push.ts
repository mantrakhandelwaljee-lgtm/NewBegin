import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "../lib/store/pg";

/** Applies db/schema.sql. Safe to re-run: every statement is idempotent. */
async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("Set DATABASE_URL first (see .env.example).");
    process.exit(1);
  }
  const sql = readFileSync(join(process.cwd(), "db", "schema.sql"), "utf8");
  await db().begin((tx) => tx.unsafe(sql));
  console.log("schema applied");
  await db().end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
