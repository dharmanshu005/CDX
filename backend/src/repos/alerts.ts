import { getDb } from "../db";
import type { AlertRow, AlertType, NotificationRow } from "./types";

export const alertsRepo = {
  async listByUser(userId: string): Promise<AlertRow[]> {
    const { data, error } = await getDb()
      .from("alerts")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data || []) as AlertRow[];
  },

  async listActive(limit = 500): Promise<AlertRow[]> {
    const { data, error } = await getDb()
      .from("alerts")
      .select("*")
      .eq("active", true)
      .limit(limit);
    if (error) throw error;
    return (data || []) as AlertRow[];
  },

  async listActiveByTypePair(
    type: AlertType,
    pair: string
  ): Promise<AlertRow[]> {
    const { data, error } = await getDb()
      .from("alerts")
      .select("*")
      .eq("active", true)
      .eq("type", type)
      .eq("pair", pair)
      .limit(100);
    if (error) throw error;
    return (data || []) as AlertRow[];
  },

  async create(input: {
    userId: string;
    type: AlertType;
    pair: string;
    symbol: string;
    threshold?: number;
    message?: string;
  }): Promise<AlertRow> {
    const { data, error } = await getDb()
      .from("alerts")
      .insert({
        user_id: input.userId,
        type: input.type,
        pair: input.pair,
        symbol: input.symbol,
        threshold: input.threshold ?? null,
        message: input.message ?? null,
        active: true,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as AlertRow;
  },

  async update(
    id: string,
    userId: string,
    patch: Partial<{
      active: boolean;
      threshold: number;
      message: string;
      triggered_at: string;
      last_notified_at: string;
    }>
  ): Promise<AlertRow | null> {
    const { data, error } = await getDb()
      .from("alerts")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data as AlertRow | null;
  },

  async touch(id: string, patch: Partial<AlertRow>): Promise<void> {
    const { error } = await getDb()
      .from("alerts")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
  },

  async remove(id: string, userId: string): Promise<boolean> {
    const { error, count } = await getDb()
      .from("alerts")
      .delete({ count: "exact" })
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw error;
    return (count || 0) > 0;
  },
};

export const notificationsRepo = {
  async listByUser(userId: string, limit = 100): Promise<NotificationRow[]> {
    const { data, error } = await getDb()
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data || []) as NotificationRow[];
  },

  async create(input: {
    userId: string;
    title: string;
    body: string;
    meta?: Record<string, unknown>;
  }): Promise<NotificationRow> {
    const { data, error } = await getDb()
      .from("notifications")
      .insert({
        user_id: input.userId,
        title: input.title,
        body: input.body,
        meta: input.meta || null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return data as NotificationRow;
  },

  async markRead(id: string, userId: string): Promise<NotificationRow | null> {
    const { data, error } = await getDb()
      .from("notifications")
      .update({ read: true })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data as NotificationRow | null;
  },
};
