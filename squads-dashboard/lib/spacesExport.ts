// A single self-contained HTML file of one space's chart and task list (no server needed to view it).
import { assigneeBars, statusColor, tooltip } from "./charts";
import { esc } from "./digest";
import type { Task } from "./jira";

export function spaceHtml(space: { key: string; name: string }, tasks: Task[], generatedAt: string): string {
  const { statuses, bars } = assigneeBars(tasks);
  const max = Math.max(1, ...bars.map((b) => b.total));
  const style = (s: string) => `background:${statusColor(statuses, s).background};color:${statusColor(statuses, s).color}`;
  const chart = bars
    .map(
      (b) => `<div class="row"><span class="name">${esc(b.assignee)}</span><span class="bar" style="width:${(b.total / max) * 100}%">${b.segments
        .map((s) => `<span style="flex:${s.count};${style(s.status)}" title="${esc(tooltip(s.status, s.tasks))}">${s.count}</span>`)
        .join("")}</span><b>${b.total}</b></div>`,
    )
    .join("");
  const rows = tasks
    .filter((t) => t.assignee)
    .map((t) => {
      const latest = t.latestComment ? `${t.latestComment.author}, ${t.latestComment.date}: ${t.latestComment.text}` : "—";
      return `<tr><td><a href="${esc(t.url)}">${esc(t.key)}</a></td><td>${esc(t.title)}</td><td>${esc(t.assignee!)}</td><td>${esc(t.status)}</td><td>${t.comments ?? 0}</td><td>${esc(latest)}</td></tr>`;
    })
    .join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(space.key)} assigned work</title>
<style>body{font-family:Tajawal,Cairo,Arial,sans-serif;margin:16px}.row{display:flex;gap:8px;align-items:center;margin:4px 0}.name{width:10em;flex:none}.bar{display:flex}.bar span{text-align:center;min-width:1.5em;padding:2px 0}.wrap{overflow-x:auto}table{border-collapse:collapse;font-size:13px}td,th{border-bottom:1px solid #ebebeb;padding:6px;text-align:left;vertical-align:top}.key{display:inline-block;padding:2px 8px;margin:0 4px 4px 0}</style>
<h1>${esc(space.name)} (${esc(space.key)})</h1><p>Open, assigned tasks as of ${esc(generatedAt)}.</p>
<p>${statuses.map((s) => `<span class="key" style="${style(s)}">${esc(s)}</span>`).join("")}</p>
<div class="wrap">${chart || "<p>No assigned open tasks.</p>"}</div>
<div class="wrap"><table><tr><th>Key</th><th>Summary</th><th>Assignee</th><th>Status</th><th>Comments</th><th>Latest comment</th></tr>${rows}</table></div></html>`;
}
