// Builds the morning email: red flags first, then one block per squad, then the dashboard link.
import { formatShort } from "./dates";
import { focalStatus, isOverdue, outOn, projectTasks, redFlags, type Context, type Flag } from "./squadLogic";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "22 Dec, 24 Dec–28 Dec": runs of consecutive entries in `calendar` are collapsed. */
export function dayRanges(days: string[], calendar: string[] = days): string {
  const runs: string[][] = [];
  for (const d of days) {
    const last = runs.at(-1);
    if (last && calendar.indexOf(d) === calendar.indexOf(last.at(-1)!) + 1) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length === 1 ? formatShort(r[0]) : `${formatShort(r[0])}–${formatShort(r.at(-1)!)}`)).join(", ");
}

export const flagText = (f: Flag, calendar: string[]) =>
  `${f.squad ? `${f.squad}: ` : ""}${f.message}${f.kind === "overdue-on-leave" ? "" : ` (${dayRanges(f.days, calendar)})`}`;

export function buildDigest(ctx: Context, calendar: string[], dashboardUrl: string) {
  const flags = redFlags(ctx);
  const flagHtml = flags.length
    ? `<ul>${flags.map((f) => `<li style="color:#b91c1c">${esc(flagText(f, calendar))}</li>`).join("")}</ul>`
    : `<p style="color:#047857">No red flags.</p>`;

  const blocks = ctx.teams
    .map((team) => {
      const out = outOn(team, ctx.today, ctx.data.leaves).filter((o) => !o.pending);
      const status = focalStatus(team, ctx.today, ctx.data.leaves);
      const acting =
        status.state === "in" ? `${status.focal} (focal point) is in`
        : status.state === "acting" ? `Acting focal point: ${status.acting} (${status.focal} is out)`
        : status.state === "both-out" ? `No cover: ${status.focal} and ${status.replacement} are both out`
        : `${status.focal}: not found in leave app`;
      const project = team.config.jiraKey ? ctx.jira[team.config.jiraKey] : undefined;
      const tasks = !team.config.jiraKey ? "Jira project not set yet"
        : !project?.ok ? "Jira tasks unavailable"
        : `Overdue tasks: ${projectTasks(team, ctx).filter((t) => isOverdue(t, ctx.today)).length}`;
      return `<h3 style="margin:16px 0 4px">${esc(team.config.name)}</h3>
<div>Out today: ${out.length ? esc(out.map((o) => `${o.employee.name} (${o.leave.type})`).join(", ")) : "nobody"}</div>
<div>${esc(acting)}</div>
<div>${esc(tasks)}</div>`;
    })
    .join("\n");

  const link = dashboardUrl ? `<p style="margin-top:20px"><a href="${esc(dashboardUrl)}">Open the Squads Dashboard</a></p>` : "";
  return {
    subject: `Squads ${formatShort(ctx.today)}: ${flags.length ? `${flags.length} red flag${flags.length > 1 ? "s" : ""}` : "all clear"}`,
    html: `<div style="font-family:Tajawal,Cairo,Arial,sans-serif;font-size:14px"><h2>Red flags</h2>${flagHtml}${blocks}${link}</div>`,
  };
}
