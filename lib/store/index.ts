import { MemoryRepo } from "./memory";
import { PgRepo } from "./pg";
import type { Repo } from "./repo";

/**
 * Next compiles each route into its own module instance in dev, so the dev store
 * has to live on globalThis or the demo trip would vanish between two requests.
 */
const globalRef = globalThis as typeof globalThis & { __tripsplitRepo?: Repo };

/**
 * Postgres in production, memory in local dev. The memory store makes `npm run dev`
 * work with zero setup, and refuses to exist in a deployed build so nobody loses data.
 */
export function getRepo(): Repo {
  if (globalRef.__tripsplitRepo) return globalRef.__tripsplitRepo;
  if (process.env.DATABASE_URL) {
    globalRef.__tripsplitRepo = new PgRepo();
  } else if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required in production. See .env.example and db/schema.sql.");
  } else {
    globalRef.__tripsplitRepo = new MemoryRepo();
  }
  return globalRef.__tripsplitRepo;
}

/** Tests construct their own store. */
export function setRepo(repo: Repo): void {
  globalRef.__tripsplitRepo = repo;
}

export type { Repo };
