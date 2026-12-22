import { currentAccess } from "@/lib/auth";
import { cairoToday } from "@/lib/dates";
import { accessibleSpaces, assignedSpaceTasks } from "@/lib/jira";
import { spaceHtml } from "@/lib/spacesExport";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if ((await currentAccess()) !== "ok") return new Response("No access", { status: 403 });
  const list = await accessibleSpaces();
  if (!list.ok) return new Response(list.reason, { status: 502 });
  const space = list.spaces.find((s) => s.key === new URL(request.url).searchParams.get("space"));
  if (!space) return new Response("Unknown space", { status: 404 });
  const result = await assignedSpaceTasks(space.key);
  if (!result.ok) return new Response(result.reason, { status: 502 });
  return new Response(spaceHtml(space, result.tasks, cairoToday()), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="${space.key}-preview.html"`,
      "cache-control": "no-store",
    },
  });
}
