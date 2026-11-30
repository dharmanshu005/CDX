import { getDb } from "../db";
import type { HoldingRow } from "./types";

export const portfolioRepo = {
  async listByUser(userId: string): Promise<HoldingRow[]> {
    const { data, error } = await getDb()
      .from("portfolio_holdings")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []) as HoldingRow[];
  },

  async create(input: {
    userId: string;
    symbol: string;
    pair: string;
    quantity: number;
    avgBuyPrice: number;
    purchaseDate: string;
    notes?: string;
  }): Promise<HoldingRow> {
    const { data, error } = await getDb()
      .from("portfolio_holdings")
      .insert({
        user_id: input.userId,
        symbol: input.symbol,
        pair: input.pair,
        quantity: input.quantity,
        avg_buy_price: input.avgBuyPrice,
        purchase_date: input.purchaseDate,
        notes: input.notes || null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as HoldingRow;
  },

  async update(
    id: string,
    userId: string,
    patch: Partial<{
      symbol: string;
      pair: string;
      quantity: number;
      avgBuyPrice: number;
      purchaseDate: string;
      notes: string;
    }>
  ): Promise<HoldingRow | null> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.symbol !== undefined) payload.symbol = patch.symbol;
    if (patch.pair !== undefined) payload.pair = patch.pair;
    if (patch.quantity !== undefined) payload.quantity = patch.quantity;
    if (patch.avgBuyPrice !== undefined) payload.avg_buy_price = patch.avgBuyPrice;
    if (patch.purchaseDate !== undefined) payload.purchase_date = patch.purchaseDate;
    if (patch.notes !== undefined) payload.notes = patch.notes;

    const { data, error } = await getDb()
      .from("portfolio_holdings")
      .update(payload)
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data as HoldingRow | null;
  },

  async remove(id: string, userId: string): Promise<boolean> {
    const { error, count } = await getDb()
      .from("portfolio_holdings")
      .delete({ count: "exact" })
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw error;
    return (count || 0) > 0;
  },
};
