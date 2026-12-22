import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SQUADS, THRESHOLDS } from "@/config/squads";
import { decideAccess } from "@/lib/access";
import { runDailyDigest } from "@/lib/cron";
import { buildDigest, dayRanges } from "@/lib/digest";
import { sendEmail } from "@/lib/email";
import { clearJiraCache } from "@/lib/jira";
import { buildTeam, dataAsOf, withoutJiraAccount, workingDays, type Context } from "@/lib/squadLogic";
import { data, leave, task, TODAY } from "./fixtures";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const env = {
  CRON_SECRET: "s3cret", DIGEST_TO: "lead@example.com", RESEND_API_KEY: "re_x", DASHBOARD_URL: "https://dash.example",
  JIRA_DOMAIN: "x.atlassian.net", JIRA_ADMIN_EMAIL: "a@b.c", JIRA_API_TOKEN: "t",
};
beforeEach(() => clearJiraCache());

describe("Phase 4 — access rule", () => {
  it("TC-4.2-01 only an active admin is allowed", () => {
    expect(decideAccess(null, null)).toBe("signed-out");
    expect(decideAccess("u", null)).toBe("no-access");
    expect(decideAccess("u", { role: "employee", active: true })).toBe("no-access");
    expect(decideAccess("u", { role: "admin", active: false })).toBe("no-access");
    expect(decideAccess("u", { role: "admin", active: true })).toBe("ok");
  });
});

const context = (leaves = [leave("1", "sondos", TODAY, TODAY), leave("2", "nayera", TODAY, TODAY)]): Context => {
  const d = data(leaves);
  return { data: d, today: TODAY, thresholds: THRESHOLDS, teams: SQUADS.map((s) => buildTeam(s, d)), accounts: {},
    jira: { FSR: { ok: true, truncated: false, tasks: [task("FSR-1", null, { dueDate: "2026-01-01" })] } } };
};

describe("Phase 5 — honesty of what is shown", () => {
  it("TC-5.1-03 'last refreshed' is when Jira was actually read, not when the page was drawn", () => {
    const c = context();
    c.jira = { FSR: { ok: true, truncated: false, tasks: [], fetchedAt: 100 }, FS: { ok: true, truncated: false, tasks: [], fetchedAt: 200 } };
    expect(dataAsOf(c, 999)).toBe(100);
    expect(dataAsOf({ jira: {} }, 999)).toBe(999);
  });
  it("TC-5.2-02 people without a Jira account are reported, only for squads with a project", () => {
    const names = withoutJiraAccount(context());
    expect(names).toContain("Sondos Ahmed");
    expect(names).not.toContain("Zeyad Mamdouh");
  });
});

describe("Phase 7 — morning email", () => {
  const calendar = workingDays(TODAY, "2027-01-05", data());
  it("TC-7.1-01 flags come first, then 8 squad blocks in order, then the link", () => {
    const { html, subject } = buildDigest(context(), calendar, "https://dash.example");
    const order = ["Red flags", ...SQUADS.map((s) => `>${s.name}</h3>`), 'href="https://dash.example"'].map((s) => html.indexOf(s));
    expect(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1]))).toBe(true);
    expect(subject).toMatch(/red flag/);
  });
  it("TC-7.1-02 blocks show who is out, the acting focal point and overdue count", () => {
    const { html } = buildDigest(context([leave("1", "ahmedy", TODAY, TODAY)]), calendar, "");
    expect(html).toContain("Out today: Ahmed Yousry (Annual)");
    expect(html).toContain("Acting focal point: heba ADEL (Ahmed Yousry is out)");
    expect(html).toContain("Overdue tasks: 1");
    expect(html).toContain("Jira project not set yet");
  });
  it("TC-7.1-03 names are HTML-escaped; all-clear subject", () => {
    const c = context([]);
    c.teams[0] = { ...c.teams[0], config: { ...c.teams[0].config, name: "<b>x</b>" } };
    const { html, subject } = buildDigest(c, calendar, "");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(subject).toContain("all clear");
  });
  it("TC-7.1-04 consecutive working days collapse into a range across the weekend", () => {
    expect(dayRanges(["2026-12-24", "2026-12-27", "2026-12-29"], calendar)).toBe("24 Dec–27 Dec, 29 Dec");
  });
  it("TC-7.2-01 posts to Resend with the key; reports refusals and missing config", async () => {
    const fetch = vi.fn(async () => json({ id: "e1" }));
    const mail = { to: ["a@example.com", "a@example.com"], subject: "s", html: "h" };
    expect(await sendEmail(mail, { env, fetch })).toEqual({ sent: true, id: "e1" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_x");
    expect(JSON.parse(init.body as string).to).toEqual(["a@example.com"]);
    expect(await sendEmail(mail, { env, fetch: async () => json({ message: "nope" }, 403) })).toMatchObject({ sent: false });
    expect(await sendEmail(mail, { env: {} })).toMatchObject({ sent: false });
  });

  const posts: unknown[] = [];
  const fetch = (async (u: unknown, init?: RequestInit) => {
    if (String(u).endsWith("/emails")) { posts.push(JSON.parse(init!.body as string)); return json({ id: "1" }); }
    return String(u).includes("user/search") ? json([]) : json({ issues: [] });
  }) as typeof globalThis.fetch;
  const run = (opts: { auth?: string; now?: string; query?: string; holiday?: boolean; env?: typeof env | Record<string, string> } = {}) => {
    const d = data();
    if (opts.holiday) d.holidays = [{ id: "h", name: "H", startDate: TODAY, endDate: TODAY }];
    return runDailyDigest(
      new Request(`http://x/api/cron/daily-digest${opts.query ?? ""}`, { headers: { authorization: opts.auth ?? "Bearer s3cret" } }),
      { env: opts.env ?? env, now: new Date(opts.now ?? "2026-12-22T06:00:00Z"), load: async () => d, fetch },
    );
  };
  it("TC-7.3-01 refuses a missing or wrong secret", async () => {
    expect((await run({ auth: "" })).status).toBe(401);
    expect((await run({ auth: "Bearer nope" })).status).toBe(401);
    expect((await run({ env: {} })).status).toBe(503);
  });
  it("TC-7.3-02 sends to DIGEST_TO on a working day", async () => {
    posts.length = 0;
    const res = await run();
    expect(res.status).toBe(200);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ to: ["lead@example.com"] });
  });
  it("TC-7.4-01 vercel.json covers 08:00 Cairo in winter and summer and only one run sends", async () => {
    const crons = JSON.parse(readFileSync("vercel.json", "utf8")).crons.map((c: { schedule: string }) => c.schedule);
    expect(crons).toEqual(["0 5 * * *", "0 6 * * *"]);
    posts.length = 0;
    for (const now of ["2026-12-22T05:00:00Z", "2026-12-22T06:00:00Z", "2027-07-20T05:00:00Z", "2027-07-20T06:00:00Z"]) await run({ now });
    expect(posts).toHaveLength(2);
  });
  it("TC-7.5-01 skips weekends and holidays", async () => {
    posts.length = 0;
    expect(await (await run({ now: "2026-12-25T06:00:00Z" })).json()).toMatchObject({ skipped: "weekend or holiday" });
    expect(await (await run({ holiday: true })).json()).toMatchObject({ skipped: "weekend or holiday" });
    expect(posts).toHaveLength(0);
  });
  it("TC-7.5-02 dryRun returns the email without sending", async () => {
    posts.length = 0;
    expect(await (await run({ query: "?dryRun=1" })).json()).toMatchObject({ sent: false, dryRun: true });
    expect(posts).toHaveLength(0);
  });
});
