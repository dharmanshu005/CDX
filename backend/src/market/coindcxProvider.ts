import { config } from "../config";
import {
  CANDLESTICK_RESOLUTION,
  intervalDurationMs,
} from "./candleAggregate";
import {
  Candle,
  MarketDataProvider,
  MarketDetails,
  MarketVenue,
  OrderBookSnapshot,
  TickerSnapshot,
  TradeTick,
} from "./types";

async function fetchJson<T>(url: string, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function symbolFromPair(pair: string): string {
  const body = pair.includes("-") ? pair.slice(pair.indexOf("-") + 1) : pair;
  const [base] = body.split("_");
  return base || pair;
}

export class CoinDcxProvider implements MarketDataProvider {
  name = "coindcx";
  private marketToPair = new Map<string, { pair: string; symbol: string }>();
  private futuresPairs = new Set<string>();

  private fallbackMarketToPair(market: string): { pair: string; symbol: string } {
    const m = market.toUpperCase();
    if (m.endsWith("USDT")) {
      return { pair: `B-${m.slice(0, -4)}_USDT`, symbol: m.slice(0, -4) };
    }
    if (m.endsWith("INR")) {
      return { pair: `I-${m.slice(0, -3)}_INR`, symbol: m.slice(0, -3) };
    }
    if (m.endsWith("BTC")) {
      return { pair: `B-${m.slice(0, -3)}_BTC`, symbol: m.slice(0, -3) };
    }
    return { pair: `B-${m}`, symbol: m };
  }

  resolvePair(marketOrPair: string): string {
    const key = marketOrPair.toUpperCase();
    const hit = this.marketToPair.get(key);
    if (hit) return hit.pair;
    if (key.includes("-") && key.includes("_")) return marketOrPair;
    if (this.futuresPairs.has(key)) return key;
    return this.fallbackMarketToPair(key).pair;
  }

  isFuturesPair(pair: string): boolean {
    return this.futuresPairs.has(pair.toUpperCase());
  }

  async getTickers(): Promise<TickerSnapshot[]> {
    type Raw = {
      market: string;
      change_24_hour: string;
      high: string;
      low: string;
      volume: string;
      last_price: string;
      bid: string;
      ask: string;
      timestamp: number;
    };
    if (!this.marketToPair.size) {
      try {
        await this.getMarkets();
      } catch {
        /* pair map stays fallback-only */
      }
    }
    const data = await fetchJson<Raw[]>(
      `${config.coindcxRestBase}/exchange/ticker`
    );
    return data.map((t) => {
      const mapped =
        this.marketToPair.get(t.market.toUpperCase()) ||
        this.fallbackMarketToPair(t.market);
      return {
        market: t.market,
        pair: mapped.pair,
        symbol: mapped.symbol,
        lastPrice: num(t.last_price),
        change24h: num(t.change_24_hour),
        high24h: num(t.high),
        low24h: num(t.low),
        volume24h: num(t.volume),
        bid: num(t.bid),
        ask: num(t.ask),
        timestamp: num(t.timestamp, Date.now()),
        venue: "spot" as const,
      };
    });
  }

  async getFuturesTickers(): Promise<TickerSnapshot[]> {
    type PriceRow = {
      fr?: number;
      h?: number;
      l?: number;
      v?: number;
      ls?: number;
      pc?: number;
      mkt?: string;
      mp?: number;
      efr?: number;
    };
    const [instruments, pricesPayload] = await Promise.all([
      fetchJson<string[]>(
        `${config.coindcxRestBase}/exchange/v1/derivatives/futures/data/active_instruments?margin_currency_short_name[]=USDT`
      ),
      fetchJson<{ ts?: number; prices: Record<string, PriceRow> }>(
        `${config.coindcxPublicBase}/market_data/v3/current_prices/futures/rt`
      ),
    ]);

    this.futuresPairs.clear();
    for (const pair of instruments) {
      this.futuresPairs.add(pair.toUpperCase());
      this.marketToPair.set(pair.toUpperCase(), {
        pair,
        symbol: symbolFromPair(pair),
      });
      const market = pricesPayload.prices?.[pair]?.mkt;
      if (market) {
        this.marketToPair.set(market.toUpperCase(), {
          pair,
          symbol: symbolFromPair(pair),
        });
      }
    }

    const ts = num(pricesPayload.ts, Date.now());
    const out: TickerSnapshot[] = [];
    for (const pair of instruments) {
      const row = pricesPayload.prices?.[pair];
      if (!row) continue;
      const last = num(row.ls);
      const mark = num(row.mp, last);
      out.push({
        market: row.mkt || pair.replace("B-", "").replace("_", ""),
        pair,
        symbol: symbolFromPair(pair),
        lastPrice: last,
        change24h: num(row.pc),
        high24h: num(row.h),
        low24h: num(row.l),
        volume24h: num(row.v),
        bid: last,
        ask: last,
        timestamp: ts,
        venue: "futures",
        markPrice: mark,
        fundingRate: num(row.fr ?? row.efr),
      });
    }
    return out;
  }

  async getMarkets(): Promise<MarketDetails[]> {
    type Raw = {
      coindcx_name: string;
      base_currency_short_name: string;
      target_currency_short_name: string;
      symbol: string;
      ecode: string;
      pair: string;
      status: string;
    };
    const data = await fetchJson<Raw[]>(
      `${config.coindcxRestBase}/exchange/v1/markets_details`
    );
    const active = data.filter((m) => m.status === "active");
    this.marketToPair.clear();
    for (const m of active) {
      this.marketToPair.set(m.coindcx_name.toUpperCase(), {
        pair: m.pair,
        symbol: m.target_currency_short_name,
      });
      this.marketToPair.set(m.pair.toUpperCase(), {
        pair: m.pair,
        symbol: m.target_currency_short_name,
      });
    }
    return active.map((m) => ({
      pair: m.pair,
      symbol: m.target_currency_short_name,
      coindcxName: m.coindcx_name,
      base: m.base_currency_short_name,
      target: m.target_currency_short_name,
      status: m.status,
      ecode: m.ecode,
    }));
  }

  async getCandles(
    pair: string,
    interval: string,
    limit = 500,
    venue: MarketVenue = "spot"
  ): Promise<Candle[]> {
    const resolved = this.resolvePair(pair);
    if (venue === "futures" || this.isFuturesPair(resolved)) {
      return this.getCandlestickCandles(resolved, interval, limit, true);
    }
    // Spot: prefer classic candles endpoint; use candlesticks for 1M / gaps.
    if (interval === "1M" || interval === "5m" || interval === "30m" || interval === "4h") {
      try {
        return await this.getCandlestickCandles(resolved, interval, limit, false);
      } catch {
        /* fall through to classic + aggregation caller */
      }
    }
    return this.getClassicCandles(resolved, interval, limit);
  }

  private async getClassicCandles(
    pair: string,
    interval: string,
    limit: number
  ): Promise<Candle[]> {
    type Raw = {
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
      time: number;
    };
    const capped = Math.min(Math.max(limit, 1), 1000);
    const qs = new URLSearchParams({
      pair,
      interval,
      limit: String(capped),
    });
    const urls = [
      `${config.coindcxRestBase}/market_data/candles?${qs}`,
      `${config.coindcxPublicBase}/market_data/candles?${qs}`,
    ];
    let lastError: unknown;
    for (const url of urls) {
      try {
        const data = await fetchJson<Raw[]>(url);
        return data
          .map((c) => ({
            time: num(c.time),
            open: num(c.open),
            high: num(c.high),
            low: num(c.low),
            close: num(c.close),
            volume: num(c.volume),
          }))
          .sort((a, b) => a.time - b.time);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error("Candles unavailable");
  }

  async getCandlestickCandles(
    pair: string,
    interval: string,
    limit = 300,
    futures = false
  ): Promise<Candle[]> {
    const resolution = CANDLESTICK_RESOLUTION[interval];
    if (!resolution) {
      throw new Error(`No candlestick resolution for ${interval}`);
    }
    const capped = Math.min(Math.max(limit, 1), 1000);
    const stepSec = Math.max(60, Math.floor(intervalDurationMs(interval) / 1000));
    const to = Math.floor(Date.now() / 1000);
    const from = to - stepSec * Math.max(capped + 5, 50);

    const qs = new URLSearchParams({
      pair,
      from: String(from),
      to: String(to),
      resolution,
    });
    if (futures) qs.set("pcode", "f");

    const url = `${config.coindcxPublicBase}/market_data/candlesticks?${qs}`;
    const data = await fetchJson<{
      s: string;
      data?: Array<{
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number;
        time: number;
      }>;
    }>(url);

    if (data.s !== "ok" || !data.data?.length) {
      throw new Error(`Candlesticks ${data.s || "empty"} for ${pair} ${interval}`);
    }

    return data.data
      .map((c) => ({
        time: num(c.time),
        open: num(c.open),
        high: num(c.high),
        low: num(c.low),
        close: num(c.close),
        volume: num(c.volume),
      }))
      .sort((a, b) => a.time - b.time)
      .slice(-capped);
  }

  async getOrderBook(pair: string, depth = 50): Promise<OrderBookSnapshot> {
    type Raw = {
      timestamp?: number;
      bids: Record<string, string>;
      asks: Record<string, string>;
    };
    const resolved = this.resolvePair(pair);
    const qs = new URLSearchParams({
      pair: resolved,
      depth: String(depth),
    });
    const data = await fetchJson<Raw>(
      `${config.coindcxRestBase}/market_data/orderbook?${qs}`
    );
    const toLevels = (side: Record<string, string>) =>
      Object.entries(side)
        .map(([price, quantity]) => ({
          price: num(price),
          quantity: num(quantity),
        }))
        .filter((l) => l.price > 0 && l.quantity > 0);
    const bids = toLevels(data.bids || {}).sort((a, b) => b.price - a.price);
    const asks = toLevels(data.asks || {}).sort((a, b) => a.price - b.price);
    return {
      pair: resolved,
      bids: bids.slice(0, depth),
      asks: asks.slice(0, depth),
      timestamp: num(data.timestamp, Date.now()),
    };
  }

  /** Futures-only pairs have no public spot orderbook; build a thin book from last/mark. */
  syntheticOrderBook(
    pair: string,
    lastPrice: number,
    depth = 20
  ): OrderBookSnapshot {
    const mid = lastPrice > 0 ? lastPrice : 1;
    const tick = mid >= 100 ? mid * 0.00005 : mid >= 1 ? mid * 0.0002 : mid * 0.001;
    const bids = [];
    const asks = [];
    for (let i = 1; i <= depth; i += 1) {
      bids.push({
        price: Number((mid - tick * i).toFixed(8)),
        quantity: Number((10 + i * 1.5).toFixed(4)),
      });
      asks.push({
        price: Number((mid + tick * i).toFixed(8)),
        quantity: Number((10 + i * 1.5).toFixed(4)),
      });
    }
    return {
      pair,
      bids,
      asks,
      timestamp: Date.now(),
    };
  }

  async getTrades(pair: string, limit = 50): Promise<TradeTick[]> {
    const resolved = this.resolvePair(pair);
    if (this.isFuturesPair(resolved)) {
      return this.getFuturesTrades(resolved, limit);
    }
    type Raw = {
      p: number;
      q: number;
      s: string;
      T: number;
      m: boolean;
    };
    const qs = new URLSearchParams({
      pair: resolved,
      limit: String(Math.min(limit, 500)),
    });
    const data = await fetchJson<Raw[]>(
      `${config.coindcxRestBase}/market_data/trade_history?${qs}`
    );
    return data.map((t) => ({
      pair: resolved,
      price: num(t.p),
      quantity: num(t.q),
      timestamp: num(t.T, Date.now()),
      isBuyerMaker: Boolean(t.m),
    }));
  }

  async getFuturesTrades(pair: string, limit = 50): Promise<TradeTick[]> {
    type Raw = {
      price: number;
      quantity: number;
      timestamp: number;
      is_maker?: boolean;
    };
    const qs = new URLSearchParams({
      pair,
      limit: String(Math.min(limit, 100)),
    });
    const data = await fetchJson<Raw[]>(
      `${config.coindcxRestBase}/exchange/v1/derivatives/futures/data/trades?${qs}`
    );
    return data.map((t) => ({
      pair,
      price: num(t.price),
      quantity: num(t.quantity),
      timestamp: num(t.timestamp, Date.now()),
      isBuyerMaker: Boolean(t.is_maker),
    }));
  }
}
