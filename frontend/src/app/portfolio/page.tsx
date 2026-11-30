"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatPct, formatPrice } from "@/lib/utils";

interface HoldingRow {
  _id: string;
  symbol: string;
  pair: string;
  quantity: number;
  avgBuyPrice: number;
  currentPrice: number;
  value: number;
  pnl: number;
  pnlPct: number;
}

export default function PortfolioPage() {
  const { user, loading: authLoading } = useAuth();
  const [holdings, setHoldings] = useState<HoldingRow[]>([]);
  const [summary, setSummary] = useState<{
    totalValue: number;
    totalCost: number;
    pnl: number;
    pnlPct: number;
  } | null>(null);
  const [aiSummary, setAiSummary] = useState("");
  const [form, setForm] = useState({
    symbol: "BTC",
    pair: "B-BTC_USDT",
    quantity: "0.01",
    avgBuyPrice: "90000",
    purchaseDate: new Date().toISOString().slice(0, 10),
  });

  const load = async () => {
    const data = await api<{
      holdings: HoldingRow[];
      summary: typeof summary;
    }>("/api/portfolio");
    setHoldings(data.holdings);
    setSummary(data.summary);
  };

  useEffect(() => {
    if (user) void load().catch(console.error);
  }, [user]);

  if (authLoading) return <div className="text-[var(--muted)]">Loading…</div>;
  if (!user) {
    return (
      <div className="panel rounded-lg p-6 text-center">
        <p className="mb-3">Sign in to track manual portfolio holdings.</p>
        <Link href="/login" className="text-[var(--accent)]">
          Go to login
        </Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/api/portfolio", {
      method: "POST",
      body: JSON.stringify({
        symbol: form.symbol,
        pair: form.pair,
        quantity: Number(form.quantity),
        avgBuyPrice: Number(form.avgBuyPrice),
        purchaseDate: form.purchaseDate,
      }),
    });
    await load();
  };

  const remove = async (id: string) => {
    await api(`/api/portfolio/${id}`, { method: "DELETE" });
    await load();
  };

  const loadAi = async () => {
    const res = await api<{ reply: string }>("/api/portfolio/ai-summary");
    setAiSummary(res.reply);
  };

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Portfolio Tracking</h1>
        <p className="text-sm text-[var(--muted)]">
          Manual holdings only — no exchange connection or order execution.
        </p>
      </div>

      {summary && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Card label="Value" value={formatPrice(summary.totalValue)} />
          <Card label="Cost" value={formatPrice(summary.totalCost)} />
          <Card label="PnL" value={formatPrice(summary.pnl)} />
          <Card label="PnL %" value={formatPct(summary.pnlPct)} />
        </div>
      )}

      <form onSubmit={submit} className="panel grid gap-2 rounded-lg p-4 sm:grid-cols-6">
        {(["symbol", "pair", "quantity", "avgBuyPrice", "purchaseDate"] as const).map((k) => (
          <input
            key={k}
            value={form[k]}
            onChange={(e) => setForm({ ...form, [k]: e.target.value })}
            placeholder={k}
            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-2 text-sm"
          />
        ))}
        <button className="rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-black">
          Add holding
        </button>
      </form>

      <div className="panel overflow-x-auto rounded-lg">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2 text-left">Asset</th>
              <th className="px-3 py-2 text-left">Qty</th>
              <th className="px-3 py-2 text-left">Avg</th>
              <th className="px-3 py-2 text-left">Price</th>
              <th className="px-3 py-2 text-left">Value</th>
              <th className="px-3 py-2 text-left">PnL</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr key={h._id} className="border-b border-[var(--border)]">
                <td className="px-3 py-2">{h.symbol}</td>
                <td className="px-3 py-2">{h.quantity}</td>
                <td className="px-3 py-2">{formatPrice(h.avgBuyPrice)}</td>
                <td className="px-3 py-2">{formatPrice(h.currentPrice)}</td>
                <td className="px-3 py-2">{formatPrice(h.value)}</td>
                <td className={`px-3 py-2 ${h.pnl >= 0 ? "positive" : "negative"}`}>
                  {formatPrice(h.pnl)} ({formatPct(h.pnlPct)})
                </td>
                <td className="px-3 py-2 text-right">
                  <button onClick={() => void remove(h._id)} className="text-[var(--danger)] text-xs">
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel rounded-lg p-4">
        <button
          onClick={() => void loadAi()}
          className="mb-3 rounded-md border border-[var(--border)] px-3 py-2 text-sm"
        >
          AI analysis of holdings
        </button>
        {aiSummary && <p className="whitespace-pre-wrap text-sm">{aiSummary}</p>}
      </div>
    </div>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel rounded-lg p-3">
      <div className="text-xs uppercase text-[var(--muted)]">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}
