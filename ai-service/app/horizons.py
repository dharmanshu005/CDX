from __future__ import annotations

from typing import Any

from .schemas import FutureHorizonForecast, TechnicalIndicators
from .ta_engine import levels_from_atr

# Forward windows the product surfaces to the user
HORIZON_SPECS: tuple[tuple[str, str, tuple[str, ...], float], ...] = (
    # horizon, label, preferred engines for ATR sizing, ATR scale
    ("5m", "Next 5 minutes", ("tf_5m", "tf_1m", "tf_15m"), 0.85),
    ("15m", "Next 15 minutes", ("tf_15m", "tf_5m", "tf_30m", "tf_1h"), 1.15),
    ("1h", "Next 1 hour", ("tf_1h", "tf_30m", "tf_15m", "tf_1d"), 1.6),
    ("24h", "Next 24 hours", ("tf_1d", "tf_1h", "tf_1w", "tf_1Y"), 2.4),
)

ALL_CHART_ORDER = (
    "tf_1m",
    "tf_5m",
    "tf_15m",
    "tf_30m",
    "tf_1h",
    "tf_1d",
    "tf_1w",
    "tf_1M",
    "tf_1Y",
)


def _pick_engine(
    engines: list[dict[str, Any]], preferred: tuple[str, ...]
) -> dict[str, Any] | None:
    by_name = {e.get("name"): e for e in engines if e.get("name")}
    for name in preferred:
        hit = by_name.get(name)
        if hit and hit.get("dataQuality") != "insufficient":
            return hit
    for name in preferred:
        if name in by_name:
            return by_name[name]
    usable = [e for e in engines if e.get("dataQuality") != "insufficient"]
    return usable[0] if usable else (engines[0] if engines else None)


def _as_indicators(raw: Any) -> TechnicalIndicators:
    if isinstance(raw, TechnicalIndicators):
        return raw
    if isinstance(raw, dict):
        try:
            return TechnicalIndicators(**raw)
        except Exception:
            return TechnicalIndicators()
    return TechnicalIndicators()


def _stack_vote(engines: list[dict[str, Any]]) -> dict[str, Any]:
    """Majority BUY/SELL across every usable chart (1m→1Y)."""
    usable = [e for e in engines if e.get("dataQuality") != "insufficient"]
    pool = usable or engines
    if not pool:
        return {
            "side": "BUY",
            "signal": "WAIT",
            "trend": "Neutral",
            "confidence": 0.3,
            "bull": 0.5,
            "bear": 0.5,
            "buy_votes": 0,
            "sell_votes": 0,
            "charts": [],
        }

    buys = [e for e in usable if e.get("signal") == "BUY"]
    sells = [e for e in usable if e.get("signal") == "SELL"]
    bull = sum(float(e.get("bullishProbability") or 0.5) for e in pool) / len(pool)
    bear = sum(float(e.get("bearishProbability") or 0.5) for e in pool) / len(pool)
    conf = sum(float(e.get("confidence") or 0.4) for e in pool) / len(pool)

    n = max(len(usable), 1)
    need = 2 if n <= 2 else max(3, int(0.55 * n + 0.999))

    if len(buys) >= need and len(buys) > len(sells):
        signal, side = "BUY", "BUY"
        conf = min(0.95, sum(float(e.get("confidence") or 0.5) for e in buys) / len(buys) + 0.05)
        trend = "Bullish"
    elif len(sells) >= need and len(sells) > len(buys):
        signal, side = "SELL", "SELL"
        conf = min(0.95, sum(float(e.get("confidence") or 0.5) for e in sells) / len(sells) + 0.05)
        trend = "Bearish"
    else:
        side = "BUY" if bull >= bear else "SELL"
        signal = "HOLD" if abs(bull - bear) >= 0.08 else "WAIT"
        trend = "Bullish" if bull > bear + 0.05 else "Bearish" if bear > bull + 0.05 else "Neutral"
        conf = max(0.35, conf * 0.85)

    charts = []
    for name in ALL_CHART_ORDER:
        hit = next((e for e in engines if e.get("name") == name), None)
        if hit:
            label = str(hit.get("label") or name.replace("tf_", ""))
            charts.append(f"{label}:{hit.get('signal')}")

    return {
        "side": side,
        "signal": signal,
        "trend": trend,
        "confidence": float(conf),
        "bull": float(bull),
        "bear": float(bear),
        "buy_votes": len(buys),
        "sell_votes": len(sells),
        "charts": charts,
        "usable": len(usable),
    }


