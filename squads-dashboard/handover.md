# Handover — Squads Dashboard test results

Run date: 2026-12-23 · Regenerate with `node scripts/handover.cjs`

## Summary
| | Count |
|---|---|
| Test cases | 142 |
| **Passed** | **131** |
| **Failed** | **2** |
| Blocked (not run) | 9 |
| Tasks passed | 50 of 61 |
| Tasks partly passed | 4 |
| Tasks blocked | 5 |

**Not every task is passed.** The blocked ones need your credentials, decisions or go-ahead; they were not run.

**What “passed” means here:** leave data and sign-in are always local stand-ins with fake data, because there are no Supabase or Resend credentials in this session. Jira was tested live only where a case says so. Stand-ins don’t reproduce Supabase row-level security or real email delivery.

## Test it on your computer
Needs Node.js 20 or newer. The link works only while the command is running.

**Demo (fake data, no keys).** In the `squads-dashboard` folder:

1. `npm install`
2. `npm run demo`
3. Open http://localhost:3000 and sign in with `boss@example.com` / `correct-password`

**Your real data.** Copy `.env.example` to `.env.local`, fill in the Supabase and Jira values, run `npm run dev`, open http://localhost:3000 and sign in with your leave app admin account.

**If the page can’t be reached:** check the command is still running in its window, and that you opened it on the same computer.

