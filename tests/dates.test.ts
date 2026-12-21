import { test } from "node:test";
import assert from "node:assert/strict";
import * as d from "../lib/dates";

test("TC-DATE-01 addDays crosses month/year and leap day", () => {
  assert.equal(d.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(d.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(d.addDays("2027-03-01", -1), "2027-02-28");
});
test("TC-DATE-02 diffDays is inclusive-safe and DST-proof", () => {
  assert.equal(d.diffDays("2027-03-25", "2027-03-30"), 5);
  assert.equal(d.diffDays("2027-01-01", "2027-01-01"), 0);
});
test("TC-DATE-03 day of week, start/end of month", () => {
  assert.equal(d.dayOfWeek("2027-01-01"), 5); // Friday
  assert.equal(d.startOfMonth("2027-02-17"), "2027-02-01");
  assert.equal(d.endOfMonth("2028-02-10"), "2028-02-29");
  assert.equal(d.addMonths("2026-12-15", 2), "2027-02-01");
});
test("TC-DATE-04 startOfWeek honours configured week start", () => {
  assert.equal(d.startOfWeek("2027-01-06", 0), "2027-01-03"); // Wed -> Sun
  assert.equal(d.startOfWeek("2027-01-06", 1), "2027-01-04"); // Wed -> Mon
  assert.equal(d.startOfWeek("2027-01-03", 0), "2027-01-03");
});
test("TC-DATE-05 eachDay / min / max / format", () => {
  assert.deepEqual(d.eachDay("2027-01-30", "2027-02-02"), ["2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"]);
  assert.deepEqual(d.eachDay("2027-01-02", "2027-01-01"), []);
  assert.equal(d.maxISO("2027-01-01", "2027-02-01"), "2027-02-01");
  assert.equal(d.minISO("2027-01-01", "2027-02-01"), "2027-01-01");
  assert.equal(d.formatDate("2027-01-04"), "04 Jan 2027");
  assert.equal(d.formatMonth("2027-01-04"), "January 2027");
});
