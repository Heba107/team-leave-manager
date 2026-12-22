// Pure squad rules. No I/O: everything comes in as arguments so it can be unit-tested.
import type { SquadConfig, PersonRef } from "../config/squads";
import { addDays, eachDay } from "./dates";
import { annualBalance, employeeStats, isOnLeave, isWorkingDay } from "./leave";
import type { LeaveData } from "./leaveData";
import type { ProjectTasks, Task } from "./jira";
import type { Employee, Leave, LeaveType } from "./types";

export const FLAG_DAYS = 14;
export const RISK_DAYS = 7;
export const UPCOMING_DAYS = 30;
export const DUE_SOON_DAYS = 3;

export interface Thresholds { share: number; people: number }

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Email first (when pinned), otherwise case-insensitive name. Active employees only. */
export function matchPerson(ref: PersonRef, employees: Employee[]): Employee | null {
  const active = employees.filter((e) => e.active);
  if (ref.email) {
    const byEmail = active.find((e) => norm(e.email) === norm(ref.email!));
    if (byEmail) return byEmail;
  }
  return active.find((e) => norm(e.name) === norm(ref.name)) ?? null;
}

export type Role = "focal point" | "replacement" | "member";

export interface SquadTeam {
  config: SquadConfig;
  focal: Employee | null;
  replacement: Employee | null;
  members: { employee: Employee; role: Role }[];
  unmatched: string[];
  foundInApp: boolean;
}

export function buildTeam(config: SquadConfig, data: Pick<LeaveData, "employees" | "squads">): SquadTeam {
  const focal = matchPerson(config.focal, data.employees);
  const replacement = matchPerson(config.replacement, data.employees);
  const appSquad = data.squads.find((s) => norm(s.name) === norm(config.name));
  const members: SquadTeam["members"] = [];
  if (focal) members.push({ employee: focal, role: "focal point" });
  if (replacement && replacement.id !== focal?.id) members.push({ employee: replacement, role: "replacement" });
  if (appSquad) {
    for (const e of data.employees) {
      if (e.active && e.squadId === appSquad.id && !members.some((m) => m.employee.id === e.id))
        members.push({ employee: e, role: "member" });
    }
  }
  const unmatched = [!focal && config.focal.name, !replacement && config.replacement.name].filter((n): n is string => Boolean(n));
  return { config, focal, replacement, members, unmatched, foundInApp: Boolean(appSquad) };
}

/** Day leave (full or half day) on `day`. Hourly permissions don't make someone "out". */
export function leaveOn(employeeId: string, day: string, leaves: Leave[], status: "Approved" | "Pending" = "Approved"): Leave | null {
  return (
    leaves.find((l) => l.employeeId === employeeId && l.status === status && l.durationType !== "hourly" && isOnLeave(l, day)) ?? null
  );
}

export type FocalStatus =
  | { state: "in"; focal: string }
  | { state: "acting"; focal: string; acting: string; until: string }
  | { state: "both-out"; focal: string; replacement: string; until: string }
  | { state: "unknown"; focal: string };

export function focalStatus(team: SquadTeam, day: string, leaves: Leave[]): FocalStatus {
  const name = team.focal?.name ?? team.config.focal.name;
  if (!team.focal) return { state: "unknown", focal: name };
  const away = leaveOn(team.focal.id, day, leaves);
  if (!away) return { state: "in", focal: name };
  const replacement = team.replacement?.name ?? team.config.replacement.name;
  if (team.replacement && leaveOn(team.replacement.id, day, leaves))
    return { state: "both-out", focal: name, replacement, until: away.endDate };
  return { state: "acting", focal: name, acting: replacement, until: away.endDate };
}

export interface DayOut { employee: Employee; leave: Leave; pending: boolean }

export function outOn(team: SquadTeam, day: string, leaves: Leave[]): DayOut[] {
  const out: DayOut[] = [];
  for (const { employee } of team.members) {
    const approved = leaveOn(employee.id, day, leaves);
    const pending = approved ? null : leaveOn(employee.id, day, leaves, "Pending");
    if (approved) out.push({ employee, leave: approved, pending: false });
    else if (pending) out.push({ employee, leave: pending, pending: true });
  }
  return out;
}

export function workingDays(from: string, to: string, data: Pick<LeaveData, "settings" | "holidays">): string[] {
  return eachDay(from, to).filter((d) => isWorkingDay(d, data));
}

export interface Flag {
  kind: "both-out" | "too-many" | "overdue-on-leave";
  squad: string | null;
  days: string[];
  message: string;
}

export function tooManyOut(out: number, size: number, t: Thresholds): boolean {
  return out > 0 && (out >= t.people || out / size >= t.share);
}

