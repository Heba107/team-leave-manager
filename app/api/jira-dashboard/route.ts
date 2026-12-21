import { jiraConfig } from "@/lib/jira";
import { renderJiraDashboard } from "@/lib/jiraDashboardTemplate";
import snapshot from "@/lib/jiraDashboardSnapshot.json";

// Live dashboard of assigned Jira work across every project the API user can see.
// Falls back to the bundled snapshot (and says so) when Jira isn't configured or fails.
const MAX_ISSUES = 1000;

interface RawComment { body?: unknown; created: string; author?: { displayName?: string } }
interface RawIssue {
  key: string;
  fields: {
    summary?: string;
    status?: { name?: string; statusCategory?: { key?: string } };
    assignee?: { displayName?: string };
    project?: { key?: string; name?: string };
    comment?: { total?: number; comments?: RawComment[] };
  };
}

function adfText(n: unknown): string {
  if (!n || typeof n !== "object") return typeof n === "string" ? n : "";
  const o = n as { text?: string; content?: unknown[] };
  return (o.text ?? "") + (o.content ?? []).map(adfText).join(" ");
}

export async function GET() {
  const cfg = jiraConfig();
  const data: typeof snapshot & { errors: string[] } = { ...snapshot, errors: [...snapshot.errors] };
  if (!cfg) {
    data.errors.push("Live Jira is not configured (JIRA_DOMAIN, JIRA_ADMIN_EMAIL, JIRA_API_TOKEN) — showing the bundled snapshot.");
  } else {
    try {
      const issues: typeof snapshot.issues = [];
      const projects = new Map<string, string>();
      let token: string | undefined;
      do {
        const res = await fetch(`${cfg.baseUrl}/rest/api/3/search/jql`, {
          method: "POST",
          headers: { Authorization: cfg.auth, Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({
            jql: "assignee IS NOT EMPTY AND statusCategory != Done ORDER BY updated DESC",
            fields: ["summary", "status", "assignee", "project", "comment"],
            maxResults: 100,
            nextPageToken: token,
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) throw new Error(`Jira search failed (HTTP ${res.status})`);
        const body = (await res.json()) as { issues?: RawIssue[]; nextPageToken?: string };
        for (const i of body.issues ?? []) {
          const f = i.fields;
          const cs = f.comment?.comments ?? [];
          const last = cs.length ? cs.reduce((a, b) => (b.created > a.created ? b : a)) : null;
          projects.set(f.project?.key ?? "?", f.project?.name ?? "?");
          issues.push({
            key: i.key,
            summary: f.summary ?? "",
            status: f.status?.name ?? "Unknown",
            cat: f.status?.statusCategory?.key ?? "",
            assignee: f.assignee?.displayName ?? "Unassigned",
            project: f.project?.key ?? "?",
            comments: Math.max(f.comment?.total ?? 0, cs.length),
            latest: last
              ? { author: last.author?.displayName ?? "?", created: last.created.slice(0, 10), text: adfText(last.body).replace(/\s+/g, " ").trim().slice(0, 160) || "[no text]" }
              : null,
          });
        }
        token = issues.length < MAX_ISSUES ? body.nextPageToken : undefined;
      } while (token);
      data.issues = issues;
      data.projects = [...projects].map(([key, name]) => ({ key, name })).sort((a, b) => a.key.localeCompare(b.key));
      data.site = cfg.baseUrl;
      data.generatedAt = new Date().toISOString().slice(0, 10);
      data.scope = `Live: up to ${MAX_ISSUES} most recently updated open assigned issues across all accessible projects.`;
    } catch (e) {
      data.errors.push(`Live Jira fetch failed (${e instanceof Error ? e.message : String(e)}) — showing the bundled snapshot.`);
    }
  }
  return new Response(renderJiraDashboard(data), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
