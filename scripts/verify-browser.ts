import assert from "node:assert/strict";
import puppeteer, { type Page } from "puppeteer-core";

// Run against a disposable local development server. Each context has its own cookies.
const base = process.env.BROWSER_TEST_URL || "http://localhost:3000";
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/google-chrome";
async function main() {
const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
const adminContext = await browser.createBrowserContext();
const memberContext = await browser.createBrowserContext();
const admin = await adminContext.newPage();
const member = await memberContext.newPage();
for (const page of [admin, member]) page.setDefaultTimeout(15_000);

async function clickText(page: Page, text: string, scope = "body", last = false) {
  await page.waitForFunction((t, s) => [...document.querySelectorAll(`${s} button`)].some((el) => el.textContent?.trim() === t && (el as HTMLElement).offsetParent !== null), {}, text, scope);
  const clicked = await page.evaluate((t, s, pickLast) => {
    const matches = [...document.querySelectorAll<HTMLButtonElement>(`${s} button`)].filter((el) => el.textContent?.trim() === t && el.offsetParent !== null);
    const button = pickLast ? matches.at(-1) : matches[0];
    button?.click();
    return !!button;
  }, text, scope, last);
  assert.ok(clicked, `button ${text} in ${scope}`);
}
async function fill(page: Page, selector: string, value: string) {
  await page.locator(selector).fill(value);
}
async function snapshot(page: Page, code: string) {
  return page.evaluate(async (tripCode) => {
    const response = await fetch(`/api/trips/${tripCode}`);
    if (!response.ok) throw new Error(`snapshot returned ${response.status}`);
    return response.json();
  }, code);
}
async function addExpense(page: Page, title: string, amount: string, onlyAman = false, date?: string) {
  await page.click("#tab-expenses");
  await clickText(page, "Add expense");
  await page.waitForSelector("[role=dialog] #expense-title");
  await fill(page, "#expense-title", title);
  await fill(page, "#expense-amount", amount);
  if (date) await fill(page, "#expense-date", date);
  if (onlyAman) {
    for (const name of ["Karan", "Riya", "Neha", "Tester"]) {
      const selected = await page.evaluate((person) => {
        const matches = [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button[aria-pressed]')].filter((el) => el.textContent?.trim() === person);
        return matches.at(-1)?.getAttribute("aria-pressed") === "true";
      }, name);
      if (selected) await clickText(page, name, "[role=dialog]", true);
    }
  }
  await clickText(page, "Add expense", "[role=dialog]");
  await page.waitForSelector("[role=dialog]", { hidden: true });
}

try {
  await admin.goto(base, { waitUntil: "domcontentloaded" });
  await clickText(admin, "Try the demo trip");
  await admin.waitForSelector("#tab-route");
  const tripUrl = admin.url();
  const code = new URL(tripUrl).pathname.split("/").pop()!;
  await addExpense(admin, "Before tester joined", "100");

  await member.goto(tripUrl, { waitUntil: "domcontentloaded" });
  await fill(member, "#join-name", "Tester");
  await fill(member, "#join-pin", "1234");
  await clickText(member, "Join the trip");
  await member.waitForSelector("#tab-route");
  let data = await snapshot(admin, code);
  const previous = data.ledger.expenses.find((row: { title: string }) => row.title === "Before tester joined");
  assert.ok(previous && !previous.participants.some((p: { name: string }) => p.name === "Tester"), "late joiner is excluded from earlier timed expense");

  await admin.click("#tab-route");
  await clickText(admin, "Add stop");
  await fill(admin, "#stop-name", "Chittorgarh");
  const afterJaipur = await admin.$eval("#after-stop", (select) => [...(select as HTMLSelectElement).options].find((option) => option.text === "After Jaipur")!.value);
  await admin.select("#after-stop", afterJaipur);
  await clickText(admin, "Add stop", "[role=dialog]");
  await admin.waitForSelector("[role=dialog]", { hidden: true });
  await member.waitForSelector('[aria-label="Edit Chittorgarh"]');
  data = await snapshot(admin, code);
  const names = data.stops.map((stop: { name: string }) => stop.name);
  assert.equal(names[names.indexOf("Jaipur") + 1], "Chittorgarh");

  // Wait until the admin has observed the new member before selecting participants.
  await admin.click("#tab-balances");
  await admin.waitForFunction(() => document.body.textContent?.includes("Tester"));
  await addExpense(admin, "Private lunch", "100", true);
  data = await snapshot(admin, code);
  assert.deepEqual(data.ledger.expenses.find((row: { title: string }) => row.title === "Private lunch").participants.map((p: { name: string }) => p.name), ["Aman"]);

  // Both editors start with the same version. Polling must not make the second form current.
  await member.click("#tab-expenses");
  await member.waitForFunction(() => [...document.querySelectorAll("button.item")].some((el) => el.textContent?.includes("Private lunch")));
  for (const page of [admin, member]) {
    await page.waitForFunction(() => [...document.querySelectorAll("button.item")].some((el) => el.textContent?.includes("Private lunch")));
    await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>("button.item")].find((el) => el.textContent?.includes("Private lunch"))!.click());
    await page.waitForSelector("[role=dialog] #expense-title");
  }
  await fill(admin, "#expense-title", "Admin edit wins");
  await clickText(admin, "Save expense", "[role=dialog]");
  await admin.waitForSelector("[role=dialog]", { hidden: true });
  await fill(member, "#expense-title", "Stale edit");
  await clickText(member, "Save expense", "[role=dialog]");
  await member.waitForFunction(() => document.body.textContent?.includes("Someone else changed"));
  data = await snapshot(admin, code);
  assert.ok(data.ledger.expenses.some((row: { title: string }) => row.title === "Admin edit wins"));
  assert.ok(!data.ledger.expenses.some((row: { title: string }) => row.title === "Stale edit"));
  await member.click('[role=dialog] button[aria-label="Close"]');

  await member.click("#tab-balances");
  data = await snapshot(member, code);
  await fill(member, 'input[aria-label="Last day for Tester"]', data.serverToday);
  await member.keyboard.press("Tab");
  await member.waitForFunction(async (tripCode, day) => (await (await fetch(`/api/trips/${tripCode}`)).json()).members.some((p: { name: string; leftDay: string }) => p.name === "Tester" && p.leftDay === day), {}, code, data.serverToday);
  const tomorrow = new Date(`${data.serverToday}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  await addExpense(admin, "After leaving", "100", false, tomorrow.toISOString().slice(0, 10));
  data = await snapshot(admin, code);
  assert.ok(!data.ledger.expenses.find((row: { title: string }) => row.title === "After leaving").participants.some((p: { name: string }) => p.name === "Tester"));

  await admin.click("#tab-settle");
  await clickText(admin, "Close the trip");
  await member.waitForFunction(() => document.body.textContent?.includes("Closed"));
  assert.equal((await snapshot(admin, code)).trip.status, "closed");
  console.log("Browser checks passed: late join, partial split, concurrent edits, route insertion, leaving and closure.");
} finally {
  await adminContext.close();
  await memberContext.close();
  await browser.close();
}

}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
