import {
  Candle,
  MarketDetails,
  OrderBookSnapshot,
  TickerSnapshot,
  TradeTick,
} from "./types";

const BASES: Array<{ symbol: string; pair: string; price: number }> = [
  { symbol: "BTC", pair: "B-BTC_USDT", price: 97500 },
  { symbol: "ETH", pair: "B-ETH_USDT", price: 3550 },
  { symbol: "SOL", pair: "B-SOL_USDT", price: 185 },
  { symbol: "XRP", pair: "B-XRP_USDT", price: 2.35 },
  { symbol: "DOGE", pair: "B-DOGE_USDT", price: 0.38 },
  { symbol: "ADA", pair: "B-ADA_USDT", price: 0.92 },
  { symbol: "AVAX", pair: "B-AVAX_USDT", price: 38 },
  { symbol: "LINK", pair: "B-LINK_USDT", price: 18.5 },
];

function jitter(price: number, pct = 0.002): number {
  const delta = price * pct * (Math.random() * 2 - 1);
  return Number((price + delta).toFixed(price >= 1 ? 2 : 6));
}

export function demoMarkets(): MarketDetails[] {
  return BASES.map((b) => ({
    pair: b.pair,
    symbol: b.symbol,
    coindcxName: `${b.symbol}USDT`,
    base: "USDT",
    target: b.symbol,
    status: "active",
    ecode: "B",
  }));
}

export function demoTickers(): TickerSnapshot[] {
  const now = Date.now();
  return BASES.map((b) => {
    const last = jitter(b.price);
    const change = Number(((Math.random() * 8 - 4)).toFixed(2));
    return {
      market: `${b.symbol}USDT`,
      pair: b.pair,
      symbol: b.symbol,
      lastPrice: last,
      change24h: change,
      high24h: Number((last * 1.03).toFixed(last >= 1 ? 2 : 6)),
      low24h: Number((last * 0.97).toFixed(last >= 1 ? 2 : 6)),
      volume24h: Number((Math.random() * 5000 + 100).toFixed(2)),
      bid: Number((last * 0.9995).toFixed(last >= 1 ? 2 : 6)),
      ask: Number((last * 1.0005).toFixed(last >= 1 ? 2 : 6)),
      timestamp: now,
    };
  });
}

export function demoCandles(
  pair: string,
  interval: string,
  limit = 200
): Candle[] {
  const base = BASES.find((b) => b.pair === pair) || BASES[0];
  const stepMs: Record<string, number> = {
    "1m": 60_000,
    "5m": 300_000,
    "15m": 900_000,
    "30m": 1_800_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
    "1w": 604_800_000,
    "1M": 2_592_000_000,
    "3M": 7_776_000_000,
    "1Y": 31_536_000_000,
  };
  const step = stepMs[interval] || 3_600_000;
  const now = Date.now();
  let price = base.price * 0.95;
  const candles: Candle[] = [];
  for (let i = limit; i >= 0; i -= 1) {
    const open = price;
    const drift = price * (Math.random() * 0.01 - 0.004);
    const close = Math.max(0.0001, open + drift);
    const high = Math.max(open, close) * (1 + Math.random() * 0.004);
    const low = Math.min(open, close) * (1 - Math.random() * 0.004);
    candles.push({
      time: now - i * step,
      open: Number(open.toFixed(6)),
      high: Number(high.toFixed(6)),
      low: Number(low.toFixed(6)),
      close: Number(close.toFixed(6)),
      volume: Number((Math.random() * 50 + 1).toFixed(4)),
    });
    price = close;
  }
  return candles;
}

export function demoOrderBook(pair: string): OrderBookSnapshot {
  const base = BASES.find((b) => b.pair === pair) || BASES[0];
  const mid = jitter(base.price, 0.001);
  const bids = Array.from({ length: 20 }).map((_, i) => ({
    price: Number((mid * (1 - (i + 1) * 0.0008)).toFixed(mid >= 1 ? 2 : 6)),
    quantity: Number((Math.random() * 2 + 0.01).toFixed(4)),
  }));
  const asks = Array.from({ length: 20 }).map((_, i) => ({
    price: Number((mid * (1 + (i + 1) * 0.0008)).toFixed(mid >= 1 ? 2 : 6)),
    quantity: Number((Math.random() * 2 + 0.01).toFixed(4)),
  }));
  return { pair, bids, asks, timestamp: Date.now() };
}

export function demoTrades(pair: string, limit = 30): TradeTick[] {
  const base = BASES.find((b) => b.pair === pair) || BASES[0];
  const now = Date.now();
  return Array.from({ length: limit }).map((_, i) => ({
    pair,
    price: jitter(base.price, 0.003),
    quantity: Number((Math.random() * 0.5 + 0.001).toFixed(5)),
    timestamp: now - i * 15_000,
    isBuyerMaker: Math.random() > 0.5,
  }));
}
