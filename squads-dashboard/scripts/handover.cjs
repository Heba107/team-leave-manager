// Runs every check and writes handover.md from the actual results.
const { execSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const LEAVE_APP = "/home/user/team-leave-manager";
const sh = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: "pipe", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } }).toString();
const tryRun = (cmd) => { try { sh(cmd); return { ok: true }; } catch (e) { return { ok: false, error: String(e.stderr || e.message).trim().split("\n").at(-1) }; } };

async function devServer() {
  const child = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev", "-p", "3124"], { cwd: root });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  try {
    for (let i = 0; i < 150; i++) {
      try { const r = await fetch("http://localhost:3124/login"); return { ok: r.status === 200, error: `HTTP ${r.status}` }; }
      catch { await new Promise((r) => setTimeout(r, 300)); }
    }
    return { ok: false, error: `didn't start: ${out.trim().replace(/\s+/g, " ").slice(-300)}` };
  } finally { child.kill(); }
}

(async () => {
  const cases = [];
  tryRun("npx vitest run --reporter=json --outputFile=test-results-unit.json");
  for (const f of JSON.parse(fs.readFileSync(path.join(root, "test-results-unit.json"))).testResults)
    for (const a of f.assertionResults) {
      const [, id, title] = a.title.match(/^(TC-(?:[\d.]+|L)-\d+) (.*)$/);
      cases.push({ id, title, how: "unit", status: a.status === "passed" ? "PASS" : a.status === "failed" ? "FAIL" : "NOT RUN" });
    }
  fs.rmSync(path.join(root, "test-results-e2e.json"), { force: true });
  tryRun("node scripts/e2e.cjs");
  for (const r of JSON.parse(fs.readFileSync(path.join(root, "test-results-e2e.json"))))
    cases.push({ id: r.id, title: r.title, how: "browser, stand-ins", status: r.ok ? "PASS" : "FAIL", note: r.error });

  const check = (id, title, how, r) => cases.push({ id, title, how, status: r.ok ? "PASS" : "FAIL", note: r.ok ? "" : r.error });
  let dev = await devServer();
  // Next 16.4.2 sometimes stops once with its security-upgrade notice; retry only for that.
  if (!dev.ok && /security/i.test(dev.error)) dev = await devServer();
  check("TC-1.5-02", "the dev server from launch.json starts and serves the sign-in page (one retry allowed for the Next.js security notice)", "live process", dev);
  check("TC-8.1-01", "npm test passes", "command", tryRun("npm test"));
  check("TC-8.1-02", "npm run build passes (retried once after the Next.js security notice)", "command",
    tryRun("npm run build").ok ? { ok: true } : tryRun("npm run build"));
  check("TC-8.1-03", "TypeScript type-check passes", "command", tryRun("npm run typecheck"));
  const dirty = sh("git status --porcelain", LEAVE_APP).trim();
  check("TC-8.5-02", "Team Leave Manager working tree is clean (git status)", "command", { ok: !dirty, error: dirty });

  fs.rmSync(path.join(root, "test-results-live-app.json"), { force: true });
  tryRun("node scripts/live-app-e2e.cjs");
  const liveApp = path.join(root, "test-results-live-app.json");
  if (fs.existsSync(liveApp))
    for (const r of JSON.parse(fs.readFileSync(liveApp))) cases.push({ id: r.id, title: r.title, how: "browser, fake Jira and leave app", status: r.ok ? "PASS" : "FAIL" });
  else check("TC-L-08", "live dashboard browser checks run", "browser", { ok: false, error: "did not run" });
  check("TC-L-21", "the token prompt stays hidden and the token is not saved", "real terminal, fake Jira", tryRun("python3 -I scripts/live-prompt-check.py"));
  const own = cases.find((c) => c.id === "TC-1.1-02" && c.status === "FAIL");
  if (own) own.note = "expected: the dashboard is now a folder inside the Team Leave Manager repository, where you had it pushed";

  const unit = cases.filter((c) => c.how === "unit" && c.status === "FAIL");
  const suite = cases.find((c) => c.id === "TC-8.1-01" && c.status === "FAIL");
  if (suite && unit.length === 1) suite.note = `fails only because of ${unit[0].id} (the same failure counted again)`;

  const blocked = [
    ["TC-0.1-01", "Jira keys for squads 5–8 are set in config/squads.ts", "needs your choice of project keys"],
    ["TC-0.3-01", "DIGEST_TO holds the real recipient", "needs the address"],
    ["TC-0.4-01", "real Supabase, Jira and Resend credentials are in .env.local", "no credentials in this session"],
    ["TC-4.1-04", "sign in with your real leave-app password", "needs real Supabase keys and your password"],
    ["TC-4.2-03", "your real admin account is let in", "needs real Supabase keys and your password"],
    ["TC-8.2-01", "local run with real leave data and real Jira: 8 squads, tasks for FSR/FS/MICRO/FI", "needs real credentials"],
    ["TC-8.4-02", "the morning email arrives in a real inbox", "needs a Resend key and your OK"],
    ["TC-9.1-01", "Vercel project created with env vars", "you said: GitHub only, no Vercel or Supabase push"],
    ["TC-9.2-01", "deployed dashboard and first morning email checked", "you said: GitHub only, no Vercel or Supabase push"],
  ];
  const realFile = path.join(root, "test-results-real-sprint.json");
  const real = fs.existsSync(realFile) ? JSON.parse(fs.readFileSync(realFile)) : null;
  const title = "MICRO chart from the real sprint viewed in the browser; every bar matches Jira";
  if (real) cases.push({ id: "TC-10.5-02", title, how: "browser, real sprint export", status: real.ok ? "PASS" : "FAIL",
    note: real.ok ? `${real.issues} issues, ${real.people} assignees; data came through the Jira connector, not an API token` : real.error ?? `${real.wrong} wrong bars, ${real.missing} missing keys` });
  else blocked.push(["TC-10.5-02", title, "run scripts/real-sprint.cjs with a sprint export"]);
  // Recorded results of runs that need real data or a real token; present only where they were run.
  const recorded = (file) => (fs.existsSync(path.join(root, file)) ? JSON.parse(fs.readFileSync(path.join(root, file))) : null);
  const sample = recorded("test-results-real-sample.json");
  if (sample) cases.push({ id: "TC-8.2-02", title: "sample of real FSR/FS/MICRO/FI tasks with fake leave data: squads 1–4 and 5–8 display correctly",
    how: "browser, real task sample", status: sample.ok ? "PASS" : "FAIL",
    note: sample.ok ? `${sample.total} checks; ${sample.sizes} most recently updated open tasks via the connector; FS Revamp and FS Ongoing detail pages had no matching tasks, so those two checks prove little; app's Jira login not tested` : sample.failed.join(", ") });
  const live = recorded("test-results-live-jira.json");
  if (live) cases.push({ id: "TC-8.2-03", title: "app reading real Jira with the API token, fake leave data: counts match Jira, squads 5–8 not set, token not exposed",
    how: "browser, live Jira", status: live.ok ? "PASS" : "FAIL",
    note: live.ok ? `${live.total} checks; first load ${live.seconds}s; ${live.matched} fake person matched by name, ${live.borrowed} stood in by a real account` : live.failed.join(", ") });
  const auth = recorded("test-results-jira-auth.json");
  if (auth) cases.push({ id: "TC-0.4-02", title: "the Jira API token authenticates", how: "live Jira", status: auth.ok ? "PASS" : "FAIL", note: `${auth.date}: ${auth.note}` });

  for (const [id, title, note] of blocked) cases.push({ id, title, how: "—", status: "BLOCKED", note });

  const tasks = {
    "0.1": "Jira keys for squads 5–8", "0.2": "“Too many out” threshold", "0.3": "DIGEST_TO address", "0.4": "Credentials",
    "1.1": "Create the app", "1.2": ".env.example and .gitignore", "1.3": "Design tokens", "1.4": "vitest and npm test", "1.5": "launch.json",
    "2.1": "config/squads.ts", "2.2": "lib/types.ts", "2.3": "Read-only Supabase reads", "2.4": "Leave-day and date math", "2.5": "Read-only Jira client", "2.6": "No-write test",
    "3.1": "Name matching", "3.2": "Squad members", "3.3": "Who's out", "3.4": "Acting focal point", "3.5": "Flag: both out", "3.6": "Flag: too many out",
    "3.7": "Flag: overdue while on leave", "3.8": "Tasks at risk", "3.9": "Balance and usage", "3.10": "Shared people",
    "4.1": "Sign-in page", "4.2": "Admins only", "4.3": "No secrets in browser",
    "5.1": "Top bar", "5.2": "Red flags panel", "5.3": "Squad cards", "5.4": "Timeline", "5.5": "Workload chart", "5.6": "Tasks at risk table",
    "6.1": "Members table", "6.2": "Tasks by person", "6.3": "Upcoming leaves", "6.4": "Leave usage", "6.5": "No-Jira-key message",
    "7.1": "Email content", "7.2": "Resend sender", "7.3": "Cron route", "7.4": "vercel.json cron", "7.5": "Skip and content tests",
    "8.1": "Tests and build", "8.2": "Run with real credentials", "8.3": "Yellow notes, themes, phone width", "8.4": "Real test email", "8.5": "Leave app untouched",
    "9.1": "Vercel project", "9.2": "Deploy",
    "10.1": "Assigned only", "10.2": "Stacked bars", "10.3": "Counts and tooltip", "10.4": "Sprint scope", "10.5": "Check against real sprint",
    "L": "Live dashboard (single file)", "11.1": "All spaces", "11.2": "Comments", "11.3": "Jira links", "11.4": "Switcher, preview, live route",
  };
  const byTask = (t) => cases.filter((c) => c.id.startsWith(`TC-${t}-`));
  const rows = Object.entries(tasks).map(([t, name]) => {
    const c = byTask(t);
    const n = (s) => c.filter((x) => x.status === s).length;
    const verdict = !c.length ? "NO TEST" : n("FAIL") ? "FAIL" : n("BLOCKED") ? (n("PASS") ? "PARTLY (rest blocked)" : "BLOCKED") : "PASS";
    return { t, name, pass: n("PASS"), fail: n("FAIL"), blocked: n("BLOCKED"), verdict };
  });
  const count = (list, k, v) => list.filter((x) => x[k] === v).length;
  const sortId = (a, b) => a.id.localeCompare(b.id, "en", { numeric: true });
  const cell = (s) => String(s ?? "").replace(/\|/g, "/");
  const failed = cases.filter((c) => c.status === "FAIL");

  const md = `# Handover — Squads Dashboard test results

Run date: ${new Date().toISOString().slice(0, 10)} · Regenerate with \`node scripts/handover.cjs\`

## Summary
| | Count |
|---|---|
| Test cases | ${cases.length} |
| **Passed** | **${count(cases, "status", "PASS")}** |
| **Failed** | **${failed.length}** |
| Blocked (not run) | ${count(cases, "status", "BLOCKED")} |
| Tasks passed | ${count(rows, "verdict", "PASS")} of ${rows.length} |
| Tasks partly passed | ${count(rows, "verdict", "PARTLY (rest blocked)")} |
| Tasks blocked | ${count(rows, "verdict", "BLOCKED")} |

**Not every task is passed.** The blocked ones need your credentials, decisions or go-ahead; they were not run.

**What “passed” means here:** leave data and sign-in are always local stand-ins with fake data, because there are no Supabase or Resend credentials in this session. Jira was tested live only where a case says so. Stand-ins don’t reproduce Supabase row-level security or real email delivery.

## Test it on your computer
Needs Node.js 20 or newer. The link works only while the command is running.

**Demo (fake data, no keys).** In the \`squads-dashboard\` folder:

1. \`npm install\`
2. \`npm run demo\`
3. Open http://localhost:3000 and sign in with \`boss@example.com\` / \`correct-password\`

**Your real data.** Copy \`.env.example\` to \`.env.local\`, fill in the Supabase and Jira values, run \`npm run dev\`, open http://localhost:3000 and sign in with your leave app admin account.

**If the page can’t be reached:** check the command is still running in its window, and that you opened it on the same computer.

## What was built
The original \`~/squads-dashboard\` was not reachable (not on GitHub, and this session can't use your computer), so the app was **rebuilt from spec.md, plan.md and task.md**. It is not your earlier code. If you still have that folder, compare before replacing it.

## Live dashboard (squads-live.cjs)
Tests TC-L-01 to TC-L-28. Run \`npm run test:live\` for all but 21. They use fake Jira and leave services.

- Also run once by hand against your real Jira on 23 Dec 2026: all four projects loaded in about 28s; overview, FSR squad view, watchlist, CSV and Refresh worked with no page errors. Numbers were not all checked against Jira separately.
- Not covered: your real leave app (leave flags ran on fake data only); digest, drafts and aliases on real data; Windows or Mac.
- How to run it: see \`live/README.md\`.

## By task
| Task | | Passed | Failed | Blocked | Result |
|---|---|---|---|---|---|
${rows.map((r) => `| ${r.t} | ${r.name} | ${r.pass} | ${r.fail} | ${r.blocked} | ${r.verdict} |`).join("\n")}

## Failed test cases
${failed.length ? failed.map((c) => `- ${c.id} ${c.title}: ${c.note}`).join("\n") : "None in the final run."}

## Every test case
| ID | Test case | How | Result | Note |
|---|---|---|---|---|
${cases.sort(sortId).map((c) => `| ${c.id} | ${cell(c.title)} | ${c.how} | ${c.status} | ${cell(c.note)} |`).join("\n")}

## Problems found and fixed during testing
- “Pending” timeline labels wrapped and overlapped at phone width (now TC-5.4-02).
- “Last refreshed” showed page-draw time although Jira data can be 5 minutes old (now TC-5.1-03).
- A person with no Jira account silently dropped out of the overdue flags; the page now says so (TC-5.2-02).
- A type error from that change stopped the build; fixed before the final run.
- TC-1.5-02 (dev server) failed twice during testing: \`next dev\` can stop once with the Next.js security notice and needs running again. If \`npm run dev\` stops with that notice, run it again.

## Found with your real Jira
- Your account lacks the “Browse users and groups” permission, so Jira’s user search returned nothing. The app would have shown no one’s tasks, overdue flags or tasks at risk. Fixed: it now also searches each squad project’s assignable users (TC-2.5-06).
- Team Leave Manager’s handover emails use the same user search, so with this account they would likely report “No Jira account found”. Not tested, and its code was not changed.
- Someone who can’t be assigned in any of FSR, FS, MICRO or FI would still not be found.
- Backlogs are large (about 6,000 open tasks). Squad detail pages for FS Revamp and MF list about 1,400 tasks each, mostly unassigned.

## Checked earlier through the Jira connector (read-only)
- FSR, FS, MICRO and FI exist; 112 spaces are visible.
- The MICRO open-sprint, assigned-only query returned 41 issues on 22 Dec 2026.
- FSR + FS + FI held 4,338 open issues. The app reads them 100 at a time; first load with real Jira is in TC-8.2-03.
- Possible keys for squads 5–8 (your call): Bill Payment BP25 or BPTR; KSA KSA or KP; Product PRD, PTB or PRODUCT; Super App SA or SAR.

## Where this differs from the documents
- Task 7.4 says 08:00 Cairo = 05:00 UTC. In winter (UTC+2) it is 06:00 UTC. \`vercel.json\` has both times and only the 08:00 Cairo run sends.
- The holidays table is named \`public_holidays\` (the spec says \`holidays\`).
- Choices the spec leaves open: a half day counts as out; hourly permissions don't; only approved leave raises flags.
- The MICRO chart includes Done issues of the sprint; the other charts show open issues only.
- Tabs on the spaces page are the squad projects plus the selected space; the dropdown has every space.
- “Standalone preview” is a downloadable HTML file of the selected space.

## Still to know
- \`next\` 16.4.2 (the leave app's version) has a moderate security advisory (\`npm audit\`; fix is 16.5.3). Not upgraded.
`;
  fs.writeFileSync(path.join(root, "handover.md"), md);
  console.log(md.split("## What was built")[0]);
  console.log(rows.filter((r) => r.verdict !== "PASS").map((r) => `${r.t} ${r.verdict}`).join("; "));
  console.log("failed:", failed.map((c) => c.id + " " + c.note).join("; ") || "none");
})();
