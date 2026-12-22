// Groups tasks into one stacked bar per assignee, one segment per status.
import type { Task } from "./jira";

export interface Bar {
  assignee: string;
  total: number;
  segments: { status: string; count: number; tasks: Task[] }[];
}

export function assigneeBars(tasks: Task[]): { statuses: string[]; bars: Bar[] } {
  const assigned = tasks.filter((t) => t.assignee);
  const order: Record<string, number> = { new: 0, indeterminate: 1, done: 2 };
  const statuses = [...new Map(assigned.map((t) => [t.status, order[t.category] ?? 1]))]
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([s]) => s);
  const people = [...new Set(assigned.map((t) => t.assignee!))];
  const bars = people
    .map((assignee) => {
      const mine = assigned.filter((t) => t.assignee === assignee);
      const segments = statuses
        .map((status) => ({ status, tasks: mine.filter((t) => t.status === status) }))
        .filter((s) => s.tasks.length)
        .map((s) => ({ ...s, count: s.tasks.length }));
      return { assignee, total: mine.length, segments };
    })
    .sort((a, b) => b.total - a.total || a.assignee.localeCompare(b.assignee));
  return { statuses, bars };
}

// Fill / text pairs from the design-system palette, readable on their own background.
const PALETTE = [
  ["#003b5c", "#ffffff"], ["#00aec7", "#000000"], ["#dc6b2f", "#000000"], ["#0c72ac", "#ffffff"],
  ["#f8e1d5", "#000000"], ["#047857", "#ffffff"], ["#b91c1c", "#ffffff"], ["#fbbf24", "#000000"],
  ["#7c3aed", "#ffffff"], ["#9e9e9e", "#000000"], ["#e2f7fb", "#000000"], ["#333333", "#ffffff"],
];
export const statusColor = (statuses: string[], status: string) => {
  const [background, color] = PALETTE[Math.max(0, statuses.indexOf(status)) % PALETTE.length];
  return { background, color };
};

export const tooltip = (status: string, tasks: Task[]) => `${status} (${tasks.length})\n${tasks.map((t) => `${t.key} — ${t.title}`).join("\n")}`;
