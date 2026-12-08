import type { PhotoKind } from "../photo-url";
import { randomUUID } from "node:crypto";
import type { Activity, Expense, ExpenseParticipant, ExpenseWithLinks, Member, Stop, Trip } from "../types";
import type { Patch, PhotoWrite, Repo } from "./repo";

/**
 * Zero-setup store for local development and the test suite. The Postgres store
 * implements exactly this contract, so nothing above it knows which one is running.
 */
export class MemoryRepo implements Repo {
  private trips = new Map<string, Trip>();
  private memberRows = new Map<string, Member>();
  private stopRows = new Map<string, Stop & PhotoWrite>();
  private expenseRows = new Map<string, Expense & PhotoWrite>();
  private links = new Map<string, ExpenseParticipant[]>();
  private activityRows: Activity[] = [];
  private queue: Promise<void> = Promise.resolve();

  async withTrip<T>(_code: string, work: (repo: Repo) => Promise<T>): Promise<T> {
    const previous = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    const before = structuredClone([this.trips, this.memberRows, this.stopRows, this.expenseRows, this.links, this.activityRows] as const);
    try { return await work(this); }
    catch (error) {
      [this.trips, this.memberRows, this.stopRows, this.expenseRows, this.links, this.activityRows] = before;
      throw error;
    } finally { release(); }
  }

  async activity(tripId: string, limit = 200) {
    return this.activityRows
      .filter((row) => row.tripId === tripId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, limit)
      .map((row) => structuredClone(row));
  }

  async insertActivity(activity: Activity) {
    this.activityRows.push(structuredClone(activity));
  }

  async insertTrip(trip: Trip) {
    this.trips.set(trip.id, structuredClone(trip));
  }

  async tripByCode(code: string) {
    const found = [...this.trips.values()].find((trip) => trip.code === code.toUpperCase());
    return found ? structuredClone(found) : null;
  }

  async tripById(id: string) {
    const found = this.trips.get(id);
    return found ? structuredClone(found) : null;
  }

  async tripsBySession(anonKey: string) {
    if (!anonKey) return [];
    const tripIds = new Set(
      [...this.memberRows.values()]
        .filter((member) => member.anonKey === anonKey || (member.altKeys ?? []).includes(anonKey))
        .map((member) => member.tripId),
    );
    return [...this.trips.values()]
      .filter((trip) => tripIds.has(trip.id))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .map((trip) => structuredClone(trip));
  }

  async revokeSession(anonKey: string) {
    if (!anonKey) return;
    await this.withTrip("", async () => {
      for (const member of this.memberRows.values()) {
        if (member.anonKey !== anonKey && !(member.altKeys ?? []).includes(anonKey)) continue;
        if (member.anonKey === anonKey) member.anonKey = `retired:${randomUUID()}`;
        member.altKeys = (member.altKeys ?? []).filter((key) => key !== anonKey);
        member.version++;
      }
    });
  }

  async updateTrip(id: string, patch: Patch<Trip>, expectVersion?: number) {
    return this.patchRow(this.trips, id, patch, expectVersion);
  }

  async members(tripId: string) {
    return [...this.memberRows.values()]
      .filter((member) => member.tripId === tripId)
      .map((member) => structuredClone(member));
  }

  async memberById(id: string) {
    const found = this.memberRows.get(id);
    return found ? structuredClone(found) : null;
  }

  async memberByKey(tripId: string, anonKey: string) {
    const found = [...this.memberRows.values()].find(
      (member) =>
        member.tripId === tripId &&
        (member.anonKey === anonKey || (member.altKeys ?? []).includes(anonKey)),
    );
    return found ? structuredClone(found) : null;
  }

  async insertMember(member: Member) {
    this.memberRows.set(member.id, structuredClone(member));
  }

  async deleteMember(id: string) {
    this.memberRows.delete(id);
  }

  async updateMember(id: string, patch: Patch<Member>, expectVersion?: number) {
    return this.patchRow(this.memberRows, id, patch, expectVersion);
  }

  async photo(kind: PhotoKind, tripId: string, id: string) {
    const row = (kind === "stops" ? this.stopRows : this.expenseRows).get(id);
    return row?.tripId === tripId && row.photo ? Buffer.from(row.photo) : null;
  }

  async stops(tripId: string) {
    return [...this.stopRows.values()]
      .filter((stop) => stop.tripId === tripId)
      .sort((a, b) => a.position - b.position)
      .map(({ photo, ...stop }) => ({ ...stop, hasPhoto: Boolean(photo) }));
  }

  async insertStop(stop: Stop & PhotoWrite) {
    this.stopRows.set(stop.id, structuredClone(stop));
  }

  async updateStop(id: string, patch: Patch<Stop> & PhotoWrite, expectVersion?: number) {
    return this.patchRow(this.stopRows, id, patch, expectVersion);
  }

  async deleteStop(id: string) {
    this.stopRows.delete(id);
  }

  async reorderStops(tripId: string, orderedIds: string[]) {
    orderedIds.forEach((id, index) => {
      const row = this.stopRows.get(id);
      if (row && row.tripId === tripId) {
        row.position = index + 1;
        row.version += 1;
      }
    });
  }

  async expenses(tripId: string) {
    return [...this.expenseRows.values()]
      .filter((expense) => expense.tripId === tripId)
      .map(({ photo, ...expense }) => ({
        ...expense,
        hasPhoto: Boolean(photo),
        participants: structuredClone(this.links.get(expense.id) ?? []),
      }));
  }

  async insertExpense(expense: Expense & PhotoWrite, participants: ExpenseParticipant[]) {
    this.expenseRows.set(expense.id, structuredClone(expense));
    this.links.set(expense.id, structuredClone(participants));
  }

  async updateExpense(
    id: string,
    patch: Patch<Expense> & PhotoWrite,
    participants: ExpenseParticipant[] | null,
    expectVersion?: number,
  ) {
    const updated = this.patchRow(this.expenseRows, id, patch, expectVersion);
    if (updated && participants) this.links.set(id, structuredClone(participants));
    return updated;
  }

  async deleteExpense(id: string) {
    this.expenseRows.delete(id);
    this.links.delete(id);
  }

  async insertSnapshot(trip: Trip, members: Member[], stops: Stop[], expenses: ExpenseWithLinks[]) {
    await this.insertTrip(trip);
    for (const member of members) await this.insertMember(member);
    for (const stop of stops) await this.insertStop(stop);
    for (const expense of expenses) {
      const { participants, ...row } = expense;
      await this.insertExpense(row, participants);
    }
  }

  private patchRow<T extends { id: string; version: number }>(
    rows: Map<string, T>,
    id: string,
    patch: Patch<T>,
    expectVersion?: number,
  ): boolean {
    const row = rows.get(id);
    if (!row) return false;
    if (expectVersion !== undefined && row.version !== expectVersion) return false;
    const next = {
      ...row,
      ...structuredClone(patch),
      version: expectVersion !== undefined ? expectVersion + 1 : row.version + 1,
    } as T;
    rows.set(id, next);
    return true;
  }
}
