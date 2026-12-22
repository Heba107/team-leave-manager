import type { ReactNode } from "react";
import { assigneeBars, statusColor, tooltip } from "@/lib/charts";
import type { Task } from "@/lib/jira";

export function Card({ title, children, id }: { title?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="min-w-0 rounded-md border border-line-soft bg-surface p-4">
      {title && <h2 className="mb-2 text-lg font-bold">{title}</h2>}
      {children}
    </section>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="my-1 rounded-sm border border-yellow-300 bg-yellow-50 px-2 py-1 text-sm text-yellow-900">{children}</p>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm [&_td]:border-t [&_td]:border-line-soft [&_td]:py-1.5 [&_td]:pr-3 [&_td]:align-top [&_th]:pr-3 [&_th]:font-medium [&_th]:text-ink-subtle">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Bars({ rows }: { rows: { name: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="text-ink-subtle">No open tasks.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-2">
          <span className="truncate" title={r.name}>{r.name}</span>
          <span><span className="block h-3 rounded-xs bg-teal" style={{ width: `${(r.count / max) * 100}%` }} /></span>
          <span className="text-right font-medium">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

export function StackedChart({ tasks }: { tasks: Task[] }) {
  const { statuses, bars } = assigneeBars(tasks);
  const max = Math.max(1, ...bars.map((b) => b.total));
  if (!bars.length) return <p className="text-ink-subtle">No assigned tasks.</p>;
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-1 text-xs" aria-label="Statuses">
        {statuses.map((s) => <li key={s} className="rounded-xs px-2 py-0.5" style={statusColor(statuses, s)}>{s}</li>)}
      </ul>
      <ul className="space-y-1 text-sm">
        {bars.map((b) => (
          <li key={b.assignee} data-testid="bar" className="grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-2">
            <span className="truncate" title={b.assignee}>{b.assignee}</span>
            <span className="flex" style={{ width: `${(b.total / max) * 100}%` }}>
              {b.segments.map((s) => (
                <span key={s.status} className="min-w-5 text-center text-xs leading-5" style={{ flex: s.count, ...statusColor(statuses, s.status) }} title={tooltip(s.status, s.tasks)}>
                  {s.count}
                </span>
              ))}
            </span>
            <b className="text-right">{b.total}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TaskLink({ task }: { task: Task }) {
  return <a href={task.url} target="_blank" rel="noreferrer" className="whitespace-nowrap text-offer-blue underline">{task.key}</a>;
}
