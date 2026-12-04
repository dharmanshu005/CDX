import { Router } from "express";
import { z } from "zod";
import {
  buildConsensusAnalysisWindow,
  buildShortStackAnalysisWindow,
  candleIntervalForHorizon,
} from "../market/analysisWindow";
import { marketService } from "../market/marketService";
import { aiClient } from "../services/aiClient";
import { optionalAuth } from "../middleware/auth";
import { notifyAiSignalAlerts } from "../workers/aiAlertHook";
import { predictionToApi, predictionsRepo } from "../repos/predictions";

const router = Router();

const horizonMs: Record<string, number> = {
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "4h": 4 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
};

/** Timing-engine bar count by horizon. */
const SHORT_CANDLE_LIMIT: Record<string, number> = {
  "15m": 300,
  "1h": 300,
  "4h": 200,
  "24h": 200,
  "7d": 120,
  "30d": 200,
  "90d": 370,
};

/** Full coin chart stack used for consensus + future prediction. */
const FULL_STACK: Array<{ interval: string; limit: number }> = [
  { interval: "1m", limit: 300 }, // ≥4h of 1m bars for S/R lock
  { interval: "5m", limit: 240 },
  { interval: "15m", limit: 240 },
  { interval: "30m", limit: 200 },
  { interval: "1h", limit: 200 },
  { interval: "1d", limit: 200 },
  { interval: "1w", limit: 120 },
  { interval: "1M", limit: 60 },
  { interval: "1Y", limit: 370 },
];

function resolveInvestTimeframe(
  rawTf: string,
  mode: "short" | "long"
): string {
  if (mode === "long") {
    if (rawTf === "30d" || rawTf === "90d") return rawTf;
    if (rawTf === "7d") return "7d";
    // Map short labels when user toggles to long
    if (rawTf === "24h" || rawTf === "4h") return "7d";
    return "30d";
  }
  if (["15m", "1h", "4h", "24h"].includes(rawTf)) return rawTf;
  if (rawTf === "7d" || rawTf === "30d" || rawTf === "90d") return "24h";
  return "1h";
}

async function persistPrediction(raw: Record<string, unknown>) {
  const timeframe = String(raw.timeframe || "1h");
  const predictedAt = new Date();
  return predictionsRepo.create({
    symbol: String(raw.symbol || ""),
    pair: String(raw.pair || ""),
    current_price: Number(raw.currentPrice || raw.current_price || 0),
    timeframe,
    signal: String(raw.signal || "WAIT"),
    trend: String(raw.trend || "Neutral"),
    entry_low: (raw.entryLow ?? raw.entry_low ?? null) as number | null,
    entry_high: (raw.entryHigh ?? raw.entry_high ?? null) as number | null,
    target_price: (raw.targetPrice ?? raw.target_price ?? null) as number | null,
    stop_loss: (raw.stopLoss ?? raw.stop_loss ?? null) as number | null,
    confidence: Number(raw.confidence || 0),
    risk: String(raw.risk || "Medium"),
    bullish_probability: Number(
      raw.bullishProbability ?? raw.bullish_probability ?? 0.5
    ),
    bearish_probability: Number(
      raw.bearishProbability ?? raw.bearish_probability ?? 0.5
    ),
    expected_return: (raw.expectedReturn ?? raw.expected_return ?? null) as
      | number
      | null,
    volatility: (raw.volatility ?? null) as number | null,
    indicators: (raw.indicators as Record<string, unknown>) || {},
    reasoning: String(raw.reasoning || ""),
    model_version: String(raw.modelVersion || raw.model_version || "v0"),
    data_quality: String(raw.dataQuality || raw.data_quality || "ok"),
    predicted_at: predictedAt.toISOString(),
    horizon_ends_at: new Date(
      predictedAt.getTime() + (horizonMs[timeframe] || horizonMs["1h"])
    ).toISOString(),
  });
}

