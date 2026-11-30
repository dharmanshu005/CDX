import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import { config } from "./config";
import authRoutes from "./routes/auth";
import marketRoutes from "./routes/market";
import aiRoutes from "./routes/ai";
import portfolioRoutes from "./routes/portfolio";
import alertRoutes from "./routes/alerts";

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(morgan(config.env === "production" ? "combined" : "dev"));
  app.use(
    rateLimit({
      windowMs: 60_000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "signaldesk-api",
      time: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/market", marketRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api/portfolio", portfolioRoutes);
  app.use("/api/alerts", alertRoutes);

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("[api]", err);
      res.status(500).json({ error: "Internal server error" });
    }
  );

  return app;
}
