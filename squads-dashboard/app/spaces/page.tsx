import { Card, Note, StackedChart, Table, TaskLink } from "@/components/ui";
import { SQUADS } from "@/config/squads";
import { requireAdmin } from "@/lib/auth";
import { accessibleSpaces, assignedSpaceTasks } from "@/lib/jira";

export const dynamic = "force-dynamic";

export default async function SpacesPage({ searchParams }: { searchParams: Promise<{ space?: string }> }) {
  await requireAdmin();
  const list = await accessibleSpaces();
  if (!list.ok) return <Card title="Jira spaces"><Note>{list.reason}</Note></Card>;
  const squadKeys = SQUADS.map((s) => s.jiraKey).filter(Boolean);
  const wanted = (await searchParams).space;
  const space = list.spaces.find((s) => s.key === wanted) ?? list.spaces.find((s) => s.key === squadKeys[0]) ?? list.spaces[0];
  if (!space) return <Card title="Jira spaces"><p>No accessible spaces.</p></Card>;
  const result = await assignedSpaceTasks(space.key);
  const tabs = [...new Set([...squadKeys, space.key])].filter((k) => list.spaces.some((s) => s.key === k));

  return (
    <>
      <Card title={`Jira spaces (${list.spaces.length})`}>
        <nav className="flex flex-wrap gap-2" aria-label="Spaces">
          {tabs.map((k) => (
            <a key={k} href={`/spaces?space=${k}`} aria-current={k === space.key ? "page" : undefined}
              className={`rounded-sm border px-3 py-1 ${k === space.key ? "border-teal bg-teal-wash font-bold" : "border-line-soft"}`}>{k}</a>
          ))}
        </nav>
        <form action="/spaces" className="mt-2 flex flex-wrap gap-2">
          <select name="space" defaultValue={space.key} key={space.key} aria-label="Space" className="max-w-full rounded-sm border border-line px-2 py-1">
            {list.spaces.map((s) => <option key={s.key} value={s.key}>{s.key} — {s.name}</option>)}
          </select>
          <button className="rounded-sm bg-teal px-4 py-1 font-medium">Show</button>
        </form>
      </Card>
      <Card title={`${space.name} (${space.key}) — open assigned tasks`}>
        <p className="mb-2"><a href={`/spaces/export?space=${space.key}`} className="text-offer-blue underline">Download standalone preview</a></p>
        {!result.ok ? <Note>{result.reason}</Note> : <StackedChart tasks={result.tasks} />}
      </Card>
      {result.ok && result.tasks.length > 0 && (
        <Card title="Tasks">
          {result.truncated && <Note>Only the first 5000 tasks were loaded.</Note>}
          <Table head={["Key", "Summary", "Assignee", "Status", "Comments", "Latest comment"]}>
            {result.tasks.map((t) => (
              <tr key={t.key}>
                <td><TaskLink task={t} /></td><td>{t.title}</td><td>{t.assignee}</td><td>{t.status}</td><td>{t.comments ?? 0}</td>
                <td>{t.latestComment ? <><b>{t.latestComment.author}</b> {t.latestComment.date}: {t.latestComment.text}</> : "—"}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
