import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { requireAuth, signToken } from "../middleware/auth";
import { publicUser, usersRepo } from "../repos/users";

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(80),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const { email, password, name } = parsed.data;
  const existing = await usersRepo.findByEmail(email);
  if (existing) return res.status(409).json({ error: "Email already registered" });
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await usersRepo.create({ email, passwordHash, name });
  const token = signToken({ id: user.id, email: user.email });
  return res.status(201).json({ token, user: publicUser(user) });
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const user = await usersRepo.findByEmail(parsed.data.email);
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  const ok = await bcrypt.compare(parsed.data.password, user.password_hash);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });
  const token = signToken({ id: user.id, email: user.email });
  return res.json({ token, user: publicUser(user) });
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await usersRepo.findById(req.user!.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user: publicUser(user) });
});

router.patch("/settings", requireAuth, async (req, res) => {
  const user = await usersRepo.findById(req.user!.id);
  if (!user) return res.status(404).json({ error: "User not found" });

  const nextSettings = {
    ...user.settings,
    ...(req.body.settings && typeof req.body.settings === "object"
      ? req.body.settings
      : {}),
  };

  const updated = await usersRepo.update(user.id, {
    name: typeof req.body.name === "string" ? req.body.name : user.name,
    watchlist: Array.isArray(req.body.watchlist) ? req.body.watchlist : user.watchlist,
    settings: nextSettings,
  });

  return res.json({ user: publicUser(updated) });
});

export default router;
