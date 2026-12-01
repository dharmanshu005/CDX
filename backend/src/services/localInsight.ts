import { Candle } from "../market/types";

function sma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
  }
  return prev;
}

function rsi(values: number[], period = 14): number | null {
  if (values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period || 1e-9;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function localPredict(input: {
  symbol: string;
  pair: string;
  timeframe: string;
  current_price: number;
  candles: Candle[];
}) {
  const closes = input.candles.map((c) => c.close);
  const highs = input.candles.map((c) => c.high);
  const lows = input.candles.map((c) => c.low);
  const price = input.current_price || closes.at(-1) || 0;
  const rsi14 = rsi(closes);
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const sma20 = sma(closes, 20);
  const support = lows.length ? Math.min(...lows.slice(-50)) : null;
  const resistance = highs.length ? Math.max(...highs.slice(-50)) : null;

  let trend: "Bullish" | "Bearish" | "Neutral" = "Neutral";
  if (ema20 && ema50) {
    if (ema20 > ema50 && (rsi14 || 50) >= 50) trend = "Bullish";
    else if (ema20 < ema50 && (rsi14 || 50) <= 50) trend = "Bearish";
  }

  const bullishProbability =
    trend === "Bullish" ? 0.62 : trend === "Bearish" ? 0.38 : 0.5;
  const bearishProbability = 1 - bullishProbability;
  const signal =
    input.candles.length < 50
      ? "WAIT"
      : trend === "Bullish"
        ? "BUY"
        : trend === "Bearish"
          ? "SELL"
          : "HOLD";
  const atrProxy = price * 0.015;
  const insufficient = input.candles.length < 50;
  const setupSide =
    signal === "BUY" || signal === "SELL"
      ? signal
      : trend === "Bearish" || bearishProbability > bullishProbability
        ? "SELL"
        : "BUY";
  const longScale =
    input.timeframe === "30d" || input.timeframe === "90d"
      ? 2.8
      : input.timeframe === "7d" || input.timeframe === "24h"
        ? 1.6
        : 1;
  const a = atrProxy * longScale;
  const bearishSetup = setupSide === "SELL";

  return {
    symbol: input.symbol,
    pair: input.pair,
    currentPrice: price,
    timeframe: input.timeframe,
    signal,
    trend,
    entryLow: insufficient ? null : price - 0.25 * a,
    entryHigh: insufficient ? null : price + 0.15 * a,
    targetPrice: insufficient
      ? null
      : bearishSetup
        ? price - 2 * a
        : price + 2 * a,
    target2: insufficient
      ? null
      : bearishSetup
        ? price - 3.2 * a
        : price + 3.2 * a,
    stopLoss: insufficient
      ? null
      : bearishSetup
        ? price + 1.5 * a
        : price - 1.5 * a,
    confidence: insufficient ? 0.3 : 0.55,
    risk: "Medium",
    bullishProbability,
    bearishProbability,
    expectedReturn: (bullishProbability - bearishProbability) * 1.2,
    volatility: 0.015,
    indicators: {
      rsi14,
      macd: null,
      macdSignal: null,
      macdHist: null,
      ema20,
      ema50,
      sma20,
      sma50: sma(closes, 50),
      bbUpper: sma20 ? sma20 * 1.02 : null,
      bbMiddle: sma20,
      bbLower: sma20 ? sma20 * 0.98 : null,
      atr14: atrProxy,
      volumeSma20: null,
      support,
      resistance,
      trend,
      momentum: closes.length > 10 ? ((closes.at(-1)! / closes.at(-11)!) - 1) * 100 : null,
    },
    reasoning:
      "Local Node fallback insight (Python AI service unavailable). " +
      `Trend=${trend}, RSI=${rsi14?.toFixed(2) ?? "n/a"}. Analytical only.`,
    rationale: [
      `Indicator trend is ${trend}.`,
      `RSI(14)=${rsi14?.toFixed(1) ?? "n/a"}.`,
      "Local fallback used because Python AI service was unavailable.",
    ],
    supportingPredictions: [],
    enginesAgree: false,
    agreement: "single" as const,
    setupConfirmed: !insufficient && (signal === "BUY" || signal === "SELL"),
    setupSide: insufficient ? null : setupSide,
    modelVersion: "local-fallback-v0",
    timestamp: new Date().toISOString(),
    dataQuality: insufficient ? "insufficient" : "ok",
  };
}

/** Local dual-engine fallback when Python AI is down. */
export function localPredictConsensus(input: {
  symbol: string;
  pair: string;
  timeframe: string;
  current_price: number;
  candles_long: Candle[];
  candles_short: Candle[];
  short_interval?: string;
}) {
  const shortInterval = input.short_interval || input.timeframe || "1h";
  const long = localPredict({
    symbol: input.symbol,
    pair: input.pair,
    timeframe: "24h",
    current_price: input.current_price,
    candles: input.candles_long,
  });
  const short = localPredict({
    symbol: input.symbol,
    pair: input.pair,
    timeframe: input.timeframe,
    current_price: input.current_price,
    candles: input.candles_short.length ? input.candles_short : input.candles_long,
  });

  const agree =
    (long.signal === "BUY" || long.signal === "SELL") &&
    long.signal === short.signal;

  const avgBull =
    (Number(long.bullishProbability) + Number(short.bullishProbability)) / 2;
  const avgBear =
    (Number(long.bearishProbability) + Number(short.bearishProbability)) / 2;

  let signal = agree ? long.signal : Math.abs(avgBull - avgBear) < 0.08 ? "WAIT" : "HOLD";
  let confidence = agree
    ? Math.min(0.9, (Number(long.confidence) + Number(short.confidence)) / 2 + 0.1)
    : Math.max(0.35, Math.min(Number(long.confidence), Number(short.confidence)) * 0.75);

  if (
    long.dataQuality === "insufficient" &&
    short.dataQuality === "insufficient"
  ) {
    signal = "WAIT";
    confidence = 0.3;
  }

  const rationale = [
    `Long-term (1Y daily): ${long.signal} · conf ${(Number(long.confidence) * 100).toFixed(0)}% · ${long.trend}.`,
    `Short-term timing (${shortInterval}): ${short.signal} · conf ${(Number(short.confidence) * 100).toFixed(0)}% · ${short.trend}.`,
    agree
      ? "Both engines agree — higher-confidence directional call."
      : "Engines disagree — no forced BUY/SELL; waiting for confirmation.",
    "Local Node fallback (Python AI service unavailable).",
  ];

  const setupConfirmed = agree && (signal === "BUY" || signal === "SELL");
  const setupSide =
    signal === "BUY" || signal === "SELL"
      ? signal
      : long.signal === "BUY" || long.signal === "SELL"
        ? long.signal
        : short.signal === "BUY" || short.signal === "SELL"
          ? short.signal
          : avgBull >= avgBear
            ? "BUY"
            : "SELL";

  return {
    ...long,
    signal,
    trend: agree
      ? long.trend
      : long.trend === short.trend
        ? long.trend
        : "Neutral",
    confidence,
    bullishProbability: avgBull,
    bearishProbability: avgBear,
    // Always keep open/close from long-window levels (localPredict always fills them)
    targetPrice: long.targetPrice,
    target2: long.target2,
    stopLoss: long.stopLoss,
    entryLow: long.entryLow,
    entryHigh: long.entryHigh,
    setupConfirmed,
    setupSide,
    reasoning: rationale.join(" "),
    rationale,
    supportingPredictions: [
      {
        name: "long_term_1y",
        label: "1Y structure (daily)",
        signal: long.signal,
        trend: long.trend,
        confidence: long.confidence,
        bullishProbability: long.bullishProbability,
        bearishProbability: long.bearishProbability,
        candleCount: input.candles_long.length,
        dataQuality: long.dataQuality,
      },
      {
        name: "short_term",
        label: `Short-term timing (${shortInterval})`,
        signal: short.signal,
        trend: short.trend,
        confidence: short.confidence,
        bullishProbability: short.bullishProbability,
        bearishProbability: short.bearishProbability,
        candleCount: input.candles_short.length || input.candles_long.length,
        dataQuality: short.dataQuality,
      },
    ],
    enginesAgree: agree,
    agreement: agree ? ("agree" as const) : ("disagree" as const),
    modelVersion: "local-fallback-consensus-1y",
    dataQuality:
      long.dataQuality === "ok" || short.dataQuality === "ok"
        ? "ok"
        : "insufficient",
  };
}