export const isOverdue = (t: Task, today: string) => t.category !== "done" && !!t.dueDate && t.dueDate < today;
export const isDueSoon = (t: Task, today: string) =>
  t.category !== "done" && !!t.dueDate && t.dueDate >= today && t.dueDate <= addDays(today, DUE_SOON_DAYS);

export interface Context {
  teams: SquadTeam[];
  data: LeaveData;
  /** By project key. */
  jira: Record<string, ProjectTasks>;
  /** Employee id → Jira accountId. */
  accounts: Record<string, string | null>;
  today: string;
  thresholds: Thresholds;
}

export function projectTasks(team: SquadTeam, ctx: Pick<Context, "jira">): Task[] {
  const r = team.config.jiraKey ? ctx.jira[team.config.jiraKey] : undefined;
  return r?.ok ? r.tasks : [];
}

export function tasksOf(employeeId: string, tasks: Task[], accounts: Context["accounts"]): Task[] {
  const account = accounts[employeeId];
  return account ? tasks.filter((t) => t.assigneeId === account) : [];
}

const uniqueByKey = (tasks: Task[]) => [...new Map(tasks.map((t) => [t.key, t])).values()];

export function allTasks(ctx: Pick<Context, "jira">): Task[] {
  return uniqueByKey(Object.values(ctx.jira).flatMap((r) => (r.ok ? r.tasks : [])));
}

export function redFlags(ctx: Context): Flag[] {
  const { teams, data, today, thresholds } = ctx;
  const days = workingDays(today, addDays(today, FLAG_DAYS), data);
  const flags: Flag[] = [];
  for (const team of teams) {
    const { focal, replacement } = team;
    if (focal && replacement) {
      const both = days.filter((d) => leaveOn(focal.id, d, data.leaves) && leaveOn(replacement.id, d, data.leaves));
      if (both.length)
        flags.push({ kind: "both-out", squad: team.config.name, days: both, message: `${focal.name} and ${replacement.name} are both out` });
    }
  }
  for (const team of teams) {
    const hits = days
      .map((d) => ({ d, names: outOn(team, d, data.leaves).filter((o) => !o.pending).map((o) => o.employee.name) }))
      .filter((h) => tooManyOut(h.names.length, team.members.length, thresholds));
    if (hits.length) {
      const peak = Math.max(...hits.map((h) => h.names.length));
      const names = [...new Set(hits.flatMap((h) => h.names))];
      flags.push({
        kind: "too-many", squad: team.config.name, days: hits.map((h) => h.d),
        message: `Too many out: up to ${peak} of ${team.members.length} (${names.join(", ")})`,
      });
    }
  }
  const tasks = allTasks(ctx);
  const seen = new Set<string>();
  for (const team of teams) {
    for (const { employee } of team.members) {
      if (seen.has(employee.id)) continue;
      seen.add(employee.id);
      if (!leaveOn(employee.id, today, data.leaves)) continue;
      const overdue = tasksOf(employee.id, tasks, ctx.accounts).filter((t) => isOverdue(t, today));
      if (overdue.length)
        flags.push({
          kind: "overdue-on-leave", squad: null, days: [today],
          message: `${employee.name} is on leave and owns ${overdue.length} overdue task${overdue.length > 1 ? "s" : ""}: ${overdue.map((t) => t.key).join(", ")}`,
        });
    }
  }
  return flags;
}

export interface RiskRow { task: Task; person: string; leave: Leave; backup: string | null }

/** Open tasks whose assignee is out today or within the next 7 days. */
export function tasksAtRisk(ctx: Context): RiskRow[] {
  const { data, today } = ctx;
  const days = workingDays(today, addDays(today, RISK_DAYS), data);
  const rows = new Map<string, RiskRow>();
  for (const team of ctx.teams) {
    for (const { employee } of team.members) {
      const leave = days.map((d) => leaveOn(employee.id, d, data.leaves)).find(Boolean);
      if (!leave) continue;
      const requested = data.employees.find((e) => e.id === leave.backupEmployeeId)?.name;
      const focalBackup = team.focal?.id === employee.id ? (team.replacement?.name ?? team.config.replacement.name) : null;
      for (const task of tasksOf(employee.id, projectTasks(team, ctx), ctx.accounts)) {
        const existing = rows.get(task.key);
        const backup = requested ?? focalBackup;
        if (!existing) rows.set(task.key, { task, person: employee.name, leave, backup });
        else existing.backup ??= backup;
      }
    }
  }
  return [...rows.values()].sort((a, b) => a.leave.startDate.localeCompare(b.leave.startDate) || a.task.key.localeCompare(b.task.key));
}

export interface UpcomingLeave { employee: Employee; leave: Leave; squads: string[] }

