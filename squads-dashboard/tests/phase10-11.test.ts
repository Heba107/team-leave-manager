import { beforeEach, describe, expect, it } from "vitest";
import { MICRO_BOARD } from "@/config/squads";
import { assigneeBars, statusColor, tooltip } from "@/lib/charts";
import { accessibleSpaces, assignedSpaceTasks, clearJiraCache, sprintTasks } from "@/lib/jira";
import { spaceHtml } from "@/lib/spacesExport";
import { task } from "./fixtures";

const env = { JIRA_DOMAIN: "x.atlassian.net", JIRA_ADMIN_EMAIL: "a@b.c", JIRA_API_TOKEN: "t" };
const json = (body: unknown) => new Response(JSON.stringify(body));
beforeEach(() => clearJiraCache());

async function jqlOf(run: (fetch: typeof globalThis.fetch) => Promise<unknown>) {
  let jql = "";
  await run((async (u: unknown) => { jql = new URL(String(u)).searchParams.get("jql")!; return json({ issues: [] }); }) as typeof globalThis.fetch);
  return jql;
}

const tasks = [
  task("M-1", "a"), task("M-2", "a", { status: "Done", category: "done" }), task("M-3", "a"),
  task("M-4", "b", { status: "To Do", category: "new" }), task("M-5", null),
];

describe("Phase 10 — MICRO board chart", () => {
  it("TC-10.1-01 the query asks for assigned tasks only, and unassigned never get a bar", async () => {
    expect(await jqlOf((fetch) => sprintTasks("MICRO", null, { env, fetch }))).toContain("assignee IS NOT EMPTY");
    expect(assigneeBars(tasks).bars.reduce((n, b) => n + b.total, 0)).toBe(4);
  });
  it("TC-10.2-01 one bar per assignee, one segment per status, ordered to-do → done", () => {
    const { statuses, bars } = assigneeBars(tasks);
    expect(statuses).toEqual(["To Do", "In Development", "Done"]);
    expect(bars.map((b) => [b.assignee, b.segments.map((s) => [s.status, s.count])])).toEqual([
      ["Name a", [["In Development", 2], ["Done", 1]]], ["Name b", [["To Do", 1]]],
    ]);
    expect(new Set(statuses.map((s) => statusColor(statuses, s).background)).size).toBe(3);
  });
  it("TC-10.3-01 totals and segment counts add up; tooltip lists keys and summaries", () => {
    const { bars } = assigneeBars(tasks);
    for (const b of bars) expect(b.segments.reduce((n, s) => n + s.count, 0)).toBe(b.total);
    expect(tooltip("In Development", bars[0].segments[0].tasks)).toBe("In Development (2)\nM-1 — Title M-1\nM-3 — Title M-3");
  });
  it("TC-10.4-01 scope is the open sprint, or the pinned sprint from config", async () => {
    expect(MICRO_BOARD).toMatchObject({ projectKey: "MICRO", pinnedSprintId: null });
    expect(await jqlOf((fetch) => sprintTasks("MICRO", null, { env, fetch }))).toContain("sprint in openSprints()");
    expect(await jqlOf((fetch) => sprintTasks("MICRO", 22, { env, fetch }))).toContain("sprint = 22");
  });
});

describe("Phase 11 — all Jira spaces", () => {
  it("TC-11.1-01 lists all 112 accessible spaces across pages", async () => {
    const all = Array.from({ length: 112 }, (_, i) => ({ key: `P${i}`, name: `n${i}` }));
    const fetch = (async (u: unknown) => {
      const at = Number(new URL(String(u)).searchParams.get("startAt"));
      return json({ values: all.slice(at, at + 50), isLast: at + 50 >= all.length });
    }) as typeof globalThis.fetch;
    const r = await accessibleSpaces({ env, fetch });
    expect(r.ok && r.spaces.length).toBe(112);
  });
  it("TC-11.1-02 a space chart asks for open, assigned tasks only", async () => {
    expect(await jqlOf((fetch) => assignedSpaceTasks("FS", { env, fetch }))).toMatch(/project = "FS" AND assignee IS NOT EMPTY AND statusCategory != Done/);
  });
  it("TC-11.2-01 comment count and latest comment are read per task", async () => {
    const c = (created: string, body: string) => ({ created, body, author: { displayName: body } });
    const fetch = (async () => json({ issues: [{ key: "A-1", fields: { comment: { total: 2, comments: [c("2026-02-01", "newer"), c("2026-01-01", "older")] } } }] })) as typeof globalThis.fetch;
    const r = await assignedSpaceTasks("A", { env, fetch });
    expect(r.ok && r.tasks[0]).toMatchObject({ comments: 2, latestComment: { text: "newer" } });
  });
  it("TC-11.3-01 each task carries a direct Jira link", async () => {
    const fetch = (async () => json({ issues: [{ key: "A-7", fields: {} }] })) as typeof globalThis.fetch;
    const r = await assignedSpaceTasks("A", { env, fetch });
    expect(r.ok && r.tasks[0].url).toBe("https://x.atlassian.net/browse/A-7");
  });
  it("TC-11.4-01 standalone preview is self-contained and escapes Jira text", () => {
    const html = spaceHtml({ key: "A", name: "Alpha" }, [task("A-1", "a", { title: "<script>alert(1)</script>", comments: 1 })], "2026-12-22");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/<link|src=/);
  });
});
