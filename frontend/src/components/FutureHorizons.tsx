"use client";

import type { FutureHorizonForecast } from "@/lib/types";
import { formatPrice } from "@/lib/utils";

export function FutureHorizons({
  horizons,
  onResetLock,
  resetting,
}: {
  horizons?: FutureHorizonForecast[] | null;
  onResetLock?: () => void;
  resetting?: boolean;
}) {
  if (!horizons?.length) return null;

  const oneHour = horizons.find((h) => h.horizon === "1h");

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)] sm:text-xs">
            Future prediction — next 5m / 15m / 1h / 24h
          </div>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            <span className="text-[var(--text)]">Next 1 hour</span> reads
            CoinDCX <span className="text-[var(--text)]">last 4 hours</span>{" "}
            support/resistance, then locks BUY/SELL + targets for{" "}
            <span className="text-[var(--text)]">1 hour</span>. Use Reset to
            recompute the same way. Analytical only — not guaranteed.
          </p>
        </div>
        {onResetLock && (
          <button
            type="button"
            onClick={onResetLock}
            disabled={resetting}
            className="shrink-0 rounded-md border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            {resetting ? "Resetting…" : "Reset 1h prediction"}
          </button>
        )}
      </div>

      {oneHour?.lockedUntil && (
        <div className="mb-2 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[11px] text-[var(--muted)]">
          Locked until{" "}
          <span className="text-[var(--text)]">
            {oneHour.lockedUntil.replace("T", " ").replace("Z", " UTC")}
          </span>
          {oneHour.support != null && oneHour.resistance != null && (
            <>
              {" "}
              · 4h S/R{" "}
              <span className="text-[var(--text)]">
                {formatPrice(oneHour.support)} – {formatPrice(oneHour.resistance)}
              </span>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {horizons.map((h) => (
          <HorizonCard key={h.horizon} h={h} />
        ))}
      </div>
    </div>
  );
}

function HorizonCard({ h }: { h: FutureHorizonForecast }) {
  const accent =
    h.signal === "BUY"
      ? "positive"
      : h.signal === "SELL"
        ? "negative"
        : "";
  const move =
    h.expectedMovePct == null
      ? "—"
      : `${h.expectedMovePct >= 0 ? "+" : ""}${h.expectedMovePct.toFixed(2)}%`;
  const moveTone =
    (h.expectedMovePct || 0) > 0
      ? "positive"
      : (h.expectedMovePct || 0) < 0
        ? "negative"
        : "";

  const is1h = h.horizon === "1h";

  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            {h.label}
          </div>
          <div className={`mt-0.5 text-sm font-semibold ${accent}`}>
            {h.signal}
          </div>
          {is1h && (
            <div className="mt-0.5 text-[10px] text-[var(--muted)]">
              Last 4h S/R · locked 1h
            </div>
          )}
        </div>
        <div className="text-right text-[10px] text-[var(--muted)]">
          {(h.confidence * 100).toFixed(0)}% · {h.trend}
        </div>
      </div>

      {h.dataQuality === "insufficient" ? (
        <p className="mt-2 text-[11px] text-[var(--warning)]">
          {h.summary || "Need more candles for this window."}
        </p>
      ) : (
        <div className="mt-2 space-y-1.5 text-[11px]">
          <Row
            label="Projected"
            value={`${formatPrice(h.projectedPrice)} (${move})`}
            accent={moveTone}
          />
          <Row
            label="Opening entry"
            value={
              h.entryLow != null && h.entryHigh != null
                ? `${formatPrice(h.entryLow)} – ${formatPrice(h.entryHigh)}`
                : "—"
            }
          />
          <Row
            label="Target 1"
            value={formatPrice(h.targetPrice)}
            accent="positive"
          />
          <Row
            label="Target 2"
            value={formatPrice(h.target2 ?? null)}
            accent="positive"
          />
          <Row
            label="Stop"
            value={formatPrice(h.stopLoss)}
            accent="negative"
          />
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[var(--muted)]">{label}</span>
      <span className={`font-medium ${accent || ""}`}>{value}</span>
    </div>
  );
}