## What was built
The original `~/squads-dashboard` was not reachable (not on GitHub, and this session can't use your computer), so the app was **rebuilt from spec.md, plan.md and task.md**. It is not your earlier code. If you still have that folder, compare before replacing it.

## Live dashboard (squads-live.cjs)
Tests TC-L-01 to TC-L-28. Run `npm run test:live` for all but 21. They use fake Jira and leave services.

- Also run once by hand against your real Jira on 23 Dec 2026: all four projects loaded in about 28s; overview, FSR squad view, watchlist, CSV and Refresh worked with no page errors. Numbers were not all checked against Jira separately.
- Not covered: your real leave app (leave flags ran on fake data only); digest, drafts and aliases on real data; Windows or Mac.
- How to run it: see `live/README.md`.

## By task
| Task | | Passed | Failed | Blocked | Result |
|---|---|---|---|---|---|
| 0.1 | Jira keys for squads 5–8 | 0 | 0 | 1 | BLOCKED |
| 0.2 | “Too many out” threshold | 1 | 0 | 0 | PASS |
| 0.3 | DIGEST_TO address | 0 | 0 | 1 | BLOCKED |
| 0.4 | Credentials | 1 | 0 | 1 | PARTLY (rest blocked) |
| 1.1 | Create the app | 1 | 1 | 0 | FAIL |
| 1.2 | .env.example and .gitignore | 2 | 0 | 0 | PASS |
| 1.3 | Design tokens | 1 | 0 | 0 | PASS |
| 1.4 | vitest and npm test | 1 | 0 | 0 | PASS |
| 1.5 | launch.json | 2 | 0 | 0 | PASS |
| 2.1 | config/squads.ts | 2 | 0 | 0 | PASS |
| 2.2 | lib/types.ts | 1 | 0 | 0 | PASS |
| 2.3 | Read-only Supabase reads | 2 | 0 | 0 | PASS |
| 2.4 | Leave-day and date math | 2 | 0 | 0 | PASS |
| 2.5 | Read-only Jira client | 6 | 0 | 0 | PASS |
| 2.6 | No-write test | 3 | 0 | 0 | PASS |
| 3.1 | Name matching | 3 | 0 | 0 | PASS |
| 3.2 | Squad members | 2 | 0 | 0 | PASS |
| 3.3 | Who's out | 1 | 0 | 0 | PASS |
| 3.4 | Acting focal point | 3 | 0 | 0 | PASS |
| 3.5 | Flag: both out | 2 | 0 | 0 | PASS |
| 3.6 | Flag: too many out | 3 | 0 | 0 | PASS |
| 3.7 | Flag: overdue while on leave | 2 | 0 | 0 | PASS |
| 3.8 | Tasks at risk | 2 | 0 | 0 | PASS |
| 3.9 | Balance and usage | 1 | 0 | 0 | PASS |
| 3.10 | Shared people | 2 | 0 | 0 | PASS |
| 4.1 | Sign-in page | 3 | 0 | 1 | PARTLY (rest blocked) |
| 4.2 | Admins only | 2 | 0 | 1 | PARTLY (rest blocked) |
| 4.3 | No secrets in browser | 1 | 0 | 0 | PASS |
| 5.1 | Top bar | 3 | 0 | 0 | PASS |
| 5.2 | Red flags panel | 2 | 0 | 0 | PASS |
| 5.3 | Squad cards | 3 | 0 | 0 | PASS |
| 5.4 | Timeline | 2 | 0 | 0 | PASS |
| 5.5 | Workload chart | 1 | 0 | 0 | PASS |
| 5.6 | Tasks at risk table | 1 | 0 | 0 | PASS |
| 6.1 | Members table | 1 | 0 | 0 | PASS |
| 6.2 | Tasks by person | 1 | 0 | 0 | PASS |
| 6.3 | Upcoming leaves | 1 | 0 | 0 | PASS |
| 6.4 | Leave usage | 1 | 0 | 0 | PASS |
| 6.5 | No-Jira-key message | 1 | 0 | 0 | PASS |
| 7.1 | Email content | 4 | 0 | 0 | PASS |
| 7.2 | Resend sender | 1 | 0 | 0 | PASS |
| 7.3 | Cron route | 3 | 0 | 0 | PASS |
| 7.4 | vercel.json cron | 1 | 0 | 0 | PASS |
| 7.5 | Skip and content tests | 2 | 0 | 0 | PASS |
| 8.1 | Tests and build | 2 | 1 | 0 | FAIL |
| 8.2 | Run with real credentials | 2 | 0 | 1 | PARTLY (rest blocked) |
| 8.3 | Yellow notes, themes, phone width | 3 | 0 | 0 | PASS |
| 8.4 | Real test email | 0 | 0 | 1 | BLOCKED |
| 8.5 | Leave app untouched | 2 | 0 | 0 | PASS |
| 9.1 | Vercel project | 0 | 0 | 1 | BLOCKED |
| 9.2 | Deploy | 0 | 0 | 1 | BLOCKED |
| 10.1 | Assigned only | 1 | 0 | 0 | PASS |
| 10.2 | Stacked bars | 1 | 0 | 0 | PASS |
| 10.3 | Counts and tooltip | 1 | 0 | 0 | PASS |
| 10.4 | Sprint scope | 1 | 0 | 0 | PASS |
| 10.5 | Check against real sprint | 2 | 0 | 0 | PASS |
| L | Live dashboard (single file) | 28 | 0 | 0 | PASS |
| 11.1 | All spaces | 3 | 0 | 0 | PASS |
| 11.2 | Comments | 2 | 0 | 0 | PASS |
| 11.3 | Jira links | 1 | 0 | 0 | PASS |
| 11.4 | Switcher, preview, live route | 2 | 0 | 0 | PASS |

## Failed test cases
- TC-1.1-02 the app is its own git repository: expected: the dashboard is now a folder inside the Team Leave Manager repository, where you had it pushed
- TC-8.1-01 npm test passes: fails only because of TC-1.1-02 (the same failure counted again)

## Every test case
| ID | Test case | How | Result | Note |
|---|---|---|---|---|
| TC-0.1-01 | Jira keys for squads 5–8 are set in config/squads.ts | — | BLOCKED | needs your choice of project keys |
| TC-0.2-01 | the default threshold (30% or 2 people) is in use | unit | PASS |  |
| TC-0.3-01 | DIGEST_TO holds the real recipient | — | BLOCKED | needs the address |
| TC-0.4-01 | real Supabase, Jira and Resend credentials are in .env.local | — | BLOCKED | no credentials in this session |
| TC-0.4-02 | the Jira API token authenticates | live Jira | PASS | 2026-12-22: HTTP 200 on /rest/api/3/myself with the third token; two earlier tokens got HTTP 401. FSR, FS, MICRO and FI accessible |
| TC-1.1-01 | same Next/React/Supabase versions as the leave app | unit | PASS |  |
| TC-1.1-02 | the app is its own git repository | unit | FAIL | expected: the dashboard is now a folder inside the Team Leave Manager repository, where you had it pushed |
| TC-1.2-01 | .env.example lists every variable from spec §8 | unit | PASS |  |
| TC-1.2-02 | .env.local is ignored by git, .env.example is not | unit | PASS |  |
| TC-1.3-01 | design-system tokens are in app/globals.css | unit | PASS |  |
| TC-1.4-01 | npm test runs vitest | unit | PASS |  |
| TC-1.5-01 | .claude/launch.json starts the dev server on 3000 | unit | PASS |  |
| TC-1.5-02 | the dev server from launch.json starts and serves the sign-in page (one retry allowed for the Next.js security notice) | live process | PASS |  |
| TC-2.1-01 | eight squads with the agreed focal, replacement and Jira key | unit | PASS |  |
| TC-2.1-02 | threshold defaults to 30% or 2 people; slugs are unique | unit | PASS |  |
| TC-2.2-01 | lib/types.ts is an exact copy of the leave app's types | unit | PASS |  |
| TC-2.3-01 | reads the five tables with select and maps rows; paginates past 1000 | unit | PASS |  |
| TC-2.3-02 | a failed read throws a readable error | unit | PASS |  |
| TC-2.4-01 | working days skip Fri/Sat and holidays | unit | PASS |  |
| TC-2.4-02 | Cairo date and hour follow winter (UTC+2) and summer (UTC+3) time | unit | PASS |  |
| TC-2.5-01 | account lookup by email: exact match, hidden-email single result, wrong email | unit | PASS |  |
| TC-2.5-02 | one JQL query per project, GET only, follows pagination, keeps assignees | unit | PASS |  |
| TC-2.5-03 | results are cached for 5 minutes and Refresh bypasses the cache | unit | PASS |  |
| TC-2.5-04 | errors become a reason, are not cached, and bad keys are refused | unit | PASS |  |
| TC-2.5-05 | newest comment is fetched when the search result holds only part of the thread | unit | PASS |  |
| TC-2.5-06 | without the browse-users permission, people are found among the squad projects' assignable users | unit | PASS |  |
| TC-2.6-01 | no database write calls anywhere in the source | unit | PASS |  |
| TC-2.6-02 | the Jira client makes no non-GET request (only Resend POSTs) | unit | PASS |  |
| TC-2.6-03 | the check does catch a write call (negative control) | unit | PASS |  |
| TC-3.1-01 | names match ignoring case and spacing; inactive people never match | unit | PASS |  |
| TC-3.1-02 | a pinned email wins over the name | unit | PASS |  |
| TC-3.1-03 | unmatched names are listed | unit | PASS |  |
| TC-3.2-01 | members come from the leave-app squad plus focal and replacement, without inactive | unit | PASS |  |
| TC-3.2-02 | a squad missing from the leave app is marked, showing focal and replacement only | unit | PASS |  |
| TC-3.3-01 | approved is out, pending is flagged separately, rejected and hourly are ignored | unit | PASS |  |
| TC-3.4-01 | focal in → in | unit | PASS |  |
| TC-3.4-02 | focal out → replacement acting, with end date | unit | PASS |  |
| TC-3.4-03 | both out → red; a pending leave doesn't trigger it | unit | PASS |  |
| TC-3.5-01 | both out is flagged today and on day +14 (5 Jan) | unit | PASS |  |
| TC-3.5-02 | not flagged on day +15, in the past, or when the days don't coincide | unit | PASS |  |
| TC-3.6-01 | threshold: 30% or 2 people | unit | PASS |  |
| TC-3.6-02 | flagged on each working day in range, not on weekends | unit | PASS |  |
| TC-3.6-03 | one of five out (20%) is not flagged | unit | PASS |  |
| TC-3.7-01 | person on leave today with an overdue task is flagged (due today is not overdue) | unit | PASS |  |
| TC-3.7-02 | no flag when that person is in, or their leave starts tomorrow | unit | PASS |  |
| TC-3.8-01 | window is today to +7 days | unit | PASS |  |
| TC-3.8-02 | backup: from the leave request, else the replacement for a focal point, else none | unit | PASS |  |
| TC-3.9-01 | balance and days by type for the current year | unit | PASS |  |
| TC-3.10-01 | Mostafa out → both of his squads show Yousef acting | unit | PASS |  |
| TC-3.10-02 | Mohanad is replacement on 3 squads and counted once in overdue flags | unit | PASS |  |
| TC-4.1-01 | signed-out visitors are sent to sign-in from every page | browser, stand-ins | PASS |  |
| TC-4.1-02 | a wrong password shows an error and stays on sign-in | browser, stand-ins | PASS |  |
| TC-4.1-03 | an admin signs in and reaches the overview | browser, stand-ins | PASS |  |
| TC-4.1-04 | sign in with your real leave-app password | — | BLOCKED | needs real Supabase keys and your password |
| TC-4.2-01 | only an active admin is allowed | unit | PASS |  |
| TC-4.2-02 | a signed-in non-admin sees 'no access' on every page | browser, stand-ins | PASS |  |
| TC-4.2-03 | your real admin account is let in | — | BLOCKED | needs real Supabase keys and your password |
| TC-4.3-01 | no secret appears in the browser bundle or in page HTML | browser, stand-ins | PASS |  |
| TC-5.1-01 | top bar: date, out today (3), red flag count, refreshed time, Refresh | browser, stand-ins | PASS |  |
| TC-5.1-02 | Refresh re-reads Jira instead of using the cache | browser, stand-ins | PASS |  |
| TC-5.1-03 | 'last refreshed' is when Jira was actually read, not when the page was drawn | unit | PASS |  |
| TC-5.2-01 | red-flag panel shows all three kinds | browser, stand-ins | PASS |  |
| TC-5.2-02 | people without a Jira account are reported, only for squads with a project | unit | PASS |  |
| TC-5.3-01 | eight squad cards with focal status in / acting / both out / unknown | browser, stand-ins | PASS |  |
| TC-5.3-02 | availability, week strip and task summary | browser, stand-ins | PASS |  |
| TC-5.3-03 | squads 1–4 show tasks, squads 5–8 'Jira project not set yet' | browser, stand-ins | PASS |  |
| TC-5.4-01 | 30-day timeline lists leaves and marks pending | browser, stand-ins | PASS |  |
| TC-5.4-02 | 375px wide: timeline labels stay on one line | browser, stand-ins | PASS |  |
| TC-5.5-01 | workload bars per person and per squad | browser, stand-ins | PASS |  |
| TC-5.6-01 | tasks at risk with leave dates and backup from the request | browser, stand-ins | PASS |  |
| TC-6.1-01 | members table: role, status, next leave, balance, task counts | browser, stand-ins | PASS |  |
| TC-6.2-01 | tasks by person link to Jira; overdue red, due soon amber, unassigned listed | browser, stand-ins | PASS |  |
| TC-6.3-01 | squad's upcoming leaves (30 days) | browser, stand-ins | PASS |  |
| TC-6.4-01 | leave usage per person split by type | browser, stand-ins | PASS |  |
| TC-6.5-01 | a squad without a key says 'Jira project not set yet'; unknown slug is 404 | browser, stand-ins | PASS |  |
| TC-7.1-01 | flags come first, then 8 squad blocks in order, then the link | unit | PASS |  |
| TC-7.1-02 | blocks show who is out, the acting focal point and overdue count | unit | PASS |  |
| TC-7.1-03 | names are HTML-escaped; all-clear subject | unit | PASS |  |
| TC-7.1-04 | consecutive working days collapse into a range across the weekend | unit | PASS |  |
| TC-7.2-01 | posts to Resend with the key; reports refusals and missing config | unit | PASS |  |
| TC-7.3-01 | refuses a missing or wrong secret | unit | PASS |  |
| TC-7.3-02 | sends to DIGEST_TO on a working day | unit | PASS |  |
| TC-7.3-03 | cron route on the running app: 401 without the secret, delivers to the test recipient with it | browser, stand-ins | PASS |  |
| TC-7.4-01 | vercel.json covers 08:00 Cairo in winter and summer and only one run sends | unit | PASS |  |
| TC-7.5-01 | skips weekends and holidays | unit | PASS |  |
| TC-7.5-02 | dryRun returns the email without sending | unit | PASS |  |
| TC-8.1-01 | npm test passes | command | FAIL | fails only because of TC-1.1-02 (the same failure counted again) |
| TC-8.1-02 | npm run build passes (retried once after the Next.js security notice) | command | PASS |  |
| TC-8.1-03 | TypeScript type-check passes | command | PASS |  |
| TC-8.2-01 | local run with real leave data and real Jira: 8 squads, tasks for FSR/FS/MICRO/FI | — | BLOCKED | needs real credentials |
| TC-8.2-02 | sample of real FSR/FS/MICRO/FI tasks with fake leave data: squads 1–4 and 5–8 display correctly | browser, real task sample | PASS | 29 checks; FSR 50, FS 50, MICRO 50, FI 50 most recently updated open tasks via the connector; FS Revamp and FS Ongoing detail pages had no matching tasks, so those two checks prove little; app's Jira login not tested |
| TC-8.2-03 | app reading real Jira with the API token, fake leave data: counts match Jira, squads 5–8 not set, token not exposed | browser, live Jira | PASS | 25 checks; first load 19s; 1 fake person matched by name, 1 stood in by a real account |
| TC-8.3-01 | yellow notes: unmatched name and squad not found | browser, stand-ins | PASS |  |
| TC-8.3-02 | 375px wide: no sideways page scroll on any page | browser, stand-ins | PASS |  |
| TC-8.3-03 | dark system theme: the light-only app stays readable | browser, stand-ins | PASS |  |
| TC-8.4-02 | the morning email arrives in a real inbox | — | BLOCKED | needs a Resend key and your OK |
| TC-8.5-01 | no write request reached the database or Jira during the whole run | browser, stand-ins | PASS |  |
| TC-8.5-02 | Team Leave Manager working tree is clean (git status) | command | PASS |  |
| TC-9.1-01 | Vercel project created with env vars | — | BLOCKED | you said: GitHub only, no Vercel or Supabase push |
| TC-9.2-01 | deployed dashboard and first morning email checked | — | BLOCKED | you said: GitHub only, no Vercel or Supabase push |
| TC-10.1-01 | the query asks for assigned tasks only, and unassigned never get a bar | unit | PASS |  |
| TC-10.2-01 | one bar per assignee, one segment per status, ordered to-do → done | unit | PASS |  |
| TC-10.3-01 | totals and segment counts add up; tooltip lists keys and summaries | unit | PASS |  |
| TC-10.4-01 | scope is the open sprint, or the pinned sprint from config | unit | PASS |  |
| TC-10.5-01 | MICRO chart in the browser: bar per assignee with totals and tooltip | browser, stand-ins | PASS |  |
| TC-10.5-02 | MICRO chart from the real sprint viewed in the browser; every bar matches Jira | browser, real sprint export | PASS | 41 issues, 14 assignees; data came through the Jira connector, not an API token |
| TC-11.1-01 | lists all 112 accessible spaces across pages | unit | PASS |  |
| TC-11.1-02 | a space chart asks for open, assigned tasks only | unit | PASS |  |
| TC-11.1-03 | spaces page offers all 112 spaces | browser, stand-ins | PASS |  |
| TC-11.2-01 | comment count and latest comment are read per task | unit | PASS |  |
| TC-11.2-02 | comment count and latest comment shown; comment HTML is not executed | browser, stand-ins | PASS |  |
| TC-11.3-01 | each task carries a direct Jira link | unit | PASS |  |
| TC-11.4-01 | standalone preview is self-contained and escapes Jira text | unit | PASS |  |
| TC-11.4-02 | switching by dropdown and tab, and downloading the standalone preview | browser, stand-ins | PASS |  |
| TC-L-01 | names are matched ignoring case, dots and aliases | unit | PASS |  |
| TC-L-02 | overdue ages fall in 1–3, 4–14 and over-14 buckets | unit | PASS |  |
| TC-L-03 | stale uses the chosen number of days; blocked and unassigned are counted | unit | PASS |  |
| TC-L-04 | CSV quotes text and defuses spreadsheet formulas | unit | PASS |  |
| TC-L-05 | the digest lists overdue, blocked, stale and unmapped squads | unit | PASS |  |
| TC-L-06 | the config maps squads 5–8 and rejects bad keys and secrets | unit | PASS |  |
| TC-L-07 | leave flags: focal out, both out, overdue while on leave | unit | PASS |  |
| TC-L-08 | 8 cards, mapped squad 5 loads, others say not set | browser, fake Jira and leave app | PASS |  |
| TC-L-09 | cards show ageing buckets, unassigned and leave flag | browser, fake Jira and leave app | PASS |  |
| TC-L-10 | comparison strip covers each mapped project | browser, fake Jira and leave app | PASS |  |
| TC-L-11 | last sync and cache age are shown; Refresh now picks up new tasks | browser, fake Jira and leave app | PASS |  |
| TC-L-12 | a failed refresh keeps the old data and says so | browser, fake Jira and leave app | PASS |  |
| TC-L-13 | digest is copied as plain text | browser, fake Jira and leave app | PASS |  |
| TC-L-14 | detail view merges name spellings and separates unassigned | browser, fake Jira and leave app | PASS |  |
| TC-L-15 | Jira text is shown as text, never run | browser, fake Jira and leave app | PASS |  |
| TC-L-16 | CSV download holds the filtered tasks | browser, fake Jira and leave app | PASS |  |
| TC-L-17 | watchlist filters blocked and stale with Jira links | browser, fake Jira and leave app | PASS |  |
| TC-L-18 | overtime draft is built, kept after reload, copied and exported | browser, fake Jira and leave app | PASS |  |
| TC-L-19 | MICRO sprint view still works | browser, fake Jira and leave app | PASS |  |
| TC-L-20 | no token or key in the page, data or output; nothing written; foreign requests refused | browser, fake Jira and leave app | PASS |  |
| TC-L-21 | the token prompt stays hidden and the token is not saved | real terminal, fake Jira | PASS |  |
| TC-L-22 | the address holds the filter, and a filtered link covers all tasks | unit | PASS |  |
| TC-L-23 | overdue count opens exactly those tasks and scrolls to them | browser, fake Jira and leave app | PASS |  |
| TC-L-24 | each ageing pill shows only overdue tasks of that age | browser, fake Jira and leave app | PASS |  |
| TC-L-25 | blocked and stale counts open exactly those tasks | browser, fake Jira and leave app | PASS |  |
| TC-L-26 | unassigned count still opens the unassigned tab with all its tasks | browser, fake Jira and leave app | PASS |  |
| TC-L-27 | reload, back and forward keep the filter, tab and dropdown in step | browser, fake Jira and leave app | PASS |  |
| TC-L-28 | counts work from the keyboard with a visible focus ring | browser, fake Jira and leave app | PASS |  |

## Problems found and fixed during testing
- “Pending” timeline labels wrapped and overlapped at phone width (now TC-5.4-02).
- “Last refreshed” showed page-draw time although Jira data can be 5 minutes old (now TC-5.1-03).
- A person with no Jira account silently dropped out of the overdue flags; the page now says so (TC-5.2-02).
- A type error from that change stopped the build; fixed before the final run.
- TC-1.5-02 (dev server) failed twice during testing: `next dev` can stop once with the Next.js security notice and needs running again. If `npm run dev` stops with that notice, run it again.

## Found with your real Jira
- Your account lacks the “Browse users and groups” permission, so Jira’s user search returned nothing. The app would have shown no one’s tasks, overdue flags or tasks at risk. Fixed: it now also searches each squad project’s assignable users (TC-2.5-06).
- Team Leave Manager’s handover emails use the same user search, so with this account they would likely report “No Jira account found”. Not tested, and its code was not changed.
- Someone who can’t be assigned in any of FSR, FS, MICRO or FI would still not be found.
- Backlogs are large (about 6,000 open tasks). Squad detail pages for FS Revamp and MF list about 1,400 tasks each, mostly unassigned.

## Checked earlier through the Jira connector (read-only)
- FSR, FS, MICRO and FI exist; 112 spaces are visible.
- The MICRO open-sprint, assigned-only query returned 41 issues on 22 Dec 2026.
- FSR + FS + FI held 4,338 open issues. The app reads them 100 at a time; first load with real Jira is in TC-8.2-03.
- Possible keys for squads 5–8 (your call): Bill Payment BP25 or BPTR; KSA KSA or KP; Product PRD, PTB or PRODUCT; Super App SA or SAR.

## Where this differs from the documents
- Task 7.4 says 08:00 Cairo = 05:00 UTC. In winter (UTC+2) it is 06:00 UTC. `vercel.json` has both times and only the 08:00 Cairo run sends.
- The holidays table is named `public_holidays` (the spec says `holidays`).
- Choices the spec leaves open: a half day counts as out; hourly permissions don't; only approved leave raises flags.
- The MICRO chart includes Done issues of the sprint; the other charts show open issues only.
- Tabs on the spaces page are the squad projects plus the selected space; the dropdown has every space.
- “Standalone preview” is a downloadable HTML file of the selected space.

## Still to know
- `next` 16.4.2 (the leave app's version) has a moderate security advisory (`npm audit`; fix is 16.5.3). Not upgraded.
