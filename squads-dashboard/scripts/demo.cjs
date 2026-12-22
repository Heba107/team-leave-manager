// Local demo with fake data and no keys: `npm run demo`, then open http://localhost:3000
const { spawn } = require("node:child_process");
const path = require("node:path");
const mock = require("./mock-services.cjs");

const MOCK = "http://127.0.0.1:54329";
const next = path.join(__dirname, "..", "node_modules/next/dist/bin/next");
// These override anything in .env.local, so the demo never touches real systems.
const env = {
  ...process.env, NEXT_PUBLIC_SUPABASE_URL: MOCK, NEXT_PUBLIC_SUPABASE_ANON_KEY: "demo", SUPABASE_SERVICE_ROLE_KEY: "demo",
  JIRA_DOMAIN: MOCK, JIRA_ADMIN_EMAIL: "demo@example.com", JIRA_API_TOKEN: "demo", RESEND_API_KEY: "",
};

(async () => {
  await mock.start(54329);
  let retried = false;
  const run = () => {
    let out = "";
    const child = spawn(process.execPath, [next, "dev", "-p", "3000"], { cwd: path.join(__dirname, ".."), env });
    for (const [stream, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]])
      stream.on("data", (d) => { out += d; to.write(d); });
    child.on("exit", (code) => {
      // Next.js can stop once with its security-upgrade notice; start it again.
      if (!retried && /security/i.test(out)) { retried = true; return run(); }
      process.exit(code ?? 0);
    });
  };
  run();
  console.log(`\nDEMO with fake data\n  Open:     http://localhost:3000\n  Email:    boss@example.com\n  Password: ${mock.PASSWORD}\n  Keep this window open. Stop with Ctrl+C.\n`);
})().catch((e) => { console.error(e.code === "EADDRINUSE" ? "Port 54329 is busy: is the demo already running?" : e.message); process.exit(1); });
