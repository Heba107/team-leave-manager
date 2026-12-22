"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return setError("Supabase is not configured.");
    setBusy(true);
    const { error } = await createBrowserClient(url, key).auth.signInWithPassword({
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (error) {
      setError(error.message);
      setBusy(false);
    } else window.location.assign("/");
  }

  const input = "w-full rounded-sm border border-line px-3 py-2";
  return (
    <form onSubmit={signIn} method="post" className="mx-auto mt-10 max-w-sm space-y-3 rounded-md border border-line-soft bg-surface p-6">
      <h1 className="text-xl font-bold">Sign in</h1>
      <p className="text-sm text-ink-subtle">Use your Team Leave Manager account.</p>
      <label className="block">Email<input name="email" type="email" required autoComplete="username" className={input} /></label>
      <label className="block">Password<input name="password" type="password" required autoComplete="current-password" className={input} /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={busy} className="w-full rounded-sm bg-teal px-4 py-2 font-medium disabled:opacity-60">{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
