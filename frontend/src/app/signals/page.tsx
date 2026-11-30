"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { InvestMode } from "@/lib/chartHorizon";
import { formatCompact, formatPct, formatPrice } from "@/lib/utils";

interface ScannerRow {
  symbol: string;
  pair: string;
  lastPrice: number;
  change24h: number;
  volume24h: number;
  signal: string;
  trend: string;
  confidence: number;
  risk: string;
  flags: string[];
  timestamp: string;
  timeframe?: string;
  investMode?: string;
  entryLow?: number | null;
  entryHigh?: number | null;
  targetPrice?: number | null;
  stopLoss?: number | null;
}

export default function SignalsPage() {
  const [rows, setRows] = useState<ScannerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signal, setSignal] = useState("ALL");
  const [risk, setRisk] = useState("ALL");
  const [investMode, setInvestMode] = useState<InvestMode>("short");

  useEffect(() => {
    setLoading(true);
    setError(null);
    api<{ results: ScannerRow[] }>(`/api/ai/scanner?limit=25&mode=${investMode}`)
      .then((d) => setRows(d.results || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [investMode]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (signal !== "ALL" && r.signal !== signal) return false;
      if (risk !== "ALL" && r.risk !== risk) return false;
      return true;
    });
  }, [rows, signal, risk]);

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">AI Coin Scanner</h1>
        <p className="text-sm text-[var(--muted)]">
          AI scans many coins for you — pick Short-term or Long-term, then use
          BUY/SELL rows with suggested entry, target, and stop. No manual chart
          reading required.
        </p>
      </div>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
        <div className="inline-flex rounded-md border border-[var(--border)] p-0.5">
          <button
            type="button"
            onClick={() => setInvestMode("short")}
            className={`rounded px-3 py-2 text-sm font-medium ${
              investMode === "short"
                ? "bg-[var(--accent)] text-black"
                : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            Short-term
          </button>
          <button
            type="button"
            onClick={() => setInvestMode("long")}
            className={`rounded px-3 py-2 text-sm font-medium ${
              investMode === "long"
                ? "bg-[var(--accent)] text-black"
                : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
            }`}
          >
            Long-term
          </button>
        </div>
        <select
          value={signal}
          onChange={(e) => setSignal(e.target.value)}
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm sm:w-auto"
        >
          <option value="ALL">All signals</option>
          <option value="BUY">BUY</option>
          <option value="SELL">SELL</option>
          <option value="HOLD">HOLD</option>
          <option value="WAIT">WAIT</option>
        </select>
        <select
          value={risk}
          onChange={(e) => setRisk(e.target.value)}
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm sm:w-auto"
        >
          <option value="ALL">All risk</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
        </select>
      </div>
      {loading && <div className="text-[var(--muted)]">Scanning markets…</div>}
      {error && <div className="text-[var(--danger)]">{error}</div>}
      <div className="panel overflow-x-auto rounded-lg">
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2 text-left">Coin</th>
              <th className="px-3 py-2 text-left">Signal</th>
              <th className="px-3 py-2 text-left">Horizon</th>
              <th className="px-3 py-2 text-left">Entry</th>
              <th className="px-3 py-2 text-left">Target</th>
              <th className="px-3 py-2 text-left">Stop</th>
              <th className="px-3 py-2 text-left">Confidence</th>
              <th className="px-3 py-2 text-left">Risk</th>
              <th className="px-3 py-2 text-left">24h</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const actionable =
                (r.signal === "BUY" || r.signal === "SELL") &&
                r.entryLow != null &&
                r.targetPrice != null &&
                r.stopLoss != null;
              return (
                <tr key={r.pair} className="border-b border-[var(--border)]">
                  <td className="px-3 py-2">
                    <Link
                      href={`/analysis?pair=${encodeURIComponent(r.pair)}`}
                      className="text-[var(--accent)]"
                    >
                      {r.symbol}
                    </Link>
                    <div className="text-xs text-[var(--muted)]">
                      {formatPrice(r.lastPrice)}
                    </div>
                  </td>
                  <td
                    className={`px-3 py-2 font-semibold ${
                      r.signal === "BUY"
                        ? "positive"
                        : r.signal === "SELL"
                          ? "negative"
                          : ""
                    }`}
                  >
                    {r.signal}
                  </td>
                  <td className="px-3 py-2 text-[var(--muted)]">
                    {r.timeframe || (investMode === "long" ? "30d" : "1h")}
                  </td>
                  <td className="px-3 py-2">
                    {actionable
                      ? `${formatPrice(r.entryLow)}–${formatPrice(r.entryHigh)}`
                      : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {actionable ? formatPrice(r.targetPrice) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {actionable ? formatPrice(r.stopLoss) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {(r.confidence * 100).toFixed(0)}%
                  </td>
                  <td className="px-3 py-2">{r.risk}</td>
                  <td
                    className={`px-3 py-2 ${
                      r.change24h >= 0 ? "positive" : "negative"
                    }`}
                  >
                    {formatPct(r.change24h)}
                    <div className="text-xs text-[var(--muted)]">
                      Vol {formatCompact(r.volume24h)}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
