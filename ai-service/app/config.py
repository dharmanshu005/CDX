import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
load_dotenv()


class Settings:
    host: str = os.getenv("AI_HOST", "0.0.0.0")
    port: int = int(os.getenv("AI_PORT", "8000"))

    # LLM provider: gemini (default) | openai
    llm_provider: str = (os.getenv("LLM_PROVIDER") or "gemini").strip().lower()

    gemini_api_key: str = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    # Free-tier friendly Flash model; override if Google renames models
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash")

    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

    model_dir: Path = Path(os.getenv("MODEL_DIR", "models"))
    min_candles: int = int(os.getenv("MIN_CANDLES_FOR_SIGNAL", "50"))
    model_version: str = os.getenv("MODEL_VERSION", "hybrid-xgb-v0.1")
    # Minimum profit goal for closing target (0.20 = 20%, e.g. 5000 → 6000)
    target_profit_pct: float = float(os.getenv("TARGET_PROFIT_PCT", "0.20"))
    # Optional second take-profit beyond target 1 (0.30 = 30%)
    target_profit_pct_2: float = float(os.getenv("TARGET_PROFIT_PCT_2", "0.30"))
    # Stop distance as fraction of price (0.10 = 10% risk)
    stop_loss_pct: float = float(os.getenv("STOP_LOSS_PCT", "0.10"))

    @property
    def llm_configured(self) -> bool:
        if self.llm_provider == "openai":
            return bool(self.openai_api_key)
        return bool(self.gemini_api_key)


settings = Settings()
settings.model_dir.mkdir(parents=True, exist_ok=True)
