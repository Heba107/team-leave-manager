// TC-8.2-03: the built app reading REAL Jira with the token in .env.local, with FAKE leave data.
// Usage: node scripts/live-jira.cjs <screenshot-dir> <FSR> <FS> <MICRO> <FI>   (independent open-task counts)
// Real data appears in the screenshots: keep them outside the repo. The token is never printed.
const { spawn, execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(execSync("npm root -g").toString().trim() + "/playwright"); }
const mock = require("./mock-services.cjs");

const root = path.join(__dirname, "..");
const MOCK = "http://127.0.0.1:54329";
const APP = "http://localhost:3128";
const [shots, ...counts] = process.argv.slice(2);
const secret = Object.fromEntries(fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const SITE = `https://${secret.JIRA_DOMAIN}`;
const auth = `Basic ${Buffer.from(`${secret.JIRA_ADMIN_EMAIL}:${secret.JIRA_API_TOKEN}`).toString("base64")}`;
const jira = async (p) => {
  const r = await fetch(SITE + p, { headers: { Authorization: auth, Accept: "application/json" } });
  if (!r.ok) throw new Error(`Jira HTTP ${r.status}`);
  return r.json();
};
const all = async (jql) => {
  const out = [];
  let token;
  do {
    const b = await jira(`/rest/api/3/search/jql?${new URLSearchParams({ jql, fields: "duedate", maxResults: "100", ...(token && { nextPageToken: token }) })}`);
    out.push(...(b.issues ?? []));
    token = b.nextPageToken;
  } while (token);
  return out;
};

const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? "PASS" : "FAIL", name, detail); };
const env = {
  ...process.env, ...secret, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "x", NODE_USE_ENV_PROXY: "1", NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1",
};

