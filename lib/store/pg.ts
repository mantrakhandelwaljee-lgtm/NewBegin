import type { PhotoKind } from "../photo-url";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { databaseTls } from "../database-tls";
import { ApiError } from "../errors";
import type { Activity, Expense, ExpenseParticipant, ExpenseWithLinks, Member, Stop, Trip } from "../types";
import type { Patch, PhotoWrite, Repo } from "./repo";

/**
 * Supabase is used here as nothing more than hosted Postgres. Every query runs
 * server-side with a privileged DATABASE_URL. RLS blocks Data API clients;
 * authorization for this connection is enforced by the service layer.
 * The browser only talks to the app's own API routes.
 */

type Row = Record<string, unknown>;

const toSnake = (key: string) => key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
const toCamel = (key: string) => key.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());

function camelRow<T>(row: Row): T {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) out[toCamel(key)] = value;
  return out as T;
}

function snakeRow(row: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) if (value !== undefined) out[toSnake(key)] = value;
  return out;
}

/**
 * Postgres builds a multi-row insert from the first row's columns. When one row has a
 * field another lacks — an admin with a PIN, a joiner without one — the missing cells
 * arrive as `undefined` and postgres.js refuses the whole statement. Give every row the
 * union of the keys, filling the gaps with null.
 */
function alignedRows(rows: Row[]): Row[] {
  if (rows.length <= 1) return rows;
  const columns = new Set<string>();
  for (const row of rows) for (const key of Object.keys(row)) columns.add(key);
  return rows.map((row) => {
    const out: Row = {};
    for (const column of columns) out[column] = row[column] ?? null;
    return out;
  });
}

let client: postgres.Sql | null = null;

export function db(): postgres.Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
    client = postgres(url, {
      prepare: false, // Supabase's transaction pooler rejects prepared statements
      ssl: databaseTls(url, process.env.DATABASE_SSL),
      max: 5,
      idle_timeout: 20,
      // `date` would otherwise come back as a JS Date and serialise as
      // "2026-12-03T00:00:00.000Z" — which breaks <input type="date"> and every
      // day-string comparison in the ledger. Keep the calendar day as text.
      types: {
        date: { to: 1082, from: [1082], serialize: (value: string) => value, parse: (value: string) => value },
        timestamptz: {
          to: 1184,
          from: [1184],
          serialize: (value: string) => value,
          parse: (value: string) => new Date(value).toISOString(),
        },
      },
    });
  }
  return client;
}

export class PgRepo implements Repo {
  constructor(
    private sql: postgres.Sql = db(),
    private inTransaction = false,
    private photoColumns = new Map<PhotoKind, { exists: boolean; checkedAt: number }>(),
  ) {}

  private async hasPhotoColumn(kind: PhotoKind, recheckMissing = false): Promise<boolean> {
    const cached = this.photoColumns.get(kind);
    if (cached && (cached.exists || (!recheckMissing && Date.now() - cached.checkedAt < 30_000))) return cached.exists;
    const [row] = await this.sql<{ exists: boolean }[]>`select exists (
      select 1 from pg_catalog.pg_attribute
      where attrelid = to_regclass(${kind}) and attname = 'photo' and attnum > 0 and not attisdropped
    ) as exists`;
    this.photoColumns.set(kind, { exists: row.exists, checkedAt: Date.now() });
    return row.exists;
  }

  private async requirePhotoColumn(kind: PhotoKind, photo: Buffer | null | undefined) {
    if (photo !== undefined && !(await this.hasPhotoColumn(kind, true))) {
      throw new ApiError(503, "Photo uploads need a database update by the app administrator.");
    }
  }

  private async transact<T>(work: (sql: postgres.Sql) => Promise<T>): Promise<T> {
    if (this.inTransaction) return work(this.sql);
    // A transaction client has the same query helpers; nested work shares this transaction.
    return this.sql.begin((tx) => work(tx as unknown as postgres.Sql)) as Promise<T>;
  }

  async withTrip<T>(code: string, work: (repo: Repo) => Promise<T>): Promise<T> {
    if (this.inTransaction) return work(this);
    return this.transact(async (sql) => {
      await sql`select id from trips where code = ${code.toUpperCase()} for update`;
      return work(new PgRepo(sql, true, this.photoColumns));
    });
  }

  async insertTrip(trip: Trip) {
    await this.sql`insert into trips ${this.sql(snakeRow(trip as unknown as Row))}`;
  }

  async tripByCode(code: string) {
    const rows = await this.sql`select * from trips where code = ${code.toUpperCase()} limit 1`;
    return rows[0] ? camelRow<Trip>(rows[0]) : null;
  }

  async tripById(id: string) {
    const rows = await this.sql`select * from trips where id = ${id} limit 1`;
    return rows[0] ? camelRow<Trip>(rows[0]) : null;
  }

