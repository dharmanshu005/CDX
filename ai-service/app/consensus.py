from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from .config import settings
from .llm import build_rationale, build_reasoning
from .ml_engine import hybrid_model
from .pipeline import _quality
from .horizons import build_future_horizons
from .schemas import (
    Candle,
    ConsensusRequest,
    IntervalCandles,
    PredictionOut,
    SupportingPrediction,
    TechnicalIndicators,
)
from .ta_engine import compute_indicators, levels_from_atr, rule_based_signal


def _candles_for_4h_sr(engines: list[dict[str, Any]], req: ConsensusRequest | None = None) -> list[Candle]:
    """Prefer 1m (then 5m) CoinDCX bars for last-4h support/resistance."""
    if req is not None:
        for item in list(req.interval_series or []):
            if item.interval in ("1m", "5m") and item.candles:
                return list(item.candles)
        if req.candles_short:
            return list(req.candles_short)
    # engines do not store candles; empty → horizons falls back to indicator S/R
    return []

# Short-term stack: combine these intervals into one prediction
SHORT_STACK = ("1m", "5m", "15m", "30m", "1h")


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


def _model_tf(interval: str) -> str:
    if interval in ("1m", "5m", "15m"):
        return "15m"
    if interval in ("30m", "1h"):
        return "1h"
    if interval == "4h":
        return "4h"
    if interval in ("1d", "1w", "1M", "1Y", "24h"):
        return "24h"
    return "24h"


SHORT_VOTE_NAMES = {"tf_1m", "tf_5m", "tf_15m", "tf_30m", "tf_1h"}


def _to_supporting(eng: dict[str, Any]) -> SupportingPrediction:
    return SupportingPrediction(
        name=eng["name"],
        label=eng["label"],
        signal=eng["signal"],
        trend=eng["trend"],
        confidence=eng["confidence"],
        bullishProbability=eng["bullishProbability"],
        bearishProbability=eng["bearishProbability"],
        candleCount=eng["candleCount"],
        dataQuality=eng["dataQuality"],
    )


