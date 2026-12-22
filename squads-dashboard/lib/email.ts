// Server-only Resend sender (the Resend path of Team Leave Manager's lib/email.ts). Never throws.
import "server-only";

export type SendResult = { sent: true; id?: string } | { sent: false; error: string };

export async function sendEmail(
  email: { to: string[]; subject: string; html: string },
  deps: { fetch?: typeof fetch; env?: Record<string, string | undefined> } = {},
): Promise<SendResult> {
  const env = deps.env ?? process.env;
  const to = [...new Set(email.to.map((t) => t.trim()).filter(Boolean))];
  if (!to.length) return { sent: false, error: "No recipients (set DIGEST_TO)." };
  if (!env.RESEND_API_KEY) return { sent: false, error: "Email is not configured (set RESEND_API_KEY)." };
  const base = (env.RESEND_API_URL || "https://api.resend.com").replace(/\/+$/, "");
  const from = env.EMAIL_FROM?.trim() || "Squads Dashboard <onboarding@resend.dev>";
  try {
    const res = await (deps.fetch ?? fetch)(`${base}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: email.subject, html: email.html }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    return res.ok ? { sent: true, id: body.id } : { sent: false, error: `Resend refused the email (HTTP ${res.status}): ${body.message ?? ""}` };
  } catch (e) {
    return { sent: false, error: `Couldn't reach Resend (${e instanceof Error ? e.message : String(e)}).` };
  }
}
