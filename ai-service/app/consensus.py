from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .config import settings
from .llm import build_rationale, build_reasoning
from .ml_engine import hybrid_model
from .pipeline import _quality
from .schemas import (
    Candle,
    ConsensusRequest,
    PredictionOut,
    SupportingPrediction,
    TechnicalIndicators,
)
from .ta_engine import compute_indicators, levels_from_atr, rule_based_signal


def _engine_predict(
    *,
    name: str,
    label: str,
    candles: list[Candle],
    current_price: float,
    timeframe: str,
) -> dict[str, Any]:
    quality = _quality(len(candles))
    try:
        indicators, df = compute_indicators(candles)
        bullish, bearish, expected = hybrid_model.predict_proba(df, timeframe)
    except Exception:
        indicators = TechnicalIndicators()
        bullish, bearish, expected = 0.5, 0.5, None
        quality = "insufficient"
    if quality == "insufficient":
        signal, confidence, risk = "WAIT", 0.3, "High"
    else:
        signal, confidence, risk = rule_based_signal(
            current_price, indicators, bullish, bearish
        )
    return {
        "name": name,
        "label": label,
        "signal": signal,
        "trend": indicators.trend,
        "confidence": float(confidence),
        "risk": risk,
        "bullishProbability": float(bullish),
        "bearishProbability": float(bearish),
        "expectedReturn": expected,
        "indicators": indicators,
        "candleCount": len(candles),
        "dataQuality": quality,
    }


def _agree(a: str, b: str) -> bool:
    return a in ("BUY", "SELL") and a == b


