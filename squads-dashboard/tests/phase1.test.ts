import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const pkg = JSON.parse(read("package.json"));
const leaveAppPkg = "/home/user/team-leave-manager/package.json";

describe("Phase 0 — inputs", () => {
  it("TC-0.2-01 the default threshold (30% or 2 people) is in use", async () => {
    const { THRESHOLDS } = await import("@/config/squads");
    expect(THRESHOLDS).toEqual({ share: 0.3, people: 2 });
  });
});

describe("Phase 1 — setup", () => {
  it.runIf(existsSync(leaveAppPkg))("TC-1.1-01 same Next/React/Supabase versions as the leave app", () => {
    const other = JSON.parse(readFileSync(leaveAppPkg, "utf8"));
    for (const d of ["next", "react", "react-dom", "@supabase/ssr", "@supabase/supabase-js"])
      expect(pkg.dependencies[d], d).toBe(other.dependencies[d]);
  });
  it("TC-1.1-02 the app is its own git repository", () => {
    expect(execSync("git rev-parse --show-toplevel").toString().trim()).toBe(process.cwd());
  });
  it("TC-1.2-01 .env.example lists every variable from spec §8", () => {
    const names = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "JIRA_DOMAIN",
      "JIRA_ADMIN_EMAIL", "JIRA_API_TOKEN", "RESEND_API_KEY", "EMAIL_FROM", "DIGEST_TO", "CRON_SECRET", "DASHBOARD_URL"];
    for (const n of names) expect(read(".env.example")).toMatch(new RegExp(`^${n}=`, "m"));
  });
  it("TC-1.2-02 .env.local is ignored by git, .env.example is not", () => {
    const ignored = (f: string) => { try { execSync(`git check-ignore -q ${f}`); return true; } catch { return false; } };
    expect(ignored(".env.local")).toBe(true);
    expect(ignored(".env.example")).toBe(false);
  });
  it("TC-1.3-01 design-system tokens are in app/globals.css", () => {
    for (const t of ["--color-teal: #00aec7", "--color-navy: #003b5c", "--color-orange: #dc6b2f", "--radius-md: 10px", "Tajawal"])
      expect(read("app/globals.css")).toContain(t);
  });
  it("TC-1.4-01 npm test runs vitest", () => expect(pkg.scripts.test).toBe("vitest run"));
  it("TC-1.5-01 .claude/launch.json starts the dev server on 3000", () => {
    const c = JSON.parse(read(".claude/launch.json")).configurations[0];
    expect([c.runtimeArgs, c.port]).toEqual([["run", "dev"], 3000]);
  });
});
