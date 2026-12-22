"use client";

import { createBrowserClient } from "@supabase/ssr";

export function SignOut() {
  async function signOut() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    // "local" ends only this dashboard's session, not the person's sessions in the leave app.
    if (url && key) await createBrowserClient(url, key).auth.signOut({ scope: "local" });
    window.location.assign("/login");
  }
  return <button onClick={signOut} className="rounded-sm border border-line px-4 py-2 font-medium">Sign out</button>;
}
