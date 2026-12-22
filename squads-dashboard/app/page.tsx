import { Bars, Card, Note, Table, TaskLink } from "@/components/ui";
import { RefreshButton } from "@/components/RefreshButton";
import { requireAdmin } from "@/lib/auth";
import { loadContext } from "@/lib/context";
import { addDays, diffDays, formatDate, formatShort, WEEKDAY_SHORT, dayOfWeek } from "@/lib/dates";
import { flagText } from "@/lib/digest";
import { holidayOn } from "@/lib/leave";
import {
  FLAG_DAYS, UPCOMING_DAYS, focalStatus, isDueSoon, isOverdue, outOn, outToday, projectTasks,
  redFlags, tasksAtRisk, upcomingLeaves, weekDays, workingDays, workload, dataAsOf, withoutJiraAccount, type Context, type SquadTeam,
} from "@/lib/squadLogic";

export const dynamic = "force-dynamic";

function Focal({ team, ctx }: { team: SquadTeam; ctx: Context }) {
  const s = focalStatus(team, ctx.today, ctx.data.leaves);
  if (s.state === "in") return <p data-status="in">🟢 {s.focal} — in</p>;
  if (s.state === "acting") return <p data-status="acting">🟠 {s.focal} on leave until {formatShort(s.until)} → {s.acting} acting</p>;
  if (s.state === "both-out") return <p data-status="both-out">🔴 Both out: {s.focal} and {s.replacement}</p>;
  return <p data-status="unknown">⚪ {s.focal} — status unknown</p>;
}

