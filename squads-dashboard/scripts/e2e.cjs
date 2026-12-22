// End-to-end test: production build + real browser against the local mock services.
const { spawn, execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(execSync("npm root -g").toString().trim() + "/playwright"); }
const mock = require("./mock-services.cjs");

const root = path.join(__dirname, "..");
const MOCK = "http://127.0.0.1:54329";
const APP = "http://localhost:3123";
const shots = process.env.SHOTS_DIR || path.join(root, ".next/e2e-shots");
const SECRETS = { SUPABASE_SERVICE_ROLE_KEY: "SECRET-service-role-9f3a", JIRA_API_TOKEN: "SECRET-jira-token-71bd", RESEND_API_KEY: "SECRET-resend-key-c02e", CRON_SECRET: "SECRET-cron-55aa" };
const env = {
  ...process.env, ...SECRETS, NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
  JIRA_DOMAIN: MOCK, JIRA_ADMIN_EMAIL: "bot@example.com", DIGEST_TO: "test-recipient@example.com", RESEND_API_URL: MOCK,
  DASHBOARD_URL: APP, EMAIL_FROM: "dash@example.com", NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1",
};

const results = [];
async function tc(id, title, fn) {
  try { await fn(); results.push({ id, title, ok: true }); console.log("PASS", id, title); }
  catch (e) { results.push({ id, title, ok: false, error: String(e.message).split("\n")[0] }); console.log("FAIL", id, title, "—", e.message.split("\n")[0]); }
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
const has = (text, part) => ok(text.includes(part), `expected "${part}"`);

function build() {
  const run = () => execSync("npx next build", { cwd: root, env, stdio: "pipe" });
  try { run(); } catch (e) {
    // Next 16.4.2 stops the first build with a security-upgrade notice and asks for a retry.
    if (!String(e.stderr).includes("Retry the same command")) throw e;
    run();
  }
}

(async () => {
  const server = await mock.start(54329);
  build();
  const app = spawn(process.execPath, [require.resolve("next/dist/bin/next", { paths: [root] }), "start", "-p", "3123"], { cwd: root, env, stdio: "ignore" });
  let browser;
  try {
    for (let i = 0; ; i++) {
      try { await fetch(`${APP}/login`); break; } catch { if (i > 100) throw new Error("app didn't start"); await new Promise((r) => setTimeout(r, 200)); }
    }
    browser = await playwright.chromium.launch();
    fs.mkdirSync(shots, { recursive: true });
    const page = await browser.newPage();
    const dialogs = [];
    page.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss(); });
    const body = () => page.locator("body").innerText();
    const card = (name) => page.locator('[data-testid="squad-card"]').filter({ has: page.getByRole("link", { name, exact: true }) }).innerText();
    const signIn = async (email, password) => {
      await page.context().clearCookies();
      await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
      await page.fill('input[name="email"]', email);
      await page.fill('input[name="password"]', password);
      await page.getByRole("button", { name: "Sign in" }).click();
    };

    await tc("TC-4.1-01", "signed-out visitors are sent to sign-in from every page", async () => {
      for (const p of ["/", "/squads/mf", "/micro", "/spaces"]) {
        await page.goto(APP + p);
        ok(page.url().endsWith("/login"), `${p} stayed at ${page.url()}`);
      }
    });
    await tc("TC-4.1-02", "a wrong password shows an error and stays on sign-in", async () => {
      await signIn("boss@example.com", "wrong");
      await page.getByRole("alert").filter({ hasText: "Invalid login credentials" }).waitFor();
      ok(page.url().endsWith("/login"), page.url());
    });
    await tc("TC-4.2-02", "a signed-in non-admin sees 'no access' on every page", async () => {
      await signIn("m1@example.com", mock.PASSWORD);
      await page.waitForURL("**/no-access");
      for (const p of ["/squads/mf", "/micro", "/spaces"]) {
        await page.goto(APP + p);
        ok(page.url().endsWith("/no-access"), `${p} → ${page.url()}`);
      }
      ok((await page.request.get(`${APP}/spaces/export?space=FSR`)).status() === 403, "export was not refused");
    });
    await tc("TC-4.1-03", "an admin signs in and reaches the overview", async () => {
      await signIn("boss@example.com", mock.PASSWORD);
      await page.getByTestId("topbar").waitFor();
    });
    await tc("TC-5.1-01", "top bar: date, out today (3), red flag count, refreshed time, Refresh", async () => {
      const bar = await page.getByTestId("topbar").innerText();
      for (const s of ["Out today: 3", "Last refreshed", "Refresh", mock.today.slice(0, 4)]) has(bar, s);
      ok(Number(await page.getByTestId("flag-count").innerText()) === (await page.locator("#flags li").count()), "flag count differs from list");
    });
    await tc("TC-5.1-02", "Refresh re-reads Jira instead of using the cache", async () => {
      const count = () => mock.log.filter((r) => r.path === "/rest/api/3/search/jql").length;
      let before = count();
      await page.goto(APP);
      ok(count() === before, "a plain reload should use the cache");
      await page.getByRole("button", { name: "Refresh" }).click();
      await page.waitForURL("**/?refresh=*");
      await page.getByTestId("topbar").waitFor();
      ok(count() > before, "Refresh did not query Jira");
    });
    await tc("TC-5.2-01", "red-flag panel shows all three kinds", async () => {
      const t = await page.locator("#flags").innerText();
      has(t, "MF: Sondos Ahmed and Nayera Khaled are both out");
      has(t, "MF: Too many out");
      has(t, "Ahmed Yousry is on leave and owns 1 overdue task: FSR-1");
    });
    await tc("TC-5.3-01", "eight squad cards with focal status in / acting / both out / unknown", async () => {
      ok((await page.locator('[data-testid="squad-card"]').count()) === 8, "not 8 cards");
      has(await card("FS Revamp"), "Heba Adel acting");
      has(await card("FS Ongoing"), "Mostafa Mohamed — in");
      has(await card("MF"), "Both out");
      has(await card("KSA"), "status unknown");
    });
    await tc("TC-5.3-02", "availability, week strip and task summary", async () => {
      const t = await card("FS Revamp");
      has(t, "2 of 3 working today");
      has(t, "Ahmed Yousry — Annual");
      has(t, "3 open · 1 overdue · 1 due in 3 days");
      ok((await page.locator('[data-testid="squad-card"]').first().locator('[aria-label="This week"] li').count()) === 5, "week strip is not Sun–Thu");
    });
    await tc("TC-5.3-03", "squads 1–4 show tasks, squads 5–8 'Jira project not set yet'", async () => {
      for (const n of ["FS Revamp", "FS Ongoing", "MF", "Integration"]) has(await card(n), " open · ");
      for (const n of ["Bill Payment", "KSA", "Product", "Super App"]) has(await card(n), "Jira project not set yet");
    });
    await tc("TC-8.3-01", "yellow notes: unmatched name and squad not found", async () => {
      const t = await card("KSA");
      has(t, "Khater: not found in leave app");
      has(t, "Squad not found in leave app");
      ok(!(await card("FS Revamp")).includes("not found"), "FS Revamp should have no note");
    });
    await tc("TC-5.4-01", "30-day timeline lists leaves and marks pending", async () => {
      const t = await page.locator("#timeline").innerText();
      has(t, "Sondos Ahmed");
      has(t, "pending");
    });
    await tc("TC-5.5-01", "workload bars per person and per squad", async () => {
      has(await body(), "Open tasks per person");
      has(await body(), "Open tasks per squad");
      has(await body(), "Sondos Ahmed");
    });
    await tc("TC-5.6-01", "tasks at risk with leave dates and backup from the request", async () => {
      const row = await page.locator("#risk tr").filter({ hasText: "FSR-1" }).innerText();
      has(row, "Ahmed Yousry");
      has(row, "Member One");
    });
    await page.screenshot({ path: `${shots}/overview-desktop.png`, fullPage: true });

    await tc("TC-6.1-01", "members table: role, status, next leave, balance, task counts", async () => {
      await page.getByRole("link", { name: "FS Revamp", exact: true }).click();
      await page.waitForURL("**/squads/fs-revamp");
      const row = await page.locator("#members tr").filter({ hasText: "Ahmed Yousry" }).innerText();
      for (const s of ["focal point", "Annual", "1 (1 overdue)"]) has(row, s);
      has(await page.locator("#members tr").filter({ hasText: "Member One" }).innerText(), "(pending)");
    });
    await tc("TC-6.2-01", "tasks by person link to Jira; overdue red, due soon amber, unassigned listed", async () => {
      const t = page.locator("#tasks");
      ok((await t.getByRole("link", { name: "FSR-1" }).getAttribute("href")) === `${MOCK}/browse/FSR-1`, "bad link");
      has(await t.locator('tr[data-due="overdue"]').getAttribute("class"), "text-red-700");
      has(await t.locator('tr[data-due="soon"]').getAttribute("class"), "text-amber-700");
      has(await t.innerText(), "Unassigned (1)");
    });
    await tc("TC-6.3-01", "squad's upcoming leaves (30 days)", async () => {
      const t = await page.locator("#upcoming").innerText();
      has(t, "Pending");
      ok(!t.includes("Sondos"), "another squad's leave is listed");
    });
    await tc("TC-6.4-01", "leave usage per person split by type", async () => {
      const t = await page.locator("#usage").innerText();
      for (const s of ["Annual", "Sick", "Emergency", "Heba Adel"]) has(t, s);
    });
    await page.screenshot({ path: `${shots}/squad-desktop.png`, fullPage: true });
    await tc("TC-6.5-01", "a squad without a key says 'Jira project not set yet'; unknown slug is 404", async () => {
      await page.goto(`${APP}/squads/ksa`);
      has(await page.locator("#tasks").innerText(), "Jira project not set yet");
      ok((await page.goto(`${APP}/squads/nope`)).status() === 404, "not 404");
    });
    await tc("TC-10.5-01", "MICRO chart in the browser: bar per assignee with totals and tooltip", async () => {
      await page.goto(`${APP}/micro`);
      ok((await page.getByTestId("bar").count()) === 2, "expected 2 bars");
      has(await page.getByTestId("bar").first().innerText(), "Sondos Ahmed");
      ok((await page.locator('[title*="MICRO-2 — Summary of MICRO-2"]').count()) === 1, "no tooltip");
      await page.screenshot({ path: `${shots}/micro-desktop.png`, fullPage: true });
    });
    await tc("TC-11.1-03", "spaces page offers all 112 spaces", async () => {
      await page.goto(`${APP}/spaces`);
      ok((await page.locator('select[name="space"] option').count()) === 112, "not 112 options");
    });
    await tc("TC-11.2-02", "comment count and latest comment shown; comment HTML is not executed", async () => {
      const row = await page.locator("tr").filter({ hasText: "FSR-1" }).innerText();
      has(row, "2");
      has(row, "latest <img");
      ok(dialogs.length === 0, "script ran");
    });
    await tc("TC-11.4-02", "switching by dropdown and tab, and downloading the standalone preview", async () => {
      await page.selectOption('select[name="space"]', "Z5");
      await page.getByRole("button", { name: "Show" }).click();
      await page.waitForURL("**space=Z5");
      has(await body(), "No assigned tasks.");
      await page.getByRole("navigation", { name: "Spaces" }).getByRole("link", { name: "MICRO" }).click();
      await page.waitForURL("**space=MICRO");
      const res = await page.request.get(`${APP}/spaces/export?space=MICRO`);
      ok(res.status() === 200 && res.headers()["content-disposition"].includes("MICRO-preview.html"), "no download");
      has(await res.text(), "MICRO-3");
    });
    await tc("TC-7.3-03", "cron route on the running app: 401 without the secret, delivers to the test recipient with it", async () => {
      ok((await fetch(`${APP}/api/cron/daily-digest`)).status === 401, "no 401");
      const res = await fetch(`${APP}/api/cron/daily-digest?force=1`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
      const json = await res.json();
      const weekend = [5, 6].includes(new Date(`${mock.today}T00:00:00Z`).getUTCDay());
      if (weekend) return ok(json.skipped === "weekend or holiday", JSON.stringify(json));
      ok(json.sent === true, JSON.stringify(json));
      ok(mock.emails.at(-1).to[0] === "test-recipient@example.com", "wrong recipient");
      has(mock.emails.at(-1).html, "both out");
      has(mock.emails.at(-1).html, "Super App");
    });
    await tc("TC-4.3-01", "no secret appears in the browser bundle or in page HTML", async () => {
      const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
      const files = walk(path.join(root, ".next/static"));
      ok(files.length > 0, "no bundle files");
      const texts = files.map((f) => fs.readFileSync(f, "utf8"));
      for (const p of ["/", "/squads/fs-revamp", "/spaces"]) texts.push(await (await page.request.get(APP + p)).text());
      for (const [k, v] of Object.entries(SECRETS)) ok(!texts.some((t) => t.includes(v)), `${k} leaked`);
      ok(texts.some((t) => t.includes("public-anon-key")), "control: the public key should be in the bundle");
      ok(!texts.some((t) => t.includes("PRIVATE-NOTE")), "leave notes reached the browser");
    });
    await tc("TC-5.4-02", "375px wide: timeline labels stay on one line", async () => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(APP);
      const heights = await page.locator("#timeline li > span:last-child > span:last-child").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      ok(heights.length === 4 && heights.every((h) => h <= 21), `label heights ${heights}`);
    });
    await tc("TC-8.3-02", "375px wide: no sideways page scroll on any page", async () => {
      await page.setViewportSize({ width: 375, height: 800 });
      for (const p of ["/", "/squads/fs-revamp", "/micro", "/spaces?space=FSR"]) {
        await page.goto(APP + p);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        ok(over <= 0, `${p} overflows by ${over}px`);
      }
      await page.goto(APP);
      await page.screenshot({ path: `${shots}/overview-phone.png`, fullPage: true });
    });
    await tc("TC-8.3-03", "dark system theme: the light-only app stays readable", async () => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(APP);
      const s = await page.evaluate(() => [getComputedStyle(document.body).color, getComputedStyle(document.body).backgroundColor]);
      ok(s[0] === "rgb(0, 0, 0)" && s[1] === "rgb(253, 251, 251)", s.join(" on "));
    });
    await tc("TC-8.5-01", "no write request reached the database or Jira during the whole run", async () => {
      const writes = mock.log.filter((r) => (r.path.startsWith("/rest/") && !["GET", "OPTIONS"].includes(r.method)));
      ok(mock.log.some((r) => r.path === "/rest/v1/leaves"), "control: nothing was read");
      ok(writes.length === 0, JSON.stringify(writes.slice(0, 3)));
    });
  } finally {
    await browser?.close();
    app.kill();
    server.close();
  }
  fs.writeFileSync(path.join(root, "test-results-e2e.json"), JSON.stringify(results, null, 1));
  console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