  async tripsBySession(anonKey: string) {
    if (!anonKey) return [];
    const rows = await this.sql`select t.* from trips t
      join trip_members m on m.trip_id = t.id
      where m.anon_key = ${anonKey} or ${anonKey} = any(coalesce(m.alt_keys, '{}'))
      order by t.created_at desc
      limit 30`;
    const seen = new Set<string>();
    const trips: Trip[] = [];
    for (const row of rows) {
      const trip = camelRow<Trip>(row);
      if (!seen.has(trip.id)) {
        seen.add(trip.id);
        trips.push(trip);
      }
    }
    return trips;
  }

  async revokeSession(anonKey: string) {
    if (!anonKey) return;
    await this.transact(async (sql) => {
      // Match the service's trip lock order so logout cannot race an in-flight mutation.
      await sql`select t.id from trips t where exists (
        select 1 from trip_members m where m.trip_id = t.id
          and (m.anon_key = ${anonKey} or ${anonKey} = any(coalesce(m.alt_keys, '{}')))
      ) order by t.id for update`;
      const retired = `retired:${randomUUID()}`;
      await sql`update trip_members set
        anon_key = case when anon_key = ${anonKey} then ${retired} else anon_key end,
        alt_keys = array_remove(coalesce(alt_keys, '{}'), ${anonKey}), version = version + 1
        where anon_key = ${anonKey} or ${anonKey} = any(coalesce(alt_keys, '{}'))`;
    });
  }

  async updateTrip(id: string, patch: Patch<Trip>, expectVersion?: number) {
    const row = snakeRow(patch as unknown as Row);
    if (!Object.keys(row).length) return false;
    const rows = expectVersion === undefined
      ? await this.sql`update trips set ${this.sql(row)} where id = ${id} returning id`
      : await this.sql`update trips set ${this.sql({ ...row, version: expectVersion + 1 })} where id = ${id} and version = ${expectVersion} returning id`;
    return rows.length > 0;
  }

  async members(tripId: string) {
    const rows = await this.sql`select * from trip_members where trip_id = ${tripId} order by joined_day asc, name asc`;
    return rows.map((row) => camelRow<Member>(row));
  }

  async memberById(id: string) {
    const rows = await this.sql`select * from trip_members where id = ${id} limit 1`;
    return rows[0] ? camelRow<Member>(rows[0]) : null;
  }

  async memberByKey(tripId: string, anonKey: string) {
    const rows = await this.sql`select * from trip_members
      where trip_id = ${tripId}
        and (anon_key = ${anonKey} or ${anonKey} = any(coalesce(alt_keys, '{}')))
      limit 1`;
    return rows[0] ? camelRow<Member>(rows[0]) : null;
  }

  async insertMember(member: Member) {
    await this.sql`insert into trip_members ${this.sql(snakeRow(member as unknown as Row))}`;
  }

  async updateMember(id: string, patch: Patch<Member>, expectVersion?: number) {
    const row = snakeRow(patch as unknown as Row);
    if (!Object.keys(row).length) return false;
    const rows = expectVersion === undefined
      ? await this.sql`update trip_members set ${this.sql(row)} where id = ${id} returning id`
      : await this.sql`update trip_members set ${this.sql({ ...row, version: expectVersion + 1 })} where id = ${id} and version = ${expectVersion} returning id`;
    return rows.length > 0;
  }

  async photo(kind: PhotoKind, tripId: string, id: string) {
    if (!(await this.hasPhotoColumn(kind, true))) return null;
    const table = kind === "stops" ? "stops" : "expenses";
    const [row] = await this.sql<{ photo: Buffer | null }[]>`select photo from ${this.sql(table)} where trip_id = ${tripId} and id = ${id}`;
    return row?.photo ?? null;
  }

  async stops(tripId: string) {
    const hasPhoto = await this.hasPhotoColumn("stops") ? this.sql`photo is not null` : this.sql`false`;
    const rows = await this.sql`select id, trip_id, name, position, mode_to_next, arrive_on, depart_on, note, version, ${hasPhoto} as has_photo from stops where trip_id = ${tripId} order by position asc`;
    return rows.map((row) => camelRow<Stop>(row));
  }

  async insertStop(stop: Stop & PhotoWrite) {
    await this.requirePhotoColumn("stops", stop.photo);
    await this.sql`insert into stops ${this.sql(snakeRow(stop as unknown as Row))}`;
  }

  async updateStop(id: string, patch: Patch<Stop> & PhotoWrite, expectVersion?: number) {
    await this.requirePhotoColumn("stops", patch.photo);
    const row = snakeRow(patch as unknown as Row);
    if (!Object.keys(row).length) return false;
    const rows = expectVersion === undefined
      ? await this.sql`update stops set ${this.sql(row)} where id = ${id} returning id`
      : await this.sql`update stops set ${this.sql({ ...row, version: expectVersion + 1 })} where id = ${id} and version = ${expectVersion} returning id`;
    return rows.length > 0;
  }

