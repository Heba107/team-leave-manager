import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: "Squads Dashboard", description: "Read-only view of squads, leave and Jira work" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-surface-image font-sans text-ink">
        <header className="bg-teal shadow-nav">
          <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3 font-medium">
            <a href="/" className="text-lg font-bold">Squads Dashboard</a>
            <a href="/">Overview</a>
            <a href="/micro">MICRO board</a>
            <a href="/spaces">Jira spaces</a>
          </nav>
        </header>
        <main className="mx-auto max-w-6xl space-y-4 px-4 py-4">{children}</main>
      </body>
    </html>
  );
}
