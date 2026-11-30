import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { portfolioRepo } from "../repos/portfolio";
import { marketService } from "../market/marketService";
import { aiClient } from "../services/aiClient";

const router = Router();

const holdingSchema = z.object({
  symbol: z.string().min(1),
  pair: z.string().min(1),
  quantity: z.number().positive(),
  avgBuyPrice: z.number().positive(),
  purchaseDate: z.string().or(z.date()),
  notes: z.string().optional(),
});

router.use(requireAuth);

router.get("/", async (req, res) => {
  const holdings = await portfolioRepo.listByUser(req.user!.id);
  const tickers = await marketService.getTickers();
  const enriched = holdings.map((h) => {
    const ticker =
      tickers.find((t) => t.pair === h.pair) ||
      tickers.find((t) => t.symbol === h.symbol);
    const price = ticker?.lastPrice || Number(h.avg_buy_price);
    const qty = Number(h.quantity);
    const avg = Number(h.avg_buy_price);
    const value = price * qty;
    const cost = avg * qty;
    const pnl = value - cost;
    const pnlPct = cost ? (pnl / cost) * 100 : 0;
    return {
      _id: h.id,
      id: h.id,
      symbol: h.symbol,
      pair: h.pair,
      quantity: qty,
      avgBuyPrice: avg,
      purchaseDate: h.purchase_date,
      notes: h.notes,
      currentPrice: price,
      value,
      cost,
      pnl,
      pnlPct,
    };
  });
  const totalValue = enriched.reduce((s, h) => s + h.value, 0);
  const totalCost = enriched.reduce((s, h) => s + h.cost, 0);
  res.json({
    holdings: enriched,
    summary: {
      totalValue,
      totalCost,
      pnl: totalValue - totalCost,
      pnlPct: totalCost ? ((totalValue - totalCost) / totalCost) * 100 : 0,
      allocation: enriched.map((h) => ({
        symbol: h.symbol,
        weight: totalValue ? h.value / totalValue : 0,
      })),
    },
  });
});

router.get("/ai-summary", async (req, res) => {
  const holdings = await portfolioRepo.listByUser(req.user!.id);
  if (!holdings.length) {
    return res.json({ reply: "No holdings yet. Add manual positions to analyze." });
  }
  const tickers = await marketService.getTickers();
  const context = {
    holdings: holdings.map((h) => {
      const t = tickers.find((x) => x.pair === h.pair);
      return {
        symbol: h.symbol,
        quantity: Number(h.quantity),
        avgBuyPrice: Number(h.avg_buy_price),
        currentPrice: t?.lastPrice || null,
        change24h: t?.change24h || null,
      };
    }),
  };
  try {
    const reply = await aiClient.chat({
      message:
        "Summarize portfolio risk and which holdings currently look strongest or weakest based only on the provided context. Do not invent prices.",
      context,
    });
    res.json(reply);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "AI summary failed",
    });
  }
});

router.post("/", async (req, res) => {
  const parsed = holdingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const holding = await portfolioRepo.create({
    userId: req.user!.id,
    symbol: parsed.data.symbol,
    pair: parsed.data.pair,
    quantity: parsed.data.quantity,
    avgBuyPrice: parsed.data.avgBuyPrice,
    purchaseDate: new Date(parsed.data.purchaseDate).toISOString().slice(0, 10),
    notes: parsed.data.notes,
  });
  res.status(201).json({ holding });
});

router.patch("/:id", async (req, res) => {
  const holding = await portfolioRepo.update(req.params.id, req.user!.id, {
    symbol: req.body.symbol,
    pair: req.body.pair,
    quantity: req.body.quantity,
    avgBuyPrice: req.body.avgBuyPrice,
    purchaseDate: req.body.purchaseDate
      ? new Date(req.body.purchaseDate).toISOString().slice(0, 10)
      : undefined,
    notes: req.body.notes,
  });
  if (!holding) return res.status(404).json({ error: "Not found" });
  res.json({ holding });
});

router.delete("/:id", async (req, res) => {
  const ok = await portfolioRepo.remove(req.params.id, req.user!.id);
  if (!ok) return res.status(404).json({ error: "Not found" });
  res.json({ ok: true });
});

export default router;
