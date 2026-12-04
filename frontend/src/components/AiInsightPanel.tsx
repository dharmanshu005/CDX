"use client";

import type { AiPrediction, AnalysisWindow, SupportingPrediction } from "@/lib/types";
import { formatPct, formatPrice } from "@/lib/utils";
import { FutureHorizons } from "./FutureHorizons";

export function AiInsightPanel({
  prediction,
  loading,
  onRefresh,
  onResetLock,
  resetting,
  analysisWindow,
}: {
  prediction: AiPrediction | null;
  loading: boolean;
  onRefresh: () => void;
  onResetLock?: () => void;
  resetting?: boolean;
  analysisWindow?: AnalysisWindow | null;
}) {
  const windowInfo = analysisWindow || prediction?.analysisWindow;
  const supporting = prediction?.supportingPredictions || [];
  const agree = prediction?.enginesAgree;
  const agreement = prediction?.agreement;
  const hasLevels =
    !!prediction &&
    prediction.entryLow != null &&
    prediction.targetPrice != null &&
    prediction.stopLoss != null;

  return (
    <section className="panel fade-in relative isolate rounded-lg p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            AI Market Insight
          </div>
          <div className="text-sm text-[var(--muted)]">
            {windowInfo?.investModeLabel || "Auto chart analysis"} · predicts
            BUY / SELL / HOLD — does not place orders
          </div>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="rounded-md border border-[var(--border)] px-2 py-1 text-xs hover:bg-[var(--bg-elevated)] disabled:opacity-50"
        >
          {loading ? "Analyzing…" : "Refresh"}
        </button>
      </div>

      {windowInfo && (
        <div className="mb-3 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
          <div className="font-semibold uppercase tracking-wide text-[var(--text)]">
            Prediction window
          </div>
          <div className="mt-1 leading-relaxed">
            <span className="text-[var(--text)]">
              {windowInfo.investModeLabel
                ? `${windowInfo.investModeLabel} · `
                : ""}
              {windowInfo.horizonLabel}
            </span>
            {" · "}
            Analyzed{" "}
            <span className="text-[var(--text)]">{windowInfo.lookbackLabel}</span>
          </div>
          <div className="mt-1 opacity-80">
            {windowInfo.lookbackStart.slice(0, 10)} →{" "}
            {windowInfo.lookbackEnd.slice(0, 10)}
            {" · "}
            Suggested open/close only when both engines agree on BUY or SELL
          </div>
        </div>
      )}

      {!prediction ? (
        <div className="text-sm text-[var(--muted)]">
          {loading
            ? "AI is reading ~1 year of chart structure + timing candles…"
            : "No insight yet."}
        </div>
      ) : (
        <div className="space-y-3">
          {supporting.length >= 2 && (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {supporting.length > 2
                    ? "All-graph AI predictions (1m–1Y)"
                    : "Two supporting AI predictions"}
                </div>
                <AgreementBadge agree={agree} agreement={agreement} />
              </div>
              <div
                className={`grid grid-cols-2 gap-2 sm:grid-cols-3 ${
                  supporting.length >= 6 ? "lg:grid-cols-3 xl:grid-cols-5" : ""
                }`}
              >
                {supporting.map((eng) => (
                  <EngineCard key={eng.name} eng={eng} />
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
            <Metric
              label="Consensus signal"
              value={prediction.signal}
              accent={
                prediction.signal === "BUY"
                  ? "positive"
                  : prediction.signal === "SELL"
                    ? "negative"
                    : ""
              }
            />
            <Metric label="Trend" value={prediction.trend} />
            <Metric
              label="Confidence"
              value={`${(prediction.confidence * 100).toFixed(0)}%`}
            />
            <Metric label="Risk" value={prediction.risk} />
          </div>

          {hasLevels ? (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Opening &amp; closing prices
                </div>
                <span
                  className={
                    prediction.setupConfirmed
                      ? "rounded-full border border-[rgba(34,197,94,0.35)] bg-[rgba(34,197,94,0.12)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--buy)]"
                      : "rounded-full border border-[rgba(240,180,41,0.35)] bg-[rgba(240,180,41,0.1)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--warning)]"
                  }
                >
                  {prediction.setupConfirmed
                    ? "Confirmed"
                    : `Provisional ${prediction.setupSide || ""}`}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Metric
                  label="Opening (entry)"
                  value={`${formatPrice(prediction.entryLow)} – ${formatPrice(prediction.entryHigh)}`}
                />
                <Metric
                  label="Closing target"
                  value={formatPrice(prediction.targetPrice)}
                  accent="positive"
                />
                <Metric
                  label="Close T2"
                  value={formatPrice(prediction.target2 ?? null)}
                  accent="positive"
                />
                <Metric
                  label="Stop"
                  value={formatPrice(prediction.stopLoss)}
                  accent="negative"
                />
              </div>
              <p className="mt-2 text-[11px] text-[var(--muted)]">
                Levels from ATR + support/resistance. Analytical only, not
                guaranteed.
              </p>
            </div>
          ) : (
            <div className="rounded-md border border-[rgba(240,180,41,0.35)] bg-[rgba(240,180,41,0.08)] px-3 py-2 text-xs text-[var(--warning)]">
              Not enough candle history yet for opening and closing prices.
            </div>
          )}

          <FutureHorizons
            horizons={prediction.futureHorizons}
            onResetLock={onResetLock}
            resetting={resetting}
          />

          <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-sm">
            <div className="mb-1 text-xs uppercase text-[var(--muted)]">
              Explanation
            </div>
            <p className="break-words leading-relaxed">{prediction.reasoning}</p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-[var(--muted)]">
              <span>Model {prediction.modelVersion}</span>
              <span>Quality: {prediction.dataQuality}</span>
              <span>Horizon {prediction.timeframe}</span>
              <span>
                Bull / Bear{" "}
                {(prediction.bullishProbability * 100).toFixed(0)}% /{" "}
                {(prediction.bearishProbability * 100).toFixed(0)}%
              </span>
              {prediction.expectedReturn != null && (
                <span>Expected move: {formatPct(prediction.expectedReturn)}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function AgreementBadge({
  agree,
  agreement,
}: {
  agree?: boolean;
  agreement?: string;
}) {
  if (agreement === "agree" || agree) {
    return (
      <span className="rounded-full border border-[rgba(34,197,94,0.35)] bg-[rgba(34,197,94,0.12)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--buy)]">
        Engines agree
      </span>
    );
  }
  if (agreement === "disagree") {
    return (
      <span className="rounded-full border border-[rgba(240,180,41,0.35)] bg-[rgba(240,180,41,0.1)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--warning)]">
        Engines disagree · wait
      </span>
    );
  }
  return null;
}

function EngineCard({ eng }: { eng: SupportingPrediction }) {
  const accent =
    eng.signal === "BUY"
      ? "positive"
      : eng.signal === "SELL"
        ? "negative"
        : "";
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-[var(--muted)]">
        {eng.label}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className={`text-sm font-semibold ${accent}`}>{eng.signal}</span>
        <span className="text-xs text-[var(--muted)]">
          {(eng.confidence * 100).toFixed(0)}% · {eng.trend}
        </span>
      </div>
      <div className="mt-1 text-[10px] text-[var(--muted)]">
        {eng.candleCount} bars · {eng.dataQuality}
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2">
      <div className="text-[10px] uppercase tracking-wide text-[var(--muted)]">
        {label}
      </div>
      <div className={`mt-1 text-sm font-semibold ${accent || ""}`}>{value}</div>
    </div>
  );
}
