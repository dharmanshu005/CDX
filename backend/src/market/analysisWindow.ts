/** Maps AI prediction horizon → candle size used for timing engine. */
export function candleIntervalForHorizon(tf: string): string {
  if (tf === "15m") return "1m";
  if (tf === "1h") return "15m";
  if (tf === "4h") return "1h";
  if (tf === "24h") return "1h";
  // Longer investing horizons confirm on daily bars
  if (tf === "7d" || tf === "30d" || tf === "90d") return "1d";
  return "15m";
}

/** Map dashboard chart interval to AI prediction horizon. */
export function horizonForChartInterval(
  chartInterval: string,
  mode: "short" | "long" = "short"
): string {
  if (mode === "long") {
    if (["1M", "3M", "1Y"].includes(chartInterval)) return "30d";
    return "7d";
  }
  if (["1m", "5m", "15m"].includes(chartInterval)) return "15m";
  if (["30m", "1h"].includes(chartInterval)) return "1h";
  if (chartInterval === "4h") return "4h";
  // 1d / 1w / 1M / 3M / 1Y in short mode → next-day swing
  return "24h";
}

export function horizonDisplayLabel(tf: string): string {
  if (tf === "15m") return "Next ~15 minutes";
  if (tf === "1h") return "Next ~1 hour";
  if (tf === "4h") return "Next ~4 hours";
  if (tf === "24h") return "Next ~24 hours";
  if (tf === "7d") return "Next ~1 week";
  if (tf === "30d") return "Next ~1 month";
  if (tf === "90d") return "Next ~3 months";
  return `Horizon ${tf}`;
}

const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
};

function formatDuration(ms: number): string {
  const days = ms / 86_400_000;
  if (days >= 28) {
    const months = days / 30;
    if (months >= 11) return `~${Math.round(months / 12)} year`;
    return `~${Math.round(months)} months`;
  }
  if (days >= 1.5) return `~${days.toFixed(1)} days`;
  const hours = ms / 3_600_000;
  if (hours >= 1) return `~${hours.toFixed(1)} hours`;
  return `~${Math.round(ms / 60_000)} minutes`;
}

function spanFromCandles(
  candles: Array<{ time: number }>,
  fallbackInterval: string
) {
  const first = candles[0]?.time;
  const last = candles[candles.length - 1]?.time;
  const spanMs =
    first && last && last > first
      ? last - first
      : (INTERVAL_MS[fallbackInterval] || 900_000) *
        Math.max(candles.length - 1, 1);
  const startIso = first
    ? new Date(first).toISOString()
    : new Date(Date.now() - spanMs).toISOString();
  const endIso = last ? new Date(last).toISOString() : new Date().toISOString();
  return { spanMs, startIso, endIso, count: candles.length };
}

export function buildAnalysisWindow(opts: {
  timeframe: string;
  candleInterval: string;
  candleCount: number;
  candles: Array<{ time: number }>;
}) {
  const { timeframe, candleInterval, candleCount, candles } = opts;
  const { spanMs, startIso, endIso } = spanFromCandles(candles, candleInterval);
  const lookbackLabel = `${formatDuration(spanMs)} of ${candleInterval} candles (${candleCount} bars)`;

  return {
    horizon: timeframe,
    horizonLabel: horizonDisplayLabel(timeframe),
    candleInterval,
    candleCount,
    lookbackLabel,
    lookbackStart: startIso,
    lookbackEnd: endIso,
    summary: `Prediction horizon ${timeframe}. Analyzed ${lookbackLabel} from ${startIso.slice(0, 10)} to ${endIso.slice(0, 10)}.`,
    mode: "single" as const,
  };
}

/** Dual-engine window: ~1Y daily structure + short-term timing bars. */
export function buildConsensusAnalysisWindow(opts: {
  timeframe: string;
  shortInterval: string;
  longCandles: Array<{ time: number }>;
  shortCandles: Array<{ time: number }>;
}) {
  const { timeframe, shortInterval, longCandles, shortCandles } = opts;
  const long = spanFromCandles(longCandles, "1d");
  const short = spanFromCandles(shortCandles, shortInterval);
  const lookbackLabel = `~1 year daily (${long.count} bars) + ${formatDuration(short.spanMs)} of ${shortInterval} timing (${short.count} bars)`;

  return {
    horizon: timeframe,
    horizonLabel: horizonDisplayLabel(timeframe),
    candleInterval: "1d+" + shortInterval,
    candleCount: long.count + short.count,
    lookbackLabel,
    lookbackStart: long.startIso,
    lookbackEnd: short.endIso || long.endIso,
    summary: `Dual-engine consensus. Structure: ${formatDuration(long.spanMs)} of daily candles (${long.count}). Timing: ${formatDuration(short.spanMs)} of ${shortInterval} (${short.count}). BUY/SELL only when both engines agree.`,
    mode: "consensus" as const,
    longTerm: {
      interval: "1d",
      candleCount: long.count,
      lookbackLabel: `${formatDuration(long.spanMs)} of daily candles (${long.count} bars)`,
      lookbackStart: long.startIso,
      lookbackEnd: long.endIso,
    },
    shortTerm: {
      interval: shortInterval,
      candleCount: short.count,
      lookbackLabel: `${formatDuration(short.spanMs)} of ${shortInterval} (${short.count} bars)`,
      lookbackStart: short.startIso,
      lookbackEnd: short.endIso,
    },
  };
}

/** Multi-TF window across whatever series was fetched (often 1m→1Y). */
export function buildShortStackAnalysisWindow(opts: {
  series: Array<{ interval: string; candles: Array<{ time: number }> }>;
}) {
  const parts = opts.series.map((s) => {
    const span = spanFromCandles(s.candles, s.interval);
    return {
      interval: s.interval,
      candleCount: span.count,
      lookbackLabel: `${span.count}× ${s.interval}`,
      lookbackStart: span.startIso,
      lookbackEnd: span.endIso,
      spanMs: span.spanMs,
    };
  });
  const totalBars = parts.reduce((n, p) => n + p.candleCount, 0);
  const first = parts[0];
  const last = parts[parts.length - 1] || first;
  const lookbackLabel = parts.map((p) => p.lookbackLabel).join(" + ");
  const intervals = parts.map((p) => p.interval).join("+");
  const hasFull =
    parts.some((p) => p.interval === "1Y") &&
    parts.some((p) => p.interval === "1m");

  return {
    horizon: "1h",
    horizonLabel: hasFull
      ? "All charts (1m–1Y)"
      : `Combined (${parts.map((p) => p.interval).join("–") || "1h"})`,
    candleInterval: intervals || "1h",
    candleCount: totalBars,
    lookbackLabel,
    lookbackStart: first?.lookbackStart || new Date().toISOString(),
    lookbackEnd: last?.lookbackEnd || new Date().toISOString(),
    summary: hasFull
      ? `Analyzed all graphs (1m, 5m, 15m, 30m, 1h, 1d, 1w, 1M, 1Y). Near-term charts vote the trade; future 5m/15m/1h uses the full stack for BUY/SELL and targets.`
      : `Multi-timeframe stack. Analyzed ${lookbackLabel}. Combined vote decides BUY/SELL with opening and closing levels.`,
    mode: "short_stack" as const,
    stack: parts,
  };
}
