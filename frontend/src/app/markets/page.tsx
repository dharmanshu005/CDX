"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { MarketMode, Ticker } from "@/lib/types";
import { formatCompact, formatPct, formatPrice } from "@/lib/utils";

export default function MarketsPage() {
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [mode, setMode] = useState<MarketMode | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"volume" | "change" | "price">("volume");

  useEffect(() => {
    api<{ tickers: Ticker[]; mode: MarketMode }>("/api/market/tickers")
      .then((d) => {
        setTickers(d.tickers.filter((t) => t.pair.includes("_USDT")));
        setMode(d.mode);
      })
      .catch(console.error);
  }, []);

  const rows = useMemo(() => {
    let list = tickers;
    if (q.trim()) {
      const t = q.toUpperCase();
      list = list.filter((x) => x.symbol.includes(t) || x.pair.includes(t));
    }
    list = [...list].sort((a, b) => {
      if (sort === "change") return b.change24h - a.change24h;
      if (sort === "price") return b.lastPrice - a.lastPrice;
      return b.volume24h - a.volume24h;
    });
    return list.slice(0, 200);
  }, [tickers, q, sort]);

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold sm:text-2xl">Cryptocurrency Markets</h1>
          <p className="text-sm text-[var(--muted)]">
            Public market data via {mode?.provider || "provider"}
            {mode?.demo ? " (demo)" : ""}
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter"
            className="w-full min-w-0 rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm sm:w-48"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-sm sm:w-auto"
          >
            <option value="volume">Volume</option>
            <option value="change">24h change</option>
            <option value="price">Price</option>
          </select>
        </div>
      </div>
      <div className="panel overflow-x-auto rounded-lg">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2">Pair</th>
              <th className="px-3 py-2">Price</th>
              <th className="px-3 py-2">24h</th>
              <th className="px-3 py-2">High</th>
              <th className="px-3 py-2">Low</th>
              <th className="px-3 py-2">Volume</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.pair} className="border-b border-[var(--border)] hover:bg-[var(--bg-elevated)]">
                <td className="px-3 py-2">
                  <Link href={`/analysis?pair=${encodeURIComponent(t.pair)}`} className="font-medium text-[var(--accent)]">
                    {t.symbol}/USDT
                  </Link>
                </td>
                <td className="px-3 py-2">{formatPrice(t.lastPrice)}</td>
                <td className={`px-3 py-2 ${t.change24h >= 0 ? "positive" : "negative"}`}>
                  {formatPct(t.change24h)}
                </td>
                <td className="px-3 py-2">{formatPrice(t.high24h)}</td>
                <td className="px-3 py-2">{formatPrice(t.low24h)}</td>
                <td className="px-3 py-2">{formatCompact(t.volume24h)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
