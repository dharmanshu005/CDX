"use client";

import type { AiPrediction, SupportingPrediction } from "@/lib/types";
import {
  aiScore,
  coindcxTradeUrl,
  entryLabel,
  indicatorRows,
  rationaleBullets,
  signalBadge,
  type Sentiment,
} from "@/lib/analysisView";
import { cn, formatPrice } from "@/lib/utils";
import { FutureHorizons } from "./FutureHorizons";

export function AnalysisDetailCard({
  prediction,
  venue = "futures",
  onResetLock,
  resetting,
}: {
  prediction: AiPrediction;
  venue?: "futures" | "spot";
  onResetLock?: () => void;
  resetting?: boolean;
}) {
  const badge = signalBadge(prediction.signal);
  const score = aiScore(prediction.confidence);
  const rows = indicatorRows(prediction);
  const bullets = rationaleBullets(prediction);
  const supporting = prediction.supportingPredictions || [];
  const toneClass =
    badge.tone === "buy"
      ? "text-[var(--buy)] border-[rgba(34,197,94,0.35)] bg-[rgba(34,197,94,0.12)]"
      : badge.tone === "sell"
        ? "text-[var(--sell)] border-[rgba(239,68,68,0.35)] bg-[rgba(239,68,68,0.12)]"
        : "text-[var(--muted)] border-[var(--border)] bg-[var(--bg)]";
  const barClass =
    badge.tone === "buy"
      ? "bg-[var(--buy)]"
      : badge.tone === "sell"
        ? "bg-[var(--sell)]"
        : "bg-[var(--accent)]";
  const tradeUrl = coindcxTradeUrl(prediction.pair, venue);

  return (
    <section className="panel fade-in space-y-5 rounded-xl p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold sm:text-2xl">
            {prediction.symbol} / USDT
          </h2>
          <div className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            ${formatPrice(prediction.currentPrice)}
          </div>
          <div className="mt-1 text-xs text-[var(--muted)]">
            {prediction.symbol === "BTC" ? "Bitcoin" : prediction.symbol} ·{" "}
            {venue === "futures" ? "Futures" : "Spot"} · {prediction.timeframe} ·{" "}
            {prediction.modelVersion}
          </div>
        </div>
        <span
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wide",
            toneClass
          )}
        >
          {badge.label}
        </span>
      </div>

      {prediction.analysisWindow && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
          <div className="font-semibold uppercase tracking-wide text-[var(--text)]">
            Data window for this prediction
          </div>
          <p className="mt-1 leading-relaxed">
            <span className="text-[var(--text)]">
              {prediction.analysisWindow.horizonLabel}
            </span>
            {" · "}
            Analyzing{" "}
            <span className="text-[var(--text)]">
              {prediction.analysisWindow.lookbackLabel}
            </span>
          </p>
          <p className="mt-1 opacity-80">
            {prediction.analysisWindow.lookbackStart.slice(0, 10)} →{" "}
            {prediction.analysisWindow.lookbackEnd.slice(0, 10)}
            {prediction.analysisWindow.mode === "consensus"
              ? " · Dual-engine: 1Y daily structure + short-term timing"
              : ` · ${prediction.analysisWindow.candleCount}× ${prediction.analysisWindow.candleInterval} bars`}
          </p>
        </div>
      )}

      {supporting.length >= 2 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              {supporting.length > 2
                ? "All-graph AI predictions (1m–1Y)"
                : "Two supporting AI predictions"}
            </div>
            {prediction.enginesAgree || prediction.agreement === "agree" ? (
              <span className="rounded-full border border-[rgba(34,197,94,0.35)] bg-[rgba(34,197,94,0.12)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--buy)]">
                Engines agree
              </span>
            ) : prediction.agreement === "disagree" ? (
              <span className="rounded-full border border-[rgba(240,180,41,0.35)] bg-[rgba(240,180,41,0.1)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--warning)]">
                Engines disagree · wait
              </span>
            ) : null}
          </div>
          <div
            className={`grid grid-cols-2 gap-2 sm:grid-cols-3 ${
              supporting.length >= 6 ? "lg:grid-cols-3 xl:grid-cols-5" : ""
            }`}
          >
            {supporting.map((eng) => (
              <SupportingEngineCard key={eng.name} eng={eng} />
            ))}
          </div>
          <p className="mt-2 text-[11px] text-[var(--muted)]">
            Every chart for this coin is analyzed. Near-term charts vote the
            consensus trade; future 5m/15m/1h BUY/SELL and targets use the full
            1m–1Y stack.
          </p>
        </div>
      )}

      <div>
        <div className="mb-1 flex items-end justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Consensus prediction
          </div>
          <div
            className={cn(
              "text-lg font-semibold",
              badge.tone === "buy"
                ? "positive"
                : badge.tone === "sell"
                  ? "negative"
                  : ""
            )}
          >
            {score}/100
          </div>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className={cn("h-full rounded-full transition-all", barClass)}
            style={{ width: `${score}%` }}
          />
        </div>
        <p className="mt-2 text-[11px] text-[var(--muted)]">
          Model confidence score — not a guaranteed probability of profit.
        </p>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Opening &amp; closing prices
          </div>
          {prediction.entryLow != null && prediction.targetPrice != null ? (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                prediction.setupConfirmed
                  ? "border-[rgba(34,197,94,0.35)] bg-[rgba(34,197,94,0.12)] text-[var(--buy)]"
                  : "border-[rgba(240,180,41,0.35)] bg-[rgba(240,180,41,0.1)] text-[var(--warning)]"
              )}
            >
              {prediction.setupConfirmed
                ? "Confirmed setup"
                : `Provisional ${prediction.setupSide || "bias"}`}
            </span>
          ) : null}
        </div>
        {prediction.entryLow != null &&
        prediction.targetPrice != null &&
        prediction.stopLoss != null ? (
          <>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <SetupCell
                label="Opening (entry zone)"
                value={entryLabel(prediction)}
              />
              <SetupCell
                label="Stop Loss"
                value={formatPrice(prediction.stopLoss)}
                tone="sell"
              />
              <SetupCell
                label="Closing target 1"
                value={formatPrice(prediction.targetPrice)}
                tone="buy"
              />
              <SetupCell
                label="Closing target 2 (can go higher)"
                value={formatPrice(prediction.target2 ?? null)}
                tone={prediction.target2 != null ? "buy" : undefined}
              />
            </div>
            <p className="mt-2 text-[11px] text-[var(--muted)]">
              Levels from ATR + support/resistance on the consensus setup.
              {!prediction.setupConfirmed
                ? ` Follows ${prediction.setupSide || "market"} bias until engines fully agree.`
                : ""}{" "}
              Analytical only — not guaranteed.
            </p>
          </>
        ) : (
          <p className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
            Not enough candle history to suggest opening and closing prices yet.
          </p>
        )}
      </div>

      <FutureHorizons
        horizons={prediction.futureHorizons}
        onResetLock={onResetLock}
        resetting={resetting}
      />

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          Technical indicators
        </div>
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
            >
              <span className="text-[var(--muted)]">{row.label}</span>
              <div className="flex items-center gap-2">
                <span className="font-medium">{row.value}</span>
                <SentimentPill sentiment={row.sentiment} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
          Why AI recommends this
        </div>
        <ul className="space-y-1.5 text-sm text-[var(--text)]">
          {bullets.map((b) => (
            <li key={b} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
              <span className="leading-relaxed">{b}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-lg border border-[rgba(240,180,41,0.35)] bg-[rgba(240,180,41,0.08)] px-3 py-2 text-xs text-[var(--warning)]">
        Predictions can fail. Check liquidity, volatility, funding rates and
        liquidation risk before trading.
      </div>

      <a
        href={tradeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "flex w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-semibold transition",
          badge.tone === "sell"
            ? "bg-[var(--sell)] text-white hover:opacity-90"
            : "bg-[var(--buy)] text-black hover:opacity-90"
        )}
      >
        Open CoinDCX Trading
      </a>
      <p className="text-center text-[11px] text-[var(--muted)]">
        Button opens CoinDCX. SignalDesk does not execute trades.
      </p>
    </section>
  );
}

