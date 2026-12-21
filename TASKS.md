# TASKS

> Source: the "dashboard squad monitoring chat" was **not reachable** from this session (Drive, Jira and
> Meetings were searched; only unrelated FS stand-ups were found). Tasks below are derived from the app's
> documented features (README). Paste the chat and this list can be replaced/extended.

| ID | Task (feature) | Test cases | Status |
|---|---|---|---|
| T1 | Date arithmetic (UTC, DST-safe, formatting) | TC-DATE-01..05 | Passed |
| T2 | Leave-day counting: weekends, public holidays, half days, hourly permissions | TC-LEAVE-01..08 | Passed |
| T3 | Overlap rules: self-conflicts, team overlaps, overlap groups | TC-LEAVE-09..14 | Passed |
| T4 | Statistics per employee/type (approved only) | TC-LEAVE-15 | Passed |
| T5 | Annual balance, opening balance 2026, carry-forward, Q1 expiry | TC-BAL-01..12 | Passed |
| T6 | Direct-manager options and validation (admins only) | TC-MGR-01..03 | Passed |
| T7 | Jira open-task lookup for handover (config, fallback, errors) | TC-JIRA-01..06 | Passed |
| T8 | Handover / notification email templates (approved + 3-day reminder, XSS-safe) | TC-MAIL-01..05 | Passed |
| T9 | Static quality gates: lint, type-check, production build | CHK-LINT, CHK-BUILD | Passed |

Run: `npm test` (46 TCs), `npm run lint`, `npm run build`.

## Not covered (needs a live Supabase / browser / SMTP)
Row-level security, signup/password-reset API routes, cron route, UI pages, real email delivery.
