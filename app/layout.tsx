import type { Metadata } from "next";
import { Tajawal } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

// Aman Stores Design System typeface: Tajawal 400/500/700/900 (Cairo fallback in globals.css).
const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["latin", "arabic"],
  weight: ["400", "500", "700", "900"],
});

export const metadata: Metadata = {
  title: "Team Leave Manager",
  description: "Track team members, leave requests, calendar and statistics",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${tajawal.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-surface-image text-ink lg:flex-row">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
