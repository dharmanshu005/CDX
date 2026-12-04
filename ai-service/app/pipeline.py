from __future__ import annotations

from datetime import datetime, timezone

from .config import settings
from .llm import build_rationale, build_reasoning
from .ml_engine import hybrid_model
from .schemas import (
    AnalyzeRequest,
    PredictionOut,
    ScanItem,
    ScanRequest,
    TechnicalIndicators,
)
from .horizons import build_future_horizons
from .ta_engine import compute_indicators, levels_from_atr, rule_based_signal


def _quality(n: int) -> str:
    if n < settings.min_candles:
        return "insufficient"
    return "ok"


def analyze(req: AnalyzeRequest) -> dict:
    indicators, df = compute_indicators(req.candles)
    quality = _quality(len(req.candles))
    bullish, bearish, expected = hybrid_model.predict_proba(df, req.timeframe)
    if quality == "insufficient":
        signal, confidence, risk = "WAIT", 0.3, "High"
    else:
        signal, confidence, risk = rule_based_signal(
            req.current_price, indicators, bullish, bearish
        )
    vol = None
    if indicators.atr14 and req.current_price:
        vol = indicators.atr14 / req.current_price
    return {
        "symbol": req.symbol,
        "pair": req.pair,
        "currentPrice": req.current_price,
        "timeframe": req.timeframe,
        "signal": signal,
        "trend": indicators.trend,
        "confidence": confidence,
        "risk": risk,
        "bullishProbability": bullish,
        "bearishProbability": bearish,
        "expectedReturn": expected,
        "volatility": vol,
        "indicators": indicators.model_dump(),
        "dataQuality": quality,
        "modelVersion": settings.model_version,
    }


def predict(req: AnalyzeRequest) -> PredictionOut:
    base = analyze(req)
    indicators = TechnicalIndicators(**base["indicators"])
    levels = levels_from_atr(
        req.current_price,
        base["signal"],
        indicators.atr14,
        indicators.support,
        indicators.resistance,
        timeframe=req.timeframe,
    )
    if base["dataQuality"] == "insufficient":
        levels = {
            "entryLow": None,
            "entryHigh": None,
            "targetPrice": None,
            "target2": None,
            "stopLoss": None,
        }
        rationale = [
            "Insufficient historical candles for a reliable signal.",
            "No entry/exit levels issued until more data is available.",
        ]
        reasoning = " ".join(rationale)
        base["signal"] = "WAIT"
        base["confidence"] = min(base["confidence"], 0.35)
    else:
        rationale = build_rationale(
            base["indicators"],
            base["signal"],
            base["bullishProbability"],
            base["bearishProbability"],
        )
        reasoning = build_reasoning(
            base["indicators"],
            base["signal"],
            base["bullishProbability"],
            base["bearishProbability"],
        )

    setup_side = (
        base["signal"]
        if base["signal"] in ("BUY", "SELL")
        else ("BUY" if float(base["bullishProbability"]) >= float(base["bearishProbability"]) else "SELL")
    )
    if base["dataQuality"] != "insufficient" and base["signal"] not in ("BUY", "SELL"):
        # Still size open/close from probability bias
        levels = levels_from_atr(
            req.current_price,
            setup_side,
            indicators.atr14,
            indicators.support,
            indicators.resistance,
            timeframe=req.timeframe,
        )

    # Single-series path: reuse this engine as a stand-in for forward windows
    synthetic_engines = [
        {
            "name": f"tf_{req.timeframe}",
            "label": f"{req.timeframe} chart",
            "signal": base["signal"],
            "trend": base["trend"],
            "confidence": base["confidence"],
            "bullishProbability": base["bullishProbability"],
            "bearishProbability": base["bearishProbability"],
            "indicators": indicators,
            "dataQuality": base["dataQuality"],
        }
    ]
    future_horizons = build_future_horizons(
        engines=synthetic_engines,
        current_price=req.current_price,
        fallback_indicators=indicators,
        cache_key=f"{req.pair}:{req.symbol}",
        candles_4h=list(req.candles or []),
        pair=req.pair,
        symbol=req.symbol,
    )

    return PredictionOut(
        symbol=req.symbol,
        pair=req.pair,
        currentPrice=req.current_price,
        timeframe=req.timeframe,
        signal=base["signal"],  # type: ignore[arg-type]
        trend=base["trend"],  # type: ignore[arg-type]
        entryLow=levels["entryLow"],
        entryHigh=levels["entryHigh"],
        targetPrice=levels["targetPrice"],
        target2=levels.get("target2"),
        stopLoss=levels["stopLoss"],
        confidence=float(base["confidence"]),
        risk=base["risk"],  # type: ignore[arg-type]
        bullishProbability=float(base["bullishProbability"]),
        bearishProbability=float(base["bearishProbability"]),
        expectedReturn=base.get("expectedReturn"),
        volatility=base.get("volatility"),
        indicators=indicators,
        reasoning=reasoning,
        rationale=rationale,
        setupConfirmed=base["signal"] in ("BUY", "SELL") and base["dataQuality"] == "ok",
        setupSide=None if base["dataQuality"] == "insufficient" else setup_side,  # type: ignore[arg-type]
        futureHorizons=future_horizons,
        modelVersion=settings.model_version,
        timestamp=datetime.now(timezone.utc).isoformat(),
        dataQuality=base["dataQuality"],  # type: ignore[arg-type]
    )


