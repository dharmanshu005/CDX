import { alertsRepo, notificationsRepo } from "../repos/alerts";
import { getIo } from "../ws/clientHub";

/**
 * Called after a fresh AI prediction so bullish/bearish alert rules can fire.
 */
export async function notifyAiSignalAlerts(prediction: {
  pair: string;
  symbol: string;
  signal: string;
  confidence: number;
  trend: string;
}) {
  if (!["BUY", "SELL"].includes(prediction.signal) || prediction.confidence < 0.6) {
    return;
  }
  const type = prediction.signal === "BUY" ? "ai_bullish" : "ai_bearish";
  const alerts = await alertsRepo.listActiveByTypePair(type, prediction.pair);

  for (const alert of alerts) {
    const title = `AI ${prediction.signal} on ${prediction.symbol}`;
    const body = `${prediction.trend} signal with ${(prediction.confidence * 100).toFixed(0)}% confidence. Analytical only — not an order.`;
    const note = await notificationsRepo.create({
      userId: alert.user_id,
      title,
      body,
      meta: prediction,
    });
    const now = new Date().toISOString();
    await alertsRepo.touch(alert.id, {
      last_notified_at: now,
      triggered_at: now,
    } as any);
    getIo()?.emit(`notify:${alert.user_id}`, note);
  }
}
