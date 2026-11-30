# Testing requirements

## Manual smoke checklist

1. Start MongoDB + Redis (Docker Compose) and all three apps.
2. Open Dashboard — watchlist loads, chart renders, order book updates.
3. Confirm live banner **or** clearly labelled demo mode banner.
4. Refresh AI Insight — signal, levels, confidence, reasoning appear.
5. Markets page sorts/filters pairs.
6. AI Signals scanner returns rows (skips insufficient data).
7. AI Assistant answers using structured context (no invented prices when OpenAI key set).
8. Register/login — JWT session works.
9. Add manual portfolio holding — PnL reflects live/demo price.
10. Create price alert — notification appears after threshold cross (or mailer logs in dev).
11. Accuracy page shows pending predictions; after horizon, settlement worker fills outcomes.
12. Verify no buy/sell execution UI exists anywhere.

## Automated

- Backend: `npm run lint --workspace=@signaldesk/backend`
- Frontend: `npm run build --workspace=@signaldesk/frontend`
- AI service (with Python): `pytest ai-service/tests`

## Accuracy evaluation rules

- Predictions must be written **before** `horizonEndsAt`.
- Settlement uses fee (`FEE_BPS`) and slippage (`SLIPPAGE_BPS`).
- UI must not claim validated accuracy when sample size &lt; 30.
