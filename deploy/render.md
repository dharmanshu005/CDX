# Render (free tier) — live charts

SignalDesk needs the **frontend** build args pointed at the **backend** service:

| Variable | Example |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://cdx-backend.onrender.com` |
| `NEXT_PUBLIC_WS_URL` | `https://cdx-backend.onrender.com` |

Also set backend `CORS_ORIGIN` to your frontend URL, e.g. `https://cdx-frontend-4tzj.onrender.com`.

## Why prices looked frozen

1. Candles were loaded once on page open and not updated until refresh.
2. If `NEXT_PUBLIC_WS_URL` was left as `localhost` at Docker build time, the browser never reached the live Socket.IO hub.
3. Free instances sleep after idle (~50s+ cold start). Open the backend URL once, then reload the app.

## What the app does now

- Updates the open candle from live ticker/trades (REST poll every ~4s + WebSocket when available).
- Resyncs full candle history every ~12s.
- Re-runs AI insight on a timer (~90s short-term) so predictions move with the market without a hard refresh.
