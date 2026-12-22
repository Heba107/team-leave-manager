import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SQUADS, THRESHOLDS } from "@/config/squads";
import { accountIdForEmail, assignedSpaceTasks, CACHE_MS, clearJiraCache, openProjectTasks } from "@/lib/jira";
import { loadLeaveData } from "@/lib/leaveData";
import { countLeaveDays } from "@/lib/leave";
import { addDays, cairoHour, cairoToday } from "@/lib/dates";
import { settings } from "./fixtures";

const env = { JIRA_DOMAIN: "x.atlassian.net", JIRA_ADMIN_EMAIL: "a@b.c", JIRA_API_TOKEN: "t" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const issue = (key: string, account: string | null) => ({ key, fields: { summary: key, status: { name: "To Do", statusCategory: { key: "new" } }, assignee: account && { accountId: account, displayName: account } } });
beforeEach(() => clearJiraCache());

describe("Phase 2 — config and data", () => {
  it("TC-2.1-01 eight squads with the agreed focal, replacement and Jira key", () => {
    expect(SQUADS.map((s) => [s.name, s.focal.name, s.replacement.name, s.jiraKey])).toEqual([
      ["FS Revamp", "Ahmed Yousry", "Heba Adel", "FSR"], ["FS Ongoing", "Mostafa Mohamed", "Yousef Ashraf", "FS"],
      ["MF", "Sondos Ahmed", "Nayera Khaled", "MICRO"], ["Integration", "Mostafa Mohamed", "Yousef Ashraf", "FI"],
      ["Bill Payment", "Zeyad Mamdouh", "Mohanad Ashraf", ""], ["KSA", "Khater", "Mohanad Ashraf", ""],
      ["Product", "Mohamed Magdy", "Mohanad Ashraf", ""], ["Super App", "Ahmed Alaasy", "Mostafa Gamal", ""],
    ]);
  });
  it("TC-2.1-02 threshold defaults to 30% or 2 people; slugs are unique", () => {
    expect(THRESHOLDS).toEqual({ share: 0.3, people: 2 });
    expect(new Set(SQUADS.map((s) => s.slug)).size).toBe(8);
  });
  it("TC-2.2-01 lib/types.ts is an exact copy of the leave app's types", () => {
    const original = "/home/user/team-leave-manager/lib/types.ts";
    if (!existsSync(original)) return;
    expect(readFileSync("lib/types.ts", "utf8")).toBe(readFileSync(original, "utf8"));
  });
  it("TC-2.3-01 reads the five tables with select and maps rows; paginates past 1000", async () => {
    const tables: string[] = [];
    const sb = { from: (t: string) => ({ select: () => ({ order: () => ({ range: async (from: number) => {
      tables.push(t);
      if (t === "leaves") return { data: Array.from({ length: from === 0 ? 1000 : 5 }, (_, i) => ({ id: `${from + i}`, employee_id: "e", start_date: "2026-01-01" })), error: null };
      if (t === "app_settings") return { data: [{ id: 1, weekend_days: [0] }], error: null };
      return { data: [], error: null };
    } }) }) }) };
    const d = await loadLeaveData(sb as never);
    expect(new Set(tables)).toEqual(new Set(["employees", "leaves", "squads", "public_holidays", "app_settings"]));
    expect(d.leaves).toHaveLength(1005);
    expect(d.leaves[0]).toMatchObject({ employeeId: "e", startDate: "2026-01-01" });
    expect(d.settings.weekendDays).toEqual([0]);
  });
  it("TC-2.3-02 a failed read throws a readable error", async () => {
    const sb = { from: () => ({ select: () => ({ order: () => ({ range: async () => ({ data: null, error: { message: "boom" } }) }) }) }) };
    await expect(loadLeaveData(sb as never)).rejects.toThrow(/Couldn't read .*boom/);
  });
  it("TC-2.4-01 working days skip Fri/Sat and holidays", () => {
    const holidays = [{ id: "h", name: "H", startDate: "2026-12-23", endDate: "2026-12-23" }];
    expect(countLeaveDays("2026-12-22", "2026-12-28", { settings, holidays })).toBe(4);
  });
  it("TC-2.4-02 Cairo date and hour follow winter (UTC+2) and summer (UTC+3) time", () => {
    expect(cairoHour(new Date("2026-12-22T06:00:00Z"))).toBe(8);
    expect(cairoHour(new Date("2027-07-20T05:00:00Z"))).toBe(8);
    expect(cairoToday(new Date("2026-12-22T22:30:00Z"))).toBe("2026-12-23");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("TC-2.5-01 account lookup by email: exact match, hidden-email single result, wrong email", async () => {
    const f = async (list: unknown) => { clearJiraCache(); return accountIdForEmail("p@x.com", { env, fetch: async () => json(list) }); };
    expect(await f([{ accountId: "a", emailAddress: "other@x.com" }, { accountId: "b", emailAddress: "P@x.com" }])).toBe("b");
    expect(await f([{ accountId: "c" }])).toBe("c");
    expect(await f([{ accountId: "d", emailAddress: "other@x.com" }])).toBeNull();
    expect(await f([{ accountId: "e" }, { accountId: "f" }])).toBeNull();
  });
  it("TC-2.5-06 without the browse-users permission, people are found among the squad projects' assignable users", async () => {
    const calls: string[] = [];
    const fetch = (async (u: unknown) => {
      calls.push(String(u));
      return json(String(u).includes("assignable/search?project=FI") ? [{ accountId: "z", emailAddress: "p@x.com" }] : []);
    }) as typeof globalThis.fetch;
    expect(await accountIdForEmail("p@x.com", { env, fetch }, ["FSR", "FI"])).toBe("z");
    // One project per request: a person assignable in only one of them must still be found.
    expect(calls.slice(1).map((c) => new URL(c).searchParams.get("project"))).toEqual(["FSR", "FI"]);
    clearJiraCache();
    expect(await accountIdForEmail("p@x.com", { env, fetch })).toBeNull();
  });
  it("TC-2.5-02 one JQL query per project, GET only, follows pagination, keeps assignees", async () => {
    const calls: [string, string][] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push([String(url), init!.method!]);
      return String(url).includes("nextPageToken") ? json({ issues: [issue("FSR-2", null)] }) : json({ issues: [issue("FSR-1", "a")], nextPageToken: "n" });
    });
    const r = await openProjectTasks("FSR", { env, fetch: fetch as never });
    expect(r).toMatchObject({ ok: true, truncated: false, tasks: [{ key: "FSR-1", assigneeId: "a" }, { key: "FSR-2", assigneeId: null }] });
    expect(new URL(calls[0][0]).searchParams.get("jql")).toContain('project = "FSR" AND statusCategory != Done');
    expect(calls.map((c) => c[1])).toEqual(["GET", "GET"]);
  });
  it("TC-2.5-03 results are cached for 5 minutes and Refresh bypasses the cache", async () => {
    const fetch = vi.fn(async () => json({ issues: [] }));
    const at = (t: number, force = false) => openProjectTasks("FS", { env, fetch, now: () => t, force });
    await at(0); await at(CACHE_MS - 1); expect(fetch).toHaveBeenCalledTimes(1);
    await at(CACHE_MS); expect(fetch).toHaveBeenCalledTimes(2);
    await at(CACHE_MS + 1, true); expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("TC-2.5-04 errors become a reason, are not cached, and bad keys are refused", async () => {
    let status = 401;
    const fetch = vi.fn(async () => json({ issues: [] }, status));
    expect(await openProjectTasks("FI", { env, fetch })).toEqual({ ok: false, reason: "Jira request failed (HTTP 401)." });
    status = 200;
    expect((await openProjectTasks("FI", { env, fetch })).ok).toBe(true);
    expect((await openProjectTasks('X" OR 1=1', { env, fetch })).ok).toBe(false);
    expect((await openProjectTasks("FS", { env: {}, fetch })).ok).toBe(false);
  });
  it("TC-2.5-05 newest comment is fetched when the search result holds only part of the thread", async () => {
    const i = { key: "A-1", fields: { summary: "s", assignee: { accountId: "a" }, comment: { total: 3, comments: [{ created: "2026-01-01", author: { displayName: "Old" }, body: "old" }] } } };
    const fetch = async (u: unknown) => String(u).includes("/comment?")
      ? json({ comments: [{ created: "2026-02-02", author: { displayName: "New" }, body: { content: [{ text: "newest" }] } }] }) : json({ issues: [i] });
    const r = await assignedSpaceTasks("A", { env, fetch: fetch as never });
    expect(r.ok && r.tasks[0]).toMatchObject({ comments: 3, latestComment: { author: "New", date: "2026-02-02", text: "newest" } });
  });

  const sources = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sources(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
  const files = [...["app", "lib", "components", "config"].flatMap(sources), "proxy.ts"];
  const writes = /\.(insert|update|delete|upsert|rpc)\s*\(/;
  const jiraWrite = /method:\s*["'](POST|PUT|PATCH|DELETE)["']/i;
  it("TC-2.6-01 no database write calls anywhere in the source", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((f) => writes.test(readFileSync(f, "utf8")))).toEqual([]);
  });
  it("TC-2.6-02 the Jira client makes no non-GET request (only Resend POSTs)", () => {
    expect(files.filter((f) => jiraWrite.test(readFileSync(f, "utf8")))).toEqual(["lib/email.ts"]);
  });
  it("TC-2.6-03 the check does catch a write call (negative control)", () => {
    expect(writes.test('sb.from("leaves").update({})')).toBe(true);
    expect(jiraWrite.test('fetch(u, { method: "PUT" })')).toBe(true);
  });
});
