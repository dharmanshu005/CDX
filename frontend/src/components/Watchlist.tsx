"use client";

import { useMemo, useState } from "react";
import type { MarketVenue, Ticker } from "@/lib/types";
import { cn, formatPct, formatPrice } from "@/lib/utils";

export type QuoteFilter = "USDT" | "INR";

export function Watchlist({
  tickers,
  selectedPair,
  onSelect,
  quote,
  onQuoteChange,
  venue,
  onVenueChange,
}: {
  tickers: Ticker[];
  selectedPair: string;
  onSelect: (pair: string) => void;
  quote: QuoteFilter;
  onQuoteChange: (q: QuoteFilter) => void;
  venue: MarketVenue;
  onVenueChange: (v: MarketVenue) => void;
}) {
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const term = q.trim().toUpperCase();
    const byQuote =
      venue === "futures"
        ? tickers
        : tickers.filter((t) =>
            quote === "USDT" ? t.pair.includes("_USDT") : t.pair.includes("_INR")
          );
    const searched = term
      ? byQuote.filter(
          (t) =>
            t.symbol.toUpperCase().includes(term) ||
            t.pair.toUpperCase().includes(term) ||
            t.market.toUpperCase().includes(term)
        )
      : byQuote;
    return [...searched]
      .sort((a, b) => b.volume24h - a.volume24h)
      .slice(0, term ? 250 : 120);
  }, [tickers, q, quote, venue]);

  const gainers = useMemo(
    () => [...filtered].sort((a, b) => b.change24h - a.change24h).slice(0, 5),
    [filtered]
  );
  const losers = useMemo(
    () => [...filtered].sort((a, b) => a.change24h - b.change24h).slice(0, 5),
    [filtered]
  );

  return (
    <aside className="panel flex h-full max-h-[100dvh] min-h-0 flex-col overflow-hidden rounded-lg">
      <div className="shrink-0 border-b border-[var(--border)] p-3">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          Watchlist
        </div>
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-md border border-[var(--border)] p-0.5">
          {(["futures", "spot"] as MarketVenue[]).map((option) => (
            <button
              key={option}
              onClick={() => onVenueChange(option)}
              className={cn(
                "rounded px-2 py-1 text-xs font-medium",
                venue === option
                  ? "bg-[var(--accent)] text-black"
                  : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
              )}
            >
              {option === "futures" ? "Futures" : "Spot"}
            </button>
          ))}
        </div>
        {venue === "spot" ? (
          <div className="mb-2 grid grid-cols-2 gap-1 rounded-md border border-[var(--border)] p-0.5">
            {(["USDT", "INR"] as QuoteFilter[]).map((option) => (
              <button
                key={option}
                onClick={() => onQuoteChange(option)}
                className={cn(
                  "rounded px-2 py-1 text-xs font-medium",
                  quote === option
                    ? "bg-[var(--accent)] text-black"
                    : "text-[var(--muted)] hover:bg-[var(--bg-elevated)]"
                )}
                title={
                  option === "USDT"
                    ? "USDT quoted spot pairs"
                    : "INR quoted spot pairs"
                }
              >
                {option === "USDT" ? "USDT pairs" : "INR pairs"}
              </button>
            ))}
          </div>
        ) : (
          <div className="mb-2 rounded-md border border-[var(--border)] px-2 py-1.5 text-[10px] text-[var(--muted)]">
            CoinDCX Futures (USDT-M). Same contracts as INR-M market data —
            includes pairs like BSB that are futures-only.
          </div>
        )}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search e.g. BSB, H, BTC"
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
        />
        <div className="mt-1 text-[10px] text-[var(--muted)]">
          {venue === "futures" ? "Futures" : "Spot"} · showing {filtered.length}{" "}
          pairs
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {filtered.map((t) => (
          <button
            key={t.pair}
            onClick={() => onSelect(t.pair)}
            className={cn(
              "flex w-full items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2 text-left text-sm hover:bg-[var(--bg-elevated)]",
              selectedPair === t.pair && "bg-[var(--bg-elevated)]"
            )}
          >
            <div>
              <div className="font-medium">
                {t.symbol}/{venue === "futures" ? "USDT" : quote}
              </div>
              <div className="text-xs text-[var(--muted)]">{t.pair}</div>
            </div>
            <div className="text-right">
              <div>{formatPrice(t.lastPrice)}</div>
              <div className={t.change24h >= 0 ? "positive text-xs" : "negative text-xs"}>
                {formatPct(t.change24h)}
              </div>
            </div>
          </button>
        ))}
        {!filtered.length && (
          <div className="p-3 text-sm text-[var(--muted)]">No pairs matched.</div>
        )}
      </div>
      <div className="border-t border-[var(--border)] p-3 text-xs">
        <div className="mb-1 font-semibold text-[var(--muted)]">Top gainers</div>
        {gainers.map((t) => (
          <div key={`g-${t.pair}`} className="flex justify-between py-0.5">
            <span>{t.symbol}</span>
            <span className="positive">{formatPct(t.change24h)}</span>
          </div>
        ))}
        <div className="mb-1 mt-2 font-semibold text-[var(--muted)]">Top losers</div>
        {losers.map((t) => (
          <div key={`l-${t.pair}`} className="flex justify-between py-0.5">
            <span>{t.symbol}</span>
            <span className="negative">{formatPct(t.change24h)}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}