function SetupCell({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "buy" | "sell";
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-[var(--muted)]">
        {label}
      </div>
      <div
        className={cn(
          "mt-1 font-semibold",
          tone === "buy" && "positive",
          tone === "sell" && "negative"
        )}
      >
        {value}
      </div>
    </div>
  );
}

function SupportingEngineCard({ eng }: { eng: SupportingPrediction }) {
  const badge = signalBadge(eng.signal);
  const toneClass =
    badge.tone === "buy"
      ? "text-[var(--buy)]"
      : badge.tone === "sell"
        ? "text-[var(--sell)]"
        : "text-[var(--muted)]";
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
      <div className="text-[10px] uppercase tracking-wide text-[var(--muted)]">
        {eng.label}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className={cn("text-sm font-semibold", toneClass)}>{eng.signal}</span>
        <span className="text-xs text-[var(--muted)]">
          {(eng.confidence * 100).toFixed(0)}% · {eng.trend}
        </span>
      </div>
      <div className="mt-1 text-[10px] text-[var(--muted)]">
        {eng.candleCount} bars · quality {eng.dataQuality}
      </div>
    </div>
  );
}

function SentimentPill({ sentiment }: { sentiment: Sentiment }) {
  const cls =
    sentiment === "Bullish"
      ? "text-[var(--buy)] bg-[rgba(34,197,94,0.12)]"
      : sentiment === "Bearish"
        ? "text-[var(--sell)] bg-[rgba(239,68,68,0.12)]"
        : "text-[var(--muted)] bg-[var(--bg-elevated)]";
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", cls)}>
      {sentiment}
    </span>
  );
}
