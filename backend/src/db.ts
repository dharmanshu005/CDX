import { createClient, SupabaseClient } from "@supabase/supabase-js";
import ws from "ws";
import { config } from "./config";

let supabase: SupabaseClient | null = null;

export function getDb(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      "Supabase is not connected. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the root .env"
    );
  }
  return supabase;
}

export async function connectDb(): Promise<void> {
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    throw new Error(
      [
        "Missing Supabase server credentials.",
        "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the root .env.",
        "Frontend should separately use NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY.",
        "Never put the service role key in NEXT_PUBLIC_*.",
      ].join(" ")
    );
  }

  if (
    config.supabaseAnonKey &&
    config.supabaseServiceRoleKey === config.supabaseAnonKey
  ) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY looks identical to the anon key. Use the secret service_role key on the backend."
    );
  }

  // Trusted server client only — bypasses RLS for Express admin operations.
  // Provide `ws` so realtime works on hosts without a global WebSocket.
  supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      transport: ws as any,
    },
  });

  const { error } = await supabase.from("app_users").select("id").limit(1);
  if (error && /relation .* does not exist/i.test(error.message)) {
    throw new Error(
      "Supabase connected, but SignalDesk tables are missing. Run supabase/schema.sql in the Supabase SQL Editor."
    );
  }
  if (error && error.code !== "PGRST116") {
    if (/jwt|api key|invalid/i.test(error.message)) {
      throw new Error(`Supabase auth failed: ${error.message}`);
    }
    if (!/0 rows|Results contain 0 rows/i.test(error.message)) {
      console.warn("[db] Supabase probe warning:", error.message);
    }
  }

  console.log("[db] Supabase connected with service role (server-only)");
}
