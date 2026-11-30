import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { alertsRepo, notificationsRepo } from "../repos/alerts";
import type { AlertType } from "../repos/types";

const router = Router();

const alertSchema = z.object({
  type: z.enum([
    "price_above",
    "price_below",
    "ai_bullish",
    "ai_bearish",
    "target_approaching",
    "stop_approaching",
    "trend_change",
  ]),
  pair: z.string(),
  symbol: z.string(),
  threshold: z.number().optional(),
  message: z.string().optional(),
});

router.use(requireAuth);

router.get("/", async (req, res) => {
  const alerts = await alertsRepo.listByUser(req.user!.id);
  res.json({
    alerts: alerts.map((a) => ({
      ...a,
      _id: a.id,
      userId: a.user_id,
    })),
  });
});

router.post("/", async (req, res) => {
  const parsed = alertSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const alert = await alertsRepo.create({
    userId: req.user!.id,
    type: parsed.data.type as AlertType,
    pair: parsed.data.pair,
    symbol: parsed.data.symbol,
    threshold: parsed.data.threshold,
    message: parsed.data.message,
  });
  res.status(201).json({ alert: { ...alert, _id: alert.id } });
});

router.patch("/:id", async (req, res) => {
  const alert = await alertsRepo.update(req.params.id, req.user!.id, {
    active: typeof req.body.active === "boolean" ? req.body.active : undefined,
    threshold: typeof req.body.threshold === "number" ? req.body.threshold : undefined,
    message: typeof req.body.message === "string" ? req.body.message : undefined,
  });
  if (!alert) return res.status(404).json({ error: "Not found" });
  res.json({ alert: { ...alert, _id: alert.id } });
});

router.delete("/:id", async (req, res) => {
  const ok = await alertsRepo.remove(req.params.id, req.user!.id);
  if (!ok) return res.status(404).json({ error: "Not found" });
  res.json({ ok: true });
});

router.get("/notifications", async (req, res) => {
  const notifications = await notificationsRepo.listByUser(req.user!.id);
  res.json({
    notifications: notifications.map((n) => ({
      ...n,
      _id: n.id,
      createdAt: n.created_at,
    })),
  });
});

router.post("/notifications/:id/read", async (req, res) => {
  const note = await notificationsRepo.markRead(req.params.id, req.user!.id);
  if (!note) return res.status(404).json({ error: "Not found" });
  res.json({ notification: { ...note, _id: note.id } });
});

export default router;
