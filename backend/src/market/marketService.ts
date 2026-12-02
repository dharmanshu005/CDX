import { EventEmitter } from "events";
import { config } from "../config";
import { cacheGet, cacheSet } from "../cache";
import { CoinDcxProvider } from "./coindcxProvider";
import {
  demoCandles,
  demoMarkets,
  demoOrderBook,
  demoTickers,
  demoTrades,
} from "./demoData";
import {
  AGGREGATION_PLAN,
  CANDLESTICK_RESOLUTION,
  NATIVE_CANDLE_INTERVALS,
  RANGE_PRESETS,
  aggregateCandles,
} from "./candleAggregate";
import {
  Candle,
  MarketDetails,
  MarketVenue,
  OrderBookSnapshot,
  TickerSnapshot,
  TradeTick,
} from "./types";

export type ChartInterval =
  | "1m"
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "4h"
  | "1d"
  | "1w"
  | "1M"
  | "3M"
  | "1Y";

const SUPPORTED_INTERVALS: ChartInterval[] = [
  "1m",
  "5m",
  "15m",
  "30m",
  "1h",
  "4h",
  "1d",
  "1w",
  "1M",
  "3M",
  "1Y",
];

export type CandleSource = "live" | "aggregated" | "demo";

class MarketService extends EventEmitter {
  private provider = new CoinDcxProvider();
  private demo = config.demoMode;
  private liveOk = false;
  private lastError?: string;
  private spotTickers: TickerSnapshot[] = [];
  private futuresTickers: TickerSnapshot[] = [];
  private markets: MarketDetails[] = [];
  private pollTimer?: NodeJS.Timeout;
  private candleTimer?: NodeJS.Timeout;
  private trackedPairs = new Set<string>(["B-BTC_USDT", "B-ETH_USDT", "B-SOL_USDT"]);
  private venue: MarketVenue = "futures";

  getMode() {
    return {
      live: this.liveOk && !this.demo,
      demo: this.demo || !this.liveOk,
      provider: this.provider.name,
      venue: this.venue,
      message:
        this.demo || !this.liveOk
          ? `Demo mode active${this.lastError ? `: ${this.lastError}` : ""}`
          : undefined,
    };
  }

  getIntervals() {
    return SUPPORTED_INTERVALS;
  }

  setVenue(venue: MarketVenue) {
    if (venue === "spot" || venue === "futures") {
      this.venue = venue;
    }
  }

  getVenue(): MarketVenue {
    return this.venue;
  }

  trackPair(pair: string) {
    this.trackedPairs.add(pair);
  }

  getTrackedPairs(): string[] {
    return [...this.trackedPairs];
  }

  getTickersCached(venue: MarketVenue = this.venue): TickerSnapshot[] {
    return venue === "futures" ? this.futuresTickers : this.spotTickers;
  }

  async start(): Promise<void> {
    await this.refreshTickers();
    await this.refreshMarkets();
    this.pollTimer = setInterval(() => {
      void this.refreshTickers();
    }, config.marketPollIntervalMs);
    this.candleTimer = setInterval(() => {
      void this.syncTrackedCandles();
    }, config.candleSyncIntervalMs);
    void this.syncTrackedCandles();
  }

