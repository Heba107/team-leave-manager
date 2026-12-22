// Server-only, READ-ONLY Jira Cloud client. Every request is a GET.
import "server-only";

export interface Task {
  key: string;
  title: string;
  status: string;
  /** "new" | "indeterminate" | "done" */
  category: string;
  dueDate: string | null;
  priority: string | null;
  assigneeId: string | null;
  assignee: string | null;
  url: string;
  comments?: number;
  latestComment?: { author: string; date: string; text: string } | null;
}

export type ProjectTasks = { ok: true; tasks: Task[]; truncated: boolean; fetchedAt?: number } | { ok: false; reason: string };

export const CACHE_MS = 5 * 60_000;
const MAX_ISSUES = 5000;
const TIMEOUT_MS = 20_000;

export interface JiraDeps {
  fetch?: typeof fetch;
  env?: Record<string, string | undefined>;
  now?: () => number;
  /** Skip the cache (the Refresh button). */
  force?: boolean;
}

export function jiraConfig(env: Record<string, string | undefined> = process.env) {
  const domain = env.JIRA_DOMAIN?.trim();
  const email = env.JIRA_ADMIN_EMAIL?.trim();
  const token = env.JIRA_API_TOKEN?.trim();
  if (!domain || !email || !token) return null;
  const baseUrl = (/^https?:\/\//i.test(domain) ? domain : `https://${domain}`).replace(/\/+$/, "");
  return { baseUrl, auth: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}` };
}

const cache = new Map<string, { at: number; value: unknown }>();
export const clearJiraCache = () => cache.clear();

async function cached<T>(key: string, deps: JiraDeps, load: () => Promise<T>): Promise<T> {
  const now = (deps.now ?? Date.now)();
  const hit = cache.get(key);
  if (hit && !deps.force && now - hit.at < CACHE_MS) return hit.value as T;
  const value = await load();
  cache.set(key, { at: now, value });
  return value;
}

async function get<T>(path: string, deps: JiraDeps): Promise<T> {
  const cfg = jiraConfig(deps.env);
  if (!cfg) throw new Error("Jira isn't configured (JIRA_DOMAIN, JIRA_ADMIN_EMAIL, JIRA_API_TOKEN).");
  const res = await (deps.fetch ?? fetch)(`${cfg.baseUrl}${path}`, {
    method: "GET",
    headers: { Authorization: cfg.auth, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Jira request failed (HTTP ${res.status}).`);
  return (await res.json()) as T;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Jira accountId for an email, or null. Jira Cloud JQL can't match assignees by email. */
export async function accountIdForEmail(email: string, deps: JiraDeps = {}, projectKeys: string[] = []): Promise<string | null> {
  if (!email) return null;
  try {
    return await cached(`user:${email.toLowerCase()}`, deps, async () => {
      const q = encodeURIComponent(email);
      type User = { accountId: string; emailAddress?: string };
      const pick = (list: User[]) => {
        const exact = list.find((u) => u.emailAddress?.toLowerCase() === email.toLowerCase());
        // Jira may hide email addresses; accept a single result only if it doesn't show a different one.
        const only = list.length === 1 && !list[0].emailAddress ? list[0] : undefined;
        return (exact ?? only)?.accountId ?? null;
      };
      const found = pick(await get<User[]>(`/rest/api/3/user/search?query=${q}&maxResults=10`, deps));
      if (found) return found;
      // Without the "Browse users and groups" permission the search above returns nothing; people assignable in a
      // squad project can still be found. One project at a time: a multi-project search only returns people assignable in all of them.
      for (const key of projectKeys) {
        const id = pick(await get<User[]>(`/rest/api/3/user/assignable/search?project=${encodeURIComponent(key)}&query=${q}&maxResults=10`, deps));
        if (id) return id;
      }
      return null;
    });
  } catch {
    return null;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function adfText(n: any): string {
  if (!n) return "";
  if (typeof n === "string") return n;
  return (n.text ?? "") + (n.content ?? []).map(adfText).join(" ");
}

const commentOf = (c: any) => ({
  author: c.author?.displayName ?? "?",
  date: String(c.created).slice(0, 10),
  text: adfText(c.body).replace(/\s+/g, " ").trim().slice(0, 200) || "[no text]",
});

/** All issues for a JQL query, following pagination. */
export async function searchIssues(jql: string, deps: JiraDeps = {}, withComments = false): Promise<{ tasks: Task[]; truncated: boolean; fetchedAt: number }> {
  const base = jiraConfig(deps.env)?.baseUrl ?? "";
  const fields = ["summary", "status", "duedate", "priority", "assignee", ...(withComments ? ["comment"] : [])].join(",");
  const tasks: Task[] = [];
  let token: string | undefined;
  do {
    const q = new URLSearchParams({ jql, fields, maxResults: "100", ...(token && { nextPageToken: token }) });
    const body = await get<{ issues?: any[]; nextPageToken?: string }>(`/rest/api/3/search/jql?${q}`, deps);
    for (const i of body.issues ?? []) {
      const f = i.fields ?? {};
      const task: Task = {
        key: i.key,
        title: f.summary ?? "(no title)",
        status: f.status?.name ?? "Unknown",
        category: f.status?.statusCategory?.key ?? "",
        dueDate: f.duedate ?? null,
        priority: f.priority?.name ?? null,
        assigneeId: f.assignee?.accountId ?? null,
        assignee: f.assignee?.displayName ?? null,
        url: `${base}/browse/${encodeURIComponent(i.key)}`,
      };
      if (withComments) {
        const inline: any[] = f.comment?.comments ?? [];
        task.comments = Math.max(f.comment?.total ?? 0, inline.length);
        let latest = inline.length ? inline.reduce((a, b) => (b.created > a.created ? b : a)) : null;
        // Search results may carry only part of a long thread: ask for the newest comment.
        if (task.comments > inline.length) {
          const page = await get<{ comments?: any[] }>(
            `/rest/api/3/issue/${encodeURIComponent(i.key)}/comment?orderBy=-created&maxResults=1`,
            deps,
          );
          latest = page.comments?.[0] ?? latest;
        }
        task.latestComment = latest ? commentOf(latest) : null;
      }
      tasks.push(task);
    }
    token = body.nextPageToken;
  } while (token && tasks.length < MAX_ISSUES);
  return { tasks, truncated: Boolean(token), fetchedAt: (deps.now ?? Date.now)() };
}

const validKey = (key: string) => /^[A-Z][A-Z0-9_]*$/.test(key);

async function result(cacheKey: string, key: string, jql: string, deps: JiraDeps, withComments = false): Promise<ProjectTasks> {
  if (!validKey(key)) return { ok: false, reason: "Invalid Jira project key." };
  try {
    return { ok: true, ...(await cached(cacheKey, deps, () => searchIssues(jql, deps, withComments))) };
  } catch (e) {
    return { ok: false, reason: reason(e) };
  }
}

/** Open (not Done) issues of one project, cached for 5 minutes. Never throws. */
export function openProjectTasks(key: string, deps: JiraDeps = {}) {
  return result(`open:${key}`, key, `project = "${key}" AND statusCategory != Done ORDER BY duedate ASC`, deps);
}

/** Open issues of one space that have an assignee, with comment info. */
export function assignedSpaceTasks(key: string, deps: JiraDeps = {}) {
  return result(
    `space:${key}`, key,
    `project = "${key}" AND assignee IS NOT EMPTY AND statusCategory != Done ORDER BY updated DESC`, deps, true,
  );
}

/** Assigned issues (any status) in the open or pinned sprint. */
export function sprintTasks(key: string, sprintId: number | null, deps: JiraDeps = {}) {
  const sprint = sprintId == null ? "sprint in openSprints()" : `sprint = ${Number(sprintId)}`;
  return result(`sprint:${key}:${sprintId}`, key, `project = "${key}" AND ${sprint} AND assignee IS NOT EMPTY ORDER BY key ASC`, deps);
}

export type Spaces = { ok: true; spaces: { key: string; name: string }[] } | { ok: false; reason: string };

/** Every project the API user can browse. */
export async function accessibleSpaces(deps: JiraDeps = {}): Promise<Spaces> {
  try {
    const spaces = await cached("spaces", deps, async () => {
      const out: { key: string; name: string }[] = [];
      for (let startAt = 0; ; ) {
        const page = await get<{ values: { key: string; name: string }[]; isLast: boolean }>(
          `/rest/api/3/project/search?action=browse&maxResults=50&startAt=${startAt}`,
          deps,
        );
        out.push(...page.values.map((p) => ({ key: p.key, name: p.name.trim() })));
        if (page.isLast || !page.values.length) return out;
        startAt += page.values.length;
      }
    });
    return { ok: true, spaces };
  } catch (e) {
    return { ok: false, reason: reason(e) };
  }
}
