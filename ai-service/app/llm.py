from __future__ import annotations

import json
from typing import Any

import httpx

from .config import settings

SYSTEM = """You are SignalDesk, an AI crypto market analyst.
You ONLY explain structured analysis results provided in context.
Rules:
- Never invent prices, indicator values, confidence scores, or predictions.
- Never encourage guaranteed profits.
- Always remind users this is analytical insight only, not financial advice and not trade execution.
- If context is missing a value, say it is unavailable.
- Keep answers concise and clear.
"""


def _user_prompt(message: str, ctx: dict[str, Any]) -> str:
    return (
        "Structured market context (JSON):\n"
        f"{json.dumps(ctx, default=str)[:12000]}\n\n"
        f"User question: {message}"
    )


async def explain(message: str, context: dict[str, Any] | None = None) -> tuple[str, bool]:
    ctx = context or {}
    used = bool(ctx)
    provider = settings.llm_provider

    if provider == "openai":
        if not settings.openai_api_key:
            return _fallback(message, ctx), used
        try:
            return await _explain_openai(message, ctx), used
        except Exception as exc:
            return (
                _fallback(message, ctx)
                + f"\n\n(OpenAI unavailable: {exc}. Showing structured summary instead.)"
            ), used

    # Default: Gemini
    if not settings.gemini_api_key:
        # Optional fallback to OpenAI if Gemini key missing but OpenAI exists
        if settings.openai_api_key:
            try:
                return await _explain_openai(message, ctx), used
            except Exception as exc:
                return (
                    _fallback(message, ctx)
                    + f"\n\n(LLM unavailable: {exc}. Showing structured summary instead.)"
                ), used
        return _fallback(message, ctx), used

    try:
        return await _explain_gemini(message, ctx), used
    except Exception as exc:
        return (
            _fallback(message, ctx)
            + f"\n\n(Gemini unavailable: {exc}. Showing structured summary instead.)"
        ), used


async def _explain_gemini(message: str, ctx: dict[str, Any]) -> str:
    # Prefer configured model, then lighter free-tier fallbacks when Google returns 503/429.
    models: list[str] = []
    for name in (
        settings.gemini_model,
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-flash-lite-latest",
    ):
        if name and name not in models:
            models.append(name)

    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM}]},
        "contents": [
            {
                "role": "user",
                "parts": [{"text": _user_prompt(message, ctx)}],
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
        },
    }
    last_error: Exception | None = None
    async with httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=20.0)) as client:
        for model in models:
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model}:generateContent"
            )
            for attempt in range(2):
                try:
                    res = await client.post(
                        url,
                        headers={
                            "x-goog-api-key": settings.gemini_api_key,
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                    if res.status_code in (429, 503):
                        last_error = RuntimeError(
                            f"{model} HTTP {res.status_code}: {res.text[:240]}"
                        )
                        # Try next model quickly on overload.
                        break
                    if res.status_code >= 400:
                        last_error = RuntimeError(
                            f"{model} HTTP {res.status_code}: {res.text[:400]}"
                        )
                        break
                    data = res.json()
                    candidates = data.get("candidates") or []
                    if not candidates:
                        last_error = RuntimeError(
                            f"{model} empty response: {json.dumps(data)[:240]}"
                        )
                        break
                    parts = (
                        ((candidates[0] or {}).get("content") or {}).get("parts")
                    ) or []
                    text = "".join(str(p.get("text") or "") for p in parts).strip()
                    if not text:
                        last_error = RuntimeError(f"{model} returned no text")
                        break
                    return text
                except httpx.TimeoutException as exc:
                    last_error = RuntimeError(f"{model} timeout: {exc}")
                    if attempt == 0:
                        continue
                    break
    if last_error:
        raise last_error
    raise RuntimeError("Gemini request failed")




async def _explain_openai(message: str, ctx: dict[str, Any]) -> str:
    payload = {
        "model": settings.openai_model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": _user_prompt(message, ctx)},
        ],
    }
    async with httpx.AsyncClient(timeout=40) as client:
        res = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.openai_api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
        res.raise_for_status()
        data = res.json()
        return data["choices"][0]["message"]["content"].strip()


def _fallback(message: str, ctx: dict[str, Any]) -> str:
    analysis = ctx.get("analysis") or ctx.get("prediction") or ctx
    if isinstance(analysis, dict):
        signal = analysis.get("signal") or analysis.get("trend")
        conf = analysis.get("confidence")
        reason = analysis.get("reasoning")
        price = analysis.get("currentPrice") or analysis.get("current_price")
        parts = ["Based only on computed analysis context:"]
        if price is not None:
            parts.append(f"- Current price in context: {price}")
        if signal is not None:
            parts.append(f"- Signal/trend: {signal}")
        if conf is not None:
            parts.append(f"- Confidence: {conf}")
        if reason:
            parts.append(f"- Engine reasoning: {reason}")
        if len(parts) == 1:
            parts.append("- Limited structured data was provided.")
        parts.append(
            "This is analytical insight only — not financial advice and not an order to trade."
        )
        parts.append(f"Your question was: {message}")
        return "\n".join(parts)
    return (
        "I can only explain structured SignalDesk analysis results. "
        "No usable context was provided. Analytical insight only — not financial advice."
    )


def build_rationale(
    indicators: dict[str, Any],
    signal: str,
    bullish: float,
    bearish: float,
) -> list[str]:
    """Short bullets derived only from computed TA/ML values."""
    bullets: list[str] = []
    trend = indicators.get("trend") or "Neutral"
    bullets.append(f"Indicator trend is {trend}.")
    bullets.append(
        f"Model lean: {(bullish * 100):.0f}% bullish / {(bearish * 100):.0f}% bearish."
    )

    rsi = indicators.get("rsi14")
    if rsi is not None:
        if rsi >= 55:
            bullets.append(f"RSI(14)={rsi:.1f} supports upward momentum.")
        elif rsi <= 45:
            bullets.append(f"RSI(14)={rsi:.1f} supports downward pressure.")
        else:
            bullets.append(f"RSI(14)={rsi:.1f} is mid-range (no strong momentum).")

    ema20, ema50 = indicators.get("ema20"), indicators.get("ema50")
    if ema20 is not None and ema50 is not None:
        if ema20 > ema50:
            bullets.append("EMA20 is above EMA50 (bullish structure).")
        elif ema20 < ema50:
            bullets.append("EMA20 is below EMA50 (bearish structure).")

    macd_hist = indicators.get("macdHist")
    if macd_hist is not None:
        if macd_hist > 0:
            bullets.append("MACD histogram is positive.")
        elif macd_hist < 0:
            bullets.append("MACD histogram is negative.")

    mom = indicators.get("momentum")
    if mom is not None:
        if mom > 0:
            bullets.append("Short-term momentum is positive.")
        elif mom < 0:
            bullets.append("Short-term momentum is negative.")

    bullets.append(f"Derived signal: {signal} (TA + hybrid model, not LLM invention).")
    return bullets[:6]


def build_reasoning(
    indicators: dict[str, Any],
    signal: str,
    bullish: float,
    bearish: float,
) -> str:
    return " ".join(build_rationale(indicators, signal, bullish, bearish))