function SquadCard({ team, ctx }: { team: SquadTeam; ctx: Context }) {
  const out = outOn(team, ctx.today, ctx.data.leaves);
  const away = out.filter((o) => !o.pending);
  const key = team.config.jiraKey;
  const project = key ? ctx.jira[key] : undefined;
  const tasks = projectTasks(team, ctx);
  return (
    <section data-testid="squad-card" className="min-w-0 rounded-md border border-line-soft bg-surface p-4">
      <h3 className="text-lg font-bold"><a href={`/squads/${team.config.slug}`} className="text-navy underline">{team.config.name}</a></h3>
      <Focal team={team} ctx={ctx} />
      {team.unmatched.map((n) => <Note key={n}>{n}: not found in leave app</Note>)}
      {!team.foundInApp && <Note>Squad not found in leave app — showing focal point and replacement only</Note>}
      <p className="mt-1 text-sm">{team.members.length - away.length} of {team.members.length} working today</p>
      {out.length > 0 && (
        <ul className="text-sm">{out.map((o) => <li key={o.employee.id}>{o.employee.name} — {o.leave.type}{o.leave.durationType !== "full" ? " (half day)" : ""}{o.pending ? " (pending)" : ""}</li>)}</ul>
      )}
      <ul className="mt-2 flex gap-1 text-xs" aria-label="This week">
        {weekDays(ctx.today, ctx.data).map((d) => {
          const holiday = holidayOn(d, ctx.data.holidays);
          const names = holiday ? [] : outOn(team, d, ctx.data.leaves);
          return (
            <li key={d} title={holiday?.name ?? names.map((o) => `${o.employee.name}${o.pending ? " (pending)" : ""}`).join(", ")}
              className={`flex-1 rounded-xs border p-1 text-center ${d === ctx.today ? "border-teal" : "border-line-soft"} ${names.length ? "bg-peach" : "bg-surface-muted"}`}>
              {WEEKDAY_SHORT[dayOfWeek(d)]}<br />{holiday ? "off" : names.length || "✓"}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-sm" data-testid="tasks-summary">
        {!key ? "Jira project not set yet"
          : !project?.ok ? `Tasks unavailable: ${project?.reason}`
          : `${tasks.length} open · ${tasks.filter((t) => isOverdue(t, ctx.today)).length} overdue · ${tasks.filter((t) => isDueSoon(t, ctx.today)).length} due in 3 days`}
      </p>
    </section>
  );
}

export default async function Overview({ searchParams }: { searchParams: Promise<{ refresh?: string }> }) {
  await requireAdmin();
  const ctx = await loadContext({ force: Boolean((await searchParams).refresh) });
  const { today, data } = ctx;
  const flags = redFlags(ctx);
  const calendar = workingDays(today, addDays(today, FLAG_DAYS), data);
  const risk = tasksAtRisk(ctx);
  const load = workload(ctx);
  const upcoming = upcomingLeaves(ctx.teams, data.leaves, today);
  const problems = Object.entries(ctx.jira).filter(([, r]) => !r.ok || r.truncated);
  const noAccount = withoutJiraAccount(ctx);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2" data-testid="topbar">
        <b>{formatDate(today)}</b>
        <span>Out today: <b data-testid="out-count">{outToday(ctx).length}</b></span>
        <span>Red flags: <b data-testid="flag-count">{flags.length}</b></span>
        <span className="text-sm text-ink-subtle">
          Last refreshed {new Date(dataAsOf(ctx)).toLocaleTimeString("en-GB", { timeZone: "Africa/Cairo" })}
        </span>
        <RefreshButton />
      </div>
      {problems.map(([k, r]) => <Note key={k}>{k}: {r.ok ? "only the first 5000 open tasks were loaded" : r.reason}</Note>)}

      {noAccount.length > 0 && <Note>No Jira account found for {noAccount.join(", ")}: their tasks are missing from flags and tasks at risk.</Note>}

      <Card title="Red flags" id="flags">
        {flags.length ? (
          <ul className="list-disc pl-5 text-red-700">{flags.map((f, i) => <li key={i}>{flagText(f, calendar)}</li>)}</ul>
        ) : <p className="text-emerald-700">No red flags.</p>}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {ctx.teams.map((t) => <SquadCard key={t.config.slug} team={t} ctx={ctx} />)}
      </div>

      <Card title="Upcoming leaves (30 days)" id="timeline">
        {!upcoming.length ? <p className="text-ink-subtle">None.</p> : (
          <ul className="space-y-1 text-sm">
            {upcoming.map(({ employee, leave, squads }) => {
              const from = Math.max(0, diffDays(today, leave.startDate));
              const to = Math.min(UPCOMING_DAYS, diffDays(today, leave.endDate));
              const pending = leave.status === "Pending";
              return (
                <li key={leave.id} className="grid grid-cols-1 gap-x-2 sm:grid-cols-[16rem_1fr]">
                  <span>{employee.name} <span className="text-ink-subtle">({squads.join(", ")})</span></span>
                  <span className="relative block h-5 rounded-xs bg-surface-muted">
                    <span className={`absolute inset-y-0 whitespace-nowrap rounded-xs text-xs leading-5 ${pending ? "border border-dashed border-orange bg-peach" : "bg-teal"}`}
                      style={{ left: `${(from / (UPCOMING_DAYS + 1)) * 100}%`, width: `${((to - from + 1) / (UPCOMING_DAYS + 1)) * 100}%` }} />
                    <span className={`absolute whitespace-nowrap text-xs leading-5 ${from > UPCOMING_DAYS / 2 ? "right-1" : "left-1/3 sm:left-1/2"}`}>
                      {formatShort(leave.startDate)}–{formatShort(leave.endDate)} · {leave.type}{pending ? " · pending" : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Open tasks per person"><Bars rows={load.people.slice(0, 25)} />{load.people.length > 25 && <p className="text-xs text-ink-subtle">Top 25 of {load.people.length}.</p>}</Card>
        <Card title="Open tasks per squad"><Bars rows={load.squads} /></Card>
      </div>

      <Card title="Tasks at risk" id="risk">
        {!risk.length ? <p className="text-ink-subtle">None.</p> : (
          <Table head={["Task", "Title", "Assignee", "Leave", "Backup"]}>
            {risk.map((r) => (
              <tr key={r.task.key}>
                <td><TaskLink task={r.task} /></td><td>{r.task.title}</td><td>{r.person}</td>
                <td className="whitespace-nowrap">{formatShort(r.leave.startDate)}–{formatShort(r.leave.endDate)}</td>
                <td>{r.backup ?? "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
