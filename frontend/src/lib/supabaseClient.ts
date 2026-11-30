import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client — publishable anon key only.
 * Never import or use SUPABASE_SERVICE_ROLE_KEY in frontend code.
 *
 * App data still goes through the Express API for admin operations.
 * This client is for safe browser-side Supabase features only.
 */
let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowserClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in frontend/.env.local"
    );
  }

  // Hard guard against accidentally wiring the service role into the browser.
  if (
    process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY ||
    anonKey.toLowerCase().includes("service_role")
  ) {
    throw new Error(
      "Refusing to create browser Supabase client with a service role key. Use the anon/publishable key only."
    );
  }

  if (!browserClient) {
    browserClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return browserClient;
}
