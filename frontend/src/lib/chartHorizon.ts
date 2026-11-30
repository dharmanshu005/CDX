/** Investing mode: short-term trades vs longer hold suggestions. */
export type InvestMode = "short" | "long";

/** Map chart candle/range button → AI prediction horizon. */
export function horizonForChartInterval(
  chartInterval: string,
  mode: InvestMode = "short"
): string {
  if (mode === "long") {
    // Longer hold: days–weeks, using daily structure under the hood
    if (["1M", "3M", "1Y"].includes(chartInterval)) return "30d";
    return "7d";
  }
  if (["1m", "5m", "15m"].includes(chartInterval)) return "15m";
  if (["30m", "1h"].includes(chartInterval)) return "1h";
  if (chartInterval === "4h") return "4h";
  // 1d / 1w / 1M / 3M / 1Y chart while in short mode → next-day swing
  return "24h";
}

export function horizonLabel(timeframe: string): string {
  const map: Record<string, string> = {
    "15m": "Next ~15 minutes",
    "1h": "Next ~1 hour",
    "4h": "Next ~4 hours",
    "24h": "Next ~24 hours",
    "7d": "Next ~1 week",
    "30d": "Next ~1 month",
    "90d": "Next ~3 months",
  };
  return map[timeframe] || `Horizon ${timeframe}`;
}

export function investModeLabel(mode: InvestMode): string {
  return mode === "long" ? "Long-term invest" : "Short-term trade";
}
