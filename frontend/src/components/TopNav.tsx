"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/markets", label: "Markets" },
  { href: "/analysis", label: "AI Analysis" },
  { href: "/signals", label: "AI Signals" },
  { href: "/assistant", label: "AI Assistant" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/alerts", label: "Alerts" },
  { href: "/accuracy", label: "Accuracy" },
];

export function TopNav() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const appName = process.env.NEXT_PUBLIC_APP_NAME || "SignalDesk";
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex h-12 max-w-[1600px] items-center gap-2 px-3 sm:h-14 sm:gap-4 sm:px-4">
        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] xl:hidden"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className="flex flex-col gap-[3px]" aria-hidden>
            <span
              className={cn(
                "block h-0.5 w-4 rounded bg-current transition",
                menuOpen && "translate-y-[5px] rotate-45"
              )}
            />
            <span
              className={cn(
                "block h-0.5 w-4 rounded bg-current transition",
                menuOpen && "opacity-0"
              )}
            />
            <span
              className={cn(
                "block h-0.5 w-4 rounded bg-current transition",
                menuOpen && "-translate-y-[5px] -rotate-45"
              )}
            />
          </span>
        </button>

        <Link href="/" className="flex min-w-0 items-center gap-2 shrink-0">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--accent)] font-bold text-black">
            SD
          </span>
          <span className="truncate text-base font-semibold tracking-tight sm:text-lg">
            {appName}
          </span>
        </Link>

        <nav className="hidden flex-1 items-center gap-1 overflow-x-auto xl:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "rounded-md px-2.5 py-1.5 text-sm text-[var(--muted)] transition hover:text-white",
                pathname === l.href && "bg-[var(--bg-elevated)] text-white"
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 text-sm">
          {user ? (
            <>
              <Link
                href="/settings"
                className="hidden max-w-[8rem] truncate text-[var(--muted)] hover:text-white sm:inline"
              >
                {user.name}
              </Link>
              <button
                onClick={logout}
                className="rounded-md border border-[var(--border)] px-2 py-1 text-xs text-[var(--muted)] hover:text-white sm:text-sm"
              >
                Logout
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-black sm:px-3 sm:text-sm"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>

      {menuOpen && (
        <div className="xl:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/50"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          />
          <nav className="absolute left-0 right-0 z-50 border-b border-[var(--border)] bg-[var(--bg-panel)] px-3 py-3 shadow-lg">
            <div className="mx-auto grid max-w-[1600px] gap-1 sm:grid-cols-2">
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={cn(
                    "rounded-md px-3 py-2.5 text-sm text-[var(--muted)]",
                    pathname === l.href && "bg-[var(--bg-elevated)] text-white"
                  )}
                >
                  {l.label}
                </Link>
              ))}
              {user && (
                <Link
                  href="/settings"
                  className="rounded-md px-3 py-2.5 text-sm text-[var(--muted)] sm:hidden"
                >
                  Settings · {user.name}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
