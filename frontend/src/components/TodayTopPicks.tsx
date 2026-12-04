"use client";

import type { ScannerRow } from "@/lib/analysisView";
import { cn, formatPct, formatPrice } from "@/lib/utils";

export function TodayTopPicks({
  buys,
  sells,
  loading,
  onOpen,
  selectedPair,
}: {
  buys: ScannerRow[];
  sells: ScannerRow[];
  loading?: boolean;
  onOpen: (pair: string) => void;
  selectedPair?: string;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
          Today&apos;s AI top picks
        </h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Top 5 BUY and top 5 SELL from trend analysis across scanned coins
          (confidence + recent move). Analytical only — not trade execution.
        </p>
      </div>

      {loading && !buys.length && !sells.length ? (
        <div className="text-sm text-[var(--muted)]">Scanning today&apos;s setups…</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <PickColumn
            title="Top 5 to BUY today"
            tone="buy"
            rows={buys}
            empty="No clear BUY setups in this scan yet."
            onOpen={onOpen}
            selectedPair={selectedPair}
          />
          <PickColumn
            title="Top 5 to SELL today"
            tone="sell"
            rows={sells}
            empty="No clear SELL setups in this scan yet."
            onOpen={onOpen}
            selectedPair={selectedPair}
          />
        </div>
      )}
    </section>
  );
}

function PickColumn({
  title,
  tone,
  rows,
  empty,
  onOpen,
  selectedPair,
}: {
  title: string;
  tone: "buy" | "sell";
  rows: ScannerRow[];
  empty: string;
  onOpen: (pair: string) => void;
  selectedPair?: string;
}) {
  return (
    <div className="panel rounded-xl p-3 sm:p-4">
      <div
        className={cn(
          "text-xs font-semibold uppercase tracking-wide",
          tone === "buy" ? "positive" : "negative"
        )}
      >
        {title}
      </div>
      {!rows.length ? (
        <p className="mt-3 text-sm text-[var(--muted)]">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border)]">
          {rows.map((row, i) => (
            <li key={row.pair}>
              <button
                type="button"
                onClick={() => onOpen(row.pair)}
                className={cn(
                  "flex w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]",
                  selectedPair === row.pair && "bg-[var(--bg-elevated)]"
                )}
              >
                <span className="w-5 shrink-0 text-xs text-[var(--muted)]">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">
                    {row.symbol}
                    <span className="ml-1 font-normal text-[var(--muted)]">
                      / USDT
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--muted)]">
                    {row.trend} · {(Number(row.confidence || 0) * 100).toFixed(0)}%
                    conf
                    {row.targetPrice != null
                      ? ` · tgt ${formatPrice(row.targetPrice)}`
                      : ""}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-sm font-medium">
                    ${formatPrice(row.lastPrice)}
                  </div>
                  <div
                    className={cn(
                      "text-[11px]",
                      (row.change24h || 0) >= 0 ? "positive" : "negative"
                    )}
                  >
                    {formatPct(row.change24h)}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
