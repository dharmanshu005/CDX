import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), "../.env") });
dotenv.config();

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

const supabaseUrl =
  process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

if (
  supabaseServiceRoleKey &&
  process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY
) {
  throw new Error(
    "Unsafe config: SUPABASE_SERVICE_ROLE_KEY must never use the NEXT_PUBLIC_ prefix."
  );
}

export const config = {
  env: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:3000",
  jwtSecret: process.env.JWT_SECRET || "dev-insecure-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  /** Project URL (same value as NEXT_PUBLIC_SUPABASE_URL). */
  supabaseUrl,
  /** Server-only secret. Used for trusted Express admin DB access. */
  supabaseServiceRoleKey,
  /** Publishable key — available for reference; backend privileged ops use service role. */
  supabaseAnonKey,
  aiServiceUrl: process.env.AI_SERVICE_URL || "http://127.0.0.1:8000",
  demoMode: bool(process.env.DEMO_MODE, false),
  marketProvider: process.env.MARKET_PROVIDER || "coindcx",
  coindcxRestBase: process.env.COINDCX_REST_BASE || "https://api.coindcx.com",
  coindcxPublicBase:
    process.env.COINDCX_PUBLIC_BASE || "https://public.coindcx.com",
  coindcxWsUrl: process.env.COINDCX_WS_URL || "https://stream.coindcx.com",
  marketPollIntervalMs: Number(process.env.MARKET_POLL_INTERVAL_MS || 5000),
  candleSyncIntervalMs: Number(process.env.CANDLE_SYNC_INTERVAL_MS || 60000),
  feeBps: Number(process.env.FEE_BPS || 10),
  slippageBps: Number(process.env.SLIPPAGE_BPS || 5),
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.ALERT_FROM_EMAIL || "alerts@signaldesk.local",
  },
};
