// Browser check of live/squads-live.cjs against local fake Jira and leave services. No real data or tokens.
// Usage: node scripts/live-app-e2e.cjs
const { spawn, execSync } = require("node:child_process");
const assert = require("node:assert");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(execSync("npm root -g").toString().trim() + "/playwright"); }

const script = path.join(__dirname, "..", "live", "squads-live.cjs");
const d = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString("en-CA");
const issue = (key, assignee, o = {}) => ({ key, fields: { summary: o.summary ?? `Task ${key}`, status: { name: o.status ?? "To Do", statusCategory: { key: "new" } }, assignee: assignee ? { displayName: assignee } : null, duedate: o.due ?? null, updated: d(o.updated ?? 0), labels: [] } });
const projects = {
  FSR: [issue("FSR-1", "ahmed.yousry", { due: d(-2) }), issue("FSR-2", "Heba Adel", { status: "Blocked", due: d(-20), updated: -30 }), issue("FSR-3", null, { due: d(-7), summary: "<img src=x onerror=window.hacked=1>" })],
  FS: [issue("FS-1", "Mostafa Mohamed", { due: d(1) })], MICRO: [issue("MICRO-1", "sondos ahmed", { due: d(-1) })], FI: [], BP25: [issue("BP25-1", "Zeyad Mamdouh")],
};
const writes = [];
let revoked = false;
const fake = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const send = (body, code = 200) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  if (req.method !== "GET") writes.push(req.method + req.url);
  if (revoked) return send({}, 401);
  if (url.pathname === "/rest/api/3/myself") return send({ accountId: "me" });
  if (url.pathname === "/rest/api/3/field") return send([]);
  if (url.pathname === "/rest/api/3/search/jql") {
    const jql = url.searchParams.get("jql"), key = jql.match(/project = "?([A-Z0-9]+)/)[1];
    return send({ issues: jql.includes("openSprints") ? projects.MICRO : projects[key] ?? [] });
  }
  const table = { employees: [{ id: "1", name: "Sondos Ahmed", email: "", active: true, squad_id: null }], leaves: [{ id: "l", employee_id: "1", status: "Approved", duration_type: "full", start_date: d(0), end_date: d(2) }], squads: [] }[url.pathname.replace("/rest/v1/", "")];
  return table ? send(table) : send({}, 404);
});

