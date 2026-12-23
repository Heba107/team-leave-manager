import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const L = createRequire(import.meta.url)("../live/squads-live.cjs");
const C = L.core();
const today = "2026-12-23";
const task = (o: object) => ({ k: "FSR-1", s: "x", st: "To Do", a: "A", due: "", up: today, bl: false, ...o });
const tmp = (config?: object) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "live-"));
  if (config) fs.writeFileSync(path.join(dir, "squads-config.json"), JSON.stringify(config));
  return dir;
};

describe("live dashboard rules", () => {
  it("TC-L-01 names are matched ignoring case, dots and aliases", () => {
    const r = C.makeResolver({ "Sondos Ahmed": ["s.a@x.com", "Sondos A"] }, ["Nayera Khaled"]);
    ["sarah.hassan", "Sarah Hassan", "SARAH HASSAN"].forEach((n) => r.see(n));
    expect(r.resolve("nayera khaled")).toBe("Nayera Khaled");
    expect(r.resolve("nayera.khaled")).toBe("Nayera Khaled");
    expect([r.resolve("sarah.hassan"), r.resolve("SARAH HASSAN")]).toEqual(["Sarah Hassan", "Sarah Hassan"]);
    expect(r.resolve("Someone", "s.a@x.com")).toBe("Sondos Ahmed");
    expect(r.resolve("sondos a")).toBe("Sondos Ahmed");
    expect(r.resolve("new.person")).toBe("New Person");
  });
  it("TC-L-02 overdue ages fall in 1–3, 4–14 and over-14 buckets", () => {
    const due = (n: number) => task({ due: C.addDays(today, -n) });
    const s = C.stats([0, 1, 3, 4, 14, 15, 90].map(due), today, 14);
    expect([s.overdue, s.d1, s.d4, s.d15]).toEqual([6, 2, 2, 2]);
  });
  it("TC-L-03 stale uses the chosen number of days; blocked and unassigned are counted", () => {
    const list = [task({ up: C.addDays(today, -13) }), task({ up: C.addDays(today, -14), bl: true, a: "" })];
    expect(C.stats(list, today, 14)).toMatchObject({ stale: 1, blocked: 1, unassigned: 1 });
    expect(C.stats(list, today, 7).stale).toBe(2);
    expect(C.filterTasks(list, { view: "blocked", scope: "assigned" }, today)).toHaveLength(0);
  });
  it("TC-L-04 CSV quotes text and defuses spreadsheet formulas", () => {
    const csv = C.toCsv([task({ s: '=HYPERLINK("x")', a: "" })], today, 14, "https://j");
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Unassigned"');
    expect(csv).toContain('"https://j/browse/FSR-1"');
  });
  it("TC-L-05 the digest lists overdue, blocked, stale and unmapped squads", () => {
    const tasks = { FSR: [task({ due: "2026-12-01", bl: true, up: "2026-11-01" })] };
    const text = C.digest({ today, site: "https://j", tasks, leave: { state: "off", squads: {} }, squads: [{ name: "FS Revamp", key: "FSR" }, { name: "KSA", key: "" }] }, 14);
    for (const part of ["1 overdue", "over 14d: 1", "Most overdue:", "Blocked:", "Stale (oldest", "No Jira project set: KSA", "Leave data not included"]) expect(text).toContain(part);
  });
  it("TC-L-06 the config maps squads 5–8 and rejects bad keys and secrets", () => {
    const config = L.loadConfig({ SQUAD_KEYS: "Super App=sa" }, tmp({ squads: { "bill payment": "BP25", KSA: { key: "KSA", members: 4 } }, staleDays: 7 }));
    const by = Object.fromEntries(config.squads.map((s: { name: string }) => [s.name, s]));
    expect([by["Bill Payment"].key, by.KSA.key, by["Super App"].key, by.Product.key, by.KSA.members, config.staleDays]).toEqual(["BP25", "KSA", "SA", "", 4, 7]);
    expect(() => L.loadConfig({}, tmp({ squads: { KSA: 'A" OR project is not empty' } }))).toThrow("not a Jira project key");
    expect(() => L.loadConfig({}, tmp({ jiraToken: "abc" }))).toThrow("must not be stored");
    expect(() => L.loadConfig({}, tmp({ squads: { Nope: "AB" } }))).toThrow("Unknown squad");
    expect(L.loadConfig({}, tmp()).squads).toHaveLength(8);
  });
  it("TC-L-22 the address holds the filter, and a filtered link covers all tasks", () => {
    expect(C.parseSquadHash("#s1?filter=overdue&aging=over-14d")).toMatchObject({ i: 1, view: "d15", scope: "all", filtered: true });
    expect(C.parseSquadHash("#s1?filter=blocked")).toMatchObject({ view: "blocked", scope: "all" });
    expect(C.parseSquadHash("#s1")).toMatchObject({ view: "late", scope: "assigned", filtered: false });
    expect(C.parseSquadHash("#s1?filter=__proto__&aging=nope&scope=x")).toMatchObject({ view: "late", scope: "assigned" });
    expect(C.parseSquadHash("#watch")).toBeNull();
    for (const view of ["late", "d1", "d4", "d15", "soon", "blocked", "stale", "all"])
      for (const scope of ["all", "assigned", "unassigned"]) {
        const st = { view, scope, who: "A B & C", q: "x=1#", days: 30 };
        expect(C.parseSquadHash(C.squadHash(2, st))).toMatchObject(st);
      }
  });
  it("TC-L-07 leave flags: focal out, both out, overdue while on leave", () => {
    const squads = [{ name: "MF", focal: "Sondos Ahmed", replacement: "Nayera Khaled" }];
    const emp = (id: string, name: string) => ({ id, name, email: "", active: true, squad_id: "q" });
    const leave = (employee_id: string, extra = {}) => ({ employee_id, status: "Approved", duration_type: "full", start_date: today, end_date: today, ...extra });
    const raw = { employees: [emp("1", "sondos ahmed"), emp("2", "Nayera Khaled")], squads: [{ id: "q", name: "MF" }], leaves: [leave("1")] };
    const run = () => L.leaveFlags(raw, squads, { MICRO: [task({ k: "MICRO-9", a: "Sondos Ahmed", due: "2026-12-01" })] }, C.makeResolver({}, ["Sondos Ahmed", "Nayera Khaled"]), today).MF.flags;
    expect(run()[0]).toContain("Focal out: Sondos Ahmed");
    expect(run()[1]).toContain("owns 1 overdue: MICRO-9");
    raw.leaves.push(leave("2"));
    expect(run()[0]).toBe("Both out: Sondos Ahmed and Nayera Khaled");
    raw.leaves = [leave("1", { duration_type: "hourly" })];
    expect(run()).toEqual([]);
  });
});
