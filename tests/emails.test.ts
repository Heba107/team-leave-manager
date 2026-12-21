/* eslint-disable @typescript-eslint/no-explicit-any */
import { test } from "node:test";
import assert from "node:assert/strict";
import { handoverEmail, details, dates, esc } from "../lib/leaveEmails";

const info = (over: Record<string, unknown> = {}): any =>
  ({
    leave: { start_date: "2027-01-03", end_date: "2027-01-05", type: "Annual", status: "Approved", duration_type: "full", notes: "", has_attachment: false, hours: null, start_time: null, end_time: null },
    employee: { name: "Ann <A>" },
    backup: null,
    squad: null,
    ...over,
  });

test("TC-MAIL-01 esc escapes HTML", () => assert.equal(esc(`<a href="x">&`), "&lt;a href=&quot;x&quot;&gt;&amp;"));
test("TC-MAIL-02 dates: single day vs range", () => {
  assert.equal(dates(info({ leave: { start_date: "2027-01-03", end_date: "2027-01-03" } })), "2027-01-03");
  assert.equal(dates(info()), "2027-01-03 → 2027-01-05");
});
test("TC-MAIL-03 details shows squad/backup/notes/attachment when present", () => {
  const h = details(info({ squad: "Dash", backup: "Bob", leave: { ...(info().leave), notes: "n", has_attachment: true } }));
  for (const s of ["Squad", "Dash", "Backup / handover", "Bob", "Notes", "Medical certificate"]) assert.ok(h.includes(s), s);
  assert.ok(!details(info()).includes("Squad"));
});
test("TC-MAIL-04 details duration wording", () => {
  const mk = (l: object) => details(info({ leave: { ...info().leave, ...l } }));
  assert.match(mk({ duration_type: "half_am" }), /Half-day \(morning\)/);
  assert.match(mk({ duration_type: "half_pm" }), /Half-day \(afternoon\)/);
  assert.match(mk({ duration_type: "hourly", hours: "2", start_time: "09:00:00", end_time: "11:00:00" }), /2h \(09:00–11:00\)/);
});
test("TC-MAIL-05 handover approved vs reminder subject/body, XSS-safe", () => {
  const jira = { ok: false as const, reason: "x" };
  const a = handoverEmail(info(), jira, "https://app", "approved");
  assert.match(a.subject, /^Handover: Ann <A> on leave/);
  assert.ok(a.html.includes("Ann &lt;A&gt;") && !a.html.includes("<A>"));
  assert.ok(a.html.includes("https://app/leaves"));
  const r = handoverEmail(info(), jira, "https://app", "reminder");
  assert.match(r.subject, /^Reminder:/);
  assert.match(r.html, /starts in 3 days/);
});