/** Approved and pending leaves touching the next 30 days, one row per leave. */
export function upcomingLeaves(teams: SquadTeam[], leaves: Leave[], today: string): UpcomingLeave[] {
  const to = addDays(today, UPCOMING_DAYS);
  const people = new Map<string, { employee: Employee; squads: string[] }>();
  for (const team of teams)
    for (const { employee } of team.members) {
      const p = people.get(employee.id) ?? { employee, squads: [] };
      p.squads.push(team.config.name);
      people.set(employee.id, p);
    }
  return leaves
    .filter((l) => l.status !== "Rejected" && l.durationType !== "hourly" && l.endDate >= today && l.startDate <= to && people.has(l.employeeId))
    .map((leave) => ({ ...people.get(leave.employeeId)!, leave }))
    .sort((a, b) => a.leave.startDate.localeCompare(b.leave.startDate) || a.employee.name.localeCompare(b.employee.name));
}

export interface MemberSummary {
  employee: Employee;
  role: Role;
  today: Leave | null;
  nextLeave: Leave | null;
  taken: number;
  remaining: number;
  byType: Record<LeaveType, number>;
  tasks: Task[];
  overdue: number;
}

export function memberSummaries(team: SquadTeam, ctx: Context): MemberSummary[] {
  const { data, today } = ctx;
  const year = Number(today.slice(0, 4));
  const stats = employeeStats(team.members.map((m) => m.employee), data.leaves, `${year}-01-01`, `${year}-12-31`, data);
  return team.members.map(({ employee, role }, i) => {
    const balance = annualBalance(employee, data.leaves, year, data, today);
    const tasks = tasksOf(employee.id, projectTasks(team, ctx), ctx.accounts);
    const nextLeave =
      data.leaves
        .filter((l) => l.employeeId === employee.id && l.status !== "Rejected" && l.durationType !== "hourly" && l.startDate > today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))[0] ?? null;
    return {
      employee, role, nextLeave, tasks,
      today: leaveOn(employee.id, today, data.leaves),
      taken: balance.used,
      remaining: balance.remaining,
      byType: {
        Annual: stats[i].byType.Annual.days,
        Sick: stats[i].byType.Sick.days,
        Emergency: stats[i].byType.Emergency.days,
      },
      overdue: tasks.filter((t) => isOverdue(t, today)).length,
    };
  });
}

/** The working days of the week containing `today` (next week's if this week has none left). */
export function weekDays(today: string, data: Pick<LeaveData, "settings" | "holidays">): string[] {
  const weekend = data.settings.weekendDays;
  // The week starts on the first day after the weekend (Sunday for a Fri+Sat weekend).
  const start = [0, 1, 2, 3, 4, 5, 6].find((d) => !weekend.includes(d) && weekend.includes((d + 6) % 7)) ?? 0;
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  let first = addDays(today, -((dow - start + 7) % 7));
  if (!eachDay(today, addDays(first, 6)).some((d) => !weekend.includes(new Date(`${d}T00:00:00Z`).getUTCDay())))
    first = addDays(first, 7);
  return eachDay(first, addDays(first, 6)).filter((d) => !weekend.includes(new Date(`${d}T00:00:00Z`).getUTCDay()));
}

export function outToday(ctx: Context): Employee[] {
  const people = new Map<string, Employee>();
  for (const team of ctx.teams)
    for (const o of outOn(team, ctx.today, ctx.data.leaves)) if (!o.pending) people.set(o.employee.id, o.employee);
  return [...people.values()];
}

/** Open tasks per person and per squad, largest first. */
export function workload(ctx: Context) {
  const tasks = allTasks(ctx);
  const names = new Map<string, number>();
  for (const t of tasks) if (t.assignee) names.set(t.assignee, (names.get(t.assignee) ?? 0) + 1);
  const sort = (a: { count: number }, b: { count: number }) => b.count - a.count;
  return {
    people: [...names].map(([name, count]) => ({ name, count })).sort(sort),
    squads: ctx.teams
      .filter((t) => t.config.jiraKey && ctx.jira[t.config.jiraKey]?.ok)
      .map((t) => ({ name: t.config.name, count: projectTasks(t, ctx).length }))
      .sort(sort),
  };
}

/** When the oldest Jira data on screen was actually fetched (it may come from the 5-minute cache). */
export function dataAsOf(ctx: Pick<Context, "jira">, now = Date.now()): number {
  return Math.min(now, ...Object.values(ctx.jira).flatMap((r) => (r.ok && r.fetchedAt != null ? [r.fetchedAt] : [])));
}

/** Matched people with no Jira account: their tasks can't appear in flags or tasks at risk. */
export function withoutJiraAccount(ctx: Context): string[] {
  const names = new Set<string>();
  for (const team of ctx.teams)
    if (team.config.jiraKey) for (const { employee } of team.members) if (!ctx.accounts[employee.id]) names.add(employee.name);
  return [...names];
}
