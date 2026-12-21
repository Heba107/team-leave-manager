import { test } from "node:test";
import assert from "node:assert/strict";
import { jiraConfig, openTasksForEmail, jiraTasksHtml } from "../lib/jira";

const env = { JIRA_DOMAIN: "aman.atlassian.net/", JIRA_ADMIN_EMAIL: "a@aman.eg", JIRA_API_TOKEN: "tok" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("TC-JIRA-01 config normalises domain, requires all vars", () => {
  assert.equal(jiraConfig(env)?.baseUrl, "https://aman.atlassian.net");
  assert.equal(jiraConfig({ ...env, JIRA_DOMAIN: "https://x.atlassian.net" })?.baseUrl, "https://x.atlassian.net");
  assert.equal(jiraConfig({ ...env, JIRA_API_TOKEN: "" }), null);
  assert.match(jiraConfig(env)!.auth, /^Basic /);
});
test("TC-JIRA-02 not configured -> ok:false, no throw", async () => {
  const r = await openTasksForEmail("a@aman.eg", fetch, {} as never);
  assert.equal(r.ok, false);
});
test("TC-JIRA-03 returns mapped tasks", async () => {
  const f = (async (url: string) =>
    String(url).includes("user/search")
      ? json([{ accountId: "u1", emailAddress: "BOB@aman.eg", displayName: "Bob" }])
      : json({ issues: [{ key: "A-1", fields: { summary: "Do", status: { name: "To Do" }, duedate: "2027-01-05", priority: { name: "High" } } }, { key: "A-2" }] })) as unknown as typeof fetch;
  const r = await openTasksForEmail("bob@aman.eg", f, env as never);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.tasks.length, 2);
    assert.equal(r.tasks[0].url, "https://aman.atlassian.net/browse/A-1");
    assert.equal(r.tasks[1].title, "(no title)");
    assert.equal(r.jiraUser, "Bob");
  }
});
test("TC-JIRA-04 unknown user and HTTP errors handled", async () => {
  const none = (async () => json([])) as unknown as typeof fetch;
  assert.equal((await openTasksForEmail("x@aman.eg", none, env as never)).ok, false);
  const bad = (async () => json({}, 500)) as unknown as typeof fetch;
  const r = await openTasksForEmail("x@aman.eg", bad, env as never);
  assert.ok(!r.ok && /500/.test(r.reason));
});
test("TC-JIRA-05 falls back to legacy search on 404, network error is caught", async () => {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(String(url));
    if (url.includes("user/search")) return json([{ accountId: "u1" }]);
    if (url.endsWith("/search/jql")) return json({}, 404);
    return json({ issues: [] });
  }) as unknown as typeof fetch;
  const r = await openTasksForEmail("x@aman.eg", f, env as never);
  assert.ok(r.ok);
  assert.ok(calls.some((c) => c.endsWith("/rest/api/3/search")));
  const boom = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
  const r2 = await openTasksForEmail("x@aman.eg", boom, env as never);
  assert.ok(!r2.ok && /down/.test(r2.reason));
});
test("TC-JIRA-06 html: table highlights due-in-leave, escapes, fallback", () => {
  const leave = { start_date: "2027-01-03", end_date: "2027-01-10" };
  const html = jiraTasksHtml({ ok: true, jiraUser: null, tasks: [{ key: "A-1", title: "<b>x</b>", status: "Open", dueDate: "2027-01-05", priority: null, url: "u" }] }, leave);
  assert.match(html, /during leave/);
  assert.match(html, /&lt;b&gt;/);
  assert.match(jiraTasksHtml({ ok: true, tasks: [], jiraUser: null }, leave), /No open Jira tasks/);
  assert.match(jiraTasksHtml({ ok: false, reason: "nope" }, leave), /could not be fetched: nope/);
});
