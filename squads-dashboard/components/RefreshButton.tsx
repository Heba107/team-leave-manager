"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      onClick={() => start(() => router.replace(`/?refresh=${Date.now()}`, { scroll: false }))}
      className="rounded-sm bg-teal px-4 py-2 font-medium disabled:opacity-60"
      disabled={pending}
    >
      {pending ? "Refreshing…" : "Refresh"}
    </button>
  );
}
