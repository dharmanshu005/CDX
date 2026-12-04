"""In-memory 1-hour locks for next-1h predictions (per pair)."""

from __future__ import annotations

import time
from typing import Any

from .schemas import FutureHorizonForecast

LOCK_SECONDS = 60 * 60  # prediction stays fixed for 1 hour

# pair_key -> { expires_at, forecast, support, resistance, created_at }
_LOCKS: dict[str, dict[str, Any]] = {}


def lock_key(pair: str, symbol: str = "") -> str:
    return f"{(pair or '').upper()}|{(symbol or '').upper()}"


def get_locked_1h(pair_key: str) -> FutureHorizonForecast | None:
    row = _LOCKS.get(pair_key)
    if not row:
        return None
    if time.time() >= float(row["expires_at"]):
        _LOCKS.pop(pair_key, None)
        return None
    forecast = row.get("forecast")
    return forecast if isinstance(forecast, FutureHorizonForecast) else None


def set_locked_1h(
    pair_key: str,
    forecast: FutureHorizonForecast,
    *,
    support: float | None,
    resistance: float | None,
) -> FutureHorizonForecast:
    now = time.time()
    expires = now + LOCK_SECONDS
    # Stamp lock metadata onto a copy
    data = forecast.model_dump()
    data["lockedUntil"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(expires))
    data["lockedForSeconds"] = LOCK_SECONDS
    data["analysisBasis"] = "last_4h_support_resistance"
    if support is not None:
        data["support"] = float(support)
    if resistance is not None:
        data["resistance"] = float(resistance)
    locked = FutureHorizonForecast(**data)
    _LOCKS[pair_key] = {
        "expires_at": expires,
        "created_at": now,
        "forecast": locked,
        "support": support,
        "resistance": resistance,
    }
    return locked


def reset_lock(pair: str, symbol: str = "") -> bool:
    key = lock_key(pair, symbol)
    existed = key in _LOCKS
    # Also clear bare pair key variants
    _LOCKS.pop(key, None)
    _LOCKS.pop(lock_key(pair, ""), None)
    _LOCKS.pop((pair or "").upper(), None)
    return existed


def reset_all() -> int:
    n = len(_LOCKS)
    _LOCKS.clear()
    return n


def lock_status(pair: str, symbol: str = "") -> dict[str, Any]:
    key = lock_key(pair, symbol)
    row = _LOCKS.get(key)
    if not row:
        return {"locked": False, "pair": pair}
    remaining = max(0, int(float(row["expires_at"]) - time.time()))
    if remaining <= 0:
        _LOCKS.pop(key, None)
        return {"locked": False, "pair": pair}
    return {
        "locked": True,
        "pair": pair,
        "remainingSeconds": remaining,
        "lockedUntil": time.strftime(
            "%Y-%m-%dT%H:%M:%SZ", time.gmtime(float(row["expires_at"]))
        ),
        "support": row.get("support"),
        "resistance": row.get("resistance"),
        "signal": getattr(row.get("forecast"), "signal", None),
    }
