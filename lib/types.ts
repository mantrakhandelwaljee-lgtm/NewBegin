export type Day = string; // YYYY-MM-DD, interpreted as a calendar day, never a timestamp

export type Mode = "car" | "bus" | "train" | "flight" | "bike" | "walk";

export type IconName =
  | "car"
  | "bus"
  | "train"
  | "plane"
  | "bike"
  | "walk"
  | "bed"
  | "food"
  | "ticket"
  | "bag"
  | "box"
  | "up"
  | "down"
  | "left"
  | "right"
  | "plus"
  | "copy"
  | "check"
  | "sun"
  | "moon"
  | "close"
  | "users"
  | "pin"
  | "spark"
  | "download"
  | "calendar"
  | "route"
  | "arrowUpRight"
  | "pencil"
  | "qr";

export const MODES: { id: Mode; label: string; icon: IconName }[] = [
  { id: "car", label: "Car / cab", icon: "car" },
  { id: "bus", label: "Bus", icon: "bus" },
  { id: "train", label: "Train", icon: "train" },
  { id: "flight", label: "Flight", icon: "plane" },
  { id: "bike", label: "Bike", icon: "bike" },
  { id: "walk", label: "Walk", icon: "walk" },
];

export type Category = "stay" | "food" | "transport" | "activities" | "shopping" | "other";

export const CATEGORIES: { id: Category; label: string; icon: IconName }[] = [
  { id: "stay", label: "Stay", icon: "bed" },
  { id: "food", label: "Food", icon: "food" },
  { id: "transport", label: "Transport", icon: "car" },
  { id: "activities", label: "Activities", icon: "ticket" },
  { id: "shopping", label: "Shopping", icon: "bag" },
  { id: "other", label: "Other", icon: "box" },
];

export type SplitMode = "equal" | "exact" | "shares";
export type Audience = "auto" | "explicit";
export type Role = "admin" | "member";

export interface Trip {
  id: string;
  code: string;
  name: string;
  origin: string;
  destination: string;
  startDay: Day;
  endDay: Day;
  currency: string;
  status: "open" | "closed";
  adminMemberId: string;
  /** a sandbox copy made by "Try the demo trip" — the UI offers a way out of it */
  isDemo?: boolean;
  version: number;
  createdAt: string;
}

export interface Member {
  id: string;
  tripId: string;
  name: string;
  anonKey: string;
  joinedDay: Day;
  /** exact instant of joining; used when an expense also has an exact time */
  joinedAt: string;
  /** last day this member is charged; null = still on the trip */
  leftDay: Day | null;
  /** UPI VPA so the group can pay them without asking; null until they add one */
  upiId: string | null;
  /** scrypt hash of their 4-digit PIN; never leaves the server */
  pinHash?: string | null;
  /** AES-GCM sealed copy of the PIN, revealed only to its owner */
  pinSealed?: string | null;
  /** extra sessions that rejoned with the same name + PIN; the original stays valid */
  altKeys?: string[] | null;
  /** wrong PIN attempts since the last success; a 4-digit secret needs a limiter */
  failedPins?: number;
  /** ISO instant until which rejoin attempts are refused */
  lockedUntil?: string | null;
  role: Role;
  version: number;
}

export interface Stop {
  hasPhoto?: boolean;
  id: string;
  tripId: string;
  name: string;
  position: number;
  /** travel mode from this stop to the next one; null on the final stop */
  modeToNext: Mode | null;
  arriveOn: Day | null;
  departOn: Day | null;
  note: string | null;
  version: number;
}

export interface Expense {
  hasPhoto?: boolean;
  id: string;
  tripId: string;
  title: string;
  category: Category;
  totalPaise: number;
  occurredOn: Day;
  /** Optional instant; date-only expenses retain inclusive calendar-day eligibility. */
  occurredAt?: string | null;
  paidByMemberId: string;
  splitMode: SplitMode;
  audience: Audience;
  isFixed: boolean;
  note: string | null;
  version: number;
  createdAt: string;
}

/** A participant row is the only stored opinion about who shares an expense. */
export interface ExpenseParticipant {
  id: string;
  expenseId: string;
  memberId: string;
  /** exact-mode amount; null for equal splits and for exclusions */
  paise: number | null;
  /** shares-mode weight; 1 unless the payer set something else */
  weight: number;
  role: "include" | "exclude";
}

export interface ExpenseWithLinks extends Expense {
  participants: ExpenseParticipant[];
}

export type ActivityKind =
  | "trip"
  | "member"
  | "stop"
  | "expense"
  | "settle";

export interface Activity {
  id: string;
  tripId: string;
  /** who did it; null for system events like the demo clone */
  memberId: string | null;
  actorName: string;
  kind: ActivityKind;
  summary: string;
  createdAt: string;
}

export interface Snapshot {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: ExpenseWithLinks[];
}

export interface PersonLedger {
  memberId: string;
  name: string;
  role: Role;
  joinedDay: Day;
  leftDay: Day | null;
  paidPaise: number;
  consumedPaise: number;
  netPaise: number;
}

export interface Transfer {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  paise: number;
}

export interface ExpenseLedgerRow {
  id: string;
  title: string;
  category: Category;
  occurredOn: Day;
  totalPaise: number;
  paidByName: string;
  paidByMemberId: string;
  isFixed: boolean;
  splitMode: SplitMode;
  participants: { memberId: string; name: string; paise: number }[];
}

export interface Ledger {
  settlementOptimal?: boolean;
  totalPaise: number;
  people: PersonLedger[];
  settlement: Transfer[];
  expenses: ExpenseLedgerRow[];
  categoryTotals: { category: Category; paise: number }[];
  dayTotals: { day: Day; paise: number }[];
}

export interface ViewerSnapshot extends Snapshot {
  ledger: Ledger;
  me: Member | null;
  serverToday: Day;
  activeToday: string[];
  /** newest first; empty on older responses */
  activity?: Activity[];
  /** the caller's own PIN, decrypted; null for members without one */
  myPin?: string | null;
}
