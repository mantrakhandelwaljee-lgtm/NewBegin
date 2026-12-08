import type { PhotoKind } from "../photo-url";
import type { Activity, Expense, ExpenseParticipant, ExpenseWithLinks, Member, Stop, Trip } from "../types";

export type Patch<T> = Partial<Omit<T, "id">>;

export type PhotoWrite = { photo?: Buffer | null };

export interface Repo {
  photo(kind: PhotoKind, tripId: string, id: string): Promise<Buffer | null>;
  /** Serialize a trip's read/modify/write operation in one database transaction. */
  withTrip<T>(code: string, work: (repo: Repo) => Promise<T>): Promise<T>;
  insertTrip(trip: Trip): Promise<void>;
  tripByCode(code: string): Promise<Trip | null>;
  tripById(id: string): Promise<Trip | null>;
  /** Every trip this guest session is a member of, newest first. */
  tripsBySession(anonKey: string): Promise<Trip[]>;
  /** Revoke this browser key across every trip, retaining other devices and member history. */
  revokeSession(anonKey: string): Promise<void>;
  /** Returns false when `expectVersion` no longer matches, which the caller turns into a 409. */
  updateTrip(id: string, patch: Patch<Trip>, expectVersion?: number): Promise<boolean>;

  members(tripId: string): Promise<Member[]>;
  memberById(id: string): Promise<Member | null>;
  memberByKey(tripId: string, anonKey: string): Promise<Member | null>;
  insertMember(member: Member): Promise<void>;
  updateMember(id: string, patch: Patch<Member>, expectVersion?: number): Promise<boolean>;
  deleteMember(id: string): Promise<void>;

  stops(tripId: string): Promise<Stop[]>;
  insertStop(stop: Stop & PhotoWrite): Promise<void>;
  updateStop(id: string, patch: Patch<Stop> & PhotoWrite, expectVersion?: number): Promise<boolean>;
  deleteStop(id: string): Promise<void>;
  /** Reorders in one write so nobody ever sees a half-renumbered route. */
  reorderStops(tripId: string, orderedIds: string[]): Promise<void>;

  expenses(tripId: string): Promise<ExpenseWithLinks[]>;
  insertExpense(expense: Expense & PhotoWrite, participants: ExpenseParticipant[]): Promise<void>;
  updateExpense(
    id: string,
    patch: Patch<Expense> & PhotoWrite,
    participants: ExpenseParticipant[] | null,
    expectVersion?: number,
  ): Promise<boolean>;
  deleteExpense(id: string): Promise<void>;

  /** Newest first, capped so a long trip cannot flood the response. */
  activity(tripId: string, limit?: number): Promise<Activity[]>;
  insertActivity(activity: Activity): Promise<void>;

  /** Used by the demo clone: one transaction, or nothing. */
  insertSnapshot(trip: Trip, members: Member[], stops: Stop[], expenses: ExpenseWithLinks[]): Promise<void>;
}
