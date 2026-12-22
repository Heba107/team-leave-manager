// Gathers everything the pages and the email need: leave data, Jira tasks and account ids.
import "server-only";
import { SQUADS, THRESHOLDS } from "../config/squads";
import { cairoToday } from "./dates";
import { accountIdForEmail, openProjectTasks, type JiraDeps } from "./jira";
import { loadLeaveData, type LeaveData } from "./leaveData";
import { buildTeam, type Context } from "./squadLogic";

export async function loadContext(
  opts: { force?: boolean; today?: string; data?: LeaveData; jira?: JiraDeps } = {},
): Promise<Context> {
  const data = opts.data ?? (await loadLeaveData());
  const deps: JiraDeps = { ...opts.jira, force: opts.force };
  const teams = SQUADS.map((s) => buildTeam(s, data));

  const keys = [...new Set(SQUADS.map((s) => s.jiraKey).filter(Boolean))];
  const jira = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await openProjectTasks(k, deps)] as const)));

  // Email pinned in the config wins over the leave-app email.
  const emails = new Map<string, string>();
  for (const team of teams) {
    for (const { employee } of team.members) emails.set(employee.id, emails.get(employee.id) ?? employee.email);
    if (team.focal && team.config.focal.email) emails.set(team.focal.id, team.config.focal.email);
    if (team.replacement && team.config.replacement.email) emails.set(team.replacement.id, team.config.replacement.email);
  }
  const accounts: Context["accounts"] = {};
  const queue = [...emails];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      for (let next = queue.pop(); next; next = queue.pop()) accounts[next[0]] = await accountIdForEmail(next[1], deps, keys);
    }),
  );
  return { teams, data, jira, accounts, today: opts.today ?? cairoToday(), thresholds: THRESHOLDS };
}
