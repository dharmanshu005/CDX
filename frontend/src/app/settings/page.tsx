"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SettingsPage() {
  const { user, loading, refresh } = useAuth();
  const [name, setName] = useState("");
  const [defaultPair, setDefaultPair] = useState("B-BTC_USDT");
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setDefaultPair(user.settings?.defaultPair || "B-BTC_USDT");
      setEmailAlerts(user.settings?.emailAlerts ?? true);
    }
  }, [user]);

  if (loading) return <div className="text-[var(--muted)]">Loading…</div>;
  if (!user) {
    return (
      <div className="panel rounded-lg p-6 text-center">
        <Link href="/login" className="text-[var(--accent)]">
          Sign in to edit settings
        </Link>
      </div>
    );
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/api/auth/settings", {
      method: "PATCH",
      body: JSON.stringify({
        name,
        settings: { defaultPair, emailAlerts },
      }),
    });
    await refresh();
    setSaved(true);
  };

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <h1 className="text-2xl font-semibold">User Settings</h1>
      <form onSubmit={save} className="panel space-y-3 rounded-lg p-4">
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Display name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Default pair</span>
          <input
            value={defaultPair}
            onChange={(e) => setDefaultPair(e.target.value)}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={emailAlerts}
            onChange={(e) => setEmailAlerts(e.target.checked)}
          />
          Email alerts (requires SMTP)
        </label>
        <button className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-black">
          Save
        </button>
        {saved && <div className="text-sm positive">Saved.</div>}
      </form>
    </div>
  );
}
