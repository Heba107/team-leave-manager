# Live dashboard (single file, your computer only)

Needs Node.js 18 or newer. `squads-live.cjs` has no dependencies; you can copy it anywhere and run it.

```bash
node squads-live.cjs
```

It asks for your Atlassian email and a Jira API token without scopes (hidden, never saved), then serves http://localhost:3000.
It only reads from Jira and the leave app. It never writes to either.

## Settings (all optional)

Copy `squads-config.example.json` to `squads-config.json` next to the script (gitignored). Restart after editing.

| Field | Meaning |
|---|---|
| `squads.<name>` | A project key such as `"BP25"`, or `{ "key", "members", "focal", "replacement" }` |
| `aliases.<name>` | Other spellings or emails Jira or the leave app use for that person |
| `staleDays` | Days without an update before a task is stale (default 14; also editable on the page) |
| `cacheMinutes` | How long Jira data is kept (default 5) |
| `supabaseUrl` | Leave app URL, to turn on leave flags |

Tokens and keys are not allowed in this file. Environment variables: `SQUADS_CONFIG` (other config path),
`SQUAD_KEYS="KSA=ABC;Product=XYZ"`, `STALE_DAYS`, `PORT`, `JIRA_ADMIN_EMAIL`, `JIRA_API_TOKEN`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`.

## Leave flags

With a leave app URL set, the script also asks for the `service_role` key (hidden; press Enter to skip).
That key can read and change the whole database, so use it only on your own computer. The script only reads.
Shown: focal point out, both out, and people on approved leave today who own overdue tasks.

## Clickable counts

On a squad card, the overdue, ageing, blocked, stale and unassigned counts open that squad's task table with the filter applied.
The address keeps the filter (for example `#s1?filter=overdue&aging=over-14d`), so reload, back/forward and bookmarks work.

## Rules used

- Overdue age: 1–3, 4–14, and over 14 days.
- Blocked: status containing "block" or "hold" (or "impediment"), a `blocked` label, or flagged in Jira.
- Overdue per member: `members` from the config, else the leave app squad size, else people with open tasks in the project.
- Names match ignoring case, dots, hyphens and underscores. Two different people with the same name would be merged.

## Tests

From the `squads-dashboard` folder, after `npm install`:

```bash
npm run test:live
```

The browser part needs Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`, with `NODE_PATH` set to `npm root -g`).
It uses fake Jira and leave services, so no tokens are needed.