def _combine_engines(
    *,
    engines: list[dict[str, Any]],
    current_price: float,
    timeframe: str,
    symbol: str,
    pair: str,
    model_tag: str,
    display_engines: list[dict[str, Any]] | None = None,
    candles_4h: list[Candle] | None = None,
) -> PredictionOut:
    """
    engines = vote pool for main consensus.
    display_engines = full 1m→1Y stack for supporting cards + future horizons.
    """
    all_engines = display_engines or engines
    usable = [e for e in engines if e["dataQuality"] != "insufficient"]
    pool = usable or engines

    avg_bull = sum(e["bullishProbability"] for e in pool) / max(len(pool), 1)
    avg_bear = sum(e["bearishProbability"] for e in pool) / max(len(pool), 1)

    buy_votes = [e for e in usable if e["signal"] == "BUY"]
    sell_votes = [e for e in usable if e["signal"] == "SELL"]
    n = max(len(usable), 1)
    # 2 engines → both must match; larger stacks → ~60% majority
    need = 2 if n <= 2 else max(3, int(0.6 * n + 0.999))

    # Majority among vote-pool intervals
    if len(buy_votes) >= need and len(buy_votes) > len(sell_votes):
        final_signal = "BUY"
        agree = True
        conf = min(
            0.95,
            sum(e["confidence"] for e in buy_votes) / len(buy_votes) + 0.08,
        )
        trend = "Bullish"
        agreement = "agree"
    elif len(sell_votes) >= need and len(sell_votes) > len(buy_votes):
        final_signal = "SELL"
        agree = True
        conf = min(
            0.95,
            sum(e["confidence"] for e in sell_votes) / len(sell_votes) + 0.08,
        )
        trend = "Bearish"
        agreement = "agree"
    else:
        agree = False
        agreement = "disagree"
        if abs(avg_bull - avg_bear) < 0.08:
            final_signal = "WAIT"
        else:
            final_signal = "HOLD"
        conf = max(
            0.35,
            min(e["confidence"] for e in pool) * 0.8 if pool else 0.35,
        )
        trends = {e["trend"] for e in pool}
        trend = next(iter(trends)) if len(trends) == 1 else "Neutral"

    risks = [e["risk"] for e in pool]
    risk = "High" if "High" in risks else "Medium" if "Medium" in risks else "Low"

    # Prefer 1h / 15m / 1d indicators for levels
    preferred = None
    for name in ("tf_1h", "tf_15m", "tf_30m", "tf_1d", "tf_5m", "tf_1m", "tf_1Y"):
        hit = next(
            (e for e in all_engines if e["name"] == name and e["dataQuality"] == "ok"),
            None,
        )
        if hit:
            preferred = hit
            break
    if preferred is None:
        preferred = next(
            (e for e in all_engines if e["dataQuality"] != "insufficient"),
            all_engines[0] if all_engines else None,
        )

    indicators: TechnicalIndicators = (
        preferred["indicators"] if preferred else TechnicalIndicators()
    )

    quality = (
        "ok"
        if any(e["dataQuality"] != "insufficient" for e in all_engines)
        else "insufficient"
    )

    if final_signal in ("BUY", "SELL"):
        setup_side = final_signal
    elif len(buy_votes) > len(sell_votes):
        setup_side = "BUY"
    elif len(sell_votes) > len(buy_votes):
        setup_side = "SELL"
    else:
        setup_side = "BUY" if avg_bull >= avg_bear else "SELL"
    setup_confirmed = bool(agree and final_signal in ("BUY", "SELL"))

    if quality == "insufficient":
        final_signal = "WAIT"
        conf = min(float(conf), 0.35)
        levels = {
            "entryLow": None,
            "entryHigh": None,
            "targetPrice": None,
            "target2": None,
            "stopLoss": None,
        }
        setup_confirmed = False
        setup_side_out = None
        rationale = [
            "Insufficient candle history across charts.",
            "Need more bars on 1m–1Y before issuing open/close levels.",
        ]
    else:
        setup_side_out = setup_side
        # Merge S/R from the full stack for more stable targets
        supports = [
            e["indicators"].support
            for e in all_engines
            if e.get("indicators")
            and getattr(e["indicators"], "support", None) is not None
            and e["dataQuality"] != "insufficient"
        ]
        resists = [
            e["indicators"].resistance
            for e in all_engines
            if e.get("indicators")
            and getattr(e["indicators"], "resistance", None) is not None
            and e["dataQuality"] != "insufficient"
        ]
        support = min(supports) if supports else indicators.support
        resistance = max(resists) if resists else indicators.resistance
        levels = levels_from_atr(
            current_price,
            setup_side,
            indicators.atr14,
            support,
            resistance,
            timeframe=timeframe,
        )
        vote_line = ", ".join(f"{e['label']}: {e['signal']}" for e in engines)
        all_line = ", ".join(f"{e['label']}: {e['signal']}" for e in all_engines)
        rationale = [
            f"Consensus vote ({len(engines)} charts): {vote_line}.",
            f"Full stack analyzed ({len(all_engines)} graphs): {all_line}.",
            (
                f"Majority agrees on {final_signal} — confirmed open/close setup."
                if setup_confirmed
                else f"Combined bias {setup_side}; provisional open/close until majority agrees."
            ),
            f"Votes BUY={len(buy_votes)} SELL={len(sell_votes)} of {len(usable)} usable vote charts.",
        ]
        rationale.extend(
            build_rationale(
                indicators.model_dump(),
                final_signal,
                avg_bull,
                avg_bear,
            )[:2]
        )

    reasoning = " ".join(rationale)
    if not agree and quality == "ok":
        reasoning = build_reasoning(
            indicators.model_dump(), final_signal, avg_bull, avg_bear
        )

    expected_vals = [
        e["expectedReturn"]
        for e in pool
        if e.get("expectedReturn") is not None
    ]
    expected = sum(expected_vals) / len(expected_vals) if expected_vals else None
    vol = None
    if indicators.atr14 and current_price:
        vol = indicators.atr14 / current_price

    future_horizons = build_future_horizons(
        engines=all_engines,
        current_price=current_price,
        fallback_indicators=indicators,
        cache_key=f"{pair}:{symbol}",
        candles_4h=candles_4h or [],
        pair=pair,
        symbol=symbol,
    )
    if future_horizons and quality == "ok":
        bits = [
            f"{h.horizon}→{h.signal}"
            + (f" ({h.expectedMovePct:+.2f}%)" if h.expectedMovePct is not None else "")
            for h in future_horizons
            if h.dataQuality == "ok"
        ]
        if bits:
            rationale.append(
                "Future windows: "
                + ", ".join(bits)
                + ". Next 1h uses last 4h CoinDCX S/R and stays locked 1 hour (Reset to recompute)."
            )
            reasoning = " ".join(rationale)

    return PredictionOut(
        symbol=symbol,
        pair=pair,
        currentPrice=current_price,
        timeframe=timeframe,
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
        supportingPredictions=[_to_supporting(e) for e in all_engines],
        enginesAgree=agree,
        agreement=agreement,  # type: ignore[arg-type]
        setupConfirmed=setup_confirmed,
        setupSide=setup_side_out,  # type: ignore[arg-type]
        futureHorizons=future_horizons,
        modelVersion=f"{settings.model_version}+{model_tag}",
        timestamp=datetime.now(timezone.utc).isoformat(),
        dataQuality=quality,  # type: ignore[arg-type]
    )


