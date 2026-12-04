from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class Candle(BaseModel):
    time: float
    open: float
    high: float
    low: float
    close: float
    volume: float


class AnalyzeRequest(BaseModel):
    symbol: str
    pair: str
    timeframe: str = "1h"
    current_price: float
    candles: list[Candle]


class PredictRequest(AnalyzeRequest):
    pass


class IntervalCandles(BaseModel):
    interval: str
    candles: list[Candle] = Field(default_factory=list)


class ConsensusRequest(BaseModel):
    symbol: str
    pair: str
    timeframe: str = "1h"
    current_price: float
    mode: Literal["short", "long"] = "short"
    # ~1 year daily candles for structure (long mode)
    candles_long: list[Candle] = Field(default_factory=list)
    # Recent shorter candles for timing confirmation (legacy / long mode)
    candles_short: list[Candle] = Field(default_factory=list)
    short_interval: str = "1h"
    # Short-term multi-TF stack: 1m, 5m, 15m, 30m, 1h
    interval_series: list[IntervalCandles] = Field(default_factory=list)


class SupportingPrediction(BaseModel):
    name: str
    label: str
    signal: Literal["BUY", "SELL", "HOLD", "WAIT"]
    trend: Literal["Bullish", "Bearish", "Neutral"]
    confidence: float
    bullishProbability: float
    bearishProbability: float
    candleCount: int
    dataQuality: Literal["ok", "insufficient", "demo"] = "ok"


class FutureHorizonForecast(BaseModel):
    """Forward outlook for a fixed window (next 5m / 15m / 1h / 24h)."""

    horizon: Literal["5m", "15m", "1h", "24h"]
    label: str
    signal: Literal["BUY", "SELL", "HOLD", "WAIT"]
    trend: Literal["Bullish", "Bearish", "Neutral"]
    confidence: float
    projectedPrice: Optional[float] = None
    expectedMovePct: Optional[float] = None
    entryLow: Optional[float] = None
    entryHigh: Optional[float] = None
    targetPrice: Optional[float] = None
    target2: Optional[float] = None
    stopLoss: Optional[float] = None
    summary: str = ""
    dataQuality: Literal["ok", "insufficient", "demo"] = "ok"
    # Next-1h lock metadata (last 4h CoinDCX S/R)
    support: Optional[float] = None
    resistance: Optional[float] = None
    analysisBasis: Optional[str] = None
    lockedUntil: Optional[str] = None
    lockedForSeconds: Optional[int] = None


class ResetHorizonLockRequest(BaseModel):
    pair: str
    symbol: str = ""


class ScanItem(BaseModel):
    symbol: str
    pair: str
    current_price: float
    change_24h: float = 0
    volume_24h: float = 0
    candles: list[Candle]


class ScanRequest(BaseModel):
    items: list[ScanItem]
    timeframe: str = "1h"


class ChatRequest(BaseModel):
    message: str
    context: Optional[dict[str, Any]] = None


class TechnicalIndicators(BaseModel):
    rsi14: Optional[float] = None
    macd: Optional[float] = None
    macdSignal: Optional[float] = None
    macdHist: Optional[float] = None
    ema20: Optional[float] = None
    ema50: Optional[float] = None
    sma20: Optional[float] = None
    sma50: Optional[float] = None
    bbUpper: Optional[float] = None
    bbMiddle: Optional[float] = None
    bbLower: Optional[float] = None
    atr14: Optional[float] = None
    volumeSma20: Optional[float] = None
    support: Optional[float] = None
    resistance: Optional[float] = None
    trend: Literal["Bullish", "Bearish", "Neutral"] = "Neutral"
    momentum: Optional[float] = None


class PredictionOut(BaseModel):
    symbol: str
    pair: str
    currentPrice: float
    timeframe: str
    signal: Literal["BUY", "SELL", "HOLD", "WAIT"]
    trend: Literal["Bullish", "Bearish", "Neutral"]
    entryLow: Optional[float] = None
    entryHigh: Optional[float] = None
    targetPrice: Optional[float] = None
    target2: Optional[float] = None
    stopLoss: Optional[float] = None
    confidence: float = Field(ge=0, le=1)
    risk: Literal["Low", "Medium", "High"]
    bullishProbability: float
    bearishProbability: float
    expectedReturn: Optional[float] = None
    volatility: Optional[float] = None
    indicators: TechnicalIndicators
    reasoning: str
    rationale: list[str] = Field(default_factory=list)
    supportingPredictions: list[SupportingPrediction] = Field(default_factory=list)
    enginesAgree: bool = False
    agreement: Literal["agree", "disagree", "single"] = "single"
    # True when BUY/SELL engines agree — open/close are actionable
    setupConfirmed: bool = False
    # BUY or SELL used to size open/close even if consensus is HOLD
    setupSide: Optional[Literal["BUY", "SELL"]] = None
    # Forward windows: where price may go in next 5m / 15m / 1h + entry/targets
    futureHorizons: list[FutureHorizonForecast] = Field(default_factory=list)
    modelVersion: str
    timestamp: str
    dataQuality: Literal["ok", "insufficient", "demo"] = "ok"
