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
        ? support != null && support < price
          ? support
          : price - 2 * a
        : resistance != null && resistance > price
          ? resistance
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
    futureHorizons: buildFutureHorizonsFromEngines(
      [
        {
          name: `tf_${input.timeframe}`,
          signal,
          trend,
          confidence: insufficient ? 0.3 : 0.55,
          bullishProbability,
          bearishProbability,
          dataQuality: insufficient ? "insufficient" : "ok",
          atr: atrProxy,
          support,
          resistance,
        },
      ],
      price
    ),
    modelVersion: "local-fallback-v0",
    timestamp: new Date().toISOString(),
    dataQuality: insufficient ? ("insufficient" as const) : ("ok" as const),
  };
}

type HorizonEngine = {
  name: string;
  signal: string;
  trend: string;
  confidence: number;
  bullishProbability: number;
  bearishProbability: number;
  dataQuality: string;
  atr: number | null;
  support: number | null;
  resistance: number | null;
};

function buildFutureHorizonsFromEngines(
  engines: HorizonEngine[],
  price: number
) {
  const specs: Array<{
    horizon: "5m" | "15m" | "1h" | "24h";
    label: string;
    preferred: string[];
    atrScale: number;
  }> = [
    {
      horizon: "5m",
      label: "Next 5 minutes",
      preferred: ["tf_5m", "tf_1m", "tf_15m"],
      atrScale: 0.85,
    },
    {
      horizon: "15m",
      label: "Next 15 minutes",
      preferred: ["tf_15m", "tf_5m", "tf_30m", "tf_1h"],
      atrScale: 1.15,
    },
    {
      horizon: "1h",
      label: "Next 1 hour",
      preferred: ["tf_1h", "tf_30m", "tf_15m", "tf_1d"],
      atrScale: 1.6,
    },
    {
      horizon: "24h",
      label: "Next 24 hours",
      preferred: ["tf_1d", "tf_1h", "tf_1w", "tf_1Y"],
      atrScale: 2.4,
    },
  ];

  const usable = engines.filter((e) => e.dataQuality !== "insufficient");
  const pool = usable.length ? usable : engines;
  const buys = usable.filter((e) => e.signal === "BUY");
  const sells = usable.filter((e) => e.signal === "SELL");
  const n = Math.max(usable.length, 1);
  const need = n <= 2 ? 2 : Math.max(3, Math.ceil(0.55 * n));
  const avgBull =
    pool.reduce((s, e) => s + e.bullishProbability, 0) / Math.max(pool.length, 1);
  const avgBear =
    pool.reduce((s, e) => s + e.bearishProbability, 0) / Math.max(pool.length, 1);
  let signal = "HOLD";
  let side: "BUY" | "SELL" = avgBull >= avgBear ? "BUY" : "SELL";
  let trend = "Neutral";
  let confidence =
    pool.reduce((s, e) => s + e.confidence, 0) / Math.max(pool.length, 1);
  if (buys.length >= need && buys.length > sells.length) {
    signal = "BUY";
    side = "BUY";
    trend = "Bullish";
    confidence = Math.min(
      0.95,
      buys.reduce((s, e) => s + e.confidence, 0) / buys.length + 0.05
    );
  } else if (sells.length >= need && sells.length > buys.length) {
    signal = "SELL";
    side = "SELL";
    trend = "Bearish";
    confidence = Math.min(
      0.95,
      sells.reduce((s, e) => s + e.confidence, 0) / sells.length + 0.05
    );
  } else if (Math.abs(avgBull - avgBear) < 0.08) {
    signal = "WAIT";
  }

  const supports = usable
    .map((e) => e.support)
    .filter((v): v is number => v != null);
  const resists = usable
    .map((e) => e.resistance)
    .filter((v): v is number => v != null);
  const mergedSupport = supports.length ? Math.min(...supports) : null;
  const mergedResistance = resists.length ? Math.max(...resists) : null;
  const chartsLine = engines.map((e) => `${e.name.replace("tf_", "")}:${e.signal}`).join(", ");

  const byName = new Map(engines.map((e) => [e.name, e]));
  return specs.map((spec) => {
    let local: HorizonEngine | undefined;
    for (const name of spec.preferred) {
      const hit = byName.get(name);
      if (hit && hit.dataQuality !== "insufficient") {
        local = hit;
        break;
      }
    }
    local = local || usable[0] || engines[0];

    if (!usable.length || price <= 0) {
      return {
        horizon: spec.horizon,
        label: spec.label,
        signal: "WAIT",
        trend: "Neutral",
        confidence: 0.3,
        projectedPrice: null,
        expectedMovePct: null,
        entryLow: null,
        entryHigh: null,
        targetPrice: null,
        target2: null,
        stopLoss: null,
        summary: `Need more candles across 1m–1Y for ${spec.label}.`,
        dataQuality: "insufficient" as const,
      };
    }

    const h1 = byName.get("tf_1h") || local;
    const srSupport = h1?.support ?? mergedSupport;
    const srResist = h1?.resistance ?? mergedResistance;

    // 1h / 24h: S/R decides BUY/SELL with fixed targets (client review)
    if (
      (spec.horizon === "1h" || spec.horizon === "24h") &&
      srSupport != null &&
      srResist != null &&
      srResist > srSupport
    ) {
      const mid = (srSupport + srResist) / 2;
      const pos = (price - srSupport) / (srResist - srSupport);
      let srSide: "BUY" | "SELL" = price >= mid ? "SELL" : "BUY";
      let srSignal: string = pos <= 0.45 ? "BUY" : pos >= 0.55 ? "SELL" : "HOLD";
      if (pos <= 0.45) srSide = "BUY";
      if (pos >= 0.55) srSide = "SELL";
      const atr = (local?.atr ?? price * 0.015) * 0.25;
      const band = Math.max(atr, price * 0.0015);
      const entryLow =
        srSide === "BUY" ? price - band : Math.max(price - band * 0.5, srSupport);
      const entryHigh =
        srSide === "BUY" ? Math.min(price + band * 0.5, srResist) : price + band;
      const target1 = srSide === "BUY" ? srResist : srSupport;
      const span = srResist - srSupport;
      const target2 =
        srSide === "BUY" ? srResist + span * 0.25 : srSupport - span * 0.25;
      const stopLoss = srSide === "BUY" ? srSupport : srResist;
      const movePct = ((target1 - price) / price) * 100;
      return {
        horizon: spec.horizon,
        label: spec.label,
        signal: srSignal,
        trend: srSide === "BUY" ? "Bullish" : "Bearish",
        confidence: Math.min(0.9, 0.55 + Math.abs(pos - 0.5)),
        projectedPrice: target1,
        expectedMovePct: movePct,
        entryLow,
        entryHigh,
        targetPrice: target1,
        target2,
        stopLoss,
        summary: `${spec.label}: S/R → ${srSignal}. Support ${srSupport}, resistance ${srResist}. Fixed target ${target1}.`,
        dataQuality: "ok" as const,
      };
    }

    const atr = (local?.atr ?? price * 0.015) * spec.atrScale;
    const strength = 0.45 + 0.55 * Math.min(Math.max(confidence, 0), 1);
    const delta = atr * strength;
    let projected = side === "SELL" ? price - delta : price + delta;
    const entryLow = side === "SELL" ? price - 0.15 * atr : price - 0.25 * atr;
    const entryHigh = side === "SELL" ? price + 0.25 * atr : price + 0.15 * atr;
    const target1 =
      side === "SELL"
        ? mergedSupport != null && mergedSupport < price
          ? mergedSupport
          : price - 2 * atr
        : mergedResistance != null && mergedResistance > price
          ? mergedResistance
          : price + 2 * atr;
    const target2 =
      side === "SELL"
        ? Math.min(target1, price) - 1.2 * atr
        : Math.max(target1, price) + 1.2 * atr;
    const stopLoss = side === "SELL" ? price + 1.5 * atr : price - 1.5 * atr;
    if (side === "BUY") projected = Math.min(Math.max(projected, price), target1);
    else projected = Math.max(Math.min(projected, price), target1);
    const movePct = ((projected - price) / price) * 100;

    return {
      horizon: spec.horizon,
      label: spec.label,
      signal,
      trend,
      confidence,
      projectedPrice: projected,
      expectedMovePct: movePct,
      entryLow,
      entryHigh,
      targetPrice: target1,
      target2,
      stopLoss,
      summary: `${spec.label}: all-graph bias ${signal}. Projected ${projected.toFixed(4)} (${movePct >= 0 ? "+" : ""}${movePct.toFixed(2)}%). Charts: ${chartsLine}.`,
      dataQuality: "ok" as const,
    };
  });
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

    const horizonEngines: HorizonEngine[] = engines.map((e) => ({
      name: `tf_${e.interval}`,
      signal: String(e.pred.signal),
      trend: String(e.pred.trend),
      confidence: Number(e.pred.confidence),
      bullishProbability: Number(e.pred.bullishProbability),
      bearishProbability: Number(e.pred.bearishProbability),
      dataQuality: String(e.pred.dataQuality),
      atr: (e.pred.indicators as { atr14?: number | null } | undefined)?.atr14 ?? null,
      support:
        (e.pred.indicators as { support?: number | null } | undefined)?.support ??
        null,
      resistance:
        (e.pred.indicators as { resistance?: number | null } | undefined)
          ?.resistance ?? null,
    }));
    const futureHorizons = buildFutureHorizonsFromEngines(
      horizonEngines,
      input.current_price
    );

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
      futureHorizons,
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
    futureHorizons: buildFutureHorizonsFromEngines(
      [
        {
          name: "tf_1h",
          signal: String(short.signal),
          trend: String(short.trend),
          confidence: Number(short.confidence),
          bullishProbability: Number(short.bullishProbability),
          bearishProbability: Number(short.bearishProbability),
          dataQuality: String(short.dataQuality),
          atr:
            (short.indicators as { atr14?: number | null } | undefined)?.atr14 ??
            null,
          support:
            (short.indicators as { support?: number | null } | undefined)
              ?.support ?? null,
          resistance:
            (short.indicators as { resistance?: number | null } | undefined)
              ?.resistance ?? null,
        },
        {
          name: "tf_15m",
          signal: String(long.signal),
          trend: String(long.trend),
          confidence: Number(long.confidence),
          bullishProbability: Number(long.bullishProbability),
          bearishProbability: Number(long.bearishProbability),
          dataQuality: String(long.dataQuality),
          atr:
            (long.indicators as { atr14?: number | null } | undefined)?.atr14 ??
            null,
          support:
            (long.indicators as { support?: number | null } | undefined)
              ?.support ?? null,
          resistance:
            (long.indicators as { resistance?: number | null } | undefined)
              ?.resistance ?? null,
        },
      ],
      input.current_price
    ),
    modelVersion: "local-fallback-consensus-1y",
    dataQuality:
      long.dataQuality === "ok" || short.dataQuality === "ok"
        ? "ok"
        : "insufficient",
  };
}
