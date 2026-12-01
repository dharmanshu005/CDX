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

    lookback = min(50, len(df))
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
    Open/close levels sized for a minimum ~20% profit goal.

    Example: invest 5000 → target close ≈ 6000 (+20%), not tiny 1–5% ATR moves.
    Entry stays near current price; stop uses a fixed risk % (default 10%).
    S/R only nudges entry band slightly — never shrinks the profit target below goal.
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

    profit = max(0.05, float(settings.target_profit_pct or 0.20))
    profit2 = max(profit, float(settings.target_profit_pct_2 or 0.30))
    stop_pct = max(0.03, min(0.25, float(settings.stop_loss_pct or 0.10)))
    # Small entry band (~1% of price, or a fraction of ATR)
    band = max((atr or price * 0.01) * 0.35, price * 0.005)

    direction = signal if signal in ("BUY", "SELL") else "BUY"
    if direction == "BUY":
        t1 = price * (1 + profit)
        t2 = price * (1 + profit2)
        # Never take a closer resistance as primary close — keep ≥20% goal
        if resistance and resistance > t1:
            t2 = max(t2, resistance)
        stop = price * (1 - stop_pct)
        if support and support < price:
            # Prefer structural support only if it is not looser than our risk cap
            stop = max(stop, support)
        return {
            "entryLow": price - band,
            "entryHigh": price + band * 0.6,
            "targetPrice": t1,
            "target2": t2,
            "stopLoss": stop,
        }

    t1 = price * (1 - profit)
    t2 = price * (1 - profit2)
    if support and support < t1:
        t2 = min(t2, support)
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
