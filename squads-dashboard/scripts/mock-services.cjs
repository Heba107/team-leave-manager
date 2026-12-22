// Local stand-ins for Supabase (auth + REST), Jira and Resend, used only by the end-to-end test. All data is fake.
const http = require("node:http");

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
const plus = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const person = (id, name, squad, role = "employee") => ({
  id, name, email: `${id}@example.com`, active: true, role, user_id: `u-${id}`, annual_allowance: 21,
  opening_balance_2026: null, squad_id: squad, manager_id: null, department: "", position: "", created_at: "2026-01-01",
});
const lv = (id, who, from, to, extra = {}) => ({
  id, employee_id: who, type: "Annual", status: "Approved", start_date: from, end_date: to, duration_type: "full",
  start_time: null, end_time: null, hours: null, backup_employee_id: null, attachment_path: null, notes: "PRIVATE-NOTE", created_at: "2026-01-01", ...extra,
});

const tables = {
  employees: [
    person("ahmedy", "Ahmed Yousry", "sq1"), person("heba", "Heba Adel", "sq1"), person("m1", "Member One", "sq1"),
    person("mostafa", "Mostafa Mohamed", "sq2"), person("yousef", "Yousef Ashraf", "sq2"), person("sondos", "Sondos Ahmed", "sq3"),
    person("nayera", "Nayera Khaled", "sq3"), person("zeyad", "Zeyad Mamdouh", null), person("mohanad", "Mohanad Ashraf", null),
    person("magdy", "Mohamed Magdy", null), person("alaasy", "Ahmed Alaasy", null), person("gamal", "Mostafa Gamal", null),
    person("boss", "The Lead", null, "admin"), // "Khater" is deliberately missing
  ],
  squads: [["sq1", "FS Revamp"], ["sq2", "FS Ongoing"], ["sq3", "MF"]].map(([id, name]) => ({ id, name, lead_id: null, focal_point_id: null })),
  leaves: [
    lv("l1", "ahmedy", today, plus(2), { backup_employee_id: "m1" }),
    lv("l2", "sondos", today, today), lv("l3", "nayera", today, today, { type: "Sick" }),
    lv("l4", "m1", plus(6), plus(7), { status: "Pending" }),
  ],
  public_holidays: [],
  app_settings: [{ id: 1, weekend_days: [5, 6], deducting_types: ["Annual", "Sick", "Emergency"], hours_per_day: 8, carry_forward_enabled: true, carry_forward_from_year: 2026 }],
};

const issue = (key, account, status, category, extra = {}) => ({
  key,
  fields: {
    summary: `Summary of ${key}`, status: { name: status, statusCategory: { key: category } }, priority: { name: "High" },
    assignee: account ? { accountId: `acc-${account}`, displayName: tables.employees.find((e) => e.id === account).name } : null, ...extra,
  },
});
const comment = { total: 2, comments: [
  { created: "2026-12-01", body: "older comment", author: { displayName: "A" } },
  { created: "2026-12-20", body: "latest <img src=x onerror=alert(1)> comment", author: { displayName: "B" } },
] };
const issues = {
  FSR: [issue("FSR-1", "ahmedy", "In Development", "indeterminate", { duedate: plus(-3), comment }), issue("FSR-2", "m1", "To Do", "new", { duedate: plus(2) }), issue("FSR-3", null, "To Do", "new")],
  FS: [issue("FS-1", "mostafa", "In Testing", "indeterminate")],
  MICRO: [issue("MICRO-1", "sondos", "In Development", "indeterminate", { duedate: plus(-1) }), issue("MICRO-2", "sondos", "Done", "done"), issue("MICRO-3", "nayera", "Blocked", "new")],
  FI: [issue("FI-1", "yousef", "To Do", "new")],
};
const spaces = [...Object.keys(issues), ...Array.from({ length: 108 }, (_, i) => `Z${i}`)].map((key) => ({ key, name: `Space ${key}` }));

const users = { "boss@example.com": "u-boss", "m1@example.com": "u-m1" };
const PASSWORD = "correct-password";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const token = (id, email) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, email, exp: Math.floor(Date.now() / 1000) + 3600, aud: "authenticated", role: "authenticated" })}.sig`;
const user = (id, email) => ({ id, email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01" });

const log = [];
const emails = [];

function start(port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const url = new URL(req.url, "http://mock");
        const path = url.pathname;
        log.push({ method: req.method, path, query: url.search });
        const send = (data, status = 200) => {
          res.writeHead(status, {
            "content-type": "application/json", "access-control-allow-origin": "*",
            "access-control-allow-headers": "*", "access-control-allow-methods": "*",
          });
          res.end(data === undefined ? "" : JSON.stringify(data));
        };
        if (req.method === "OPTIONS") return send(undefined, 204);
        if (path === "/auth/v1/token") {
          const { email, password } = JSON.parse(body || "{}");
          if (!users[email] || password !== PASSWORD) return send({ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
          return send({ access_token: token(users[email], email), refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: user(users[email], email) });
        }
        if (path === "/auth/v1/user") {
          try {
            const claims = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url"));
            return send(user(claims.sub, claims.email));
          } catch { return send({ msg: "no session" }, 401); }
        }
        if (path === "/auth/v1/logout") return send(undefined, 204);
        if (path.startsWith("/rest/v1/")) {
          if (req.method !== "GET") return send({ message: "writes are not allowed" }, 405);
          let rows = tables[path.slice(9)];
          if (!rows) return send({ message: "no table" }, 404);
          for (const [k, v] of url.searchParams) if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
          const offset = Number(url.searchParams.get("offset") ?? 0);
          rows = rows.slice(offset, offset + Number(url.searchParams.get("limit") ?? 1000));
          if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) return rows.length === 1 ? send(rows[0]) : send({ code: "PGRST116" }, 406);
          return send(rows);
        }
        if (path === "/rest/api/3/user/search") {
          const id = url.searchParams.get("query").split("@")[0];
          return send(tables.employees.some((e) => e.id === id) ? [{ accountId: `acc-${id}`, emailAddress: `${id}@example.com` }] : []);
        }
        if (path === "/rest/api/3/search/jql") {
          const jql = url.searchParams.get("jql");
          let list = issues[/project = "(\w+)"/.exec(jql)?.[1]] ?? [];
          if (jql.includes("assignee IS NOT EMPTY")) list = list.filter((i) => i.fields.assignee);
          if (jql.includes("statusCategory != Done")) list = list.filter((i) => i.fields.status.statusCategory.key !== "done");
          return send({ issues: list });
        }
        if (path === "/rest/api/3/project/search") {
          const at = Number(url.searchParams.get("startAt"));
          return send({ values: spaces.slice(at, at + 50), isLast: at + 50 >= spaces.length });
        }
        if (path === "/emails" && req.method === "POST") {
          emails.push(JSON.parse(body));
          return send({ id: "mock-email-1" });
        }
        send({ message: "not mocked" }, 404);
      });
    });
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

module.exports = { start, log, emails, today, plus, issues, tables, PASSWORD };
if (require.main === module) start(54329).then(() => console.log("mock services on :54329"));
