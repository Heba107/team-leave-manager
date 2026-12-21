import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../lib/leave";
import { cal, emp, leave } from "./helpers";

// 2027-01-03 is Sunday. Weekend = Fri(5)+Sat(6).
test("TC-LEAVE-01 working days skip weekends (Fri/Sat)", () => {
  assert.equal(L.countLeaveDays("2027-01-03", "2027-01-09", cal()), 5); // Sun..Sat
});
test("TC-LEAVE-02 working days skip public holidays", () => {
  const c = cal({}, [{ id: "h", name: "H", startDate: "2027-01-05", endDate: "2027-01-06" }]);
  assert.equal(L.countLeaveDays("2027-01-03", "2027-01-09", c), 3);
});
test("TC-LEAVE-03 invalid / reversed ranges count 0", () => {
  assert.equal(L.countLeaveDays("2027-01-05", "2027-01-03", cal()), 0);
  assert.equal(L.countLeaveDays("", "2027-01-03", cal()), 0);
  assert.equal(L.calendarDays("2027-01-01", "2027-01-10"), 10);
});
test("TC-LEAVE-04 half day = 0.5, hourly = 0 days", () => {
  assert.equal(L.leaveDays(leave({ durationType: "half_am" }), cal()), 0.5);
  assert.equal(L.leaveDays(leave({ durationType: "hourly", hours: 2 }), cal()), 0);
  assert.equal(L.leaveDays(leave({ startDate: "2027-01-03", endDate: "2027-01-05" }), cal()), 3);
});
test("TC-LEAVE-05 leaveDaysWithin splits a leave across months", () => {
  const l = leave({ startDate: "2027-01-28", endDate: "2027-02-03" }); // Thu..Wed
  assert.equal(L.leaveDaysWithin(l, "2027-01-01", "2027-01-31", cal()), 2); // Thu 28, Sun 31
  assert.equal(L.leaveDaysWithin(l, "2027-02-01", "2027-02-28", cal()), 3); // Mon-Wed
});
test("TC-LEAVE-06 hoursBetween rounds to quarter hour", () => {
  assert.equal(L.hoursBetween("09:00", "11:30"), 2.5);
  assert.equal(L.hoursBetween("09:00", "09:20"), 0.25);
  assert.equal(L.hoursBetween("11:00", "09:00"), 0);
  assert.equal(L.hoursBetween("", "09:00"), 0);
});
test("TC-LEAVE-07 formatting helpers", () => {
  assert.equal(L.formatDays(2), "2");
  assert.equal(L.formatDays(2.5), "2.5");
  assert.equal(L.formatHours(2), "2h");
  assert.equal(L.formatHours(1.5), "1.5h");
  assert.equal(L.formatHours(1.25), "1.25h");
});
test("TC-LEAVE-08 describeDuration", () => {
  const c = cal();
  assert.equal(L.describeDuration(leave({ durationType: "half_pm" }), c), "½ day (PM)");
  assert.equal(L.describeDuration(leave({ durationType: "half_am" }), c), "½ day (AM)");
  assert.equal(L.describeDuration(leave({ durationType: "hourly", hours: 2, startTime: "09:00:00", endTime: "11:00:00" }), c), "2h permission (09:00–11:00)");
  assert.equal(L.describeDuration(leave(), c), "1 day");
  assert.equal(L.describeDuration(leave({ startDate: "2027-01-03", endDate: "2027-01-05" }), c), "3 days");
});
test("TC-LEAVE-09 conflicts: full vs anything overlapping", () => {
  assert.ok(L.conflicts(leave(), leave({ durationType: "half_am" })));
  assert.ok(!L.conflicts(leave(), leave({ startDate: "2027-01-05", endDate: "2027-01-05" })));
});
test("TC-LEAVE-10 conflicts: AM+PM same day ok, AM+AM clash", () => {
  assert.ok(!L.conflicts(leave({ durationType: "half_am" }), leave({ durationType: "half_pm" })));
  assert.ok(L.conflicts(leave({ durationType: "half_am" }), leave({ durationType: "half_am" })));
});
test("TC-LEAVE-11 conflicts: hourly overlap by time", () => {
  const h = (s: string, e: string) => leave({ durationType: "hourly", hours: 1, startTime: s, endTime: e });
  assert.ok(L.conflicts(h("09:00", "11:00"), h("10:00", "12:00")));
  assert.ok(!L.conflicts(h("09:00", "10:00"), h("10:00", "12:00")));
  assert.ok(!L.conflicts(h("09:00", "10:00"), leave({ durationType: "half_pm" })));
});
test("TC-LEAVE-12 findSelfConflict ignores rejected, other employees, itself", () => {
  const a = leave({ id: "a" });
  assert.equal(L.findSelfConflict(leave({ id: "b" }), [a])?.id, "a");
  assert.equal(L.findSelfConflict(leave({ id: "b" }), [{ ...a, status: "Rejected" }]), undefined);
  assert.equal(L.findSelfConflict(leave({ id: "b" }), [{ ...a, employeeId: "e2" }]), undefined);
  assert.equal(L.findSelfConflict(a, [a]), undefined);
});
test("TC-LEAVE-13 findTeamOverlaps returns other employees only", () => {
  const mine = leave({ id: "m" });
  const other = leave({ id: "o", employeeId: "e2" });
  const rej = leave({ id: "r", employeeId: "e3", status: "Rejected" });
  assert.deepEqual(L.findTeamOverlaps(mine, [mine, other, rej]).map((l) => l.id), ["o"]);
});
test("TC-LEAVE-14 overlapGroups merges overlaps, skips hourly & same person", () => {
  const ls = [
    leave({ id: "1", employeeId: "a", startDate: "2027-02-01", endDate: "2027-02-05" }),
    leave({ id: "2", employeeId: "b", startDate: "2027-02-03", endDate: "2027-02-08" }),
    leave({ id: "3", employeeId: "c", startDate: "2027-02-04", endDate: "2027-02-04" }),
    leave({ id: "4", employeeId: "a", startDate: "2027-03-01", endDate: "2027-03-02" }),
    leave({ id: "5", employeeId: "a", startDate: "2027-03-01", endDate: "2027-03-02", durationType: "hourly", hours: 1 }),
  ];
  const g = L.overlapGroups(ls, "2027-01-01");
  assert.equal(g.length, 1);
  assert.equal(g[0].startDate, "2027-02-03");
  assert.equal(g[0].endDate, "2027-02-05");
  assert.equal(g[0].leaves.length, 3);
});
test("TC-LEAVE-15 employeeStats counts approved only; permissions separate", () => {
  const e = emp();
  const ls = [
    leave({ startDate: "2027-01-03", endDate: "2027-01-05" }), // 3 days annual
    leave({ type: "Sick", durationType: "half_am", startDate: "2027-01-10", endDate: "2027-01-10" }),
    leave({ status: "Pending", startDate: "2027-01-11", endDate: "2027-01-12" }),
    leave({ durationType: "hourly", hours: 2, startDate: "2027-01-13", endDate: "2027-01-13" }),
  ];
  const [s] = L.employeeStats([e], ls, "2027-01-01", "2027-01-31", cal());
  assert.equal(s.occasions, 2);
  assert.equal(s.days, 3.5);
  assert.equal(s.permissions, 1);
  assert.equal(s.permissionHours, 2);
  assert.equal(s.byType.Sick.days, 0.5);
  assert.equal(L.totalsByType([s]).Annual.days, 3);
});

