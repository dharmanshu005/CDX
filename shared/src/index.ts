export type SignalAction = "BUY" | "SELL" | "HOLD" | "WAIT";
export type TrendLabel = "Bullish" | "Bearish" | "Neutral";
export type RiskLevel = "Low" | "Medium" | "High";
export type PredictionHorizon = "15m" | "1h" | "4h" | "24h";
export type ChartInterval =
  | "1m"
  | "5m"
  | "15m"
  | "30m"
  | "1h"
  | "4h"
  | "1d"
  | "1w";

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TickerSnapshot {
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
}

export interface OrderBookLevel {
  price: number;
  quantity: number;
}

export interface OrderBookSnapshot {
  pair: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  timestamp: number;
}

export interface TradeTick {
  pair: string;
  price: number;
  quantity: number;
  timestamp: number;
  isBuyerMaker: boolean;
}

export interface TechnicalIndicators {
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  ema20: number | null;
  ema50: number | null;
  sma20: number | null;
  sma50: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  atr14: number | null;
  volumeSma20: number | null;
  support: number | null;
  resistance: number | null;
  trend: TrendLabel;
  momentum: number | null;
}

export interface AiPrediction {
  id?: string;
  symbol: string;
  pair: string;
  currentPrice: number;
  timeframe: PredictionHorizon;
  signal: SignalAction;
  trend: TrendLabel;
  entryLow: number | null;
  entryHigh: number | null;
  targetPrice: number | null;
  stopLoss: number | null;
  confidence: number;
  risk: RiskLevel;
  bullishProbability: number;
  bearishProbability: number;
  expectedReturn: number | null;
  volatility: number | null;
  indicators: TechnicalIndicators;
  reasoning: string;
  modelVersion: string;
  timestamp: string;
  dataQuality: "ok" | "insufficient" | "demo";
}

export interface ScannerResult {
  symbol: string;
  pair: string;
  lastPrice: number;
  change24h: number;
  volume24h: number;
  signal: SignalAction;
  trend: TrendLabel;
  confidence: number;
  risk: RiskLevel;
  flags: string[];
  timestamp: string;
}

export interface MarketDataMode {
  live: boolean;
  demo: boolean;
  provider: string;
  message?: string;
}
