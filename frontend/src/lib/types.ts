export type SignalAction = "BUY" | "SELL" | "HOLD" | "WAIT";
export type TrendLabel = "Bullish" | "Bearish" | "Neutral";
export type RiskLevel = "Low" | "Medium" | "High";

export type MarketVenue = "spot" | "futures";

export interface MarketMode {
  live: boolean;
  demo: boolean;
  provider: string;
  venue?: MarketVenue;
  message?: string;
}

export interface Ticker {
  market: string;
  pair: string;
  symbol: string;
  lastPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  bid: number;
  ask: number;
  timestamp: number;
  venue?: MarketVenue;
  markPrice?: number;
  fundingRate?: number;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OrderBook {
  pair: string;
  bids: { price: number; quantity: number }[];
  asks: { price: number; quantity: number }[];
  timestamp: number;
}

export interface TradeTick {
  pair: string;
  price: number;
  quantity: number;
  timestamp: number;
  isBuyerMaker: boolean;
}

export interface AnalysisWindowSlice {
  interval: string;
  candleCount: number;
  lookbackLabel: string;
  lookbackStart: string;
  lookbackEnd: string;
}

export interface AnalysisWindow {
  horizon: string;
  horizonLabel: string;
  candleInterval: string;
  candleCount: number;
  lookbackLabel: string;
  lookbackStart: string;
  lookbackEnd: string;
  summary: string;
  mode?: "single" | "consensus" | "short_stack";
  investMode?: "short" | "long";
  investModeLabel?: string;
  longTerm?: AnalysisWindowSlice;
  shortTerm?: AnalysisWindowSlice;
  stack?: AnalysisWindowSlice[];
}

export interface SupportingPrediction {
  name: string;
  label: string;
  signal: SignalAction;
  trend: TrendLabel;
  confidence: number;
  bullishProbability: number;
  bearishProbability: number;
  candleCount: number;
  dataQuality: "ok" | "insufficient" | "demo";
}

/** Forward outlook for next 5m / 15m / 1h / 24h with entry + targets */
export interface FutureHorizonForecast {
  horizon: "5m" | "15m" | "1h" | "24h";
  label: string;
  signal: SignalAction;
  trend: TrendLabel;
  confidence: number;
  projectedPrice: number | null;
  expectedMovePct: number | null;
  entryLow: number | null;
  entryHigh: number | null;
  targetPrice: number | null;
  target2?: number | null;
  stopLoss: number | null;
  summary?: string;
  dataQuality: "ok" | "insufficient" | "demo";
  support?: number | null;
  resistance?: number | null;
  analysisBasis?: string | null;
  lockedUntil?: string | null;
  lockedForSeconds?: number | null;
}

export interface AiPrediction {
  id?: string;
  symbol: string;
  pair: string;
  currentPrice: number;
  timeframe: string;
  signal: SignalAction;
  trend: TrendLabel;
  entryLow: number | null;
  entryHigh: number | null;
  targetPrice: number | null;
  target2?: number | null;
  stopLoss: number | null;
  confidence: number;
  risk: RiskLevel;
  bullishProbability: number;
  bearishProbability: number;
  expectedReturn: number | null;
  volatility: number | null;
  indicators: Record<string, unknown>;
  reasoning: string;
  rationale?: string[];
  supportingPredictions?: SupportingPrediction[];
  enginesAgree?: boolean;
  agreement?: "agree" | "disagree" | "single";
  setupConfirmed?: boolean;
  setupSide?: "BUY" | "SELL" | null;
  futureHorizons?: FutureHorizonForecast[];
  modelVersion: string;
  timestamp: string;
  dataQuality: "ok" | "insufficient" | "demo";
  analysisWindow?: AnalysisWindow;
}

export interface User {
  id: string;
  email: string;
  name: string;
  watchlist: string[];
  settings: {
    defaultPair: string;
    emailAlerts: boolean;
    theme: "dark" | "light";
  };
}
