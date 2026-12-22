// TC-8.2-02: a SAMPLE of real tasks (connector exports) with FAKE leave data in the built app.
// Usage: node scripts/real-sample.cjs <FSR.json> <FS.json> <MICRO.json> <FI.json> [screenshot-dir]
// The exports hold real data: keep them outside the repo. The app's own Jira login is NOT tested here:
// assignees are matched to the fake leave-app people by display name, standing in for the email lookup.
const { spawn, execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(execSync("npm root -g").toString().trim() + "/playwright"); }
const mock = require("./mock-services.cjs");

const root = path.join(__dirname, "..");
const MOCK = "http://127.0.0.1:54329";
const APP = "http://localhost:3126";
const args = process.argv.slice(2);
const shots = args[4];
const KEYS = ["FSR", "FS", "MICRO", "FI"];
const people = ["Ahmed Yousry", "Heba Adel", "Member One", "Mostafa Mohamed", "Yousef Ashraf", "Sondos Ahmed", "Nayera Khaled"];
const ids = ["ahmedy", "heba", "m1", "mostafa", "yousef", "sondos", "nayera"];
const norm = (s) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const sample = {};
KEYS.forEach((key, n) => {
  sample[key] = JSON.parse(fs.readFileSync(args[n], "utf8")).issues;
  for (const i of sample[key]) {
    const who = i.fields.assignee;
    const at = who ? people.findIndex((p) => norm(p) === norm(who.displayName)) : -1;
    if (at >= 0) who.accountId = `acc-${ids[at]}`;
  }
  mock.issues[key] = sample[key];
});

const due = (i) => i.fields.duedate;
const overdue = (i) => !!due(i) && due(i) < mock.today;
const soon = (i) => !!due(i) && due(i) >= mock.today && due(i) <= mock.plus(3);
const ownedBy = (i, list) => list.includes(i.fields.assignee?.accountId);
const squads = [
  { slug: "fs-revamp", name: "FS Revamp", key: "FSR", members: ["ahmedy", "heba", "m1"] },
  { slug: "fs-ongoing", name: "FS Ongoing", key: "FS", members: ["mostafa", "yousef"] },
  { slug: "mf", name: "MF", key: "MICRO", members: ["sondos", "nayera"] },
  { slug: "integration", name: "Integration", key: "FI", members: ["mostafa", "yousef"] },
];
const unset = [["bill-payment", "Bill Payment"], ["ksa", "KSA"], ["product", "Product"], ["super-app", "Super App"]];

const env = {
  ...process.env, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "x", JIRA_DOMAIN: MOCK, JIRA_ADMIN_EMAIL: "bot@example.com", JIRA_API_TOKEN: "x",
  NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1",
};

const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? "PASS" : "FAIL", name, detail); };