  async deleteStop(id: string) {
    await this.sql`delete from stops where id = ${id}`;
  }

  async reorderStops(tripId: string, orderedIds: string[]) {
    await this.transact(async (tx) => {
      for (const [index, id] of orderedIds.entries()) {
        await tx`update stops set position = ${index + 1}, version = version + 1 where id = ${id} and trip_id = ${tripId}`;
      }
    });
  }

  async expenses(tripId: string) {
    const hasPhoto = await this.hasPhotoColumn("expenses") ? this.sql`photo is not null` : this.sql`false`;
    const rows = await this.sql`select id, trip_id, title, category, total_paise, occurred_on, occurred_at, paid_by_member_id, split_mode, audience, is_fixed, note, version, created_at, ${hasPhoto} as has_photo from expenses where trip_id = ${tripId} order by occurred_on asc, created_at asc`;
    const ids = rows.map((row) => row.id as string);
    const links = ids.length
      ? await this.sql`select * from expense_participants where expense_id in ${this.sql(ids)}`
      : [];
    const byExpense = new Map<string, ExpenseParticipant[]>();
    for (const link of links) {
      const camel = camelRow<ExpenseParticipant>(link);
      const list = byExpense.get(camel.expenseId) ?? [];
      list.push(camel);
      byExpense.set(camel.expenseId, list);
    }
    return rows.map((row) => {
      const expense = camelRow<Expense>(row);
      return { ...expense, participants: byExpense.get(expense.id) ?? [] } satisfies ExpenseWithLinks;
    });
  }

  async insertExpense(expense: Expense & PhotoWrite, participants: ExpenseParticipant[]) {
    await this.requirePhotoColumn("expenses", expense.photo);
    await this.transact(async (tx) => {
      await tx`insert into expenses ${tx(snakeRow(expense as unknown as Row))}`;
      if (participants.length) {
        await tx`insert into expense_participants ${tx(alignedRows(participants.map((p) => snakeRow(p as unknown as Row))))}`;
      }
    });
  }

  async updateExpense(
    id: string,
    patch: Patch<Expense> & PhotoWrite,
    participants: ExpenseParticipant[] | null,
    expectVersion?: number,
  ) {
    await this.requirePhotoColumn("expenses", patch.photo);
    const row = snakeRow(patch as unknown as Row);
    return this.transact(async (tx) => {
      const rows = expectVersion === undefined
        ? await tx`update expenses set ${tx(row)} where id = ${id} returning id`
        : await tx`update expenses set ${tx({ ...row, version: expectVersion + 1 })} where id = ${id} and version = ${expectVersion} returning id`;
      if (!rows.length) return false;
      if (participants) {
        await tx`delete from expense_participants where expense_id = ${id}`;
        if (participants.length) {
          await tx`insert into expense_participants ${tx(alignedRows(participants.map((p) => snakeRow(p as unknown as Row))))}`;
        }
      }
      return true;
    });
  }

  async deleteExpense(id: string) {
    await this.transact(async (sql) => {
      await sql`delete from expense_participants where expense_id = ${id}`;
      await sql`delete from expenses where id = ${id}`;
    });
  }

  async deleteMember(id: string) {
    await this.sql`delete from trip_members where id = ${id}`;
  }

  async activity(tripId: string, limit = 200) {
    const rows = await this.sql`select * from activity where trip_id = ${tripId} order by created_at desc limit ${limit}`;
    return rows.map((row) => camelRow<Activity>(row));
  }

  async insertActivity(activity: Activity) {
    await this.sql`insert into activity ${this.sql(snakeRow(activity as unknown as Row))}`;
  }

  async insertSnapshot(trip: Trip, members: Member[], stops: Stop[], expenses: ExpenseWithLinks[]) {
    await this.transact(async (tx) => {
      await tx`insert into trips ${tx(snakeRow(trip as unknown as Row))}`;
      if (members.length) await tx`insert into trip_members ${tx(alignedRows(members.map((m) => snakeRow(m as unknown as Row))))}`;
      if (stops.length) await tx`insert into stops ${tx(alignedRows(stops.map((s) => snakeRow(s as unknown as Row))))}`;
      for (const expense of expenses) {
        const { participants, ...rest } = expense;
        await tx`insert into expenses ${tx(snakeRow(rest as unknown as Row))}`;
        if (participants.length) {
          await tx`insert into expense_participants ${tx(alignedRows(participants.map((p) => snakeRow(p as unknown as Row))))}`;
        }
      }
    });
  }
}
