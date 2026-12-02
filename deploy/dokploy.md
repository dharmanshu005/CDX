# Deploying SignalDesk on Hostinger VPS with Dokploy

## Prerequisites

- Hostinger VPS with Docker
- Dokploy installed and reachable
- Domain pointed at the VPS (optional but recommended)

## Steps

1. Push this repository to your Git remote.
2. In Dokploy, create a new **Compose** application from the repo root.
3. Use `docker-compose.yml` as the compose file.
4. Copy `.env.example` to Dokploy environment variables and set at least:
   - `JWT_SECRET` (long random string)
   - `CORS_ORIGIN` (your public frontend URL)
   - `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` (public **backend** URL — required for live charts; do not point WS at the frontend)
   - `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` (after running `supabase/schema.sql`)
   - `OPENAI_API_KEY` (optional; assistant falls back without it)
5. Attach Nginx using `deploy/nginx.conf` or Dokploy's reverse proxy to expose port 80/443.
6. Enable HTTPS via Dokploy / Let's Encrypt.
7. Confirm:
   - `GET /health` on the API
   - `GET /api/market/mode`
   - Frontend loads dashboard and shows live or clearly labelled demo mode

## Hardening

- Never put exchange trading API secrets in the frontend.
- Rotate `JWT_SECRET` on production.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` to the browser.
- Keep `DEMO_MODE=false` in production unless public CoinDCX data is blocked.
