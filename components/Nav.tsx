"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { actions, isAdmin, useAppData } from "@/lib/store";
import { cx, Logo } from "./ui";

const LINKS = [
  { href: "/", label: "Dashboard", icon: "▦", adminOnly: false },
  { href: "/leaves", label: "Leave Records", icon: "📝", adminOnly: false, employeeLabel: "My Requests" },
  { href: "/calendar", label: "Calendar", icon: "📅", adminOnly: false },
  { href: "/employees", label: "Employees", icon: "👥", adminOnly: true },
  { href: "/reports", label: "Statistics & Export", icon: "📊", adminOnly: true },
  { href: "/settings", label: "Team Settings", icon: "⚙", adminOnly: true },
  { href: "/account", label: "My Account", icon: "👤", adminOnly: false },
];

/** "Sarah Hasan" → "SH" */
function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function Nav() {
  const pathname = usePathname();
  const data = useAppData();
  const [open, setOpen] = useState(false);
  const admin = isAdmin(data);

  const links = (
    <nav className="flex flex-col gap-1">
      {LINKS.filter((l) => admin || !l.adminOnly).map((l) => {
        const isActive = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={() => setOpen(false)}
            className={cx(
              "flex items-center gap-3 rounded-lg border-s-[3px] px-3 py-2 text-[14.4px] font-medium transition-colors",
              isActive ? "border-teal bg-teal-wash font-bold text-navy" : "border-transparent text-ink-strong hover:bg-surface-hover hover:text-ink",
            )}
          >
            <span className="w-5 text-center" aria-hidden>
              {l.icon}
            </span>
            {!admin && l.employeeLabel ? l.employeeLabel : l.label}
          </Link>
        );
      })}
    </nav>
  );

  const user = data && (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-line-soft bg-surface-image px-3 py-2">
      <Link
        href="/account"
        onClick={() => setOpen(false)}
        title="My account: profile and password"
        className="flex min-w-0 items-center gap-2 rounded-md hover:opacity-80"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-wash text-xs font-bold text-navy">
          {initials(data.me.name)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-zinc-900">{data.me.name}</span>
          <span className="block text-xs text-zinc-500">{admin ? "Admin · Team lead" : "Employee"}</span>
        </span>
      </Link>
      <button onClick={() => actions.signOut()} className="shrink-0 text-xs font-medium text-zinc-500 hover:text-zinc-900">
        Sign out
      </button>
    </div>
  );

  const brand = (
    <div className="flex items-center gap-2">
      <Logo height={28} />
      <span className="border-s border-line-soft ps-2 text-[13.5px] font-bold text-ink-strong">Team Leave</span>
    </div>
  );

  return (
    <>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-e border-line-soft bg-surface px-4 py-6 lg:flex">
        <div className="mb-8 px-2">{brand}</div>
        <div className="flex-1">{links}</div>
        {user}
      </aside>
      <header className="flex h-16 items-center justify-between bg-teal px-4 lg:hidden">
        <div className="flex items-center gap-2">
          <Logo height={26} reversed />
          <span className="border-s border-white/40 ps-2 text-[14.4px] font-bold text-white">Team Leave</span>
        </div>
        <div className="flex items-center gap-1">
          {data && (
            <Link
              href="/account"
              aria-label="My account"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-xs font-bold text-navy"
            >
              {initials(data.me.name)}
            </Link>
          )}
          <button
            onClick={() => setOpen((o) => !o)}
            className="rounded-lg p-2 text-lg text-white hover:bg-white/15"
            aria-label="Toggle navigation"
          >
            ☰
          </button>
        </div>
      </header>
      {open && (
        <div className="space-y-3 bg-surface px-4 py-3 shadow-nav lg:hidden">
          {links}
          {user}
        </div>
      )}
    </>
  );
}
