import type { AiPrediction, SignalAction, Ticker, TrendLabel } from "./types";
import { formatPrice } from "./utils";

export type Sentiment = "Bullish" | "Bearish" | "Neutral";

export interface IndicatorRow {
  label: string;
  value: string;
  sentiment: Sentiment;
}

export interface ScannerRow {
  symbol: string;
  pair: string;
  lastPrice: number;
  change24h: number;
  volume24h: number;
  signal: SignalAction | string;
  trend: TrendLabel | string;
  confidence: number;
  risk: string;
  flags: string[];
  timestamp: string;
  timeframe?: string;
  investMode?: "short" | "long";
  entryLow?: number | null;
  entryHigh?: number | null;
  targetPrice?: number | null;
  stopLoss?: number | null;
}

export function aiScore(confidence: number): number {
  return Math.round(Math.min(1, Math.max(0, confidence)) * 100);
}

export function signalBadge(signal: string): { label: string; tone: "buy" | "sell" | "wait" } {
  if (signal === "BUY") return { label: "BUY · LONG", tone: "buy" };
  if (signal === "SELL") return { label: "SELL · SHORT", tone: "sell" };
  if (signal === "WAIT") return { label: "WAIT", tone: "wait" };
  return { label: "HOLD", tone: "wait" };
}

export function marketBias(rows: ScannerRow[]): {
  label: string;
  tone: "buy" | "sell" | "wait";
} {
  const buys = rows.filter((r) => r.signal === "BUY").length;
  const sells = rows.filter((r) => r.signal === "SELL").length;
  if (buys > sells + 2) return { label: "Market Bullish", tone: "buy" };
  if (sells > buys + 2) return { label: "Market Bearish", tone: "sell" };
  return { label: "Market Mixed", tone: "wait" };
}

export function signalCounts(rows: ScannerRow[]) {
  return {
    buy: rows.filter((r) => r.signal === "BUY").length,
    sell: rows.filter((r) => r.signal === "SELL").length,
    wait: rows.filter((r) => r.signal === "WAIT" || r.signal === "HOLD").length,
    total: rows.length,
  };
}

/** Today's strongest BUY/SELL picks from scanner trend analysis. */
export function topPicksToday(rows: ScannerRow[], side: "BUY" | "SELL", limit = 5) {
  return [...rows]
    .filter((r) => r.signal === side)
    .sort((a, b) => {
      const score = (r: ScannerRow) => {
        const conf = Number(r.confidence || 0);
        const ch = Number(r.change24h || 0);
        const vol = Number(r.volume24h || 0);
        const trendBoost =
          side === "BUY"
            ? Math.max(-0.05, Math.min(0.08, ch / 100))
            : Math.max(-0.05, Math.min(0.08, -ch / 100));
        return conf + trendBoost + Math.min(0.03, Math.log10(vol + 10) / 100);
      };
      return score(b) - score(a);
    })
    .slice(0, limit);
}

export function indicatorRows(prediction: AiPrediction): IndicatorRow[] {
  const ind = prediction.indicators || {};
  const rsi = typeof ind.rsi14 === "number" ? ind.rsi14 : null;
  const macdHist = typeof ind.macdHist === "number" ? ind.macdHist : null;
  const ema20 = typeof ind.ema20 === "number" ? ind.ema20 : null;
  const ema50 = typeof ind.ema50 === "number" ? ind.ema50 : null;
  const volSma = typeof ind.volumeSma20 === "number" ? ind.volumeSma20 : null;
  const mom = typeof ind.momentum === "number" ? ind.momentum : null;

  const rsiSent: Sentiment =
    rsi == null ? "Neutral" : rsi >= 55 ? "Bullish" : rsi <= 45 ? "Bearish" : "Neutral";
  const macdSent: Sentiment =
    macdHist == null
      ? "Neutral"
      : macdHist > 0
        ? "Bullish"
        : macdHist < 0
          ? "Bearish"
          : "Neutral";
  const emaSent: Sentiment =
    ema20 == null || ema50 == null
      ? "Neutral"
      : ema20 > ema50
        ? "Bullish"
        : ema20 < ema50
          ? "Bearish"
          : "Neutral";
  const volSent: Sentiment =
    mom == null ? "Neutral" : mom > 1 ? "Bullish" : mom < -1 ? "Bearish" : "Neutral";

  return [
    {
      label: "RSI (14)",
      value: rsi == null ? "—" : rsi.toFixed(0),
      sentiment: rsiSent,
    },
    {
      label: "MACD",
      value:
        macdHist == null
          ? "—"
          : macdHist > 0
            ? "Positive"
            : macdHist < 0
              ? "Negative"
              : "Flat",
      sentiment: macdSent,
    },
    {
      label: "EMA 20/50",
      value:
        ema20 == null || ema50 == null
          ? "—"
          : ema20 > ema50
            ? "Above"
            : ema20 < ema50
              ? "Below"
              : "Flat",
      sentiment: emaSent,
    },
    {
      label: "Volume / momentum",
      value:
        mom == null
          ? volSma == null
            ? "—"
            : "Tracked"
          : Math.abs(mom) > 2
            ? "High"
            : "Normal",
      sentiment: volSent,
    },
  ];
}

export function rationaleBullets(prediction: AiPrediction): string[] {
  if (prediction.rationale?.length) return prediction.rationale;
  return prediction.reasoning
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
}

export function entryLabel(prediction: AiPrediction): string {
  if (prediction.entryLow == null || prediction.entryHigh == null) return "—";
  return `${formatPrice(prediction.entryLow)}–${formatPrice(prediction.entryHigh)}`;
}

export function coindcxTradeUrl(pair: string, venue: "futures" | "spot" = "futures"): string {
  if (venue === "spot") {
    return `https://coindcx.com/trade/${encodeURIComponent(pair)}`;
  }
  return `https://coindcx.com/futures/${encodeURIComponent(pair)}`;
}

export function pickOverviewTickers(tickers: Ticker[]): Ticker[] {
  const wanted = ["BTC", "ETH", "SOL"];
  const out: Ticker[] = [];
  for (const sym of wanted) {
    const hit =
      tickers.find((t) => t.symbol === sym && t.pair.includes("_USDT")) ||
      tickers.find((t) => t.symbol === sym);
    if (hit) out.push(hit);
  }
  return out;
}
