/**
 * Verifies the brief against a running server, over the same HTTP surface an evaluator
 * would touch. Run it against the deployed URL before you submit:
 *
 *   npx tsx scripts/verify-live.ts https://your-app.vercel.app
 *
 * It creates a throwaway trip, so it is safe to point at production.
 */

const BASE = (process.argv[2] || process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

type Result = { section: string; name: string; ok: boolean; detail: string };

const results: Result[] = [];
function check(section: string, name: string, ok: boolean, detail = "") {
  results.push({ section, name, ok, detail });
  const mark = ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m";
  console.log(`${mark} ${section.padEnd(8)} ${name}${detail ? `  \x1b[2m${detail}\x1b[0m` : ""}`);
}

class Client {
  private cookies = new Map<string, string>();

  copySession() {
    const copy = new Client();
    copy.cookies = new Map(this.cookies);
    return copy;
  }

  async call(path: string, method = "GET", body?: unknown) {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (this.cookies.size) {
      headers.cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(";");
      const index = pair.indexOf("=");
      this.cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    return { status: response.status, data } as { status: number; data: any };
  }
}

function day(offset: number): string {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + offset);
  return now.toISOString().slice(0, 10);
}

async function main() {
  console.log(`\nTripSplit live verification against ${BASE}\n${"─".repeat(64)}`);

  const foreign = await fetch(`${BASE}/api/trips`, { method: "POST", headers: { origin: "https://attacker.invalid", "content-type": "application/json" }, body: "{}" });
  check("security", "foreign-origin browser mutations are rejected", foreign.status === 403);
  const plaintext = await fetch(`${BASE}/api/trips`, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
  check("security", "plaintext JSON mutations are rejected", plaintext.status === 415);

  const admin = new Client();
  const riya = new Client();

  // 4.1.1 create
  const created = await admin.call("/api/trips", "POST", {
    name: `Verify run ${new Date().toISOString().slice(11, 19)}`,
    origin: "Delhi",
    destination: "Udaipur",
    startDay: day(-2),
    endDay: day(2),
    currency: "USD",
    adminName: "Verifier",
  });
  check("4.1.1", "create trip with name, route, dates, currency", created.status === 200 && created.data.trip?.currency === "USD", `code ${created.data.code}`);
  const code = created.data.code as string;
  if (!code) return finish();

  // home page list: the trip we just made has to be findable again from the session
  const listed = await admin.call("/api/trips");
  const codes = (listed.data.trips ?? []).map((trip: any) => trip.code);
  check("home", "session trip list includes the new trip", codes.includes(code), `${codes.length} trip(s)`);

  const anonymous = await new Client().call("/api/trips");
  check("home", "a stranger's session sees no trips", (anonymous.data.trips ?? []).length === 0);

  // a stranger holding the code must not see money
  const outsider = new Client();
  const peek = (await outsider.call(`/api/trips/${code}`)).data;
  check(
    "security",
    "a non-member sees names but no money",
    peek.me === null && (peek.expenses ?? []).length === 0 && (peek.ledger?.totalPaise ?? 0) === 0 && !JSON.stringify(peek).includes("upiId\":\"") ,
    `${(peek.expenses ?? []).length} expenses, total ${peek.ledger?.totalPaise ?? 0}`,
  );


  // 4.1.2 / 4.1.3 join by code
  const joined = await riya.call(`/api/trips/${code}/join`, "POST", { name: "Riya", pin: "1234" });
  check("4.1.2", "join via share code", joined.status === 200 && joined.data.member?.name === "Riya");

  // logging out must clear the seat without deleting the member
  const beforeLogout = (await riya.call(`/api/trips/${code}`)).data.me?.name;
  const copiedSession = riya.copySession();
  await riya.call("/api/session", "DELETE");
  const afterLogout = (await riya.call(`/api/trips/${code}`)).data.me;
  check("logout", "logging out clears the session", Boolean(beforeLogout) && afterLogout === null, String(afterLogout));
  const replay = (await copiedSession.call(`/api/trips/${code}`)).data;
  check("logout", "a copied logged-out cookie no longer grants membership", replay.me === null && (replay.expenses ?? []).length === 0);
  await riya.call(`/api/trips/${code}/join`, "POST", { name: "Riya", pin: "1234" });

  check(
    "4.1.3",
    "join date and time recorded",
    Boolean(joined.data.member?.joinedDay && joined.data.member?.joinedAt),
    `${joined.data.member?.joinedDay ?? "?"} ${joined.data.member?.joinedAt ?? ""}`,
  );

  let snapshot = (await admin.call(`/api/trips/${code}`)).data;
  check(
    "dates",
    "trip dates are calendar days, not timestamps",
    /^\d{4}-\d{2}-\d{2}$/.test(snapshot.trip.startDay),
    snapshot.trip.startDay,
  );
  const ids: Record<string, string> = {};
  for (const member of snapshot.members) ids[member.name] = member.id;

  // 4.2.x route
  const jaipur = await admin.call(`/api/trips/${code}/stops`, "POST", { name: "Jaipur", modeToNext: "train" });
  const pushkar = await admin.call(`/api/trips/${code}/stops`, "POST", { name: "Pushkar", modeToNext: "bus" });
  const ajmer = await admin.call(`/api/trips/${code}/stops`, "POST", { name: "Ajmer", afterStopId: jaipur.data.stop?.id, modeToNext: "bus" });
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const order = snapshot.stops.map((stop: any) => stop.name).join(" → ");
  check("4.2.1", "multi-stop route", snapshot.stops.length === 5, order);
  check("4.2.2", "insert a stop in the middle", ajmer.status === 200 && order.includes("Jaipur → Ajmer → Pushkar"), order);

  const modes = ["car", "bus", "train", "flight", "bike", "walk"];
  let modesOk = true;
  for (const mode of modes) {
    const res = await admin.call(`/api/trips/${code}/stops/${pushkar.data.stop.id}`, "PATCH", { modeToNext: mode, version: (await admin.call(`/api/trips/${code}`)).data.stops.find((s: any) => s.id === pushkar.data.stop.id).version });
    if (res.status !== 200) modesOk = false;
  }
  const badMode = await admin.call(`/api/trips/${code}/stops/${pushkar.data.stop.id}`, "PATCH", { modeToNext: "rocket", version: (await admin.call(`/api/trips/${code}`)).data.stops.find((s: any) => s.id === pushkar.data.stop.id).version });
  check("4.2.3", "six travel modes, invalid rejected", modesOk && badMode.status === 400);

  const noted = await admin.call(`/api/trips/${code}/stops/${jaipur.data.stop.id}`, "PATCH", {
    arriveOn: `${day(-1)}T09:30`,
    departOn: `${day(0)}T18:00`,
    note: "Hotel near Hawa Mahal",
    version: (await admin.call(`/api/trips/${code}`)).data.stops.find((s: any) => s.id === jaipur.data.stop.id).version,
  });
  check("4.2.4", "arrival, departure and notes persist", noted.status === 200 && noted.data.stop?.note === "Hotel near Hawa Mahal");

  const routeForRiya = (await riya.call(`/api/trips/${code}`)).data;
  check("4.2.5", "route is shared with every member", routeForRiya.stops?.length === snapshot.stops.length);

  // 4.3.x expenses
  const todayBill = await admin.call(`/api/trips/${code}/expenses`, "POST", {
    title: "Today's cab",
    category: "transport",
    amount: "100",
    occurredOn: day(0),
    paidByMemberId: ids.Verifier,
    splitMode: "equal",
    audience: "auto",
    participantIds: [],
  });
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const todayRow = snapshot.ledger.expenses.find((row: any) => row.id === todayBill.data.expense?.id);
  check("4.3.1", "expense with payer + category + split list", todayBill.status === 200 && todayRow?.participants.length === 2);
  check("4.3.5", "₹100 across 2 people adds up exactly", todayRow?.participants.reduce((sum: number, p: any) => sum + p.paise, 0) === 10_000, JSON.stringify(todayRow?.participants.map((p: any) => p.paise)));

  const pastBill = await admin.call(`/api/trips/${code}/expenses`, "POST", {
    title: "Day one hotel",
    category: "stay",
    amount: "900",
    occurredOn: day(-2),
    paidByMemberId: ids.Verifier,
    splitMode: "equal",
    audience: "auto",
    participantIds: [],
  });
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const pastRow = snapshot.ledger.expenses.find((row: any) => row.id === pastBill.data.expense?.id);
  check("4.3.3a", "late joiner not charged for earlier days", pastRow?.participants.length === 1, "only the admin was there");

  const third = new Client();
  const neha = await third.call(`/api/trips/${code}/join`, "POST", { name: "Neha", pin: "2468" });
  const override = await admin.call(`/api/trips/${code}/expenses/${pastBill.data.expense.id}`, "PATCH", {
    title: "Day one hotel",
    category: "stay",
    amount: "900",
    occurredOn: day(-2),
    paidByMemberId: ids.Verifier,
    splitMode: "equal",
    audience: "auto",
    participantIds: [neha.data.member.id],
    version: pastBill.data.expense.version,
  });
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const overriddenRow = snapshot.ledger.expenses.find((row: any) => row.id === pastBill.data.expense.id);
  check("4.3.3b", "admin can add a late joiner to an earlier bill", override.status === 200 && overriddenRow?.participants.length === 2);

  const exact = await admin.call(`/api/trips/${code}/expenses`, "POST", {
    title: "Train tickets",
    category: "transport",
    amount: "450",
    occurredOn: day(0),
    paidByMemberId: ids.Verifier,
    splitMode: "exact",
    exactAmounts: { [ids.Verifier]: "200", [ids.Riya]: "150", [neha.data.member.id]: "100" },
  });
  check("4.3.2", "exact split", exact.status === 200);

  const badExact = await admin.call(`/api/trips/${code}/expenses`, "POST", {
    title: "Broken exact",
    category: "food",
    amount: "100",
    occurredOn: day(0),
    paidByMemberId: ids.Verifier,
    splitMode: "exact",
    exactAmounts: { [ids.Verifier]: "40" },
  });
  check("4.3.2b", "exact split that does not add up is rejected", badExact.status === 400);

  // concurrency: the admin saves first, then a second browser tries with the version it had read
  const firstWrite = await admin.call(`/api/trips/${code}/expenses/${todayBill.data.expense.id}`, "PATCH", {
    title: "Today's cab (admin edit)",
    category: "transport",
    amount: "100",
    occurredOn: day(0),
    paidByMemberId: ids.Verifier,
    splitMode: "equal",
    audience: "auto",
    participantIds: [],
    version: todayBill.data.expense.version,
  });
  const unversioned = await riya.call(`/api/trips/${code}/expenses/${todayBill.data.expense.id}`, "PATCH", {
    title: "Unversioned edit", category: "transport", amount: "100", occurredOn: day(0),
    paidByMemberId: ids.Verifier, splitMode: "equal", audience: "auto", participantIds: [],
  });
  check("5.7", "unversioned edits are rejected", unversioned.status === 400);
  const stale = await riya.call(`/api/trips/${code}/expenses/${todayBill.data.expense.id}`, "PATCH", {
    title: "Riya's version",
    category: "transport",
    amount: "100",
    occurredOn: day(0),
    paidByMemberId: ids.Verifier,
    splitMode: "equal",
    audience: "auto",
    participantIds: [],
    version: todayBill.data.expense.version,
  });
  check("5.7", "concurrent edit is rejected with 409", firstWrite.status === 200 && stale.status === 409, `admin ${firstWrite.status}, stale ${stale.status}`);

  // 4.1.5 roles
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const notAdmin = await riya.call(`/api/trips/${code}`, "PATCH", { status: "closed", version: snapshot.trip.version });
  check("4.1.5", "member cannot close the trip", notAdmin.status === 403);

  // 4.1.4 leave
  const riyaRow = snapshot.members.find((member: any) => member.name === "Riya");
  await admin.call(`/api/trips/${code}/members/${riyaRow.id}`, "PATCH", { leftDay: day(0), version: riyaRow.version });

  // 4.5 analysis
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const ledger = snapshot.ledger;
  const netsZero = ledger.people.reduce((sum: number, person: any) => sum + person.netPaise, 0) === 0;
  const catsSum = ledger.categoryTotals.reduce((sum: number, row: any) => sum + row.paise, 0) === ledger.totalPaise;
  const daysSum = ledger.dayTotals.reduce((sum: number, row: any) => sum + row.paise, 0) === ledger.totalPaise;
  const minimal = ledger.settlement.length <= Math.max(ledger.people.length - 1, 0);
  check("4.4", "live balances net to zero", netsZero, `total ${ledger.totalPaise} paise`);
  check("4.5.2", "category breakdown adds up", catsSum);
  check("4.5.3", "day-wise trend adds up", daysSum);
  check("4.5.4", "paid vs consumed per person", ledger.people.every((person: any) => Math.abs(person.netPaise - (person.paidPaise - person.consumedPaise)) === 0));
  check("4.5.5", "settlement is minimised", minimal, `${ledger.settlement.length} transfers for ${ledger.people.length} people`);

  // close / reopen
  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const closed = await admin.call(`/api/trips/${code}`, "PATCH", { status: "closed", version: snapshot.trip.version });
  const blocked = await admin.call(`/api/trips/${code}/expenses`, "POST", {
    title: "After close",
    category: "other",
    amount: "1",
    occurredOn: day(0),
    paidByMemberId: ids.Verifier,
    splitMode: "equal",
    audience: "auto",
    participantIds: [],
  });
  check("closed", "closing locks the trip", closed.status === 200 && blocked.status === 409);

  snapshot = (await admin.call(`/api/trips/${code}`)).data;
  const reopened = await admin.call(`/api/trips/${code}`, "PATCH", { status: "open", version: snapshot.trip.version });
  check("reopen", "admin can reopen", reopened.status === 200 && reopened.data.trip?.status === "open");

  // wrong PINs are rate limited, on a throwaway member so no other check is affected
  const lockClient = new Client();
  await lockClient.call(`/api/trips/${code}/join`, "POST", { name: "Lock Target", pin: "4321" });
  let locked = false;
  for (let i = 0; i < 6; i += 1) {
    const attempt = await lockClient.call(`/api/trips/${code}/join`, "POST", { name: "Lock Target", pin: "0000" });
    if (attempt.status === 429) locked = true;
  }
  check("security", "five wrong PINs lock the name", locked, locked ? "429 after 5" : "never locked");

  finish();
}

function finish() {
  const failed = results.filter((result) => !result.ok);
  console.log(`${"─".repeat(64)}`);
  console.log(`${results.length - failed.length}/${results.length} checks passed on ${BASE}\n`);
  if (failed.length) {
    for (const failure of failed) console.log(`\x1b[31mFAILED\x1b[0m ${failure.section} ${failure.name} ${failure.detail}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
