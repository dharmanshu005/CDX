from app.schemas import Candle
from app.ta_engine import compute_indicators
from app.pipeline import predict
from app.schemas import AnalyzeRequest


def _candles(n=120):
    out = []
    price = 100.0
    for i in range(n):
        open_p = price
        close = price * (1 + ((i % 7) - 3) * 0.001)
        high = max(open_p, close) * 1.002
        low = min(open_p, close) * 0.998
        out.append(
            Candle(
                time=1_700_000_000_000 + i * 60_000,
                open=open_p,
                high=high,
                low=low,
                close=close,
                volume=10 + i % 5,
            )
        )
        price = close
    return out


def test_indicators_and_predict():
    candles = _candles()
    indicators, df = compute_indicators(candles)
    assert not df.empty
    assert indicators.trend in ("Bullish", "Bearish", "Neutral")
    pred = predict(
        AnalyzeRequest(
            symbol="BTC",
            pair="B-BTC_USDT",
            timeframe="1h",
            current_price=candles[-1].close,
            candles=candles,
        )
    )
    assert pred.signal in ("BUY", "SELL", "HOLD", "WAIT")
    assert 0 <= pred.confidence <= 1
