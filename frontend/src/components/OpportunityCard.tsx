"use client";

import {
  aiScore,
  entryLabel,
  signalBadge,
  type ScannerRow,
} from "@/lib/analysisView";
import type { AiPrediction } from "@/lib/types";
import { cn, formatPrice } from "@/lib/utils";

export function OpportunityCard({
  row,
  detail,
  expanded,
  onOpen,
}: {
  row: ScannerRow;
  detail?: AiPrediction | null;
  expanded?: boolean;
  onOpen: () => void;
}) {
  const badge = signalBadge(row.signal);
  const score = aiScore(row.confidence);
  const toneClass =
    badge.tone === "buy"
      ? "text-[var(--buy)] border-[rgba(34,197,94,0.35)] bg-[rgba(34,197,94,0.12)]"
      : badge.tone === "sell"
        ? "text-[var(--sell)] border-[rgba(239,68,68,0.35)] bg-[rgba(239,68,68,0.12)]"
        : "text-[var(--muted)] border-[var(--border)] bg-[var(--bg)]";

  const setup = detail || {
    entryLow: row.entryLow ?? null,
    entryHigh: row.entryHigh ?? null,
    targetPrice: row.targetPrice ?? null,
    stopLoss: row.stopLoss ?? null,
    target2: null as number | null,
    signal: row.signal,
    reasoning: "",
  };
  const actionable =
    (setup.signal === "BUY" || setup.signal === "SELL") &&
    setup.entryLow != null &&
    setup.targetPrice != null &&
    setup.stopLoss != null;

  return (
    <article className="panel rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{row.symbol} / USDT</div>
          <div className="mt-1 text-xl font-semibold">
            ${formatPrice(row.lastPrice)}
          </div>
        </div>
        <div className="text-right">
          <span
            className={cn(
              "inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide",
              toneClass
            )}
          >
            {badge.label}
          </span>
          <div className="mt-1 text-xs text-[var(--muted)]">
            AI Score {score}/100
            {row.timeframe ? ` · ${row.timeframe}` : ""}
          </div>
        </div>
      </div>

      {actionable ? (
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <Mini
            label="Entry (open)"
            value={
              detail
                ? entryLabel(detail)
                : setup.entryLow != null && setup.entryHigh != null
                  ? `${formatPrice(setup.entryLow)}–${formatPrice(setup.entryHigh)}`
                  : "—"
            }
          />
          <Mini
            label="Stop Loss"
            value={formatPrice(setup.stopLoss)}
            tone="sell"
          />
          <Mini
            label="Target (close)"
            value={formatPrice(setup.targetPrice)}
            tone="buy"
          />
          <Mini
            label="Risk"
            value={row.risk}
          />
        </div>
      ) : (
        <p className="mt-3 text-xs text-[var(--warning)]">
          No open/close levels — wait for a clearer BUY/SELL.
        </p>
      )}

      {expanded && detail?.reasoning ? (
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          {detail.reasoning}
        </p>
      ) : (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Confidence {(row.confidence * 100).toFixed(0)}% · {row.trend}
          {row.investMode === "long" ? " · long-term" : " · short-term"}
        </p>
      )}

      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "mt-4 w-full rounded-lg border px-3 py-2.5 text-sm font-medium transition hover:bg-[var(--bg-elevated)]",
          badge.tone === "buy"
            ? "border-[rgba(34,197,94,0.4)] text-[var(--buy)]"
            : badge.tone === "sell"
              ? "border-[rgba(239,68,68,0.4)] text-[var(--sell)]"
              : "border-[var(--border)] text-[var(--muted)]"
        )}
      >
        View Full Analysis
      </button>
    </article>
  );
}

function Mini({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "buy" | "sell";
}) {
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2">
      <div className="text-[10px] uppercase text-[var(--muted)]">{label}</div>
      <div
        className={cn(
          "mt-0.5 text-sm font-medium",
          tone === "buy" && "positive",
          tone === "sell" && "negative"
        )}
      >
        {value}
      </div>
    </div>
  );
}
