// TC-10.5-02: shows an export of the REAL sprint in the built app and compares every bar with the export.
// Usage: node scripts/real-sprint.cjs <export.json> [screenshot.png]
// The export is the Jira search response ({ issues: [...] }). It holds real data: keep it outside the repo.
const { spawn, execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(execSync("npm root -g").toString().trim() + "/playwright"); }
const mock = require("./mock-services.cjs");

const root = path.join(__dirname, "..");
const MOCK = "http://127.0.0.1:54329";
const [file, shot] = process.argv.slice(2);
const { issues } = JSON.parse(fs.readFileSync(file, "utf8"));
mock.issues.MICRO = issues;
const env = {
  ...process.env, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "x", JIRA_DOMAIN: MOCK, JIRA_ADMIN_EMAIL: "bot@example.com", JIRA_API_TOKEN: "x",
  NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1",
};

(async () => {
  const server = await mock.start(54329);
  let app, browser, result;
  try {
    const build = () => execSync("npx next build", { cwd: root, env, stdio: "pipe" });
    try { build(); } catch (e) { if (!String(e.stderr).includes("Retry the same command")) throw e; build(); }
    app = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", "3125"], { cwd: root, env, stdio: "ignore" });
    for (let i = 0; ; i++) {
      try { await fetch("http://localhost:3125/login"); break; } catch { if (i > 100) throw new Error("app didn't start"); await new Promise((r) => setTimeout(r, 200)); }
    }
    browser = await playwright.chromium.launch();
    const page = await browser.newPage();
    await page.goto("http://localhost:3125/login", { waitUntil: "networkidle" });
    await page.fill('input[name="email"]', "boss@example.com");
    await page.fill('input[name="password"]', mock.PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByTestId("topbar").waitFor();
    await page.goto("http://localhost:3125/micro");

    const expected = {};
    for (const i of issues) if (i.fields.assignee) expected[i.fields.assignee.displayName] = (expected[i.fields.assignee.displayName] ?? 0) + 1;
    const shown = Object.fromEntries(await page.getByTestId("bar").evaluateAll((rows) => rows.map((r) => [r.firstElementChild.getAttribute("title"), Number(r.lastElementChild.textContent)])));
    const titles = (await page.locator('[data-testid="bar"] [title*=" — "]').evaluateAll((els) => els.map((e) => e.getAttribute("title")))).join("\n");
    const wrong = Object.keys({ ...expected, ...shown }).filter((n) => expected[n] !== shown[n]);
    const missing = issues.filter((i) => !titles.includes(`${i.key} — `)).map((i) => i.key);
    if (shot) await page.screenshot({ path: shot, fullPage: true });
    result = { ok: !wrong.length && !missing.length, issues: issues.length, people: Object.keys(shown).length, wrong: wrong.length, missing: missing.length };
  } catch (e) {
    result = { ok: false, error: String(e.message).split("\n")[0] };
  } finally {
    await browser?.close();
    app?.kill();
    server.close();
  }
  fs.writeFileSync(path.join(root, "test-results-real-sprint.json"), JSON.stringify(result));
  console.log(JSON.stringify(result));
  process.exit(result.ok ? 0 : 1);
})();
