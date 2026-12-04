from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .llm import explain
from .ml_engine import hybrid_model
from .consensus import predict_consensus
from .pipeline import analyze, predict, scan
from .horizon_lock import lock_status, reset_all, reset_lock
from .schemas import (
    AnalyzeRequest,
    ChatRequest,
    ConsensusRequest,
    PredictRequest,
    ResetHorizonLockRequest,
    ScanRequest,
)
from .ta_engine import candles_to_df, compute_indicators

app = FastAPI(
    title="SignalDesk AI Service",
    version=settings.model_version,
    description="Hybrid TA + ML + LLM explanation layer. No trade execution.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "signaldesk-ai",
        "modelVersion": settings.model_version,
        "trainedHorizons": list(hybrid_model.models.keys()),
        "llmProvider": settings.llm_provider,
        "llmConfigured": settings.llm_configured,
        "geminiModel": settings.gemini_model if settings.llm_provider == "gemini" else None,
        "openaiModel": settings.openai_model if settings.llm_provider == "openai" else None,
    }


@app.post("/v1/analyze")
def v1_analyze(req: AnalyzeRequest):
    return analyze(req)


@app.post("/v1/predict")
def v1_predict(req: PredictRequest):
    return predict(req).model_dump()


@app.post("/v1/predict-consensus")
def v1_predict_consensus(req: ConsensusRequest):
    """1Y daily structure + short-term timing; BUY/SELL only when both agree."""
    return predict_consensus(req).model_dump()


@app.post("/v1/reset-horizon-lock")
def v1_reset_horizon_lock(req: ResetHorizonLockRequest):
    """Clear locked next-1h forecast so the next insight recomputes from last 4h S/R."""
    cleared = reset_lock(req.pair, req.symbol)
    return {
        "ok": True,
        "cleared": cleared,
        "pair": req.pair,
        "message": "1h prediction lock reset. Next analysis will recompute from last 4h S/R.",
    }


@app.get("/v1/horizon-lock/{pair}")
def v1_horizon_lock_status(pair: str, symbol: str = ""):
    return lock_status(pair, symbol)


@app.post("/v1/reset-horizon-lock-all")
def v1_reset_horizon_lock_all():
    return {"ok": True, "cleared": reset_all()}


@app.post("/v1/scan")
def v1_scan(req: ScanRequest):
    return {"results": scan(req)}


@app.post("/v1/chat")
async def v1_chat(req: ChatRequest):
    reply, used = await explain(req.message, req.context)
    return {"reply": reply, "used_context": used}


@app.post("/v1/train")
def v1_train(req: AnalyzeRequest):
    """Train XGBoost on provided candle history for 1h or 24h horizons."""
    if req.timeframe not in ("1h", "24h"):
        raise HTTPException(
            status_code=400,
            detail="MVP training supports timeframe=1h or 24h only",
        )
    indicators, df = compute_indicators(req.candles)
    _ = indicators
    if df.empty:
        raise HTTPException(status_code=400, detail="No candle data")
    # Ensure feature columns exist via compute_indicators side effects
    result = hybrid_model.train_from_df(df, req.timeframe)
    if not result.get("ok"):
        raise HTTPException(status_code=400, detail=result)
    return result


@app.get("/")
def root():
    return {
        "name": "SignalDesk AI",
        "docs": "/docs",
        "disclaimer": "Analytical signals only. Not financial advice. No order execution.",
    }
