"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

interface AlertRow {
  _id: string;
  type: string;
  pair: string;
  symbol: string;
  threshold?: number;
  active: boolean;
  message?: string;
}

interface Note {
  _id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export default function AlertsPage() {
  const { user, loading } = useAuth();
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [form, setForm] = useState({
    type: "price_above",
    pair: "B-BTC_USDT",
    symbol: "BTC",
    threshold: "100000",
  });

  const load = async () => {
    const [a, n] = await Promise.all([
      api<{ alerts: AlertRow[] }>("/api/alerts"),
      api<{ notifications: Note[] }>("/api/alerts/notifications"),
    ]);
    setAlerts(a.alerts);
    setNotes(n.notifications);
  };

  useEffect(() => {
    if (user) void load().catch(console.error);
  }, [user]);

  if (loading) return <div className="text-[var(--muted)]">Loading…</div>;
  if (!user) {
    return (
      <div className="panel rounded-lg p-6 text-center">
        <Link href="/login" className="text-[var(--accent)]">
          Sign in to manage alerts
        </Link>
      </div>
    );
  }

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/api/alerts", {
      method: "POST",
      body: JSON.stringify({
        type: form.type,
        pair: form.pair,
        symbol: form.symbol,
        threshold: Number(form.threshold),
      }),
    });
    await load();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Notifications & Alerts</h1>
        <p className="text-sm text-[var(--muted)]">
          Price and AI signal alerts. In-app notifications with optional email when SMTP is configured.
        </p>
      </div>

      <form onSubmit={create} className="panel grid gap-2 rounded-lg p-4 sm:grid-cols-5">
        <select
          value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value })}
          className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-2 text-sm"
        >
          <option value="price_above">Price above</option>
          <option value="price_below">Price below</option>
          <option value="ai_bullish">AI bullish</option>
          <option value="ai_bearish">AI bearish</option>
          <option value="target_approaching">Target approaching</option>
          <option value="stop_approaching">Stop approaching</option>
          <option value="trend_change">Trend change</option>
        </select>
        <input
          value={form.symbol}
          onChange={(e) => setForm({ ...form, symbol: e.target.value })}
          className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-2 text-sm"
          placeholder="Symbol"
        />
        <input
          value={form.pair}
          onChange={(e) => setForm({ ...form, pair: e.target.value })}
          className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-2 text-sm"
          placeholder="Pair"
        />
        <input
          value={form.threshold}
          onChange={(e) => setForm({ ...form, threshold: e.target.value })}
          className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-2 text-sm"
          placeholder="Threshold"
        />
        <button className="rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-black">
          Create alert
        </button>
      </form>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel rounded-lg p-4">
          <h2 className="mb-2 font-semibold">Active alerts</h2>
          <div className="space-y-2">
            {alerts.map((a) => (
              <div key={a._id} className="flex items-center justify-between border-b border-[var(--border)] py-2 text-sm">
                <div>
                  <div>
                    {a.symbol} · {a.type}
                  </div>
                  <div className="text-xs text-[var(--muted)]">
                    {a.pair} {a.threshold != null ? `@ ${a.threshold}` : ""}
                  </div>
                </div>
                <button
                  className="text-xs text-[var(--danger)]"
                  onClick={() =>
                    void api(`/api/alerts/${a._id}`, { method: "DELETE" }).then(load)
                  }
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="panel rounded-lg p-4">
          <h2 className="mb-2 font-semibold">Notifications</h2>
          <div className="space-y-2">
            {notes.map((n) => (
              <div key={n._id} className="border-b border-[var(--border)] py-2 text-sm">
                <div className="font-medium">{n.title}</div>
                <div className="text-[var(--muted)]">{n.body}</div>
              </div>
            ))}
            {!notes.length && (
              <div className="text-sm text-[var(--muted)]">No notifications yet.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
