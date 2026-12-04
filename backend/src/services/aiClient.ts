import { config } from "../config";
import { Candle } from "../market/types";
import { localPredict, localPredictConsensus } from "./localInsight";

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${config.aiServiceUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI service ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${config.aiServiceUrl}${path}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI service ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

type PredictPayload = {
  symbol: string;
  pair: string;
  timeframe: string;
  current_price: number;
  candles: Candle[];
};

type ConsensusPayload = {
  symbol: string;
  pair: string;
  timeframe: string;
  current_price: number;
  mode?: "short" | "long";
  candles_long: Candle[];
  candles_short: Candle[];
  short_interval: string;
  interval_series?: Array<{ interval: string; candles: Candle[] }>;
};

export const aiClient = {
  health: () => getJson<{ status: string }>("/health"),
  analyze: async (payload: PredictPayload) => {
    try {
      return await postJson<Record<string, unknown>>("/v1/analyze", payload);
    } catch {
      return localPredict(payload);
    }
  },
  predict: async (payload: PredictPayload) => {
    try {
      return await postJson<Record<string, unknown>>("/v1/predict", payload);
    } catch {
      return localPredict(payload);
    }
  },
  /** 1Y daily structure + short-term timing; BUY/SELL only when both agree. */
  predictConsensus: async (payload: ConsensusPayload) => {
    try {
      return await postJson<Record<string, unknown>>(
        "/v1/predict-consensus",
        payload
      );
    } catch {
      return localPredictConsensus(payload);
    }
  },
  scan: async (payload: {
    items: Array<{
      symbol: string;
      pair: string;
      current_price: number;
      change_24h: number;
      volume_24h: number;
      candles: Candle[];
    }>;
    timeframe?: string;
  }) => {
    const timeframe = payload.timeframe || "1h";
    try {
      return await postJson<{ results: Record<string, unknown>[] }>(
        "/v1/scan",
        payload
      );
    } catch {
      const results: Record<string, unknown>[] = payload.items.map((item) => {
        const pred = localPredict({
          symbol: item.symbol,
          pair: item.pair,
          timeframe,
          current_price: item.current_price,
          candles: item.candles,
        });
        const confidence = Number(pred.confidence || 0);
        return {
          symbol: item.symbol,
          pair: item.pair,
          lastPrice: item.current_price,
          change24h: item.change_24h,
          volume24h: item.volume_24h,
          signal: pred.signal,
          trend: pred.trend,
          confidence,
          aiScore: Math.round(Math.max(0, Math.min(1, confidence)) * 100),
          risk: pred.risk,
          entryLow: pred.entryLow,
          entryHigh: pred.entryHigh,
          targetPrice: pred.targetPrice,
          stopLoss: pred.stopLoss,
          bullishProbability: pred.bullishProbability,
          bearishProbability: pred.bearishProbability,
          expectedReturn: pred.expectedReturn,
          reasoning: pred.reasoning,
          modelVersion: pred.modelVersion,
          dataQuality: pred.dataQuality,
          flags:
            pred.signal === "BUY" || pred.signal === "SELL"
              ? [`local_${String(pred.signal).toLowerCase()}`]
              : [],
          timestamp: pred.timestamp,
        };
      });
      return { results };
    }
  },
  /** Clear locked next-1h forecast so the next consensus run recomputes from last 4h S/R. */
  resetHorizonLock: async (payload: { pair: string; symbol?: string }) => {
    try {
      return await postJson<{
        ok: boolean;
        cleared: boolean;
        pair: string;
        message?: string;
      }>("/v1/reset-horizon-lock", {
        pair: payload.pair,
        symbol: payload.symbol || "",
      });
    } catch {
      // Local fallback has no shared lock store — treat as cleared
      return {
        ok: true,
        cleared: true,
        pair: payload.pair,
        message: "AI offline — local mode has no lock store; refresh to recompute.",
      };
    }
  },
  chat: async (payload: {
    message: string;
    context?: Record<string, unknown>;
  }) => {
    try {
      return await postJson<{ reply: string; used_context: boolean }>(
        "/v1/chat",
        payload
      );
    } catch {
      const ctx = payload.context || {};
      return {
        used_context: Boolean(Object.keys(ctx).length),
        reply:
          "AI service is offline, so this is a structured fallback. " +
          "Use the Insight panel numbers only — I will not invent prices. " +
          `Context keys: ${Object.keys(ctx).join(", ") || "none"}. ` +
          `Your question: ${payload.message}`,
      };
    }
  },
};
