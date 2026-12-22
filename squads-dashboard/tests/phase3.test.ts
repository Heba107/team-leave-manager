import { describe, expect, it } from "vitest";
import { SQUADS, THRESHOLDS } from "@/config/squads";
import {
  buildTeam, focalStatus, matchPerson, memberSummaries, outOn, redFlags, tasksAtRisk, tooManyOut, type Context,
} from "@/lib/squadLogic";
import type { Leave } from "@/lib/types";
import type { Task } from "@/lib/jira";
import { data, emp, leave, task, TODAY } from "./fixtures";

function ctx(leaves: Leave[] = [], tasks: Record<string, Task[]> = {}): Context {
  const d = data(leaves);
  return {
    data: d, today: TODAY, thresholds: THRESHOLDS,
    teams: SQUADS.map((s) => buildTeam(s, d)),
    jira: Object.fromEntries(Object.entries(tasks).map(([k, t]) => [k, { ok: true as const, tasks: t, truncated: false }])),
    accounts: Object.fromEntries(d.employees.map((e) => [e.id, e.id])),
  };
}
const team = (c: Context, slug: string) => c.teams.find((t) => t.config.slug === slug)!;

describe("Phase 3 — squad logic", () => {
  it("TC-3.1-01 names match ignoring case and spacing; inactive people never match", () => {
    const d = data();
    expect(matchPerson({ name: "  Heba   Adel " }, d.employees)?.id).toBe("heba");
    expect(matchPerson({ name: "Left Person" }, d.employees)).toBeNull();
  });
  it("TC-3.1-02 a pinned email wins over the name", () => {
    const list = [emp("a", "Khater"), emp("b", "Mahmoud Khater")];
    expect(matchPerson({ name: "Khater", email: "B@example.com" }, list)?.id).toBe("b");
  });
  it("TC-3.1-03 unmatched names are listed", () => expect(team(ctx(), "ksa").unmatched).toEqual(["Khater"]));

  it("TC-3.2-01 members come from the leave-app squad plus focal and replacement, without inactive", () => {
    const t = team(ctx(), "fs-revamp");
    expect(t.members.map((m) => [m.employee.id, m.role])).toEqual([
      ["ahmedy", "focal point"], ["heba", "replacement"], ["m1", "member"], ["m2", "member"], ["m3", "member"],
    ]);
    expect(t.foundInApp).toBe(true);
  });
  it("TC-3.2-02 a squad missing from the leave app is marked, showing focal and replacement only", () => {
    const t = team(ctx(), "mf");
    expect([t.foundInApp, t.members.length]).toEqual([false, 2]);
  });

  it("TC-3.3-01 approved is out, pending is flagged separately, rejected and hourly are ignored", () => {
    const c = ctx([
      leave("1", "m1", TODAY, TODAY),
      leave("2", "m2", TODAY, TODAY, { status: "Pending" }),
      leave("3", "m3", TODAY, TODAY, { status: "Rejected" }),
      leave("4", "heba", TODAY, TODAY, { durationType: "hourly", hours: 2 }),
    ]);
    expect(outOn(team(c, "fs-revamp"), TODAY, c.data.leaves).map((o) => [o.employee.id, o.pending])).toEqual([["m1", false], ["m2", true]]);
  });

  it("TC-3.4-01 focal in → in", () => {
    const c = ctx();
    expect(focalStatus(team(c, "fs-revamp"), TODAY, c.data.leaves).state).toBe("in");
  });
  it("TC-3.4-02 focal out → replacement acting, with end date", () => {
    const c = ctx([leave("1", "ahmedy", TODAY, "2026-12-24")]);
    expect(focalStatus(team(c, "fs-revamp"), TODAY, c.data.leaves)).toMatchObject({ state: "acting", acting: "heba ADEL", until: "2026-12-24" });
  });
  it("TC-3.4-03 both out → red; a pending leave doesn't trigger it", () => {
    const both = ctx([leave("1", "ahmedy", TODAY, TODAY), leave("2", "heba", TODAY, TODAY)]);
    expect(focalStatus(team(both, "fs-revamp"), TODAY, both.data.leaves).state).toBe("both-out");
    const pending = ctx([leave("1", "ahmedy", TODAY, TODAY, { status: "Pending" })]);
    expect(focalStatus(team(pending, "fs-revamp"), TODAY, pending.data.leaves).state).toBe("in");
  });

  const bothOutOn = (day: string) => redFlags(ctx([leave("1", "sondos", day, day), leave("2", "nayera", day, day)])).filter((f) => f.kind === "both-out");
  it("TC-3.5-01 both out is flagged today and on day +14 (5 Jan)", () => {
    expect(bothOutOn(TODAY)).toHaveLength(1);
    expect(bothOutOn("2027-01-05")[0]).toMatchObject({ squad: "MF", days: ["2027-01-05"] });
  });
  it("TC-3.5-02 not flagged on day +15, in the past, or when the days don't coincide", () => {
    expect(bothOutOn("2027-01-06")).toHaveLength(0);
    expect(bothOutOn("2026-12-21")).toHaveLength(0);
    expect(redFlags(ctx([leave("1", "sondos", TODAY, TODAY), leave("2", "nayera", "2026-12-23", "2026-12-23")])).filter((f) => f.kind === "both-out")).toHaveLength(0);
  });

  it("TC-3.6-01 threshold: 30% or 2 people", () => {
    expect([tooManyOut(1, 5, THRESHOLDS), tooManyOut(2, 20, THRESHOLDS), tooManyOut(3, 10, THRESHOLDS), tooManyOut(1, 3, THRESHOLDS), tooManyOut(0, 0, THRESHOLDS)])
      .toEqual([false, true, true, true, false]);
  });
  it("TC-3.6-02 flagged on each working day in range, not on weekends", () => {
    const f = redFlags(ctx([leave("1", "m1", "2026-12-24", "2026-12-27"), leave("2", "m2", "2026-12-24", "2026-12-27")])).filter((x) => x.kind === "too-many");
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ squad: "FS Revamp", days: ["2026-12-24", "2026-12-27"] });
  });
  it("TC-3.6-03 one of five out (20%) is not flagged", () => {
    expect(redFlags(ctx([leave("1", "m1", TODAY, TODAY)])).filter((f) => f.kind === "too-many")).toHaveLength(0);
  });

  const overdue = { FSR: [task("FSR-1", "m1", { dueDate: "2026-12-21" }), task("FSR-2", "m1", { dueDate: TODAY })] };
  it("TC-3.7-01 person on leave today with an overdue task is flagged (due today is not overdue)", () => {
    const f = redFlags(ctx([leave("1", "m1", TODAY, TODAY)], overdue)).filter((x) => x.kind === "overdue-on-leave");
    expect(f).toHaveLength(1);
    expect(f[0].message).toContain("1 overdue task: FSR-1");
  });
  it("TC-3.7-02 no flag when that person is in, or their leave starts tomorrow", () => {
    expect(redFlags(ctx([], overdue))).toHaveLength(0);
    expect(redFlags(ctx([leave("1", "m1", "2026-12-23", "2026-12-23")], overdue))).toHaveLength(0);
  });

  it("TC-3.8-01 window is today to +7 days", () => {
    const risk = (day: string) => tasksAtRisk(ctx([leave("1", "m1", day, day)], { FSR: [task("FSR-1", "m1")] })).length;
    expect([risk(TODAY), risk("2026-12-29"), risk("2026-12-30"), risk("2026-12-21")]).toEqual([1, 1, 0, 0]);
  });
  it("TC-3.8-02 backup: from the leave request, else the replacement for a focal point, else none", () => {
    const tasks = { FSR: [task("FSR-1", "ahmedy"), task("FSR-2", "m1"), task("FSR-3", "m2")] };
    const rows = tasksAtRisk(ctx([
      leave("1", "ahmedy", TODAY, TODAY),
      leave("2", "m1", TODAY, TODAY, { backupEmployeeId: "m3" }),
      leave("3", "m2", TODAY, TODAY),
    ], tasks));
    expect(rows.map((r) => [r.task.key, r.backup])).toEqual([["FSR-1", "heba ADEL"], ["FSR-2", "Member Three"], ["FSR-3", null]]);
  });

  it("TC-3.9-01 balance and days by type for the current year", () => {
    const c = ctx([
      leave("1", "m1", "2026-11-01", "2026-11-03"),
      leave("2", "m1", "2026-11-09", "2026-11-09", { type: "Sick" }),
      leave("3", "m1", "2026-11-10", "2026-11-10", { type: "Emergency", durationType: "half_am" }),
      leave("4", "m1", "2025-11-02", "2025-11-05"),
      leave("5", "m1", "2026-12-28", "2026-12-28", { status: "Pending" }),
    ]);
    const m = memberSummaries(team(c, "fs-revamp"), c).find((x) => x.employee.id === "m1")!;
    expect(m.byType).toEqual({ Annual: 3, Sick: 1, Emergency: 0.5 });
    expect([m.taken, m.remaining, m.nextLeave?.id]).toEqual([4.5, 16.5, "5"]);
  });

  it("TC-3.10-01 Mostafa out → both of his squads show Yousef acting", () => {
    const c = ctx([leave("1", "mostafa", TODAY, TODAY)]);
    for (const slug of ["fs-ongoing", "integration"])
      expect(focalStatus(team(c, slug), TODAY, c.data.leaves)).toMatchObject({ state: "acting", acting: "Yousef Ashraf" });
  });
  it("TC-3.10-02 Mohanad is replacement on 3 squads and counted once in overdue flags", () => {
    const c = ctx([leave("1", "mohanad", TODAY, TODAY)], { FSR: [task("FSR-9", "mohanad", { dueDate: "2026-12-01" })] });
    expect(c.teams.filter((t) => t.replacement?.id === "mohanad")).toHaveLength(3);
    expect(redFlags(c).filter((f) => f.kind === "overdue-on-leave")).toHaveLength(1);
  });
});
