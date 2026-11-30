import { getDb } from "../db";
import type { PredictionRow } from "./types";

export const predictionsRepo = {
  async create(input: Omit<PredictionRow, "id" | "created_at" | "updated_at" | "settled" | "outcome"> & {
    settled?: boolean;
    outcome?: PredictionRow["outcome"];
  }): Promise<PredictionRow> {
    const { data, error } = await getDb()
      .from("predictions")
      .insert({
        symbol: input.symbol,
        pair: input.pair,
        current_price: input.current_price,
        timeframe: input.timeframe,
        signal: input.signal,
        trend: input.trend,
        entry_low: input.entry_low,
        entry_high: input.entry_high,
        target_price: input.target_price,
        stop_loss: input.stop_loss,
        confidence: input.confidence,
        risk: input.risk,
        bullish_probability: input.bullish_probability,
        bearish_probability: input.bearish_probability,
        expected_return: input.expected_return,
        volatility: input.volatility,
        indicators: input.indicators,
        reasoning: input.reasoning,
        model_version: input.model_version,
        data_quality: input.data_quality,
        predicted_at: input.predicted_at,
        horizon_ends_at: input.horizon_ends_at,
        settled: input.settled ?? false,
        outcome: input.outcome ?? null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as PredictionRow;
  },

  async list(opts: { pair?: string; limit?: number } = {}): Promise<PredictionRow[]> {
    let q = getDb()
      .from("predictions")
      .select("*")
      .order("predicted_at", { ascending: false })
      .limit(opts.limit || 50);
    if (opts.pair) q = q.eq("pair", opts.pair);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as PredictionRow[];
  },

  async listSettled(): Promise<PredictionRow[]> {
    const { data, error } = await getDb()
      .from("predictions")
      .select("*")
      .eq("settled", true);
    if (error) throw error;
    return (data || []) as PredictionRow[];
  },

  async listDue(nowIso: string, limit = 100): Promise<PredictionRow[]> {
    const { data, error } = await getDb()
      .from("predictions")
      .select("*")
      .eq("settled", false)
      .lte("horizon_ends_at", nowIso)
      .limit(limit);
    if (error) throw error;
    return (data || []) as PredictionRow[];
  },

  async settle(
    id: string,
    outcome: NonNullable<PredictionRow["outcome"]>
  ): Promise<void> {
    const { error } = await getDb()
      .from("predictions")
      .update({
        settled: true,
        outcome,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) throw error;
  },
};

export function predictionToApi(p: PredictionRow) {
  return {
    id: p.id,
    _id: p.id,
    symbol: p.symbol,
    pair: p.pair,
    currentPrice: Number(p.current_price),
    timeframe: p.timeframe,
    signal: p.signal,
    trend: p.trend,
    entryLow: p.entry_low,
    entryHigh: p.entry_high,
    targetPrice: p.target_price,
    stopLoss: p.stop_loss,
    confidence: Number(p.confidence),
    risk: p.risk,
    bullishProbability: Number(p.bullish_probability),
    bearishProbability: Number(p.bearish_probability),
    expectedReturn: p.expected_return,
    volatility: p.volatility,
    indicators: p.indicators,
    reasoning: p.reasoning,
    modelVersion: p.model_version,
    dataQuality: p.data_quality,
    predictedAt: p.predicted_at,
    horizonEndsAt: p.horizon_ends_at,
    settled: p.settled,
    outcome: p.outcome,
  };
}