  stop() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.candleTimer) clearInterval(this.candleTimer);
  }

  private async refreshTickers() {
    try {
      if (this.demo) throw new Error("Forced demo mode");
      const [spot, futures] = await Promise.all([
        this.provider.getTickers(),
        this.provider.getFuturesTickers(),
      ]);
      this.spotTickers = spot.filter(
        (t) =>
          t.pair.includes("_USDT") ||
          t.pair.includes("_INR") ||
          t.market.endsWith("USDT")
      );
      this.futuresTickers = futures;
      this.liveOk = true;
      this.lastError = undefined;
      await cacheSet("market:tickers:spot", JSON.stringify(this.spotTickers), 15);
      await cacheSet(
        "market:tickers:futures",
        JSON.stringify(this.futuresTickers),
        15
      );
      this.emit("tickers", this.getTickersCached());
    } catch (err) {
      this.liveOk = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      this.spotTickers = demoTickers().map((t) => ({ ...t, venue: "spot" as const }));
      this.futuresTickers = demoTickers().map((t) => ({
        ...t,
        venue: "futures" as const,
      }));
      this.emit("tickers", this.getTickersCached());
      console.warn("[market] ticker fallback to demo:", this.lastError);
    }
  }

  private async refreshMarkets() {
    try {
      if (this.demo) throw new Error("Forced demo mode");
      this.markets = await this.provider.getMarkets();
      await cacheSet("market:markets", JSON.stringify(this.markets), 300);
    } catch {
      this.markets = demoMarkets();
    }
  }

  async getMarkets(): Promise<MarketDetails[]> {
    if (this.markets.length) return this.markets;
    const cached = await cacheGet("market:markets");
    if (cached) {
      this.markets = JSON.parse(cached);
      return this.markets;
    }
    await this.refreshMarkets();
    return this.markets;
  }

  async getTickers(venue: MarketVenue = this.venue): Promise<TickerSnapshot[]> {
    const cachedKey = venue === "futures" ? "market:tickers:futures" : "market:tickers:spot";
    const local = this.getTickersCached(venue);
    if (local.length) return local;
    const cached = await cacheGet(cachedKey);
    if (cached) return JSON.parse(cached);
    await this.refreshTickers();
    return this.getTickersCached(venue);
  }

  async getTicker(
    pair: string,
    venue: MarketVenue = this.venue
  ): Promise<TickerSnapshot | undefined> {
    const all = await this.getTickers(venue);
    return (
      all.find((t) => t.pair === pair) ||
      all.find((t) => t.market === pair) ||
      all.find((t) => t.symbol === pair)
    );
  }

  private resolveVenueForPair(pair: string, preferred: MarketVenue): MarketVenue {
    if (preferred === "futures" || this.provider.isFuturesPair(pair)) {
      // Prefer futures when requested, or when pair is futures-listed
      if (preferred === "futures") return "futures";
      // Spot request for a futures-only pair → futures
      const spotHit = this.spotTickers.some((t) => t.pair === pair);
      if (!spotHit && this.provider.isFuturesPair(pair)) return "futures";
    }
    return preferred;
  }

  async getOrderBook(
    pair: string,
    depth = 50,
    venue: MarketVenue = this.venue
  ): Promise<OrderBookSnapshot> {
    this.trackPair(pair);
    const resolvedVenue = this.resolveVenueForPair(pair, venue);
    const key = `market:orderbook:${resolvedVenue}:${pair}:${depth}`;
    const cached = await cacheGet(key);
    if (cached) return JSON.parse(cached);
    try {
      if (this.demo || !this.liveOk) throw new Error("demo");
      if (resolvedVenue === "futures") {
        try {
          const book = await this.provider.getOrderBook(pair, depth);
          await cacheSet(key, JSON.stringify(book), 3);
          this.emit("orderbook", book);
          return book;
        } catch {
          const ticker = await this.getTicker(pair, "futures");
          const book = this.provider.syntheticOrderBook(
            pair,
            ticker?.lastPrice || ticker?.markPrice || 0,
            depth
          );
          await cacheSet(key, JSON.stringify(book), 3);
          return book;
        }
      }
      const book = await this.provider.getOrderBook(pair, depth);
      await cacheSet(key, JSON.stringify(book), 3);
      this.emit("orderbook", book);
      return book;
    } catch {
      const book = demoOrderBook(pair);
      await cacheSet(key, JSON.stringify(book), 3);
      return book;
    }
  }

  async getTrades(
    pair: string,
    limit = 40,
    venue: MarketVenue = this.venue
  ): Promise<TradeTick[]> {
    this.trackPair(pair);
    const resolvedVenue = this.resolveVenueForPair(pair, venue);
    try {
      if (this.demo || !this.liveOk) throw new Error("demo");
      if (resolvedVenue === "futures") {
        return await this.provider.getFuturesTrades(pair, limit);
      }
      return await this.provider.getTrades(pair, limit);
    } catch {
      return demoTrades(pair, limit);
    }
  }

  async getCandles(
    pair: string,
    interval: string,
    limit = 300,
    venue: MarketVenue = this.venue,
    opts?: { fresh?: boolean }
  ): Promise<{
    candles: Candle[];
    source: CandleSource;
    pair: string;
    rangeLabel?: string;
  }> {
    this.trackPair(pair);
    const resolved =
      typeof this.provider.resolvePair === "function"
        ? this.provider.resolvePair(pair)
        : pair;
    const resolvedVenue = this.resolveVenueForPair(resolved, venue);
    const key = `market:candles:${resolvedVenue}:${resolved}:${interval}:${limit}`;
    if (!opts?.fresh) {
      const cached = await cacheGet(key);
      if (cached) return JSON.parse(cached);
    }
    // Short TTL so live chart polls see fresh bars quickly
    const cacheTtl =
      interval === "1m" || interval === "5m"
        ? 5
        : interval === "15m" || interval === "30m"
          ? 10
          : 20;

    try {
      if (this.demo) throw new Error("demo");

      // 3M / 1Y = CoinDCX-style range graphs built from daily candles
      const range = RANGE_PRESETS[interval];
      if (range) {
        const futures = resolvedVenue === "futures";
        const candles = futures
          ? await this.provider.getCandlestickCandles(
              resolved,
              range.fromInterval,
              range.limit,
              true
            )
          : await this.provider.getCandles(
              resolved,
              range.fromInterval,
              range.limit,
              "spot"
            );
        if (!candles.length) throw new Error(`empty ${interval} range`);
        const payload = {
          candles,
          source: "live" as const,
          pair: resolved,
          rangeLabel: range.label,
        };
        await cacheSet(key, JSON.stringify(payload), Math.max(cacheTtl, 15));
        return payload;
      }

      if (resolvedVenue === "futures") {
        // Futures: use candlesticks (pcode=f). 1w aggregated from 1d.
        if (interval === "1w") {
          const plan = AGGREGATION_PLAN["1w"];
          const base = await this.provider.getCandlestickCandles(
            resolved,
            plan.from,
            Math.min(1000, Math.max(limit * 8, 200)),
            true
          );
          const candles = aggregateCandles(base, plan.bucketMs, limit);
          if (!candles.length) throw new Error("futures 1w empty");
          const payload = {
            candles,
            source: "aggregated" as const,
            pair: resolved,
          };
          await cacheSet(key, JSON.stringify(payload), cacheTtl);
          return payload;
        }
        if (!CANDLESTICK_RESOLUTION[interval]) {
          throw new Error(`Unsupported futures interval ${interval}`);
        }
        const candles = await this.provider.getCandlestickCandles(
          resolved,
          interval,
          limit,
          true
        );
        if (!candles.length) throw new Error("empty futures candles");
        const payload = { candles, source: "live" as const, pair: resolved };
        await cacheSet(key, JSON.stringify(payload), cacheTtl);
        return payload;
      }

      // Spot native REST intervals
      if (NATIVE_CANDLE_INTERVALS.has(interval)) {
        const candles = await this.provider.getCandles(
          resolved,
          interval,
          limit,
          "spot"
        );
        if (!candles.length) throw new Error("empty candles");
        const payload = { candles, source: "live" as const, pair: resolved };
        await cacheSet(key, JSON.stringify(payload), cacheTtl);
        return payload;
      }

      // Prefer candlesticks for 5m/30m/4h/1M when available
      if (CANDLESTICK_RESOLUTION[interval]) {
        try {
          const candles = await this.provider.getCandlestickCandles(
            resolved,
            interval,
            limit,
            false
          );
          if (candles.length) {
            const payload = {
              candles,
              source: "live" as const,
              pair: resolved,
            };
            await cacheSet(key, JSON.stringify(payload), cacheTtl);
            return payload;
          }
        } catch {
          /* fall through to aggregation */
        }
      }

      const plan = AGGREGATION_PLAN[interval];
      if (!plan) throw new Error(`Unsupported interval ${interval}`);
      const sourceLimit = Math.min(1000, Math.max(limit * 6, 300));
      const base = await this.provider.getCandles(
        resolved,
        plan.from,
        sourceLimit,
        "spot"
      );
      const candles = aggregateCandles(base, plan.bucketMs, limit);
      if (!candles.length) throw new Error("aggregation produced no candles");
      const payload = {
        candles,
        source: "aggregated" as const,
        pair: resolved,
      };
      await cacheSet(key, JSON.stringify(payload), cacheTtl);
      return payload;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[market] candles demo for ${resolved} ${interval}:`, msg);
      const payload = {
        candles: demoCandles(resolved, interval, limit),
        source: "demo" as const,
        pair: resolved,
      };
      await cacheSet(key, JSON.stringify(payload), 10);
      return payload;
    }
  }

  private async syncTrackedCandles() {
    for (const pair of this.trackedPairs) {
      for (const interval of ["1m", "15m", "1h", "1d"] as ChartInterval[]) {
        try {
          const result = await this.getCandles(pair, interval, 200, this.venue, {
            fresh: true,
          });
          this.emit("candles", {
            pair: result.pair,
            interval,
            candles: result.candles,
            source: result.source,
          });
        } catch {
          /* ignore per-pair sync errors */
        }
      }
    }
  }
}

export const marketService = new MarketService();
