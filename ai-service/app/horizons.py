from __future__ import annotations

import time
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

# Pin 1h / 24h forecasts so they do not flicker on every refresh
_STABLE_CACHE: dict[str, tuple[str, list[FutureHorizonForecast]]] = {}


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
    """Snap prices so tiny tick noise does not rewrite targets."""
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


def _sr_bias(
    price: float,
    support: float | None,
    resistance: float | None,
) -> dict[str, Any]:
    """
    Client rule for 1h/24h: read support/resistance and say BUY or SELL.

    Near support → BUY toward resistance.
    Near resistance → SELL toward support.
    """
    if support is None or resistance is None or resistance <= support:
        return {"ok": False}

    mid = (support + resistance) / 2.0
    span = resistance - support
    # Position in the range: 0 = at support, 1 = at resistance
    pos = (price - support) / span if span > 0 else 0.5
    pos = max(0.0, min(1.0, pos))

    if pos <= 0.45:
        side, signal, trend = "BUY", "BUY", "Bullish"
        conf = 0.55 + (0.45 - pos) * 0.5
    elif pos >= 0.55:
        side, signal, trend = "SELL", "SELL", "Bearish"
        conf = 0.55 + (pos - 0.55) * 0.5
    else:
        # Mid-range: wait unless clearly tilted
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


def _hour_bucket() -> int:
    return int(time.time() // 3600)


def _day_bucket() -> int:
    return int(time.time() // 86400)


def build_future_horizons(
    *,
    engines: list[dict[str, Any]],
    current_price: float,
    fallback_indicators: TechnicalIndicators | None = None,
    cache_key: str | None = None,
) -> list[FutureHorizonForecast]:
    """
    Future 5m / 15m / 1h / 24h from ALL coin charts (1m→1Y).

    1h & 24h: BUY/SELL decided from support vs resistance, with fixed
    targets locked for the hour/day so levels do not flicker each refresh.
    """
    out: list[FutureHorizonForecast] = []
    price = float(current_price or 0)
    if price <= 0:
        return out

    vote = _stack_vote(engines)
    merged_support, merged_resistance, merged_atr = _merged_structure(engines)
    # Prefer 1h chart S/R for the 1-hour future call
    h1 = _pick_engine(engines, ("tf_1h", "tf_30m", "tf_15m", "tf_1d"))
    h1_inds = _as_indicators(h1.get("indicators") if h1 else None)
    sr_support = h1_inds.support if h1_inds.support is not None else merged_support
    sr_resistance = (
        h1_inds.resistance if h1_inds.resistance is not None else merged_resistance
    )
    sr = _sr_bias(price, sr_support, sr_resistance)

    charts_line = ", ".join(vote["charts"]) if vote["charts"] else "available charts"
    basis = (
        f"All-graph vote BUY={vote['buy_votes']} SELL={vote['sell_votes']} "
        f"of {vote['usable']} · {charts_line}"
    )

    # Serve locked 1h/24h from cache when structure has not broken
    lock_token = (
        f"{cache_key or 'pair'}|"
        f"h{_hour_bucket()}|d{_day_bucket()}|"
        f"s{_stable_round(sr_support or 0)}|r{_stable_round(sr_resistance or 0)}"
    )
    cached = _STABLE_CACHE.get(cache_key or "")
    cached_by_horizon: dict[str, FutureHorizonForecast] = {}
    if cached and cached[0] == lock_token:
        for item in cached[1]:
            cached_by_horizon[item.horizon] = item

    for horizon, label, preferred, atr_scale in HORIZON_SPECS:
        # Keep longer windows fixed within their lock window
        if horizon in ("1h", "24h") and horizon in cached_by_horizon:
            out.append(cached_by_horizon[horizon])
            continue

        local = _pick_engine(engines, preferred)
        if local is None and not engines:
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

        # 1h / 24h: S/R decides BUY or SELL and fixes the target
        if horizon in ("1h", "24h") and sr.get("ok"):
            side = str(sr["side"])
            signal = str(sr["signal"])
            trend = str(sr["trend"])
            conf = float(sr["confidence"])
            # Blend lightly with all-graph vote when both agree
            if vote["signal"] in ("BUY", "SELL") and vote["signal"] == side:
                conf = min(0.95, conf + 0.08)
            support = float(sr["support"])
            resistance = float(sr["resistance"])

            band = max(float(atr or price * 0.01) * 0.2, price * 0.0015)
            if side == "BUY":
                entry_low = _stable_round(price - band)
                entry_high = _stable_round(min(price + band * 0.5, resistance))
                target1 = _stable_round(resistance)
                target2 = _stable_round(resistance + (resistance - support) * 0.25)
                stop = _stable_round(support)
                projected = target1
            else:
                entry_low = _stable_round(max(price - band * 0.5, support))
                entry_high = _stable_round(price + band)
                target1 = _stable_round(support)
                target2 = _stable_round(support - (resistance - support) * 0.25)
                stop = _stable_round(resistance)
                projected = target1

            move_pct = ((projected - price) / price) * 100.0
            lock_note = (
                "Fixed for this clock hour"
                if horizon == "1h"
                else "Fixed for this UTC day"
            )
            summary = (
                f"{label}: S/R read → {signal}. "
                f"Support {_stable_round(support)}, resistance {_stable_round(resistance)}. "
                f"{'BUY target (up)' if side == 'BUY' else 'SELL target (down)'} "
                f"{projected} ({move_pct:+.2f}%). "
                f"Entry {entry_low}–{entry_high}. {lock_note} so levels stay stable. "
                f"Also checked: {basis}."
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
                    entryLow=float(entry_low),
                    entryHigh=float(entry_high),
                    targetPrice=float(target1),
                    target2=float(target2),
                    stopLoss=float(stop),
                    summary=summary,
                    dataQuality="ok",
                )
            )
            continue

        # Shorter windows: stack vote + ATR (may update more often)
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
        projected = price - delta if side == "SELL" else price + delta

        t1 = levels.get("targetPrice")
        if isinstance(t1, (int, float)) and t1 > 0:
            if side == "BUY":
                projected = min(max(projected, price), float(t1))
            else:
                projected = max(min(projected, price), float(t1))

        projected = _stable_round(projected)
        move_pct = ((projected - price) / price) * 100.0
        entry_low = _stable_round(float(levels.get("entryLow") or price))
        entry_high = _stable_round(float(levels.get("entryHigh") or price))
        target1 = _stable_round(float(levels.get("targetPrice") or projected))
        target2_raw = levels.get("target2")
        target2 = (
            _stable_round(float(target2_raw))
            if isinstance(target2_raw, (int, float))
            else None
        )
        stop_raw = levels.get("stopLoss")
        stop = (
            _stable_round(float(stop_raw))
            if isinstance(stop_raw, (int, float))
            else None
        )

        direction_word = "up" if side == "BUY" else "down"
        summary = (
            f"{label}: all-graph bias {signal} ({trend}). "
            f"Price may move {direction_word} toward {projected:,.4f} "
            f"({move_pct:+.2f}%). Entry {entry_low}–{entry_high}, "
            f"target {target1}. Basis: {basis}."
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
                entryLow=float(entry_low),
                entryHigh=float(entry_high),
                targetPrice=float(target1),
                target2=target2,
                stopLoss=stop,
                summary=summary,
                dataQuality="ok",
            )
        )

    if cache_key:
        # Only lock the stable horizons
        locked = [h for h in out if h.horizon in ("1h", "24h") and h.dataQuality == "ok"]
        if locked:
            _STABLE_CACHE[cache_key] = (lock_token, locked)

    return out