def predict_consensus(req: ConsensusRequest) -> PredictionOut:
    """
    Two-engine consensus:
    1) Long-term — ~1 year of daily candles (structure)
    2) Short-term — recent momentum candles (timing)
    Final BUY/SELL only when both agree; otherwise HOLD/WAIT.
    """
    long_tf = "24h"
    # Map investing horizons onto trained / heuristic model keys
    if req.timeframe in ("15m", "1h", "4h", "24h"):
        short_tf = req.timeframe
    elif req.timeframe in ("7d", "30d", "90d"):
        short_tf = "24h"  # daily timing bars → use daily directional model
    else:
        short_tf = "1h"

    long_eng = _engine_predict(
        name="long_term_1y",
        label="1Y structure (daily)",
        candles=req.candles_long,
        current_price=req.current_price,
        timeframe=long_tf,
    )
    short_eng = _engine_predict(
        name="short_term",
        label=f"Short-term timing ({req.short_interval or short_tf})",
        candles=req.candles_short or req.candles_long,
        current_price=req.current_price,
        timeframe=short_tf,
    )

    agree = _agree(long_eng["signal"], short_eng["signal"])
    avg_bull = (long_eng["bullishProbability"] + short_eng["bullishProbability"]) / 2
    avg_bear = (long_eng["bearishProbability"] + short_eng["bearishProbability"]) / 2

    if agree:
        final_signal = long_eng["signal"]
        conf = min(
            0.95,
            (long_eng["confidence"] + short_eng["confidence"]) / 2 + 0.12,
        )
        trend = long_eng["trend"]
        risk = (
            "Low"
            if long_eng["risk"] == "Low" and short_eng["risk"] == "Low"
            else short_eng["risk"]
        )
        agreement = "agree"
    else:
        # Disagreement → no forced trade
        if abs(avg_bull - avg_bear) < 0.08:
            final_signal = "WAIT"
        else:
            final_signal = "HOLD"
        conf = max(
            0.35,
            min(long_eng["confidence"], short_eng["confidence"]) * 0.75,
        )
        trend = (
            long_eng["trend"]
            if long_eng["trend"] == short_eng["trend"]
            else "Neutral"
        )
        risk = "Medium" if long_eng["risk"] != "High" else "High"
        agreement = "disagree"

    # Prefer long-term indicators for levels (1Y support/resistance)
    indicators: TechnicalIndicators = long_eng["indicators"]
    if long_eng["dataQuality"] == "insufficient" and short_eng["dataQuality"] != "insufficient":
        indicators = short_eng["indicators"]

    quality = (
        "ok"
        if long_eng["dataQuality"] == "ok" or short_eng["dataQuality"] == "ok"
        else "insufficient"
    )

    # Side used for open/close levels (always show when data is ok)
    if final_signal in ("BUY", "SELL"):
        setup_side = final_signal
    elif long_eng["signal"] in ("BUY", "SELL"):
        setup_side = long_eng["signal"]
    elif short_eng["signal"] in ("BUY", "SELL"):
        setup_side = short_eng["signal"]
    else:
        setup_side = "BUY" if avg_bull >= avg_bear else "SELL"
    setup_confirmed = bool(agree and final_signal in ("BUY", "SELL"))

    if quality == "insufficient":
        final_signal = "WAIT"
        conf = min(conf, 0.35)
        levels = {
            "entryLow": None,
            "entryHigh": None,
            "targetPrice": None,
            "target2": None,
            "stopLoss": None,
        }
        setup_confirmed = False
        setup_side = None
        rationale = [
            "Insufficient candle history for a reliable 1Y consensus.",
            "Need more daily bars before issuing open/close levels.",
        ]
    else:
        levels = levels_from_atr(
            req.current_price,
            setup_side,
            indicators.atr14,
            indicators.support,
            indicators.resistance,
            timeframe=req.timeframe,
        )
        rationale = [
            f"Long-term (1Y daily): {long_eng['signal']} · conf {(long_eng['confidence']*100):.0f}% · {long_eng['trend']}.",
            f"Short-term timing: {short_eng['signal']} · conf {(short_eng['confidence']*100):.0f}% · {short_eng['trend']}.",
            (
                f"Both engines agree on {final_signal} — confirmed open/close setup."
                if setup_confirmed
                else f"Provisional open/close for {setup_side} bias — wait for engines to agree before treating as a full trade call."
            ),
        ]
        rationale.extend(
            build_rationale(
                indicators.model_dump(),
                final_signal,
                avg_bull,
                avg_bear,
            )[:3]
        )

    reasoning = " ".join(rationale)
    if not agree:
        reasoning = build_reasoning(
            indicators.model_dump(), final_signal, avg_bull, avg_bear
        )

    supporting = [
        SupportingPrediction(
            name=long_eng["name"],
            label=long_eng["label"],
            signal=long_eng["signal"],
            trend=long_eng["trend"],
            confidence=long_eng["confidence"],
            bullishProbability=long_eng["bullishProbability"],
            bearishProbability=long_eng["bearishProbability"],
            candleCount=long_eng["candleCount"],
            dataQuality=long_eng["dataQuality"],
        ),
        SupportingPrediction(
            name=short_eng["name"],
            label=short_eng["label"],
            signal=short_eng["signal"],
            trend=short_eng["trend"],
            confidence=short_eng["confidence"],
            bullishProbability=short_eng["bullishProbability"],
            bearishProbability=short_eng["bearishProbability"],
            candleCount=short_eng["candleCount"],
            dataQuality=short_eng["dataQuality"],
        ),
    ]

    expected = None
    if long_eng.get("expectedReturn") is not None or short_eng.get("expectedReturn") is not None:
        vals = [
            v
            for v in (long_eng.get("expectedReturn"), short_eng.get("expectedReturn"))
            if v is not None
        ]
        expected = sum(vals) / len(vals) if vals else None

    vol = None
    if indicators.atr14 and req.current_price:
        vol = indicators.atr14 / req.current_price

    return PredictionOut(
        symbol=req.symbol,
        pair=req.pair,
        currentPrice=req.current_price,
        timeframe=req.timeframe,
        signal=final_signal,  # type: ignore[arg-type]
        trend=trend,  # type: ignore[arg-type]
        entryLow=levels["entryLow"],
        entryHigh=levels["entryHigh"],
        targetPrice=levels["targetPrice"],
        target2=levels.get("target2"),
        stopLoss=levels["stopLoss"],
        confidence=float(conf),
        risk=risk,  # type: ignore[arg-type]
        bullishProbability=float(avg_bull),
        bearishProbability=float(avg_bear),
        expectedReturn=expected,
        volatility=vol,
        indicators=indicators,
        reasoning=reasoning,
        rationale=rationale,
        supportingPredictions=supporting,
        enginesAgree=agree,
        agreement=agreement,  # type: ignore[arg-type]
        setupConfirmed=setup_confirmed,
        setupSide=setup_side,  # type: ignore[arg-type]
        modelVersion=f"{settings.model_version}+consensus-1y",
        timestamp=datetime.now(timezone.utc).isoformat(),
        dataQuality=quality,  # type: ignore[arg-type]
    )
