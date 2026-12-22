import { Card, Note, StackedChart } from "@/components/ui";
import { MICRO_BOARD } from "@/config/squads";
import { requireAdmin } from "@/lib/auth";
import { sprintTasks } from "@/lib/jira";

export const dynamic = "force-dynamic";

export default async function MicroBoard() {
  await requireAdmin();
  const { projectKey, pinnedSprintId } = MICRO_BOARD;
  const result = await sprintTasks(projectKey, pinnedSprintId);
  return (
    <Card title={`${projectKey} board — ${pinnedSprintId == null ? "open sprint" : `sprint ${pinnedSprintId}`}`}>
      <p className="mb-2 text-sm text-ink-subtle">Assigned tasks only. Hover a segment to see its issues.</p>
      {result.ok ? <StackedChart tasks={result.tasks} /> : <Note>{result.reason}</Note>}
    </Card>
  );
}
