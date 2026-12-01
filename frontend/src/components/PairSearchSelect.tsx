"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Ticker } from "@/lib/types";
import { cn, formatPct, formatPrice } from "@/lib/utils";

export function PairSearchSelect({
  tickers,
  value,
  onSelect,
  className,
}: {
  tickers: Ticker[];
  value: string;
  onSelect: (pair: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => tickers.find((t) => t.pair === value),
    [tickers, value]
  );

  const filtered = useMemo(() => {
    const term = query.trim().toUpperCase();
    const usdt = tickers.filter((t) => t.pair.includes("_USDT"));
    const searched = term
      ? usdt.filter(
          (t) =>
            t.symbol.toUpperCase().includes(term) ||
            t.pair.toUpperCase().includes(term) ||
            (t.market || "").toUpperCase().includes(term)
        )
      : usdt;
    return [...searched]
      .sort((a, b) => b.volume24h - a.volume24h)
      .slice(0, term ? 80 : 40);
  }, [tickers, query]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div ref={rootRef} className={cn("relative min-w-0 sm:min-w-[260px]", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-panel)] px-3 py-2 text-left text-sm hover:bg-[var(--bg-elevated)]"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="min-w-0 truncate">
          <span className="font-medium">
            {selected?.symbol || value.replace(/^B-/, "").split("_")[0] || "Select pair"}
          </span>
          <span className="text-[var(--muted)]"> / USDT</span>
          <span className="ml-2 text-xs text-[var(--muted)]">{value}</span>
        </span>
        <span className="shrink-0 text-[var(--muted)]">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--bg-panel)] shadow-xl">
          <div className="border-b border-[var(--border)] p-2">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search e.g. BSB, H, BTC"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-sm outline-none focus:border-[var(--accent)]"
            />
            <div className="mt-1 text-[10px] text-[var(--muted)]">
              Showing {filtered.length} pairs · type to filter
            </div>
          </div>
          <div className="max-h-64 overflow-y-auto" role="listbox">
            {filtered.map((t) => (
              <button
                key={t.pair}
                type="button"
                role="option"
                aria-selected={t.pair === value}
                onClick={() => {
                  onSelect(t.pair);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2 text-left text-sm hover:bg-[var(--bg-elevated)]",
                  t.pair === value && "bg-[var(--bg-elevated)]"
                )}
              >
                <div className="min-w-0">
                  <div className="font-medium">
                    {t.symbol}/USDT
                  </div>
                  <div className="truncate text-xs text-[var(--muted)]">{t.pair}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div>{formatPrice(t.lastPrice)}</div>
                  <div
                    className={
                      t.change24h >= 0 ? "positive text-xs" : "negative text-xs"
                    }
                  >
                    {formatPct(t.change24h)}
                  </div>
                </div>
              </button>
            ))}
            {!filtered.length && (
              <div className="p-3 text-sm text-[var(--muted)]">No pairs matched.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
