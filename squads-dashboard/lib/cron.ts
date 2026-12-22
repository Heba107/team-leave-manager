// The daily digest job, kept out of the route file so it can be tested with fakes.
import "server-only";
import { loadContext } from "./context";
import { addDays, cairoHour, cairoToday } from "./dates";
import { buildDigest } from "./digest";
import { sendEmail } from "./email";
import { isWorkingDay } from "./leave";
import { loadLeaveData } from "./leaveData";
import { FLAG_DAYS, workingDays } from "./squadLogic";

export const SEND_HOUR = 8;

export async function runDailyDigest(
  request: Request,
  deps: { env?: Record<string, string | undefined>; now?: Date; load?: typeof loadLeaveData; fetch?: typeof fetch } = {},
): Promise<Response> {
  const env = deps.env ?? process.env;
  if (!env.CRON_SECRET) return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`)
    return Response.json({ error: "Unauthorized" }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const now = deps.now ?? new Date();
  // vercel.json fires at 05:00 and 06:00 UTC; only the run at 08:00 Cairo sends (summer and winter time).
  if (params.get("force") !== "1" && cairoHour(now) !== SEND_HOUR)
    return Response.json({ sent: false, skipped: `not ${SEND_HOUR}:00 in Cairo` });

  try {
    const today = cairoToday(now);
    const data = await (deps.load ?? loadLeaveData)();
    if (!isWorkingDay(today, data)) return Response.json({ sent: false, skipped: "weekend or holiday" });
    const ctx = await loadContext({ data, today, force: true, jira: { env, fetch: deps.fetch } });
    const { subject, html } = buildDigest(ctx, workingDays(today, addDays(today, FLAG_DAYS), data), env.DASHBOARD_URL ?? "");
    if (params.get("dryRun") === "1") return Response.json({ sent: false, dryRun: true, subject, html });
    const result = await sendEmail({ to: (env.DIGEST_TO ?? "").split(","), subject, html }, { env, fetch: deps.fetch });
    return Response.json({ ...result, subject }, { status: result.sent ? 200 : 502 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