// ---- Balances ----
const asOf = (y: number, d: string) => d;
test("TC-BAL-01 plain balance: allowance minus approved, pending not deducted", () => {
  const ls = [leave({ startDate: "2027-05-02", endDate: "2027-05-04" }), leave({ status: "Pending", startDate: "2027-06-06", endDate: "2027-06-06" })];
  const b = L.annualBalance(emp(), ls, 2027, cal({ carryForwardEnabled: false }), "2027-07-01");
  assert.equal(b.used, 3);
  assert.equal(b.remaining, 18);
  assert.equal(b.pending, 1);
  assert.equal(b.available, 17);
});
test("TC-BAL-02 non-deducting types don't reduce balance", () => {
  const ls = [leave({ type: "Sick", startDate: "2027-05-02", endDate: "2027-05-04" })];
  const b = L.annualBalance(emp(), ls, 2027, cal({ deductingTypes: ["Annual"], carryForwardEnabled: false }), "2027-07-01");
  assert.equal(b.used, 0);
  assert.equal(b.remaining, 21);
});
test("TC-BAL-03 hourly permissions never deduct days, hours tracked", () => {
  const ls = [leave({ durationType: "hourly", hours: 3, startDate: "2027-05-02", endDate: "2027-05-02" })];
  const b = L.annualBalance(emp(), ls, 2027, cal(), "2027-07-01");
  assert.equal(b.remaining, 21);
  assert.equal(b.permissionHours, 3);
});
test("TC-BAL-04 rejected leaves are ignored", () => {
  const ls = [leave({ status: "Rejected", startDate: "2027-05-02", endDate: "2027-05-04" })];
  assert.equal(L.annualBalance(emp(), ls, 2027, cal(), "2027-07-01").used, 0);
});
test("TC-BAL-05 leave spanning New Year is split across years", () => {
  const ls = [leave({ startDate: "2026-12-30", endDate: "2027-01-04" })]; // Wed..Mon
  // 2026: Wed30, Thu31 =2 ; 2027: Sun3, Mon4 =2 (Fri1,Sat2 weekend)
  assert.equal(L.annualBalance(emp(), ls, 2026, cal(), "2026-12-31").used, 2);
  assert.equal(L.annualBalance(emp(), ls, 2027, cal(), "2027-01-31").used, 2);
});
test("TC-BAL-06 2026 opening balance replaces allowance only for 2026", () => {
  const e = emp({ openingBalance2026: 10 });
  const b = L.annualBalance(e, [], 2026, cal(), "2026-11-01");
  assert.equal(b.allowance, 10);
  assert.ok(b.fromOpeningBalance);
  assert.equal(L.annualBalance(e, [], 2027, cal(), "2027-06-01").allowance, 21);
  assert.equal(L.yearAllowance(e, 2027), 21);
});
test("TC-BAL-07 carry forward: unused 2026 days arrive in 2027", () => {
  const ls = [leave({ startDate: "2026-11-01", endDate: "2026-11-03" })]; // Sun-Tue = 3
  const b = L.annualBalance(emp(), ls, 2027, cal(), "2027-01-10");
  assert.equal(b.carriedIn, 18);
  assert.equal(b.remaining, 21 + 18);
});
test("TC-BAL-08 carried days are used first by Q1 leave", () => {
  const ls = [leave({ startDate: "2026-11-01", endDate: "2026-11-03" }), leave({ startDate: "2027-02-07", endDate: "2027-02-09" })];
  const b = L.annualBalance(emp(), ls, 2027, cal(), "2027-03-01");
  assert.equal(b.carriedUsed, 3);
  assert.equal(b.allowanceUsed, 0);
  assert.equal(b.remaining, 21 + 15);
});
test("TC-BAL-09 carried days expire after 31 March", () => {
  const b = L.annualBalance(emp(), [], 2027, cal(), "2027-04-01");
  assert.equal(b.carriedAvailable, 0);
  assert.equal(b.carriedExpired, 21);
  assert.equal(b.remaining, 21);
  assert.equal(L.annualBalance(emp(), [], 2027, cal(), "2027-03-31").carriedAvailable, 21);
});
test("TC-BAL-10 carry disabled or before start year gives 0", () => {
  assert.equal(L.carriedInto(emp(), [], 2027, cal({ carryForwardEnabled: false })), 0);
  assert.equal(L.carriedInto(emp(), [], 2026, cal()), 0);
});
test("TC-BAL-11 opening balance flows into 2027 carry", () => {
  const e = emp({ openingBalance2026: 5 });
  const ls = [leave({ startDate: "2026-11-01", endDate: "2026-11-02" })];
  assert.equal(L.carriedInto(e, ls, 2027, cal()), 3);
});
test("TC-BAL-12 carry never negative when over-used", () => {
  const ls = [leave({ startDate: "2026-11-01", endDate: "2026-12-30" })];
  assert.equal(L.carriedInto(emp({ openingBalance2026: 2 }), ls, 2027, cal()), 0);
});
void asOf;