def _engines_from_series(
    series: list[IntervalCandles], current_price: float
) -> list[dict[str, Any]]:
    engines: list[dict[str, Any]] = []
    for item in series:
        iv = item.interval
        engines.append(
            _engine_predict(
                name=f"tf_{iv}",
                label=f"{iv} chart",
                candles=item.candles,
                current_price=current_price,
                timeframe=_model_tf(iv),
            )
        )
    return engines


def predict_short_stack(req: ConsensusRequest) -> PredictionOut:
    """Analyze all charts (1m→1Y); near-term charts vote the trade bias."""
    series = list(req.interval_series or [])
    if not series and req.candles_short:
        series = [
            IntervalCandles(
                interval=req.short_interval or "1h",
                candles=req.candles_short,
            )
        ]

    all_engines = _engines_from_series(series, req.current_price)
    if not all_engines:
        all_engines = [
            _engine_predict(
                name="tf_1h",
                label="1h chart",
                candles=[],
                current_price=req.current_price,
                timeframe="1h",
            )
        ]

    vote_engines = [e for e in all_engines if e["name"] in SHORT_VOTE_NAMES]
    if not vote_engines:
        vote_engines = all_engines

    return _combine_engines(
        engines=vote_engines,
        display_engines=all_engines,
        current_price=req.current_price,
        timeframe="1h",
        symbol=req.symbol,
        pair=req.pair,
        model_tag="full-stack-1m-1y",
        candles_4h=_candles_for_4h_sr(all_engines, req),
    )


def predict_long_dual(req: ConsensusRequest) -> PredictionOut:
    """1Y dual consensus + full chart stack for future windows."""
    long_eng = _engine_predict(
        name="long_term_1y",
        label="1Y structure (daily)",
        candles=req.candles_long,
        current_price=req.current_price,
        timeframe="24h",
    )
    short_eng = _engine_predict(
        name="short_term",
        label=f"Timing ({req.short_interval or '1d'})",
        candles=req.candles_short or req.candles_long,
        current_price=req.current_price,
        timeframe="24h",
    )
    stack = _engines_from_series(list(req.interval_series or []), req.current_price)
    display = stack or [long_eng, short_eng]
    # Keep dual names visible even when stack is present
    if stack:
        display = [long_eng, short_eng] + [
            e for e in stack if e["name"] not in {"tf_1Y", "tf_1d"}
        ]

    return _combine_engines(
        engines=[long_eng, short_eng],
        display_engines=display,
        current_price=req.current_price,
        timeframe=req.timeframe if req.timeframe in ("7d", "30d", "90d") else "30d",
        symbol=req.symbol,
        pair=req.pair,
        model_tag="consensus-1y+full-stack",
        candles_4h=_candles_for_4h_sr(display, req),
    )


def predict_consensus(req: ConsensusRequest) -> PredictionOut:
    """
    Short mode → multi-TF stack (1m, 5m, 15m, 30m, 1h).
    Long mode → 1Y structure + timing confirmation.
    Always returns opening/closing levels when data quality allows.
    """
    mode = (req.mode or "short").lower()
    if mode == "long":
        return predict_long_dual(req)
    # Short: use interval_series when present
    if req.interval_series:
        return predict_short_stack(req)
    # Backward compatible dual path using long+short candles
    long_eng = _engine_predict(
        name="long_term_1y",
        label="1Y structure (daily)",
        candles=req.candles_long,
        current_price=req.current_price,
        timeframe="24h",
    )
    short_eng = _engine_predict(
        name="short_term",
        label=f"Short-term timing ({req.short_interval or '1h'})",
        candles=req.candles_short or req.candles_long,
        current_price=req.current_price,
        timeframe=_model_tf(req.short_interval or "1h"),
    )
    return _combine_engines(
        engines=[long_eng, short_eng],
        current_price=req.current_price,
        timeframe=req.timeframe or "1h",
        symbol=req.symbol,
        pair=req.pair,
        model_tag="consensus-legacy",
        candles_4h=_candles_for_4h_sr([long_eng, short_eng], req),
    )
