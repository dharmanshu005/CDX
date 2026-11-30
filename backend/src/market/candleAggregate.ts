import { Candle } from "./types";

const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
  "1w": 604_800_000,
  /** Approximate calendar month for aggregation fallbacks. */
  "1M": 2_592_000_000,
  /** 3-month and 1-year chart ranges use daily candles under the hood. */
  "3M": 7_776_000_000,
  "1Y": 31_536_000_000,
};

/** CoinDCX public spot candles that are reliably available on /market_data/candles. */
export const NATIVE_CANDLE_INTERVALS = new Set(["1m", "15m", "1h", "1d"]);

/**
 * CoinDCX candlesticks resolutions (seconds-based from/to).
 * Futures needs pcode=f; spot works without it.
 * 3M / 1Y are range presets → resolved as daily bars in marketService.
 */
export const CANDLESTICK_RESOLUTION: Record<string, string> = {
  "1m": "1",
  "5m": "5",
  "15m": "15",
  "30m": "30",
  "1h": "60",
  "4h": "4h",
  "1d": "1D",
  "1M": "1M",
};

/** How to build a requested interval from a native CoinDCX interval. */
export const AGGREGATION_PLAN: Record<
  string,
  { from: string; bucketMs: number }
> = {
  "5m": { from: "1m", bucketMs: INTERVAL_MS["5m"] },
  "30m": { from: "1m", bucketMs: INTERVAL_MS["30m"] },
  "4h": { from: "1h", bucketMs: INTERVAL_MS["4h"] },
  "1w": { from: "1d", bucketMs: INTERVAL_MS["1w"] },
  "1M": { from: "1d", bucketMs: INTERVAL_MS["1M"] },
};

/** Chart range presets: show this many daily candles. */
export const RANGE_PRESETS: Record<
  string,
  { fromInterval: string; limit: number; label: string }
> = {
  "3M": {
    fromInterval: "1d",
    limit: 95,
    label: "Last ~3 months (daily candles)",
  },
  "1Y": {
    fromInterval: "1d",
    limit: 370,
    label: "Last ~1 year (daily candles)",
  },
};

export function intervalDurationMs(interval: string): number {
  return INTERVAL_MS[interval] || INTERVAL_MS["1h"];
}

export function aggregateCandles(
  source: Candle[],
  bucketMs: number,
  limit: number
): Candle[] {
  if (!source.length) return [];
  const sorted = [...source].sort((a, b) => a.time - b.time);
  const buckets = new Map<number, Candle>();

  for (const c of sorted) {
    const bucketStart = Math.floor(c.time / bucketMs) * bucketMs;
    const existing = buckets.get(bucketStart);
    if (!existing) {
      buckets.set(bucketStart, {
        time: bucketStart,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }

  return [...buckets.values()]
    .sort((a, b) => a.time - b.time)
    .slice(-limit);
}
