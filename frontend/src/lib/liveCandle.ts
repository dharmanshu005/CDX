import type { Candle } from "@/lib/types";

const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
  "1w": 604_800_000,
  "1M": 2_592_000_000,
  "3M": 86_400_000, // range charts use daily bars
  "1Y": 86_400_000,
};

export function intervalBucketMs(interval: string): number {
  return INTERVAL_MS[interval] || INTERVAL_MS["1h"];
}

function bucketStart(tsMs: number, bucketMs: number): number {
  return Math.floor(tsMs / bucketMs) * bucketMs;
}

/**
 * Fold a live trade/ticker price into the candle series so the chart
 * moves continuously (CoinDCX-style) between full REST resyncs.
 */
export function applyPriceToCandles(
  candles: Candle[],
  price: number,
  interval: string,
  atMs = Date.now(),
  volumeDelta = 0
): Candle[] {
  if (!Number.isFinite(price) || price <= 0) return candles;
  const bucketMs = intervalBucketMs(interval);
  const openTime = bucketStart(atMs, bucketMs);

  if (!candles.length) {
    return [
      {
        time: openTime,
        open: price,
        high: price,
        low: price,
        close: price,
        volume: Math.max(0, volumeDelta),
      },
    ];
  }

  const next = candles.slice();
  const last = next[next.length - 1]!;

  if (last.time === openTime) {
    next[next.length - 1] = {
      ...last,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
      volume: last.volume + Math.max(0, volumeDelta),
    };
    return next;
  }

  if (openTime > last.time) {
    next.push({
      time: openTime,
      open: price,
      high: price,
      low: price,
      close: price,
      volume: Math.max(0, volumeDelta),
    });
    // Keep chart history bounded
    if (next.length > 500) next.shift();
    return next;
  }

  // Stale / out-of-order tick — still nudge last close for visual feedback
  next[next.length - 1] = {
    ...last,
    high: Math.max(last.high, price),
    low: Math.min(last.low, price),
    close: price,
  };
  return next;
}