/** Short = multi-TF 1m–1h stack; Long = 1Y dual consensus. */
async function runConsensusPrediction(
  pair: string,
  timeframe: string,
  investMode: "short" | "long" = "short"
) {
  const resolvedTf =
    investMode === "short"
      ? "1h"
      : resolveInvestTimeframe(timeframe, investMode);
  const ticker = await marketService.getTicker(pair);
  const symbol =
    ticker?.symbol || pair.split("-").pop()?.split("_")[0] || pair;

  // Always load every chart so future prediction can vote across 1m→1Y
  const fetched = await Promise.all(
    FULL_STACK.map(async (s) => {
      try {
        const { candles } = await marketService.getCandles(
          pair,
          s.interval,
          s.limit
        );
        return { interval: s.interval, candles };
      } catch {
        return { interval: s.interval, candles: [] };
      }
    })
  );

  if (investMode === "short") {
    const currentPrice =
      ticker?.lastPrice ||
      fetched.find((f) => f.candles.length)?.candles.at(-1)?.close ||
      0;

    const analysisWindow = {
      ...buildShortStackAnalysisWindow({ series: fetched }),
      investMode,
      investModeLabel: "Short-term trade",
      horizonLabel: "All charts (1m–1Y) → future 5m / 15m / 1h",
      candleInterval: "1m+5m+15m+30m+1h+1d+1w+1M+1Y",
      summary:
        "Analyzed all graphs for this coin (1m, 5m, 15m, 30m, 1h, 1d, 1w, 1M, 1Y). Near-term charts vote the trade bias; future 5m/15m/1h targets use the full multi-timeframe stack.",
    };

    const prediction = await aiClient.predictConsensus({
      symbol,
      pair,
      timeframe: "1h",
      mode: "short",
      current_price: currentPrice,
      candles_long: fetched.find((f) => f.interval === "1Y")?.candles || [],
      candles_short: fetched.find((f) => f.interval === "1h")?.candles || [],
      short_interval: "1h",
      interval_series: fetched,
    });

    return { symbol, prediction, analysisWindow, timeframe: "1h" };
  }

  const shortInterval = candleIntervalForHorizon(resolvedTf);
  const candlesLong =
    fetched.find((f) => f.interval === "1Y")?.candles ||
    (await marketService.getCandles(pair, "1Y", 370)).candles;
  const candlesShort =
    fetched.find((f) => f.interval === shortInterval)?.candles ||
    fetched.find((f) => f.interval === "1d")?.candles ||
    [];
  const currentPrice =
    ticker?.lastPrice ||
    candlesShort.at(-1)?.close ||
    candlesLong.at(-1)?.close ||
    0;

  const analysisWindow = {
    ...buildConsensusAnalysisWindow({
      timeframe: resolvedTf,
      shortInterval,
      longCandles: candlesLong,
      shortCandles: candlesShort,
    }),
    investMode,
    investModeLabel: "Long-term invest",
    stack: buildShortStackAnalysisWindow({ series: fetched }).stack,
    summary:
      "Long-term dual engine plus full chart stack (1m–1Y) for future 5m/15m/1h prediction windows.",
  };

  const prediction = await aiClient.predictConsensus({
    symbol,
    pair,
    timeframe: resolvedTf,
    mode: "long",
    current_price: currentPrice,
    candles_long: candlesLong,
    candles_short: candlesShort,
    short_interval: shortInterval,
    // Full stack so future horizons still see every graph
    interval_series: fetched,
  });

  return { symbol, prediction, analysisWindow, timeframe: resolvedTf };
}

router.get("/health", async (_req, res) => {
  try {
    const health = await aiClient.health();
    res.json({ ok: true, ai: health });
  } catch (err) {
    res.status(503).json({
      ok: false,
      error: err instanceof Error ? err.message : "AI unavailable",
    });
  }
});

router.post("/insight/:pair/reset-lock", optionalAuth, async (req, res) => {
  try {
    const pair = decodeURIComponent(req.params.pair);
    const symbol = String(req.body?.symbol || req.query.symbol || "");
    const investMode =
      String(req.query.mode || req.body?.mode || "short").toLowerCase() === "long"
        ? "long"
        : "short";
    const timeframe = String(
      req.query.timeframe || req.body?.timeframe || (investMode === "long" ? "30d" : "1h")
    );
    await aiClient.resetHorizonLock({ pair, symbol });
    const result = await runConsensusPrediction(pair, timeframe, investMode);
    res.json({
      ok: true,
      reset: true,
      mode: marketService.getMode(),
      analysisWindow: result.analysisWindow,
      prediction: {
        ...result.prediction,
        analysisWindow: result.analysisWindow,
      },
      message:
        "Reset done. Next 1h prediction recomputed from last 4h CoinDCX support/resistance and locked for 1 hour.",
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Reset lock failed",
    });
  }
});

