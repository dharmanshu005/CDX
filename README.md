# SignalDesk — AI Crypto Intelligence Platform

Professional cryptocurrency **market monitoring, analysis, and AI predictions**.

This is **not** an exchange. There is no order execution, deposits, withdrawals, wallets, payment gateway, or trading-bot automation. Users act on insights independently on external platforms such as CoinDCX.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS, TradingView Lightweight Charts |
| Backend | Node.js, Express, Socket.IO, Supabase Postgres |
| AI service | Python, FastAPI, Pandas, NumPy, Scikit-learn, XGBoost |
| LLM | OpenAI API (optional; structured fallback if unset) |
| Market data | CoinDCX public REST + Socket.IO (with demo-mode fallback) |
| Cache | In-memory (no Redis needed for small launch) |

## Monorepo layout

```
frontend/       Next.js trading terminal UI
backend/        Express API + market ingest + WebSocket hub
ai-service/     FastAPI TA + ML + LLM layer
shared/         Shared TypeScript types
deploy/         Nginx + Dokploy notes
docker-compose.yml
```

## Quick start (local)

### 1. Supabase (follow key split carefully)

1. Create a Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor (RLS enabled).
3. From **Project Settings → API**:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_URL`
   - anon / publishable key → `NEXT_PUBLIC_SUPABASE_ANON_KEY` (frontend only)
   - service_role secret → `SUPABASE_SERVICE_ROLE_KEY` (backend `.env` only — never `NEXT_PUBLIC_`)
4. Fill root `.env` and `frontend/.env.local` (see [`supabase/README.md`](supabase/README.md)).
5. Optionally set `OPENAI_API_KEY` for live LLM explanations.

No local MongoDB or Redis is required for a 3–5 user launch.

### 2. Install JS deps

```bash
npm install
```

### 3. AI service (optional but recommended)

```bash
cd ai-service
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

If the AI service is offline, the backend uses a local Node fallback for insights.

### 4. Backend

```bash
npm run dev --workspace=backend
```

### 5. Frontend

```bash
npm run dev --workspace=frontend
```

Open http://localhost:3000

## Key API routes

- `GET /api/market/tickers|candles/:pair|orderbook/:pair|trades/:pair`
- `GET /api/ai/insight/:pair` — hybrid prediction (persisted for accuracy)
- `GET /api/ai/scanner` — multi-pair AI scan
- `POST /api/ai/chat` — LLM over structured context only
- `GET /api/ai/accuracy` — settled prediction stats (fee + slippage aware)
- `POST /api/auth/register|login`
- `CRUD /api/portfolio` — manual holdings
- `CRUD /api/alerts` — price/AI alerts

## AI pipeline

1. Fetch OHLC candles from CoinDCX (cached in Redis + MongoDB).
2. Compute RSI, MACD, EMA/SMA, Bollinger, ATR, volume, support/resistance, trend.
3. Estimate direction probabilities with XGBoost when a trained model exists; otherwise a transparent TA heuristic.
4. Derive BUY/SELL/HOLD/WAIT, entry/target/stop, confidence, risk.
5. Optional LLM explains **only** those structured values (never invents numbers).
6. Every prediction is stored before settlement; a worker evaluates outcomes with fee/slippage.

## Demo mode

If CoinDCX public data is unreachable, or `DEMO_MODE=true`, the API serves clearly labelled demo data. The UI shows a warning banner. Never treat demo feeds as live markets.

## Production

See [deploy/dokploy.md](deploy/dokploy.md) for Hostinger VPS + Dokploy + Nginx.

```bash
docker compose up -d --build
```

## Disclaimer

SignalDesk outputs are analytical signals only. They are not financial advice and not trade instructions. Cryptocurrency markets are volatile; do your own research.
