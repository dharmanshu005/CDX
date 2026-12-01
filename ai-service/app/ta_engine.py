from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .schemas import Candle, TechnicalIndicators


def candles_to_df(candles: list[Candle]) -> pd.DataFrame:
    df = pd.DataFrame([c.model_dump() for c in candles])
    if df.empty:
        return df
    df = df.sort_values("time").drop_duplicates("time").reset_index(drop=True)
    return df


def _safe(v: Any) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
        if math.isnan(f) or math.isinf(f):
            return None
        return f
    except Exception:
        return None


def compute_indicators(candles: list[Candle]) -> tuple[TechnicalIndicators, pd.DataFrame]:
    df = candles_to_df(candles)
    if len(df) < 5:
        return TechnicalIndicators(), df

    close = df["close"]
    high = df["high"]
    low = df["low"]
    volume = df["volume"]

    df["sma20"] = close.rolling(20).mean()
    df["sma50"] = close.rolling(50).mean()
    df["ema20"] = close.ewm(span=20, adjust=False).mean()
    df["ema50"] = close.ewm(span=50, adjust=False).mean()

    delta = close.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, np.nan)
    df["rsi14"] = 100 - (100 / (1 + rs))

    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    df["macd"] = ema12 - ema26
    df["macd_signal"] = df["macd"].ewm(span=9, adjust=False).mean()
    df["macd_hist"] = df["macd"] - df["macd_signal"]

    mid = close.rolling(20).mean()
    std = close.rolling(20).std()
    df["bb_mid"] = mid
    df["bb_upper"] = mid + 2 * std
    df["bb_lower"] = mid - 2 * std

    prev_close = close.shift(1)
    tr = pd.concat(
        [
            (high - low),
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    df["atr14"] = tr.rolling(14).mean()
    df["volume_sma20"] = volume.rolling(20).mean()
    df["momentum"] = close.pct_change(10) * 100

    # Wide swing window so S/R can support 30–100%+ targets when the chart allows
    lookback = min(max(50, len(df)), len(df))
    window = df.tail(lookback)
    support = float(window["low"].min())
    resistance = float(window["high"].max())

    last = df.iloc[-1]
    ema20 = _safe(last.get("ema20"))
    ema50 = _safe(last.get("ema50"))
    rsi = _safe(last.get("rsi14"))
    macd_hist = _safe(last.get("macd_hist"))

    bull = 0
    bear = 0
    if ema20 is not None and ema50 is not None:
        if ema20 > ema50:
            bull += 1
        elif ema20 < ema50:
            bear += 1
    if rsi is not None:
        if rsi > 55:
            bull += 1
        elif rsi < 45:
            bear += 1
    if macd_hist is not None:
        if macd_hist > 0:
            bull += 1
        elif macd_hist < 0:
            bear += 1

    if bull > bear + 1:
        trend = "Bullish"
    elif bear > bull + 1:
        trend = "Bearish"
    else:
        trend = "Neutral"

    indicators = TechnicalIndicators(
        rsi14=_safe(last.get("rsi14")),
        macd=_safe(last.get("macd")),
        macdSignal=_safe(last.get("macd_signal")),
        macdHist=_safe(last.get("macd_hist")),
        ema20=ema20,
        ema50=ema50,
        sma20=_safe(last.get("sma20")),
        sma50=_safe(last.get("sma50")),
        bbUpper=_safe(last.get("bb_upper")),
        bbMiddle=_safe(last.get("bb_mid")),
        bbLower=_safe(last.get("bb_lower")),
        atr14=_safe(last.get("atr14")),
        volumeSma20=_safe(last.get("volume_sma20")),
        support=support,
        resistance=resistance,
        trend=trend,  # type: ignore[arg-type]
        momentum=_safe(last.get("momentum")),
    )
    return indicators, df


def rule_based_signal(
    price: float,
    indicators: TechnicalIndicators,
    bullish_p: float,
    bearish_p: float,
) -> tuple[str, float, str]:
    """Returns signal, confidence, risk."""
    atr = indicators.atr14 or (price * 0.02)
    vol_ratio = atr / price if price else 0.02
    risk = "High" if vol_ratio > 0.04 else "Medium" if vol_ratio > 0.02 else "Low"

    score = bullish_p - bearish_p
    conf = min(0.95, abs(score) * 0.9 + 0.35)

    if indicators.trend == "Bullish" and bullish_p >= 0.55:
        return "BUY", conf, risk
    if indicators.trend == "Bearish" and bearish_p >= 0.55:
        return "SELL", conf, risk
    if abs(score) < 0.08:
        return "WAIT", max(0.4, 1 - conf), risk
    return "HOLD", conf * 0.8, risk


def levels_from_atr(
    price: float,
    signal: str,
    atr: float | None,
    support: float | None,
    resistance: float | None,
    timeframe: str = "1h",
) -> dict[str, float | None]:
    """
    Maximize closing profit for the user: minimum ~20%, no maximum.

    Priority: pick the highest chart-supported target above the 20% floor
    (30%, 40%, 50%, 100%+ are fine when S/R, ATR, or measured moves allow).
    """
    from .config import settings

    if price <= 0:
        return {
            "entryLow": None,
            "entryHigh": None,
            "targetPrice": None,
            "target2": None,
            "stopLoss": None,
        }

    min_profit = max(0.05, float(settings.target_profit_pct or 0.20))
    stop_pct = max(0.03, min(0.25, float(settings.stop_loss_pct or 0.10)))
    a = atr or price * 0.015
    band = max(a * 0.35, price * 0.005)

    # Horizon stretches ATR / measured-move extensions (never below 20% floor)
    atr_mult_t1 = 3.0
    atr_mult_t2 = 5.0
    if timeframe in ("7d", "24h", "4h"):
        atr_mult_t1, atr_mult_t2 = 4.0, 7.0
    if timeframe in ("30d", "90d"):
        atr_mult_t1, atr_mult_t2 = 6.0, 10.0

    swing_range = 0.0
    if support is not None and resistance is not None and resistance > support:
        swing_range = float(resistance - support)

    direction = signal if signal in ("BUY", "SELL") else "BUY"
    if direction == "BUY":
        floor_t1 = price * (1 + min_profit)
        atr_t1 = price + atr_mult_t1 * a
        # Maximize: take the highest of floor / ATR / swing high / measured moves
        candidates_t1 = [floor_t1, atr_t1]
        if resistance and resistance > price:
            candidates_t1.append(resistance)
        if swing_range > 0:
            # 1× / 1.618× measured moves from price (can reach 30–100%+ on wide charts)
            candidates_t1.append(price + swing_range)
            candidates_t1.append(price + swing_range * 1.618)
        t1 = max(candidates_t1)

        atr_t2 = price + atr_mult_t2 * a
        stretch = t1 + abs(t1 - price) * 0.35
        candidates_t2 = [t1 * 1.15, atr_t2, stretch]
        if resistance and resistance > t1:
            candidates_t2.append(resistance)
        if swing_range > 0:
            candidates_t2.append(price + swing_range * 2.0)
            candidates_t2.append(price + swing_range * 2.618)
        t2 = max(candidates_t2)

        stop = price * (1 - stop_pct)
        if support and support < price:
            stop = max(stop, support)
        return {
            "entryLow": price - band,
            "entryHigh": price + band * 0.6,
            "targetPrice": t1,
            "target2": t2,
            "stopLoss": stop,
        }

    floor_t1 = price * (1 - min_profit)
    atr_t1 = price - atr_mult_t1 * a
    # Maximize short profit: lowest (farthest) of floor / ATR / swing low / measured moves
    candidates_t1 = [floor_t1, atr_t1]
    if support and support < price:
        candidates_t1.append(support)
    if swing_range > 0:
        candidates_t1.append(price - swing_range)
        candidates_t1.append(price - swing_range * 1.618)
    t1 = min(candidates_t1)

    atr_t2 = price - atr_mult_t2 * a
    candidates_t2 = [t1 * 0.85, atr_t2, t1 - abs(price - t1) * 0.35]
    if support and support < t1:
        candidates_t2.append(support)
    if swing_range > 0:
        candidates_t2.append(price - swing_range * 2.0)
        candidates_t2.append(price - swing_range * 2.618)
    t2 = min(candidates_t2)

    stop = price * (1 + stop_pct)
    if resistance and resistance > price:
        stop = min(stop, resistance)
    return {
        "entryLow": price - band * 0.6,
        "entryHigh": price + band,
        "targetPrice": t1,
        "target2": t2,
        "stopLoss": stop,
    }