(async () => {
  const server = await mock.start(54329);
  let app, browser, matched = 0, borrowed = [], seconds = null;
  try {
    // Give the fake leave people their real Jira email where the name finds exactly one account, so the app's email lookup is exercised.
    const person = (id) => mock.tables.employees.find((e) => e.id === id);
    const accounts = {};
    for (const e of mock.tables.employees) {
      if (e.id === "boss" || e.id === "m1") continue;
      const found = [...new Map((await Promise.all(["FSR", "FS", "MICRO", "FI"].map((k) => jira(`/rest/api/3/user/assignable/search?project=${k}&query=${encodeURIComponent(e.name)}&maxResults=50`)))).flat().map((u) => [u.accountId, u])).values()]
        .filter((u) => u.active && u.accountType === "atlassian" && u.emailAddress && u.displayName.trim().toLowerCase() === e.name.toLowerCase());
      if (found.length === 1) { e.email = found[0].emailAddress; accounts[e.id] = found[0].accountId; matched++; }
    }
    // Stand-ins: so the per-person and overdue checks have something to count, a fake person on leave with no exact match
    // borrows the real account that has the most overdue tasks in their squad's project. Local test only.
    for (const [id, key] of [["ahmedy", "FSR"], ["sondos", "MICRO"], ["nayera", "MICRO"]]) {
      if (accounts[id]) continue;
      const b = await jira(`/rest/api/3/search/jql?${new URLSearchParams({ jql: `project = ${key} AND statusCategory != Done AND duedate < "${mock.today}" AND assignee IS NOT EMPTY`, fields: "assignee", maxResults: "100" })}`);
      const tally = new Map();
      for (const i of b.issues ?? []) tally.set(i.fields.assignee.accountId, { n: (tally.get(i.fields.assignee.accountId)?.n ?? 0) + 1, u: i.fields.assignee });
      const top = [...tally.values()].filter((t) => t.u.emailAddress && !Object.values(accounts).includes(t.u.accountId)).sort((x, y) => y.n - x.n)[0];
      if (top) { person(id).email = top.u.emailAddress; accounts[id] = top.u.accountId; borrowed.push(id); }
    }
    console.log(`stand-in accounts borrowed for: ${borrowed.join(", ") || "none"}`);
    check("fake leave people matched to real accounts", Object.keys(accounts).length > 0, `${matched} by exact name, ${borrowed.length} stand-ins`);
    console.log(`fake people with a real account: ${Object.keys(accounts).join(", ") || "none"}`);

    const build = () => execSync("npx next build", { cwd: root, env, stdio: "pipe" });
    try { build(); } catch (e) { if (!String(e.stderr).includes("Retry the same command")) throw e; build(); }
    app = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", "3128"], { cwd: root, env, stdio: "ignore" });
    for (let i = 0; ; i++) {
      try { await fetch(`${APP}/login`); break; } catch { if (i > 100) throw new Error("app didn't start"); await new Promise((r) => setTimeout(r, 200)); }
    }
    browser = await playwright.chromium.launch();
    const page = await browser.newPage();
    page.setDefaultTimeout(240000);
    await page.goto(`${APP}/login`, { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "boss@example.com");
    await page.fill('input[name="password"]', mock.PASSWORD);
    const started = Date.now();
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByTestId("topbar").waitFor();
    seconds = Math.round((Date.now() - started) / 1000);
    check("overview loads with real Jira", true, `${seconds}s on first load`);
    const card = (name) => page.locator('[data-testid="squad-card"]').filter({ has: page.getByRole("link", { name, exact: true }) }).innerText();
    check("8 squad cards", (await page.locator('[data-testid="squad-card"]').count()) === 8);
    const squads = [["fs-revamp", "FS Revamp", "FSR", ["ahmedy", "heba"]], ["fs-ongoing", "FS Ongoing", "FS", ["mostafa", "yousef"]], ["mf", "MF", "MICRO", ["sondos", "nayera"]], ["integration", "Integration", "FI", ["mostafa", "yousef"]]];
    for (const [i, [, name, key]] of squads.entries()) {
      const got = Number((await card(name)).match(/(\d+) open ·/)?.[1]);
      const want = Number(counts[i]);
      // Jira changes while this runs: allow 1%.
      check(`${key} open tasks match Jira`, Math.abs(got - want) <= Math.max(2, want * 0.01), `app ${got}, Jira connector ${want}`);
    }
    for (const name of ["Bill Payment", "KSA", "Product", "Super App"]) check(`card ${name} says not set`, (await card(name)).includes("Jira project not set yet"));
    const body = await page.locator("body").innerText();
    check("no Jira error notes", !/Jira request failed|Tasks unavailable|only the first 5000/.test(body));

    const overdueOf = {};
    for (const id of ["ahmedy", "sondos", "nayera"]) {
      if (!accounts[id]) continue;
      const list = await all(`project in (FSR, FS, MICRO, FI) AND assignee = "${accounts[id]}" AND statusCategory != Done`);
      overdueOf[id] = list.filter((x) => x.fields.duedate && x.fields.duedate < mock.today).length;
    }
    const flags = await page.locator("#flags").innerText();
    for (const [id, n] of Object.entries(overdueOf)) {
      const name = person(id).name;
      const listed = flags.match(new RegExp(`${name} is on leave and owns (\\d+) overdue`))?.[1];
      check(`overdue-on-leave flag for ${name}`, Number(listed ?? 0) === n, `app ${listed ?? 0}, Jira ${n}`);
    }
    await page.screenshot({ path: path.join(shots, "live-overview.png"), fullPage: true });

    for (const [slug, name, key, members] of squads) {
      await page.goto(`${APP}/squads/${slug}`);
      for (const id of members) {
        if (!accounts[id]) continue;
        const want = (await all(`project = "${key}" AND assignee = "${accounts[id]}" AND statusCategory != Done`)).length;
        const row = await page.locator("#members tr").filter({ hasText: person(id).name }).innerText();
        const got = Number(row.match(/(\d+) \(\d+ overdue\)/)?.[1]);
        check(`${name}: ${person(id).name}'s open tasks`, got === want, `app ${got}, Jira ${want}`);
      }
      const hrefs = await page.locator("#tasks tbody a").evaluateAll((els) => els.map((e) => e.href));
      check(`${name}: task links point to the real site`, hrefs.every((h) => h.startsWith(`${SITE}/browse/${key}-`)), `${hrefs.length} links`);
    }

    await page.goto(`${APP}/micro`);
    const bars = await page.getByTestId("bar").evaluateAll((r) => r.map((e) => Number(e.lastElementChild.textContent)));
    const sprint = (await all('project = "MICRO" AND sprint in openSprints() AND assignee IS NOT EMPTY')).length;
    check("MICRO sprint chart totals match Jira", bars.reduce((a, b) => a + b, 0) === sprint, `app ${bars.reduce((a, b) => a + b, 0)}, Jira ${sprint}`);
    await page.screenshot({ path: path.join(shots, "live-micro.png"), fullPage: true });

    await page.goto(`${APP}/spaces?space=FI`);
    check("spaces dropdown lists every accessible space", (await page.locator('select[name="space"] option').count()) >= 112, `${await page.locator('select[name="space"] option').count()} options`);
    check("a space shows assigned tasks with comment counts", (await page.getByTestId("bar").count()) > 0 && (await page.locator("th", { hasText: "Comments" }).count()) === 1);
    const exp = await page.request.get(`${APP}/spaces/export?space=FI`);
    check("standalone preview downloads", exp.status() === 200);

    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const texts = walk(path.join(root, ".next/static")).map((f) => fs.readFileSync(f, "utf8"));
    texts.push(await page.content(), await exp.text());
    check("real token is not in the browser bundle, pages or export", !texts.some((t) => t.includes(secret.JIRA_API_TOKEN) || t.includes(auth.slice(6))));
    check("no database writes", !mock.log.some((r) => r.path.startsWith("/rest/v1/") && !["GET", "OPTIONS"].includes(r.method)));
  } catch (e) {
    check("run completed", false, String(e.message).split("\n")[0]);
  } finally {
    await browser?.close();
    app?.kill();
    server.close();
  }
  const failed = checks.filter((c) => !c.ok);
  fs.writeFileSync(path.join(root, "test-results-live-jira.json"), JSON.stringify({ ok: !failed.length, total: checks.length, seconds, matched, borrowed: borrowed.length, failed: failed.map((c) => `${c.name} (${c.detail})`) }));
  console.log(`${checks.length - failed.length}/${checks.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