(async () => {
  const results = [];
  const check = async (id, name, fn) => {
    try { await fn(); results.push([id, true, name]); console.log("PASS", id, name); }
    catch (e) { results.push([id, false, name]); console.log("FAIL", id, name, "-", e.message.split("\n")[0]); }
  };
  await new Promise((r) => fake.listen(54331, "127.0.0.1", r));
  const FAKE = "http://127.0.0.1:54331", APP = "http://localhost:3131";
  const config = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "live-")), "squads-config.json");
  fs.writeFileSync(config, JSON.stringify({ squads: { "Bill Payment": "BP25" } }));
  let out = "";
  const app = spawn(process.execPath, [script], { env: { PATH: process.env.PATH, PORT: "3131", JIRA_SITE: FAKE, JIRA_ADMIN_EMAIL: "me@example.com", JIRA_API_TOKEN: "test-token-123", SUPABASE_URL: FAKE, SUPABASE_SERVICE_ROLE_KEY: "test-key-456", SQUADS_CONFIG: config } });
  app.stdout.on("data", (c) => (out += c));
  app.stderr.on("data", (c) => (out += c));
  let browser;
  try {
    for (let i = 0; !out.includes("Open http"); i++) { if (i > 100) throw new Error("script did not start: " + out); await new Promise((r) => setTimeout(r, 100)); }
    browser = await playwright.chromium.launch();
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const text = (sel) => page.locator(sel).innerText();
    const card = (name) => page.locator(".grid .card").filter({ has: page.locator("h3", { hasText: new RegExp(`^${name}$`) }) }).innerText();
    await page.goto(APP);
    await page.locator(".grid .card").first().waitFor();

    await check("TC-L-08", "8 cards, mapped squad 5 loads, others say not set", async () => {
      assert.equal(await page.locator(".grid .card").count(), 8);
      assert.match(await card("Bill Payment"), /1 open/);
      assert.match(await card("KSA"), /Jira project not set yet/);
    });
    await check("TC-L-09", "cards show ageing buckets, unassigned and leave flag", async () => {
      assert.match(await card("FS Revamp"), /3 open · 3 overdue[\s\S]*1–3d: 1\s*4–14d: 1\s*over 14d: 1[\s\S]*1 unassigned/);
      assert.match(await card("MF"), /Focal out: Sondos Ahmed[\s\S]*owns 1 overdue: MICRO-1/);
    });
    await check("TC-L-10", "comparison strip covers each mapped project", async () => {
      const table = await page.locator(".card", { hasText: "Squad comparison" }).innerText();
      for (const k of ["FSR", "FS", "MICRO", "FI", "BP25"]) assert.ok(table.includes(k), k);
      assert.match(table, /33%/);
    });
    await check("TC-L-11", "last sync and cache age are shown; Refresh now picks up new tasks", async () => {
      assert.match(await text("#sync"), /Last sync: .+ · cache age \dm \d+s of 5m 0s/);
      projects.FS.push(issue("FS-2", "Yousef Ashraf"));
      await page.click("#refresh");
      await page.waitForFunction(() => document.querySelector(".grid").innerText.includes("2 open"));
    });
    await check("TC-L-12", "a failed refresh keeps the old data and says so", async () => {
      revoked = true;
      await page.click("#refresh");
      await page.waitForFunction(() => document.getElementById("sync").innerText.includes("Refresh failed"));
      assert.match(await card("FS Ongoing"), /2 open/);
      revoked = false;
    });
    await check("TC-L-13", "digest is copied as plain text", async () => {
      await page.click("#digest");
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.match(copied, /Squads morning digest[\s\S]*No Jira project set: KSA, Product, Super App/);
      assert.match(copied, /Focal out: Sondos Ahmed/);
    });
    await check("TC-L-14", "detail view merges name spellings and separates unassigned", async () => {
      await page.click('.grid a[href="#s0"]:not(.sub)');
      await page.locator("#r").waitFor();
      assert.match(await text("#m"), /Focal: Ahmed Yousry: 1 open, 1 overdue/);
      assert.match(await text("#r"), /^2 tasks/);
      assert.ok(!(await text("#r")).includes("FSR-3"));
      await page.click('.tabs button[data-s="unassigned"]');
      assert.match(await text("#r"), /^1 tasks[\s\S]*FSR-3/);
    });
    await check("TC-L-15", "Jira text is shown as text, never run", async () => {
      assert.ok((await text("#r")).includes("<img src=x"));
      assert.equal(await page.evaluate(() => window.hacked), undefined);
    });
    await check("TC-L-16", "CSV download holds the filtered tasks", async () => {
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#csv")]);
      const csv = fs.readFileSync(await dl.path(), "utf8");
      assert.ok(csv.includes("FSR-3") && !csv.includes("FSR-1"));
    });
    await check("TC-L-17", "watchlist filters blocked and stale with Jira links", async () => {
      await page.goto(APP + "/#watch");
      await page.locator("#r").waitFor();
      assert.match(await text("#r"), /^1 tasks[\s\S]*FSR-2/);
      await page.click('.quick button[data-v="stale"]');
      assert.match(await text("#r"), /^1 tasks[\s\S]*FSR-2/);
      assert.equal(await page.locator("#r a", { hasText: "FSR-2" }).getAttribute("href"), FAKE + "/browse/FSR-2");
      await page.fill("#days", "40");
      await page.locator("#days").blur();
      assert.match(await text("#r"), /^0 tasks/);
    });
    await check("TC-L-18", "overtime draft is built, kept after reload, copied and exported", async () => {
      await page.goto(APP + "/#draft-FSR-2");
      await page.locator("#n").waitFor();
      await page.selectOption("#t", "overtime");
      await page.fill("#h", "2");
      await page.fill("#n", "Fixed the release");
      await page.reload();
      await page.waitForFunction(() => document.getElementById("p")?.textContent.includes("Fixed the release"));
      assert.match(await text("#p"), /Overtime on FSR-2 - Task FSR-2[\s\S]*Hours: 2/);
      const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
      assert.match(fs.readFileSync(await dl.path(), "utf8"), /Fixed the release/);
    });
    await check("TC-L-19", "MICRO sprint view still works", async () => {
      await page.goto(APP + "/#micro");
      await page.locator(".bar").first().waitFor();
      assert.match(await text("#m"), /Sondos Ahmed/);
    });
    await check("TC-L-20", "no token or key in the page, data or output; nothing written; foreign requests refused", async () => {
      const data = await (await fetch(APP + "/api/data")).text() + await (await fetch(APP)).text() + out;
      for (const secret of ["test-token-123", "test-key-456", Buffer.from("me@example.com:test-token-123").toString("base64")]) assert.ok(!data.includes(secret));
      assert.deepEqual(writes, []);
      assert.equal((await fetch(APP + "/api/refresh", { method: "POST" })).status, 403);
      const status = await new Promise((r) => http.get({ host: "localhost", port: 3131, path: "/api/data", headers: { Host: "evil.example" } }, (res) => r(res.statusCode)));
      assert.equal(status, 403);
      assert.deepEqual(errors, []);
    });
  } finally {
    await browser?.close();
    app.kill();
    fake.close();
  }
  fs.writeFileSync(path.join(__dirname, "..", "test-results-live-app.json"), JSON.stringify(results.map(([id, ok, title]) => ({ id, ok, title }))));
  const failed = results.filter((r) => !r[1]).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  process.exit(failed || results.length < 13 ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
