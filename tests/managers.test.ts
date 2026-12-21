import { test } from "node:test";
import assert from "node:assert/strict";
import { managerOptions, isValidManager } from "../lib/managers";
import { emp } from "./helpers";

const team = [
  emp({ id: "z", name: "Zed", role: "admin" }),
  emp({ id: "a", name: "Amy", role: "admin" }),
  emp({ id: "i", name: "Idle", role: "admin", active: false }),
  emp({ id: "w", name: "Wes", role: "employee" }),
];
test("TC-MGR-01 only active admins, sorted by name", () => {
  assert.deepEqual(managerOptions(team).map((e) => e.id), ["a", "z"]);
});
test("TC-MGR-02 excludes self", () => {
  assert.deepEqual(managerOptions(team, "a").map((e) => e.id), ["z"]);
});
test("TC-MGR-03 isValidManager", () => {
  assert.ok(isValidManager(team, null));
  assert.ok(isValidManager(team, "a"));
  assert.ok(!isValidManager(team, "w"));
  assert.ok(!isValidManager(team, "i"));
  assert.ok(!isValidManager(team, "a", "a"));
});
