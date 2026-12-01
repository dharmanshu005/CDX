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
  // Maximize profit: min 20% floor, no max — S/R + measured moves can be 30/50/100%+
  const minProfit = 0.2;
  const stopPct = 0.1;
  const band = Math.max(atrProxy * 0.35, price * 0.005);
  const bearishSetup = setupSide === "SELL";
  const atrT1 = atrProxy * 4;
  const atrT2 = atrProxy * 7;
  const swingRange =
    support != null && resistance != null && resistance > support
      ? resistance - support
      : 0;
  let target1: number | null = null;
  let target2: number | null = null;
  if (!insufficient) {
    if (bearishSetup) {
      const floor = price * (1 - minProfit);
      const candidates = [floor, price - atrT1];
      if (support != null) candidates.push(support);
      if (swingRange > 0) {
        candidates.push(price - swingRange, price - swingRange * 1.618);
      }
      target1 = Math.min(...candidates);
      const t2c = [target1 * 0.85, price - atrT2];
      if (support != null) t2c.push(support);
      if (swingRange > 0) t2c.push(price - swingRange * 2, price - swingRange * 2.618);
      target2 = Math.min(...t2c);
    } else {
      const floor = price * (1 + minProfit);
      const candidates = [floor, price + atrT1];
      if (resistance != null) candidates.push(resistance);
      if (swingRange > 0) {
        candidates.push(price + swingRange, price + swingRange * 1.618);
      }
      target1 = Math.max(...candidates);
      const t2c = [target1 * 1.15, price + atrT2];
      if (resistance != null) t2c.push(resistance);
      if (swingRange > 0) t2c.push(price + swingRange * 2, price + swingRange * 2.618);
      target2 = Math.max(...t2c);
    }
  }

  return {
    symbol: input.symbol,
    pair: input.pair,
    currentPrice: price,
    timeframe: input.timeframe,
    signal,
    trend,
    entryLow: insufficient ? null : price - band,
    entryHigh: insufficient ? null : price + band * 0.6,
    targetPrice: target1,
    target2,
    stopLoss: insufficient
      ? null
      : bearishSetup
        ? price * (1 + stopPct)
        : price * (1 - stopPct),
    confidence: insufficient ? 0.3 : 0.55,
    risk: "Medium" as const,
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
      momentum:
        closes.length > 10
          ? (closes.at(-1)! / closes.at(-11)! - 1) * 100
          : null,
    },
    reasoning:
      "Local Node fallback insight (Python AI service unavailable). " +
      `Trend=${trend}, RSI=${rsi14?.toFixed(2) ?? "n/a"}. Analytical only.`,
    rationale: [
      `Indicator trend is ${trend}.`,
      `RSI(14)=${rsi14?.toFixed(1) ?? "n/a"}.`,
      "Local fallback used because Python AI service was unavailable.",
    ],
    supportingPredictions: [] as Array<Record<string, unknown>>,
    enginesAgree: false,
    agreement: "single" as const,
    setupConfirmed: !insufficient && (signal === "BUY" || signal === "SELL"),
    setupSide: insufficient ? null : setupSide,
    modelVersion: "local-fallback-v0",
    timestamp: new Date().toISOString(),
    dataQuality: insufficient ? ("insufficient" as const) : ("ok" as const),
  };
}

type Supporting = {
  name: string;
  label: string;
  signal: string;
  trend: string;
  confidence: number;
  bullishProbability: number;
  bearishProbability: number;
  candleCount: number;
  dataQuality: string;
};