(async () => {
  const server = await mock.start(54329);
  let app, browser;
  try {
    const build = () => execSync("npx next build", { cwd: root, env, stdio: "pipe" });
    try { build(); } catch (e) { if (!String(e.stderr).includes("Retry the same command")) throw e; build(); }
    // .env.local is overridden by these variables, so the real token is never used here.
    app = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", "3126"], { cwd: root, env, stdio: "ignore" });
    for (let i = 0; ; i++) {
      try { await fetch(`${APP}/login`); break; } catch { if (i > 100) throw new Error("app didn't start"); await new Promise((r) => setTimeout(r, 200)); }
    }
    browser = await playwright.chromium.launch();
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "boss@example.com");
    await page.fill('input[name="password"]', mock.PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByTestId("topbar").waitFor();
    const card = (name) => page.locator('[data-testid="squad-card"]').filter({ has: page.getByRole("link", { name, exact: true }) }).innerText();

    check("8 squad cards", (await page.locator('[data-testid="squad-card"]').count()) === 8);
    for (const s of squads) {
      const l = sample[s.key];
      const want = `${l.length} open · ${l.filter(overdue).length} overdue · ${l.filter(soon).length} due in 3 days`;
      check(`card ${s.name} (${s.key})`, (await card(s.name)).includes(want), want);
    }
    for (const [, name] of unset) check(`card ${name}`, (await card(name)).includes("Jira project not set yet"), "Jira project not set yet");
    for (const [name, want] of [["FS Revamp", "Heba Adel acting"], ["FS Ongoing", "Mostafa Mohamed — in"], ["MF", "Both out"], ["KSA", "status unknown"]])
      check(`focal status ${name}`, (await card(name)).includes(want), want);

    const flags = await page.locator("#flags").innerText();
    check("flag: focal and replacement both out", flags.includes("Sondos Ahmed and Nayera Khaled are both out"));
    check("flag: too many out", flags.includes("MF: Too many out"));
    const all = KEYS.flatMap((k) => sample[k]);
    const onLeave = { ahmedy: "Ahmed Yousry", sondos: "Sondos Ahmed", nayera: "Nayera Khaled" };
    for (const [id, name] of Object.entries(onLeave)) {
      const n = all.filter((i) => ownedBy(i, [`acc-${id}`]) && overdue(i)).length;
      const listed = flags.includes(`${name} is on leave and owns ${n} overdue task`);
      check(`flag: overdue tasks of ${name}`, n ? listed : !flags.includes(`${name} is on leave and owns`), `${n} overdue in sample`);
    }

    const riskWant = new Set();
    for (const s of squads) {
      const away = s.members.filter((m) => ["ahmedy", "sondos", "nayera", "m1"].includes(m)).map((m) => `acc-${m}`);
      for (const i of sample[s.key]) if (ownedBy(i, away)) riskWant.add(i.key);
    }
    const riskShown = await page.locator("#risk tbody tr td:first-child").allInnerTexts();
    check("tasks at risk match the sample", riskShown.length === riskWant.size && riskShown.every((k) => riskWant.has(k.trim())), `${riskWant.size} expected, ${riskShown.length} shown`);
    if (shots) await page.screenshot({ path: path.join(shots, "sample-overview.png"), fullPage: true });

    for (const s of squads) {
      await page.goto(`${APP}/squads/${s.slug}`);
      const accounts = s.members.map((m) => `acc-${m}`);
      const want = sample[s.key].filter((i) => ownedBy(i, accounts) || !i.fields.assignee).map((i) => i.key).sort();
      const links = await page.locator("#tasks tbody a").evaluateAll((els) => els.map((e) => [e.textContent, e.getAttribute("href")]));
      const shown = links.map((l) => l[0]).sort();
      check(`detail ${s.name}: members' and unassigned tasks, with links`,
        JSON.stringify(shown) === JSON.stringify(want) && links.every(([k, h]) => h.endsWith(`/browse/${k}`)), `${want.length} expected, ${shown.length} shown`);
    }
    for (const [slug, name] of unset) {
      await page.goto(`${APP}/squads/${slug}`);
      check(`detail ${name}`, (await page.locator("#tasks").innerText()).includes("Jira project not set yet"));
    }
    check("no browser errors", errors.length === 0, errors[0] ?? "");
    check("no database writes", !mock.log.some((r) => r.path.startsWith("/rest/v1/") && !["GET", "OPTIONS"].includes(r.method)));
  } catch (e) {
    check("run completed", false, String(e.message).split("\n")[0]);
  } finally {
    await browser?.close();
    app?.kill();
    server.close();
  }
  const failed = checks.filter((c) => !c.ok);
  const sizes = KEYS.map((k) => `${k} ${sample[k].length}`).join(", ");
  fs.writeFileSync(path.join(root, "test-results-real-sample.json"), JSON.stringify({ ok: !failed.length, total: checks.length, sizes, failed: failed.map((c) => c.name) }));
  console.log(`${checks.length - failed.length}/${checks.length} passed (${sizes})`);
  process.exit(failed.length ? 1 : 0);
})();
