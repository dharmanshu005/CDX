export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  watchlist: string[];
  settings: {
    defaultPair: string;
    emailAlerts: boolean;
    theme: "dark" | "light";
  };
  created_at: string;
  updated_at: string;
}

export interface HoldingRow {
  id: string;
  user_id: string;
  symbol: string;
  pair: string;
  quantity: number;
  avg_buy_price: number;
  purchase_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PredictionRow {
  id: string;
  symbol: string;
  pair: string;
  current_price: number;
  timeframe: string;
  signal: string;
  trend: string;
  entry_low: number | null;
  entry_high: number | null;
  target_price: number | null;
  stop_loss: number | null;
  confidence: number;
  risk: string;
  bullish_probability: number;
  bearish_probability: number;
  expected_return: number | null;
  volatility: number | null;
  indicators: Record<string, unknown>;
  reasoning: string;
  model_version: string;
  data_quality: string;
  predicted_at: string;
  horizon_ends_at: string;
  settled: boolean;
  outcome: {
    actualPrice: number | null;
    targetHit: boolean;
    stopHit: boolean;
    directionCorrect: boolean | null;
    pnlPct: number | null;
    settledAt: string;
    notes?: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export type AlertType =
  | "price_above"
  | "price_below"
  | "ai_bullish"
  | "ai_bearish"
  | "target_approaching"
  | "stop_approaching"
  | "trend_change";

export interface AlertRow {
  id: string;
  user_id: string;
  type: AlertType;
  pair: string;
  symbol: string;
  threshold: number | null;
  active: boolean;
  triggered_at: string | null;
  last_notified_at: string | null;
  message: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  title: string;
  body: string;
  read: boolean;
  meta: Record<string, unknown> | null;
  created_at: string;
}