def scan(req: ScanRequest) -> list[dict]:
    results: list[dict] = []
    tf = req.timeframe or "1h"
    for item in req.items:
        pred = predict(
            AnalyzeRequest(
                symbol=item.symbol,
                pair=item.pair,
                timeframe=tf,
                current_price=item.current_price,
                candles=item.candles,
            )
        )
        if pred.dataQuality == "insufficient":
            continue
        flags: list[str] = []
        if pred.signal in ("BUY", "SELL") and pred.confidence >= 0.65:
            flags.append(f"strong_{pred.signal.lower()}")
        if item.change_24h >= 5:
            flags.append("trending_up")
        if item.change_24h <= -5:
            flags.append("trending_down")
        if pred.volatility and pred.volatility > 0.04:
            flags.append("high_volatility")
        vol_sma = pred.indicators.volumeSma20
        if vol_sma and item.volume_24h and item.volume_24h > vol_sma * 2:
            flags.append("unusual_volume")
        if (
            pred.indicators.bbUpper
            and item.current_price >= pred.indicators.bbUpper
        ):
            flags.append("breakout_upper")
        if (
            pred.indicators.bbLower
            and item.current_price <= pred.indicators.bbLower
        ):
            flags.append("potential_reversal")

        ai_score = int(round(max(0.0, min(1.0, float(pred.confidence))) * 100))
        results.append(
            {
                "symbol": item.symbol,
                "pair": item.pair,
                "lastPrice": item.current_price,
                "change24h": item.change_24h,
                "volume24h": item.volume_24h,
                "signal": pred.signal,
                "trend": pred.trend,
                "confidence": pred.confidence,
                "aiScore": ai_score,
                "risk": pred.risk,
                "entryLow": pred.entryLow,
                "entryHigh": pred.entryHigh,
                "targetPrice": pred.targetPrice,
                "stopLoss": pred.stopLoss,
                "bullishProbability": pred.bullishProbability,
                "bearishProbability": pred.bearishProbability,
                "expectedReturn": pred.expectedReturn,
                "reasoning": pred.reasoning,
                "modelVersion": pred.modelVersion,
                "dataQuality": pred.dataQuality,
                "flags": flags,
                "timestamp": pred.timestamp,
            }
        )
    results.sort(key=lambda r: r["confidence"], reverse=True)
    return results