router.get("/insight/:pair", optionalAuth, async (req, res) => {
  try {
    const pair = decodeURIComponent(req.params.pair);
    const investMode =
      String(req.query.mode || "short").toLowerCase() === "long"
        ? "long"
        : "short";
    const timeframe = String(req.query.timeframe || (investMode === "long" ? "30d" : "1h"));
    const { symbol, prediction, analysisWindow } = await runConsensusPrediction(
      pair,
      timeframe,
      investMode
    );

    let savedId: string | undefined;
    try {
      const saved = await persistPrediction(prediction);
      savedId = saved.id;
    } catch (persistErr) {
      console.warn(
        "[ai] prediction persist failed (returning live insight anyway):",
        persistErr instanceof Error ? persistErr.message : persistErr
      );
    }
    void notifyAiSignalAlerts({
      pair: String(prediction.pair || pair),
      symbol: String(prediction.symbol || symbol),
      signal: String(prediction.signal || "WAIT"),
      confidence: Number(prediction.confidence || 0),
      trend: String(prediction.trend || "Neutral"),
    });
    res.json({
      mode: marketService.getMode(),
      analysisWindow,
      prediction: { ...prediction, id: savedId, analysisWindow },
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Insight failed",
    });
  }
});

router.get("/analyze/:pair", async (req, res) => {
  try {
    const pair = decodeURIComponent(req.params.pair);
    const investMode =
      String(req.query.mode || "short").toLowerCase() === "long"
        ? "long"
        : "short";
    const timeframe = String(req.query.timeframe || (investMode === "long" ? "30d" : "1h"));
    const { prediction, analysisWindow } = await runConsensusPrediction(
      pair,
      timeframe,
      investMode
    );

    res.json({
      mode: marketService.getMode(),
      analysisWindow,
      analysis: { ...prediction, analysisWindow },
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Analyze failed",
    });
  }
});

