from __future__ import annotations

import time
from typing import Any

from .horizon_lock import get_locked_1h, lock_key, set_locked_1h
from .schemas import Candle, FutureHorizonForecast, TechnicalIndicators
from .ta_engine import levels_from_atr

FOUR_HOURS_MS = 4 * 60 * 60 * 1000

HORIZON_SPECS: tuple[tuple[str, str, tuple[str, ...], float], ...] = (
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


def _stable_round(price: float) -> float:
    p = abs(float(price))
    if p >= 1000:
        step = 1.0
    elif p >= 100:
        step = 0.1
    elif p >= 10:
        step = 0.01
    elif p >= 1:
        step = 0.001
    else:
        step = 0.00001
    return round(float(price) / step) * step


def support_resistance_last_4h(
    candles: list[Candle] | list[dict[str, Any]] | None,
) -> dict[str, Any]:
    """
    CoinDCX last-4-hour support/resistance from candle highs/lows.
    Prefer 1m bars; works with any interval if timestamps are ms.
    """
    if not candles:
        return {"ok": False, "support": None, "resistance": None, "bars": 0}

    rows: list[dict[str, float]] = []
    for c in candles:
        if isinstance(c, Candle):
            rows.append(
                {
                    "time": float(c.time),
                    "high": float(c.high),
                    "low": float(c.low),
                    "close": float(c.close),
                }
            )
        elif isinstance(c, dict):
            try:
                rows.append(
                    {
                        "time": float(c.get("time") or 0),
                        "high": float(c.get("high") or 0),
                        "low": float(c.get("low") or 0),
                        "close": float(c.get("close") or 0),
                    }
                )
            except (TypeError, ValueError):
                continue

    if not rows:
        return {"ok": False, "support": None, "resistance": None, "bars": 0}

    # Normalize seconds → ms if needed
    latest = max(r["time"] for r in rows)
    if latest < 1e12:
        for r in rows:
            r["time"] *= 1000.0
        latest = max(r["time"] for r in rows)

    cutoff = latest - FOUR_HOURS_MS
    window = [r for r in rows if r["time"] >= cutoff]
    if len(window) < 5:
        window = rows[-min(len(rows), 240) :]

    highs = [r["high"] for r in window if r["high"] > 0]
    lows = [r["low"] for r in window if r["low"] > 0]
    if not highs or not lows:
        return {"ok": False, "support": None, "resistance": None, "bars": 0}

    support = float(min(lows))
    resistance = float(max(highs))
    if resistance <= support:
        return {"ok": False, "support": support, "resistance": resistance, "bars": len(window)}

    return {
        "ok": True,
        "support": support,
        "resistance": resistance,
        "bars": len(window),
        "fromMs": min(r["time"] for r in window),
        "toMs": max(r["time"] for r in window),
    }


def _sr_bias(price: float, support: float | None, resistance: float | None) -> dict[str, Any]:
    if support is None or resistance is None or resistance <= support:
        return {"ok": False}

    mid = (support + resistance) / 2.0
    span = resistance - support
    pos = (price - support) / span if span > 0 else 0.5
    pos = max(0.0, min(1.0, pos))

    if pos <= 0.45:
        side, signal, trend = "BUY", "BUY", "Bullish"
        conf = 0.55 + (0.45 - pos) * 0.5
    elif pos >= 0.55:
        side, signal, trend = "SELL", "SELL", "Bearish"
        conf = 0.55 + (pos - 0.55) * 0.5
    else:
        if price >= mid:
            side, signal, trend = "SELL", "HOLD", "Neutral"
        else:
            side, signal, trend = "BUY", "HOLD", "Neutral"
        conf = 0.42

    return {
        "ok": True,
        "side": side,
        "signal": signal,
        "trend": trend,
        "confidence": float(min(0.92, max(0.4, conf))),
        "support": float(support),
        "resistance": float(resistance),
        "mid": float(mid),
        "pos": float(pos),
    }


def _stack_vote(engines: list[dict[str, Any]]) -> dict[str, Any]:
    usable = [e for e in engines if e.get("dataQuality") != "insufficient"]
    pool = usable or engines
    if not pool:
        return {
            "side": "BUY",
            "signal": "WAIT",
            "trend": "Neutral",
            "confidence": 0.3,
            "buy_votes": 0,
            "sell_votes": 0,
            "charts": [],
            "usable": 0,
        }

    buys = [e for e in usable if e.get("signal") == "BUY"]
    sells = [e for e in usable if e.get("signal") == "SELL"]
    bull = sum(float(e.get("bullishProbability") or 0.5) for e in pool) / len(pool)
    bear = sum(float(e.get("bearishProbability") or 0.5) for e in pool) / len(pool)
    conf = sum(float(e.get("confidence") or 0.4) for e in pool) / len(pool)
    n = max(len(usable), 1)
    need = 2 if n <= 2 else max(3, int(0.55 * n + 0.999))

    if len(buys) >= need and len(buys) > len(sells):
        signal, side, trend = "BUY", "BUY", "Bullish"
        conf = min(0.95, sum(float(e.get("confidence") or 0.5) for e in buys) / len(buys) + 0.05)
    elif len(sells) >= need and len(sells) > len(buys):
        signal, side, trend = "SELL", "SELL", "Bearish"
        conf = min(0.95, sum(float(e.get("confidence") or 0.5) for e in sells) / len(sells) + 0.05)
    else:
        side = "BUY" if bull >= bear else "SELL"
        signal = "HOLD" if abs(bull - bear) >= 0.08 else "WAIT"
        trend = "Bullish" if bull > bear + 0.05 else "Bearish" if bear > bull + 0.05 else "Neutral"
        conf = max(0.35, conf * 0.85)

    charts = []
    for name in ALL_CHART_ORDER:
        hit = next((e for e in engines if e.get("name") == name), None)
        if hit:
            charts.append(f"{hit.get('label') or name}:{hit.get('signal')}")

    return {
        "side": side,
        "signal": signal,
        "trend": trend,
        "confidence": float(conf),
        "buy_votes": len(buys),
        "sell_votes": len(sells),
        "charts": charts,
        "usable": len(usable),
    }


def _merged_structure(
    engines: list[dict[str, Any]],
) -> tuple[float | None, float | None, float | None]:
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
    return (
        min(supports) if supports else None,
        max(resists) if resists else None,
        sorted(atrs)[len(atrs) // 2] if atrs else None,
    )


def _build_1h_from_4h_sr(
    *,
    price: float,
    sr4h: dict[str, Any],
    atr: float | None,
) -> FutureHorizonForecast:
    support = float(sr4h["support"])
    resistance = float(sr4h["resistance"])
    bias = _sr_bias(price, support, resistance)
    side = str(bias.get("side") or "BUY")
    signal = str(bias.get("signal") or side)
    trend = str(bias.get("trend") or "Neutral")
    conf = float(bias.get("confidence") or 0.5)

    band = max(float(atr or price * 0.01) * 0.2, price * 0.0015)
    if side == "BUY":
        entry_low = _stable_round(price - band)
        entry_high = _stable_round(min(price + band * 0.5, resistance))
        target1 = _stable_round(resistance)
        target2 = _stable_round(resistance + (resistance - support) * 0.25)
        stop = _stable_round(support)
    else:
        entry_low = _stable_round(max(price - band * 0.5, support))
        entry_high = _stable_round(price + band)
        target1 = _stable_round(support)
        target2 = _stable_round(support - (resistance - support) * 0.25)
        stop = _stable_round(resistance)

    projected = target1
    move_pct = ((projected - price) / price) * 100.0
    bars = int(sr4h.get("bars") or 0)
    summary = (
        f"Next 1 hour from last 4h CoinDCX S/R ({bars} bars): {signal}. "
        f"Support {_stable_round(support)}, resistance {_stable_round(resistance)}. "
        f"Target {projected} ({move_pct:+.2f}%). "
        f"Locked for 1 hour until reset."
    )

    return FutureHorizonForecast(
        horizon="1h",
        label="Next 1 hour",
        signal=signal if signal in ("BUY", "SELL", "HOLD", "WAIT") else side,  # type: ignore[arg-type]
        trend=trend,  # type: ignore[arg-type]
        confidence=conf,
        projectedPrice=float(projected),
        expectedMovePct=float(move_pct),
        entryLow=float(entry_low),
        entryHigh=float(entry_high),
        targetPrice=float(target1),
        target2=float(target2),
        stopLoss=float(stop),
        summary=summary,
        dataQuality="ok",
        support=float(support),
        resistance=float(resistance),
        analysisBasis="last_4h_support_resistance",
    )


def build_future_horizons(
    *,
    engines: list[dict[str, Any]],
    current_price: float,
    fallback_indicators: TechnicalIndicators | None = None,
    cache_key: str | None = None,
    candles_4h: list[Candle] | list[dict[str, Any]] | None = None,
    pair: str = "",
    symbol: str = "",
) -> list[FutureHorizonForecast]:
    """
    Future windows. Next 1h uses last-4h CoinDCX support/resistance and
    stays locked for 60 minutes (until user resets).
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

    pair_key = lock_key(pair or (cache_key or "pair"), symbol)
    sr4h = support_resistance_last_4h(candles_4h)
    # Fallback: use 1h engine S/R if 4h window empty
    if not sr4h.get("ok"):
        h1 = _pick_engine(engines, ("tf_1h", "tf_5m", "tf_15m", "tf_1m"))
        inds = _as_indicators(h1.get("indicators") if h1 else None)
        if inds.support is not None and inds.resistance is not None:
            sr4h = {
                "ok": True,
                "support": float(inds.support),
                "resistance": float(inds.resistance),
                "bars": int(h1.get("candleCount") or 0) if h1 else 0,
            }

    for horizon, label, preferred, atr_scale in HORIZON_SPECS:
        # Next 1h: serve locked forecast if still valid
        if horizon == "1h":
            locked = get_locked_1h(pair_key)
            if locked is not None:
                out.append(locked)
                continue

            if not sr4h.get("ok"):
                out.append(
                    FutureHorizonForecast(
                        horizon="1h",
                        label=label,
                        signal="WAIT",
                        trend="Neutral",
                        confidence=0.3,
                        summary="Need last 4h CoinDCX candles for support/resistance.",
                        dataQuality="insufficient",
                        analysisBasis="last_4h_support_resistance",
                    )
                )
                continue

            local = _pick_engine(engines, preferred)
            local_inds = _as_indicators(local.get("indicators") if local else None)
            atr = local_inds.atr14 or merged_atr
            fresh = _build_1h_from_4h_sr(price=price, sr4h=sr4h, atr=atr)
            locked = set_locked_1h(
                pair_key,
                fresh,
                support=float(sr4h["support"]),
                resistance=float(sr4h["resistance"]),
            )
            out.append(locked)
            continue

        local = _pick_engine(engines, preferred)
        if local is None and not engines:
            out.append(
                FutureHorizonForecast(
                    horizon=horizon,  # type: ignore[arg-type]
                    label=label,
                    signal="WAIT",
                    trend="Neutral",
                    confidence=0.3,
                    summary=f"Need candle history for {label}.",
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

        if int(vote["usable"] or 0) == 0:
            out.append(
                FutureHorizonForecast(
                    horizon=horizon,  # type: ignore[arg-type]
                    label=label,
                    signal="WAIT",
                    trend="Neutral",
                    confidence=0.3,
                    summary=f"Need more candles for {label}.",
                    dataQuality="insufficient",
                )
            )
            continue

        # 24h can also use S/R bias but without the 1h lock store
        if horizon == "24h" and sr4h.get("ok"):
            bias = _sr_bias(price, float(sr4h["support"]), float(sr4h["resistance"]))
            side = str(bias.get("side") or vote["side"])
            signal = str(bias.get("signal") or vote["signal"])
            trend = str(bias.get("trend") or vote["trend"])
            conf = float(bias.get("confidence") or vote["confidence"])
            support = float(sr4h["support"])
            resistance = float(sr4h["resistance"])
            band = max(float(atr or price * 0.01) * 0.35, price * 0.002)
            if side == "BUY":
                entry_low = _stable_round(price - band)
                entry_high = _stable_round(min(price + band * 0.5, resistance))
                target1 = _stable_round(resistance)
                target2 = _stable_round(resistance + (resistance - support) * 0.35)
                stop = _stable_round(support)
            else:
                entry_low = _stable_round(max(price - band * 0.5, support))
                entry_high = _stable_round(price + band)
                target1 = _stable_round(support)
                target2 = _stable_round(support - (resistance - support) * 0.35)
                stop = _stable_round(resistance)
            projected = target1
            move_pct = ((projected - price) / price) * 100.0
            out.append(
                FutureHorizonForecast(
                    horizon="24h",
                    label=label,
                    signal=signal if signal in ("BUY", "SELL", "HOLD", "WAIT") else side,  # type: ignore[arg-type]
                    trend=trend,  # type: ignore[arg-type]
                    confidence=conf,
                    projectedPrice=float(projected),
                    expectedMovePct=float(move_pct),
                    entryLow=float(entry_low),
                    entryHigh=float(entry_high),
                    targetPrice=float(target1),
                    target2=float(target2),
                    stopLoss=float(stop),
                    summary=(
                        f"{label}: S/R bias {signal}. Support {_stable_round(support)}, "
                        f"resistance {_stable_round(resistance)}. Target {projected}."
                    ),
                    dataQuality="ok",
                    support=float(support),
                    resistance=float(resistance),
                )
            )
            continue

        side = vote["side"]
        signal = vote["signal"]
        trend = vote["trend"]
        conf = float(vote["confidence"])
        levels = levels_from_atr(
            price, side, atr, support, resistance, timeframe=horizon
        )
        a = float(atr or price * 0.015) * atr_scale
        move_strength = 0.45 + 0.55 * min(max(conf, 0.0), 1.0)
        delta = a * move_strength
        projected = price - delta if side == "SELL" else price + delta
        t1 = levels.get("targetPrice")
        if isinstance(t1, (int, float)) and t1 > 0:
            projected = (
                min(max(projected, price), float(t1))
                if side == "BUY"
                else max(min(projected, price), float(t1))
            )
        projected = _stable_round(projected)
        move_pct = ((projected - price) / price) * 100.0
        entry_low = _stable_round(float(levels.get("entryLow") or price))
        entry_high = _stable_round(float(levels.get("entryHigh") or price))
        target1 = _stable_round(float(levels.get("targetPrice") or projected))
        t2_raw = levels.get("target2")
        target2 = _stable_round(float(t2_raw)) if isinstance(t2_raw, (int, float)) else None
        stop_raw = levels.get("stopLoss")
        stop = _stable_round(float(stop_raw)) if isinstance(stop_raw, (int, float)) else None
        out.append(
            FutureHorizonForecast(
                horizon=horizon,  # type: ignore[arg-type]
                label=label,
                signal=signal if signal in ("BUY", "SELL", "HOLD", "WAIT") else side,  # type: ignore[arg-type]
                trend=trend,  # type: ignore[arg-type]
                confidence=conf,
                projectedPrice=float(projected),
                expectedMovePct=float(move_pct),
                entryLow=float(entry_low),
                entryHigh=float(entry_high),
                targetPrice=float(target1),
                target2=target2,
                stopLoss=stop,
                summary=(
                    f"{label}: all-graph bias {signal}. "
                    f"Toward {projected} ({move_pct:+.2f}%). Basis: {basis}."
                ),
                dataQuality="ok",
            )
        )

    return out
