from __future__ import annotations

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score
from xgboost import XGBClassifier

from .config import settings

FEATURE_COLS = [
    "rsi14",
    "macd",
    "macd_hist",
    "ema_ratio",
    "bb_pos",
    "atr_pct",
    "volume_ratio",
    "momentum",
    "ret_1",
    "ret_5",
    "ret_10",
]


def build_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return df
    out = df.copy()
    out["ema_ratio"] = out["ema20"] / out["ema50"]
    bb_range = (out["bb_upper"] - out["bb_lower"]).replace(0, np.nan)
    out["bb_pos"] = (out["close"] - out["bb_lower"]) / bb_range
    out["atr_pct"] = out["atr14"] / out["close"]
    out["volume_ratio"] = out["volume"] / out["volume_sma20"]
    out["ret_1"] = out["close"].pct_change(1)
    out["ret_5"] = out["close"].pct_change(5)
    out["ret_10"] = out["close"].pct_change(10)
    return out


def horizon_bars(timeframe: str) -> int:
    # Depends on candle interval used by caller (15m bars for short, daily for long)
    if timeframe == "15m":
        return 1
    if timeframe == "1h":
        return 4
    if timeframe == "4h":
        return 16
    if timeframe == "24h":
        return 24
    if timeframe == "7d":
        return 7  # daily bars → ~1 week ahead
    if timeframe in ("30d", "90d"):
        return 30  # daily bars → ~1 month ahead
    return 24


class HybridModel:
    def __init__(self) -> None:
        self.models: dict[str, XGBClassifier] = {}
        self._load()

    def _path(self, timeframe: str) -> Path:
        return settings.model_dir / f"xgb_{timeframe}.joblib"

    def _load(self) -> None:
        for tf in ("1h", "24h"):
            path = self._path(tf)
            if path.exists():
                try:
                    self.models[tf] = joblib.load(path)
                except Exception:
                    pass

    def train_from_df(self, df: pd.DataFrame, timeframe: str = "1h") -> dict:
        """Train a direction classifier. Label: 1 if future close > current close."""
        if timeframe not in ("1h", "24h"):
            return {"ok": False, "reason": "Only 1h and 24h training enabled in MVP"}
        feats = build_feature_frame(df)
        bars = horizon_bars(timeframe)
        feats["future_ret"] = feats["close"].shift(-bars) / feats["close"] - 1
        feats["label"] = (feats["future_ret"] > 0).astype(int)
        data = feats.dropna(subset=FEATURE_COLS + ["label"])
        if len(data) < 80:
            return {"ok": False, "reason": "insufficient rows", "rows": len(data)}

        X = data[FEATURE_COLS]
        y = data["label"]
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, shuffle=False
        )
        model = XGBClassifier(
            n_estimators=120,
            max_depth=4,
            learning_rate=0.08,
            subsample=0.9,
            colsample_bytree=0.9,
            objective="binary:logistic",
            eval_metric="logloss",
            n_jobs=2,
        )
        model.fit(X_train, y_train)
        pred = model.predict(X_test)
        acc = float(accuracy_score(y_test, pred)) if len(y_test) else 0.0
        self.models[timeframe] = model
        joblib.dump(model, self._path(timeframe))
        return {"ok": True, "timeframe": timeframe, "accuracy": acc, "rows": len(data)}

    def predict_proba(self, df: pd.DataFrame, timeframe: str) -> tuple[float, float, float | None]:
        """Returns bullish_p, bearish_p, expected_return heuristic."""
        feats = build_feature_frame(df)
        row = feats.dropna(subset=[c for c in FEATURE_COLS if c in feats.columns]).tail(1)
        if row.empty:
            return 0.5, 0.5, None

        model_key = timeframe if timeframe in self.models else ("1h" if "1h" in self.models else None)
        if model_key and model_key in self.models:
            proba = self.models[model_key].predict_proba(row[FEATURE_COLS])[0]
            # class 1 = up
            bullish = float(proba[1]) if len(proba) > 1 else float(proba[0])
            bearish = 1.0 - bullish
            expected = (bullish - bearish) * float(row["atr_pct"].iloc[0] or 0.01) * 100
            return bullish, bearish, expected

        # Heuristic fallback when no trained model
        rsi = float(row["rsi14"].iloc[0]) if "rsi14" in row else 50
        macd_hist = float(row["macd_hist"].iloc[0]) if "macd_hist" in row else 0
        mom = float(row["momentum"].iloc[0]) if "momentum" in row else 0
        score = 0.0
        score += (rsi - 50) / 50
        score += np.tanh(macd_hist * 10)
        score += np.tanh(mom / 5)
        bullish = float(1 / (1 + np.exp(-score)))
        bearish = 1.0 - bullish
        expected = (bullish - bearish) * abs(mom) * 0.2
        return bullish, bearish, expected


hybrid_model = HybridModel()
