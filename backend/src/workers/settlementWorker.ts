import { predictionsRepo } from "../repos/predictions";
import { marketService } from "../market/marketService";
import { config } from "../config";

function applyCosts(entry: number, exit: number, side: "long" | "short"): number {
  const fee = config.feeBps / 10_000;
  const slip = config.slippageBps / 10_000;
  const entryAdj =
    side === "long" ? entry * (1 + fee + slip) : entry * (1 - fee - slip);
  const exitAdj =
    side === "long" ? exit * (1 - fee - slip) : exit * (1 + fee + slip);
  if (side === "long") return ((exitAdj - entryAdj) / entryAdj) * 100;
  return ((entryAdj - exitAdj) / entryAdj) * 100;
}

export function startSettlementWorker(intervalMs = 60_000) {
  const tick = async () => {
    try {
      const due = await predictionsRepo.listDue(new Date().toISOString(), 100);

      for (const pred of due) {
        const ticker = await marketService.getTicker(pred.pair);
        const actual = ticker?.lastPrice ?? null;
        if (actual === null) continue;

        const entry = Number(pred.current_price);
        const side =
          pred.signal === "SELL" ? "short" : pred.signal === "BUY" ? "long" : "long";

        let targetHit = false;
        let stopHit = false;
        if (pred.signal === "BUY" || pred.signal === "HOLD") {
          targetHit =
            pred.target_price !== null && actual >= Number(pred.target_price);
          stopHit =
            pred.stop_loss !== null && actual <= Number(pred.stop_loss);
        } else if (pred.signal === "SELL") {
          targetHit =
            pred.target_price !== null && actual <= Number(pred.target_price);
          stopHit =
            pred.stop_loss !== null && actual >= Number(pred.stop_loss);
        }

        let directionCorrect: boolean | null = null;
        if (pred.signal === "BUY") directionCorrect = actual > entry;
        else if (pred.signal === "SELL") directionCorrect = actual < entry;
        else if (pred.signal === "HOLD" || pred.signal === "WAIT") {
          const movePct = Math.abs((actual - entry) / entry) * 100;
          directionCorrect = movePct < 1.5;
        }

        const pnlPct =
          pred.signal === "BUY" || pred.signal === "SELL"
            ? applyCosts(entry, actual, side)
            : 0;

        await predictionsRepo.settle(pred.id, {
          actualPrice: actual,
          targetHit,
          stopHit,
          directionCorrect,
          pnlPct,
          settledAt: new Date().toISOString(),
          notes: `Settled with fee ${config.feeBps}bps and slippage ${config.slippageBps}bps`,
        });
      }
    } catch (err) {
      console.warn("[settlement-worker]", err);
    }
  };

  void tick();
  return setInterval(() => void tick(), intervalMs);
}