/** Local fallback for short multi-TF or long dual consensus. */
export function localPredictConsensus(input: {
  symbol: string;
  pair: string;
  timeframe: string;
  current_price: number;
  mode?: "short" | "long";
  candles_long: Candle[];
  candles_short: Candle[];
  short_interval?: string;
  interval_series?: Array<{ interval: string; candles: Candle[] }>;
}) {
  const series =
    input.interval_series && input.interval_series.length
      ? input.interval_series
      : null;

  if (series || input.mode === "short") {
    const stack = series?.length
      ? series
      : [
          {
            interval: input.short_interval || "1h",
            candles: input.candles_short.length
              ? input.candles_short
              : input.candles_long,
          },
        ];

    const engines = stack.map((s) => {
      const pred = localPredict({
        symbol: input.symbol,
        pair: input.pair,
        timeframe: s.interval === "1m" || s.interval === "5m" ? "15m" : "1h",
        current_price: input.current_price,
        candles: s.candles,
      });
      return { interval: s.interval, pred, bars: s.candles.length };
    });

    const usable = engines.filter((e) => e.pred.dataQuality === "ok");
    const pool = usable.length ? usable : engines;
    const buys = usable.filter((e) => e.pred.signal === "BUY");
    const sells = usable.filter((e) => e.pred.signal === "SELL");
    const n = Math.max(usable.length, 1);
    const need = n <= 2 ? 2 : Math.max(3, Math.ceil(0.6 * n));

    let signal = "HOLD";
    let agree = false;
    if (buys.length >= need && buys.length > sells.length) {
      signal = "BUY";
      agree = true;
    } else if (sells.length >= need && sells.length > buys.length) {
      signal = "SELL";
      agree = true;
    } else {
      const avgBull =
        pool.reduce((s, e) => s + Number(e.pred.bullishProbability), 0) /
        pool.length;
      const avgBear =
        pool.reduce((s, e) => s + Number(e.pred.bearishProbability), 0) /
        pool.length;
      if (Math.abs(avgBull - avgBear) < 0.08) signal = "WAIT";
    }

    const base =
      engines.find((e) => e.interval === "1h")?.pred ||
      engines.find((e) => e.interval === "15m")?.pred ||
      engines[0]?.pred ||
      localPredict({
        symbol: input.symbol,
        pair: input.pair,
        timeframe: "1h",
        current_price: input.current_price,
        candles: input.candles_short,
      });

    const avgBull =
      pool.reduce((s, e) => s + Number(e.pred.bullishProbability), 0) /
      Math.max(pool.length, 1);
    const avgBear =
      pool.reduce((s, e) => s + Number(e.pred.bearishProbability), 0) /
      Math.max(pool.length, 1);
    const setupSide =
      signal === "BUY" || signal === "SELL"
        ? signal
        : buys.length > sells.length
          ? "BUY"
          : sells.length > buys.length
            ? "SELL"
            : avgBull >= avgBear
              ? "BUY"
              : "SELL";

    const supporting: Supporting[] = engines.map((e) => ({
      name: `tf_${e.interval}`,
      label: `${e.interval} chart`,
      signal: e.pred.signal,
      trend: e.pred.trend,
      confidence: Number(e.pred.confidence),
      bullishProbability: Number(e.pred.bullishProbability),
      bearishProbability: Number(e.pred.bearishProbability),
      candleCount: e.bars,
      dataQuality: e.pred.dataQuality,
    }));

    const rationale = [
      `Short-term multi-TF stack: ${supporting
        .map((s) => `${s.label}: ${s.signal}`)
        .join(", ")}.`,
      agree
        ? `Majority agrees on ${signal} — confirmed open/close.`
        : `Provisional ${setupSide} open/close until majority agrees.`,
      "Local Node fallback (Python AI service unavailable).",
    ];

    return {
      ...base,
      timeframe: "1h",
      signal,
      confidence: agree
        ? Math.min(0.9, Number(base.confidence) + 0.1)
        : Math.max(0.35, Number(base.confidence) * 0.8),
      bullishProbability: avgBull,
      bearishProbability: avgBear,
      entryLow: base.entryLow,
      entryHigh: base.entryHigh,
      targetPrice: base.targetPrice,
      target2: base.target2,
      stopLoss: base.stopLoss,
      setupConfirmed: agree,
      setupSide,
      enginesAgree: agree,
      agreement: agree ? ("agree" as const) : ("disagree" as const),
      reasoning: rationale.join(" "),
      rationale,
      supportingPredictions: supporting,
      modelVersion: "local-fallback-short-stack",
      dataQuality: usable.length ? "ok" : "insufficient",
    };
  }

  // Long dual fallback
  const shortInterval = input.short_interval || input.timeframe || "1d";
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
    candles: input.candles_short.length
      ? input.candles_short
      : input.candles_long,
  });

  const agree =
    (long.signal === "BUY" || long.signal === "SELL") &&
    long.signal === short.signal;
  const avgBull =
    (Number(long.bullishProbability) + Number(short.bullishProbability)) / 2;
  const avgBear =
    (Number(long.bearishProbability) + Number(short.bearishProbability)) / 2;
  let signal = agree
    ? long.signal
    : Math.abs(avgBull - avgBear) < 0.08
      ? "WAIT"
      : "HOLD";
  let confidence = agree
    ? Math.min(
        0.9,
        (Number(long.confidence) + Number(short.confidence)) / 2 + 0.1
      )
    : Math.max(
        0.35,
        Math.min(Number(long.confidence), Number(short.confidence)) * 0.75
      );
  if (
    long.dataQuality === "insufficient" &&
    short.dataQuality === "insufficient"
  ) {
    signal = "WAIT";
    confidence = 0.3;
  }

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

  const rationale = [
    `Long-term (1Y daily): ${long.signal}.`,
    `Timing (${shortInterval}): ${short.signal}.`,
    agree
      ? "Both engines agree — confirmed open/close."
      : `Provisional ${setupSide} open/close.`,
    "Local Node fallback (Python AI service unavailable).",
  ];

  return {
    ...long,
    signal,
    confidence,
    bullishProbability: avgBull,
    bearishProbability: avgBear,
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
        label: `Timing (${shortInterval})`,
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
