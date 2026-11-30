import { alertsRepo, notificationsRepo } from "../repos/alerts";
import { usersRepo } from "../repos/users";
import { marketService } from "../market/marketService";
import { sendAlertEmail } from "../services/mailer";
import { getIo } from "../ws/clientHub";

const COOLDOWN_MS = 15 * 60 * 1000;

export function startAlertWorker(intervalMs = 20_000) {
  const tick = async () => {
    try {
      const alerts = await alertsRepo.listActive(500);
      if (!alerts.length) return;
      const tickers = await marketService.getTickers();
      const byPair = new Map(tickers.map((t) => [t.pair, t]));

      for (const alert of alerts) {
        const ticker = byPair.get(alert.pair);
        if (!ticker) continue;
        if (
          alert.last_notified_at &&
          Date.now() - new Date(alert.last_notified_at).getTime() < COOLDOWN_MS
        ) {
          continue;
        }

        let shouldFire = false;
        let body = "";

        if (
          alert.type === "price_above" &&
          alert.threshold !== null &&
          ticker.lastPrice >= Number(alert.threshold)
        ) {
          shouldFire = true;
          body = `${alert.symbol} rose to ${ticker.lastPrice} (threshold ${alert.threshold}).`;
        } else if (
          alert.type === "price_below" &&
          alert.threshold !== null &&
          ticker.lastPrice <= Number(alert.threshold)
        ) {
          shouldFire = true;
          body = `${alert.symbol} fell to ${ticker.lastPrice} (threshold ${alert.threshold}).`;
        }

        if (!shouldFire) continue;

        const now = new Date().toISOString();
        await alertsRepo.touch(alert.id, {
          triggered_at: now,
          last_notified_at: now,
        } as any);

        const title = `Alert: ${alert.symbol} ${alert.type}`;
        const note = await notificationsRepo.create({
          userId: alert.user_id,
          title,
          body: alert.message || body,
          meta: { alertId: alert.id, price: ticker.lastPrice },
        });

        getIo()?.emit(`notify:${alert.user_id}`, note);

        const user = await usersRepo.findById(alert.user_id);
        if (user?.settings?.emailAlerts) {
          await sendAlertEmail(user.email, title, body);
        }
      }
    } catch (err) {
      console.warn("[alert-worker]", err);
    }
  };

  void tick();
  return setInterval(() => void tick(), intervalMs);
}
