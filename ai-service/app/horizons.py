from __future__ import annotations

from typing import Any

from .schemas import FutureHorizonForecast, TechnicalIndicators
from .ta_engine import levels_from_atr

# Forward windows the product surfaces to the user
HORIZON_SPECS: tuple[tuple[str, str, tuple[str, ...], float], ...] = (
    # horizon, label, preferred engine names, ATR scale for "next N" move
    ("5m", "Next 5 minutes", ("tf_5m", "tf_1m", "tf_15m"), 0.85),
    ("15m", "Next 15 minutes", ("tf_15m", "tf_5m", "tf_30m", "tf_1h"), 1.15),
    ("1h", "Next 1 hour", ("tf_1h", "tf_30m", "tf_15m"), 1.6),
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


def _side_from_engine(eng: dict[str, Any]) -> str:
    signal = eng.get("signal")
    if signal in ("BUY", "SELL"):
        return signal
    bull = float(eng.get("bullishProbability") or 0.5)
    bear = float(eng.get("bearishProbability") or 0.5)
    return "BUY" if bull >= bear else "SELL"


def build_future_horizons(
    *,
    engines: list[dict[str, Any]],
    current_price: float,
    fallback_indicators: TechnicalIndicators | None = None,
) -> list[FutureHorizonForecast]:
    """
    Build next-5m / next-15m / next-1h outlooks with entry + targets.

    Uses the matching timeframe engine when available (e.g. 5m chart for
    next 5 minutes), then sizes a forward move from that chart's ATR.
    """
    out: list[FutureHorizonForecast] = []
    price = float(current_price or 0)
    if price <= 0:
        return out

    for horizon, label, preferred, atr_scale in HORIZON_SPECS:
        eng = _pick_engine(engines, preferred)
        if eng is None:
            inds = fallback_indicators or TechnicalIndicators()
            signal = "WAIT"
            trend = inds.trend or "Neutral"
            conf = 0.3
            quality = "insufficient"
            atr = inds.atr14
            support = inds.support
            resistance = inds.resistance
            bull = 0.5
            bear = 0.5
        else:
            inds = eng.get("indicators") or TechnicalIndicators()
            if not isinstance(inds, TechnicalIndicators):
                try:
                    inds = TechnicalIndicators(**inds)
                except Exception:
                    inds = TechnicalIndicators()
            signal = eng.get("signal") or "WAIT"
            trend = eng.get("trend") or inds.trend or "Neutral"
            conf = float(eng.get("confidence") or 0.4)
            quality = eng.get("dataQuality") or "ok"
            atr = inds.atr14
            support = inds.support
            resistance = inds.resistance
            bull = float(eng.get("bullishProbability") or 0.5)
            bear = float(eng.get("bearishProbability") or 0.5)

        if quality == "insufficient":
            out.append(
                FutureHorizonForecast(
                    horizon=horizon,  # type: ignore[arg-type]
                    label=label,
                    signal="WAIT",  # type: ignore[arg-type]
                    trend=trend,  # type: ignore[arg-type]
                    confidence=min(conf, 0.35),
                    summary=f"Need more {horizon} candles for a forward outlook.",
                    dataQuality="insufficient",
                )
            )
            continue

        side = _side_from_engine(
            {
                "signal": signal,
                "bullishProbability": bull,
                "bearishProbability": bear,
            }
        )
        levels = levels_from_atr(
            price,
            side,
            atr,
            support,
            resistance,
            timeframe=horizon,
        )

        a = float(atr or price * 0.015) * atr_scale
        # Confidence softens the projected move (0.45–1.0 of ATR path)
        move_strength = 0.45 + 0.55 * min(max(conf, 0.0), 1.0)
        delta = a * move_strength
        if side == "SELL":
            projected = price - delta
            move_pct = -((delta / price) * 100.0)
        else:
            projected = price + delta
            move_pct = (delta / price) * 100.0

        # Keep projection between entry band and first target when available
        t1 = levels.get("targetPrice")
        if isinstance(t1, (int, float)) and t1 > 0:
            if side == "BUY":
                projected = min(max(projected, price), float(t1))
            else:
                projected = max(min(projected, price), float(t1))
            move_pct = ((projected - price) / price) * 100.0

        direction_word = "up" if side == "BUY" else "down"
        summary = (
            f"{label}: bias {side} ({trend}). "
            f"Model sees price ~{direction_word} toward {projected:,.4f} "
            f"({move_pct:+.2f}%) with entry "
            f"{levels.get('entryLow')}–{levels.get('entryHigh')} "
            f"and target {levels.get('targetPrice')}."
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
                dataQuality=quality if quality in ("ok", "insufficient", "demo") else "ok",  # type: ignore[arg-type]
            )
        )

    return out