router.get("/scanner", async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 30), 40);
    const investMode =
      String(req.query.mode || "short").toLowerCase() === "long"
        ? "long"
        : "short";
    const scanTf = investMode === "long" ? "30d" : "1h";
    const candleIv = investMode === "long" ? "1d" : "15m";
    const candleLimit = investMode === "long" ? 200 : 120;
    const venue =
      String(req.query.venue || "futures").toLowerCase() === "spot"
        ? "spot"
        : "futures";
    marketService.setVenue(venue);
    const tickers = (await marketService.getTickers(venue))
      .filter((t) => t.pair.includes("_USDT"))
      .sort((a, b) => b.volume24h - a.volume24h)
      .slice(0, limit);

    const items = [];
    for (const t of tickers) {
      const { candles } = await marketService.getCandles(
        t.pair,
        candleIv,
        candleLimit,
        venue
      );
      items.push({
        symbol: t.symbol,
        pair: t.pair,
        current_price: t.lastPrice,
        change_24h: t.change24h,
        volume_24h: t.volume24h,
        candles,
      });
    }
    const scanned = await aiClient.scan({ items, timeframe: scanTf });
    // Stamp investing horizon onto each row for the UI
    const rawRows = (scanned.results || []) as Array<Record<string, unknown>>;
    const results = rawRows.map((r) => {
      const signal = String(r.signal || "WAIT");
      const confidence = Number(r.confidence || 0);
      const change24h = Number(r.change24h ?? r.change_24h ?? 0);
      const volume24h = Number(r.volume24h ?? r.volume_24h ?? 0);
      // Rank score: model confidence + mild trend confirmation from 24h move
      const trendBoost =
        signal === "BUY"
          ? Math.max(-0.05, Math.min(0.08, change24h / 100))
          : signal === "SELL"
            ? Math.max(-0.05, Math.min(0.08, -change24h / 100))
            : 0;
      const rankScore = confidence + trendBoost + Math.min(0.03, Math.log10(volume24h + 10) / 100);
      return {
        ...r,
        signal,
        confidence,
        change24h,
        volume24h,
        lastPrice: Number(r.lastPrice ?? r.current_price ?? 0),
        timeframe: scanTf,
        investMode,
        entryLow: (r.entryLow as number | null | undefined) ?? null,
        entryHigh: (r.entryHigh as number | null | undefined) ?? null,
        targetPrice: (r.targetPrice as number | null | undefined) ?? null,
        stopLoss: (r.stopLoss as number | null | undefined) ?? null,
        rankScore,
      };
    });
    const byRank = (a: (typeof results)[number], b: (typeof results)[number]) =>
      Number(b.rankScore || 0) - Number(a.rankScore || 0);
    const topBuysToday = results
      .filter((r) => r.signal === "BUY")
      .sort(byRank)
      .slice(0, 5);
    const topSellsToday = results
      .filter((r) => r.signal === "SELL")
      .sort(byRank)
      .slice(0, 5);
    const buy = results.filter((r) => r.signal === "BUY").length;
    const sell = results.filter((r) => r.signal === "SELL").length;
    const wait = results.filter(
      (r) => r.signal === "WAIT" || r.signal === "HOLD"
    ).length;
    res.json({
      mode: marketService.getMode(),
      venue,
      investMode,
      timeframe: scanTf,
      summary: {
        buy,
        sell,
        wait,
        total: results.length,
        bias:
          buy > sell + 2 ? "Bullish" : sell > buy + 2 ? "Bearish" : "Neutral",
      },
      topBuysToday,
      topSellsToday,
      results,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Scanner failed",
    });
  }
});

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
  pair: z.string().optional(),
});

router.post("/chat", async (req, res) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  try {
    let context: Record<string, unknown> = {
      disclaimer:
        "Analytical insights only. Not financial advice. No order execution.",
      mode: marketService.getMode(),
    };
    if (parsed.data.pair) {
      const pair = parsed.data.pair;
      const { prediction, analysisWindow } = await runConsensusPrediction(
        pair,
        "1h"
      );
      const ticker = await marketService.getTicker(pair);
      context = {
        ...context,
        ticker,
        analysis: prediction,
        analysisWindow,
      };
    }
    const reply = await aiClient.chat({
      message: parsed.data.message,
      context,
    });
    res.json(reply);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Chat failed",
    });
  }
});

router.get("/predictions", async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 50), 200);
  const pair = req.query.pair ? String(req.query.pair) : undefined;
  const predictions = await predictionsRepo.list({ pair, limit });
  res.json({ predictions: predictions.map(predictionToApi) });
});

router.get("/accuracy", async (_req, res) => {
  const settled = await predictionsRepo.listSettled();
  const total = settled.length;
  const correct = settled.filter((p) => p.outcome?.directionCorrect).length;
  const bySignal: Record<string, { total: number; correct: number }> = {};
  const byTimeframe: Record<string, { total: number; correct: number }> = {};
  for (const p of settled) {
    bySignal[p.signal] ||= { total: 0, correct: 0 };
    bySignal[p.signal].total += 1;
    if (p.outcome?.directionCorrect) bySignal[p.signal].correct += 1;
    byTimeframe[p.timeframe] ||= { total: 0, correct: 0 };
    byTimeframe[p.timeframe].total += 1;
    if (p.outcome?.directionCorrect) byTimeframe[p.timeframe].correct += 1;
  }
  const avgPnl =
    total === 0
      ? null
      : settled.reduce((s, p) => s + (p.outcome?.pnlPct || 0), 0) / total;
  res.json({
    verified: true,
    sampleSize: total,
    overallAccuracy: total ? correct / total : null,
    bySignal,
    byTimeframe,
    avgSimulatedPnlPct: avgPnl,
    note:
      total < 30
        ? "Insufficient settled sample — do not treat accuracy as validated."
        : "Accuracy includes fee and slippage assumptions from server config.",
  });
});

export default router;
