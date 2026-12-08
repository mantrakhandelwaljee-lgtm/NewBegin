import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
const base = process.env.BROWSER_TEST_URL || "http://localhost:3000";
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/google-chrome";
async function main() {
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
  const adminContext = await browser.createBrowserContext();
  const memberContext = await browser.createBrowserContext();
  const admin = await adminContext.newPage();
  const member = await memberContext.newPage();
  for (const page of [admin, member]) page.setDefaultTimeout(15e3);
  async function clickText(page, text, scope = "body", last = false) {
    await page.waitForFunction((t, s) => [...document.querySelectorAll(`${s} button`)].some((el) => el.textContent?.trim() === t && el.offsetParent !== null && Object.keys(el).some((key) => key.startsWith("__reactProps$"))), {}, text, scope);
    const clicked = await page.evaluate((t, s, pickLast) => {
      const matches = [...document.querySelectorAll(`${s} button`)].filter((el) => el.textContent?.trim() === t && el.offsetParent !== null);
      const button = pickLast ? matches.at(-1) : matches[0];
      button?.click();
      return !!button;
    }, text, scope, last);
    assert.ok(clicked, `button ${text} in ${scope}`);
  }
  async function fill(page, selector, value) {
    await page.locator(selector).fill(value);
  }
  async function fillDate(page, selector, value) {
    await page.focus(selector);
    await page.$eval(selector, async (input, next) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, next);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }, value);
    assert.equal(await page.$eval(selector, (input) => input.value), value);
  }
  async function snapshot(page, code) {
    return page.evaluate(async (tripCode) => {
      const response = await fetch(`/api/trips/${tripCode}`);
      if (!response.ok) throw new Error(`snapshot returned ${response.status}`);
      return response.json();
    }, code);
  }
  async function addExpense(page, title, amount, onlyAman = false, date) {
    await page.click("#tab-expenses");
    await clickText(page, "Add expense");
    await page.waitForSelector("[role=dialog] #expense-title");
    await fill(page, "#expense-title", title);
    await fill(page, "#expense-amount", amount);
    if (date) await fillDate(page, "#expense-date", date);
    if (onlyAman) {
      for (const name of ["Karan", "Riya", "Neha", "Tester"]) {
        const selected = await page.evaluate((person) => {
          const matches = [...document.querySelectorAll("[role=dialog] button[aria-pressed]")].filter((el) => el.textContent?.trim() === person);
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
    const code = new URL(tripUrl).pathname.split("/").pop();
    await addExpense(admin, "Before tester joined", "100");
    await member.goto(tripUrl, { waitUntil: "domcontentloaded" });
    await fill(member, "#join-name", "Tester");
    await fill(member, "#join-pin", "1234");
    await clickText(member, "Join the trip");
    await member.waitForSelector("#tab-route");
    let data = await snapshot(admin, code);
    const previous = data.ledger.expenses.find((row) => row.title === "Before tester joined");
    assert.ok(previous && !previous.participants.some((p) => p.name === "Tester"), "late joiner is excluded from earlier timed expense");
    console.log("Passed: late join");
    await admin.click("#tab-route");
    await clickText(admin, "Add stop");
    await fill(admin, "#stop-name", "Chittorgarh");
    const afterJaipur = await admin.$eval("#after-stop", (select) => [...select.options].find((option) => option.text === "After Jaipur").value);
    await admin.select("#after-stop", afterJaipur);
    await clickText(admin, "Add stop", "[role=dialog]");
    await admin.waitForSelector("[role=dialog]", { hidden: true });
    await member.waitForSelector('[aria-label="Edit Chittorgarh"]');
    data = await snapshot(admin, code);
    const names = data.stops.map((stop) => stop.name);
    assert.equal(names[names.indexOf("Jaipur") + 1], "Chittorgarh");
    console.log("Passed: shared route insertion");
    await admin.click("#tab-balances");
    await admin.waitForFunction(() => document.body.textContent?.includes("Tester"));
    await addExpense(admin, "Private lunch", "100", true);
    data = await snapshot(admin, code);
    assert.deepEqual(data.ledger.expenses.find((row) => row.title === "Private lunch").participants.map((p) => p.name), ["Aman"]);
    console.log("Passed: partial split");
    await member.click("#tab-expenses");
    await member.waitForFunction(() => [...document.querySelectorAll("button.item")].some((el) => el.textContent?.includes("Private lunch")));
    for (const page of [admin, member]) {
      await page.waitForFunction(() => [...document.querySelectorAll("button.item")].some((el) => el.textContent?.includes("Private lunch")));
      await page.evaluate(() => [...document.querySelectorAll("button.item")].find((el) => el.textContent?.includes("Private lunch")).click());
      await page.waitForSelector("[role=dialog] #expense-title");
    }
    await fill(admin, "#expense-title", "Admin edit wins");
    await clickText(admin, "Save expense", "[role=dialog]");
    await admin.waitForSelector("[role=dialog]", { hidden: true });
    await fill(member, "#expense-title", "Stale edit");
    await clickText(member, "Save expense", "[role=dialog]");
    await member.waitForFunction(() => document.body.textContent?.includes("Someone else changed"));
    data = await snapshot(admin, code);
    assert.ok(data.ledger.expenses.some((row) => row.title === "Admin edit wins"));
    assert.ok(!data.ledger.expenses.some((row) => row.title === "Stale edit"));
    console.log("Passed: stale edit rejected");
    await member.click('[role=dialog] button[aria-label="Close"]');
    await member.click("#tab-balances");
    data = await snapshot(member, code);
    const lastDayInput = 'input[aria-label="Last day for Tester"]';
    await fillDate(member, lastDayInput, data.serverToday);
    await member.$eval(lastDayInput, (input) => input.blur());
    await member.waitForFunction(async (tripCode, day) => (await (await fetch(`/api/trips/${tripCode}`)).json()).members.some((p) => p.name === "Tester" && p.leftDay === day), { polling: 500 }, code, data.serverToday);
    console.log("Passed: departure saved");
    const tomorrow = /* @__PURE__ */ new Date(`${data.serverToday}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    await addExpense(admin, "After leaving", "100", false, tomorrow.toISOString().slice(0, 10));
    data = await snapshot(admin, code);
    assert.ok(!data.ledger.expenses.find((row) => row.title === "After leaving").participants.some((p) => p.name === "Tester"));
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
