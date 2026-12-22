import { notFound } from "next/navigation";
import { Card, Note, Table, TaskLink } from "@/components/ui";
import { SQUADS } from "@/config/squads";
import { requireAdmin } from "@/lib/auth";
import { loadContext } from "@/lib/context";
import { formatShort } from "@/lib/dates";
import { formatDays } from "@/lib/leave";
import type { Task } from "@/lib/jira";
import { isDueSoon, isOverdue, memberSummaries, projectTasks, upcomingLeaves } from "@/lib/squadLogic";

export const dynamic = "force-dynamic";

function Tasks({ tasks, today }: { tasks: Task[]; today: string }) {
  return (
    <Table head={["Key", "Title", "Status", "Priority", "Due"]}>
      {tasks.map((t) => {
        const tone = isOverdue(t, today) ? "text-red-700" : isDueSoon(t, today) ? "text-amber-700" : "";
        return (
          <tr key={t.key} className={tone} data-due={isOverdue(t, today) ? "overdue" : isDueSoon(t, today) ? "soon" : undefined}>
            <td><TaskLink task={t} /></td><td>{t.title}</td><td>{t.status}</td><td>{t.priority ?? "—"}</td>
            <td className="whitespace-nowrap">{t.dueDate ? formatShort(t.dueDate) : "—"}{isOverdue(t, today) ? " (overdue)" : isDueSoon(t, today) ? " (due soon)" : ""}</td>
          </tr>
        );
      })}
    </Table>
  );
}

export default async function SquadPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdmin();
  const { slug } = await params;
  if (!SQUADS.some((s) => s.slug === slug)) notFound();
  const ctx = await loadContext();
  const team = ctx.teams.find((t) => t.config.slug === slug)!;
  const { today } = ctx;
  const members = memberSummaries(team, ctx);
  const key = team.config.jiraKey;
  const project = key ? ctx.jira[key] : undefined;
  const unassigned = projectTasks(team, ctx).filter((t) => !t.assigneeId);
  const upcoming = upcomingLeaves([team], ctx.data.leaves, today);

  return (
    <>
      <h1 className="text-2xl font-bold">{team.config.name}</h1>
      {team.unmatched.map((n) => <Note key={n}>{n}: not found in leave app</Note>)}
      {!team.foundInApp && <Note>Squad not found in leave app — showing focal point and replacement only</Note>}

      <Card title="Members" id="members">
        <Table head={["Name", "Role", "Status today", "Next leave", "Annual taken", "Annual remaining", "Open tasks"]}>
          {members.map((m) => (
            <tr key={m.employee.id}>
              <td>{m.employee.name}</td><td>{m.role}</td><td>{m.today?.type ?? "in"}</td>
              <td className="whitespace-nowrap">{m.nextLeave ? `${formatShort(m.nextLeave.startDate)}${m.nextLeave.status === "Pending" ? " (pending)" : ""}` : "—"}</td>
              <td>{formatDays(m.taken)}</td><td>{formatDays(m.remaining)}</td>
              <td>{!project?.ok ? "—" : ctx.accounts[m.employee.id] ? `${m.tasks.length} (${m.overdue} overdue)` : "no Jira account"}</td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Tasks by person" id="tasks">
        {!key ? <p>Jira project not set yet</p>
          : !project?.ok ? <Note>{project?.reason}</Note>
          : (
            <>
              {members.filter((m) => m.tasks.length).map((m) => (
                <div key={m.employee.id} className="mb-3"><h3 className="font-bold">{m.employee.name}</h3><Tasks tasks={m.tasks} today={today} /></div>
              ))}
              <h3 className="font-bold">Unassigned ({unassigned.length})</h3>
              <Tasks tasks={unassigned} today={today} />
            </>
          )}
      </Card>

      <Card title="Upcoming leaves (30 days)" id="upcoming">
        {!upcoming.length ? <p className="text-ink-subtle">None.</p> : (
          <Table head={["Name", "From", "To", "Type", "Status"]}>
            {upcoming.map(({ employee, leave }) => (
              <tr key={leave.id}><td>{employee.name}</td><td>{formatShort(leave.startDate)}</td><td>{formatShort(leave.endDate)}</td><td>{leave.type}</td><td>{leave.status}</td></tr>
            ))}
          </Table>
        )}
      </Card>

      <Card title={`Leave usage ${today.slice(0, 4)} (days)`} id="usage">
        <Table head={["Name", "Annual", "Sick", "Emergency"]}>
          {members.map((m) => (
            <tr key={m.employee.id}><td>{m.employee.name}</td><td>{formatDays(m.byType.Annual)}</td><td>{formatDays(m.byType.Sick)}</td><td>{formatDays(m.byType.Emergency)}</td></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
