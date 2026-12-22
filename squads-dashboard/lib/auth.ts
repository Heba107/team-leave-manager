// Server-only access check. Uses the signed-in user's session, then a read of their employee row.
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { decideAccess, type Access } from "./access";
import { serviceClient } from "./leaveData";

export async function currentAccess(): Promise<Access> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const store = await cookies();
  if (!url || !key) return "signed-out";
  const sb = createServerClient(url, key, { cookies: { getAll: () => store.getAll(), setAll: () => {} } });
  const { data } = await sb.auth.getUser();
  if (!data.user) return "signed-out";
  const { data: employee } = await serviceClient()
    .from("employees").select("role, active").eq("user_id", data.user.id).maybeSingle();
  return decideAccess(data.user.id, employee);
}

export async function requireAdmin(): Promise<void> {
  const access = await currentAccess();
  if (access === "signed-out") redirect("/login");
  if (access === "no-access") redirect("/no-access");
}