def _merged_structure(engines: list[dict[str, Any]]) -> tuple[float | None, float | None, float | None]:
    """Widest S/R + median-ish ATR across all charts for robust targets."""
    supports: list[float] = []
    resists: list[float] = []
    atrs: list[float] = []
    for e in engines:
        if e.get("dataQuality") == "insufficient":
            continue
        inds = _as_indicators(e.get("indicators"))
        if inds.support is not None:
            supports.append(float(inds.support))
        if inds.resistance is not None:
            resists.append(float(inds.resistance))
        if inds.atr14 is not None and inds.atr14 > 0:
            atrs.append(float(inds.atr14))
    support = min(supports) if supports else None
    resistance = max(resists) if resists else None
    atr = sorted(atrs)[len(atrs) // 2] if atrs else None
    return support, resistance, atr


def build_future_horizons(
    *,
    engines: list[dict[str, Any]],
    current_price: float,
    fallback_indicators: TechnicalIndicators | None = None,
) -> list[FutureHorizonForecast]:
    """
    Future 5m / 15m / 1h outlooks from ALL coin charts (1m→1Y).

    Buy/Sell bias = majority across every usable timeframe.
    Targets = merged support/resistance from the full stack, sized with
    the horizon's local ATR for the next-N move.
    """
    out: list[FutureHorizonForecast] = []
    price = float(current_price or 0)
    if price <= 0:
        return out

    vote = _stack_vote(engines)
    merged_support, merged_resistance, merged_atr = _merged_structure(engines)
    charts_line = ", ".join(vote["charts"]) if vote["charts"] else "available charts"
    basis = (
        f"All-graph vote BUY={vote['buy_votes']} SELL={vote['sell_votes']} "
        f"of {vote['usable']} · {charts_line}"
    )

    for horizon, label, preferred, atr_scale in HORIZON_SPECS:
        local = _pick_engine(engines, preferred)
        if local is None and not engines:
            inds = fallback_indicators or TechnicalIndicators()
            out.append(
                FutureHorizonForecast(
                    horizon=horizon,  # type: ignore[arg-type]
                    label=label,
                    signal="WAIT",  # type: ignore[arg-type]
                    trend="Neutral",
                    confidence=0.3,
                    summary=f"Need candle history across charts for {label}.",
                    dataQuality="insufficient",
                )
            )
            continue

        local_inds = _as_indicators(local.get("indicators") if local else None)
        if fallback_indicators and local_inds.atr14 is None:
            local_inds = fallback_indicators

        atr = local_inds.atr14 or merged_atr
        support = merged_support if merged_support is not None else local_inds.support
        resistance = (
            merged_resistance if merged_resistance is not None else local_inds.resistance
        )

        usable_n = int(vote["usable"] or 0)
        if usable_n == 0:
            out.append(
                FutureHorizonForecast(
                    horizon=horizon,  # type: ignore[arg-type]
                    label=label,
                    signal="WAIT",  # type: ignore[arg-type]
                    trend="Neutral",
                    confidence=0.3,
                    summary=f"Need more candles across 1m–1Y for {label}.",
                    dataQuality="insufficient",
                )
            )
            continue

        side = vote["side"]
        signal = vote["signal"]
        trend = vote["trend"]
        conf = float(vote["confidence"])

        levels = levels_from_atr(
            price,
            side,
            atr,
            support,
            resistance,
            timeframe=horizon,
        )

        a = float(atr or price * 0.015) * atr_scale
        move_strength = 0.45 + 0.55 * min(max(conf, 0.0), 1.0)
        delta = a * move_strength
        if side == "SELL":
            projected = price - delta
        else:
            projected = price + delta

        t1 = levels.get("targetPrice")
        if isinstance(t1, (int, float)) and t1 > 0:
            if side == "BUY":
                projected = min(max(projected, price), float(t1))
            else:
                projected = max(min(projected, price), float(t1))
        move_pct = ((projected - price) / price) * 100.0

        direction_word = "up" if side == "BUY" else "down"
        summary = (
            f"{label}: all-graph bias {signal} ({trend}). "
            f"Price may move {direction_word} toward {projected:,.4f} "
            f"({move_pct:+.2f}%). Entry {levels.get('entryLow')}–{levels.get('entryHigh')}, "
            f"target {levels.get('targetPrice')}. Basis: {basis}."
        )

        out.append(
            FutureHorizonForecast(
                horizon=horizon,  # type: ignore[arg-type]
                label=label,
                signal=signal if signal in ("BUY", "SELL", "HOLD", "WAIT") else side,  # type: ignore[arg-type]
                trend=trend,  # type: ignore[arg-type]
                confidence=conf,
                projectedPrice=float(projected),
                expectedMovePct=float(move_pct),
                entryLow=levels.get("entryLow"),  # type: ignore[arg-type]
                entryHigh=levels.get("entryHigh"),  # type: ignore[arg-type]
                targetPrice=levels.get("targetPrice"),  # type: ignore[arg-type]
                target2=levels.get("target2"),  # type: ignore[arg-type]
                stopLoss=levels.get("stopLoss"),  # type: ignore[arg-type]
                summary=summary,
                dataQuality="ok",
            )
        )

    return out
