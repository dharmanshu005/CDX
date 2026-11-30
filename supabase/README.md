# Supabase connection for SignalDesk

Follow this key split exactly.

## Frontend (`frontend/.env.local`)

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_publishable_key
```

These are safe for the browser. Use the **publishable / anon** key only.

## Backend (root `.env`)

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_secret_key
```

Use the **service_role** key only on the trusted Express server for admin DB access.

## Security rules

1. Never expose the service role key in frontend code.
2. Never use the `NEXT_PUBLIC_` prefix with the service role key.
3. Keep Row Level Security (RLS) enabled on all public tables (`schema.sql` does this).
4. Use the publishable anon key for normal browser Supabase access.
5. Use the service role key only for trusted server-side operations.

## Setup steps

1. Create a Supabase project.
2. Run [`schema.sql`](schema.sql) in **SQL Editor**.
3. Open **Project Settings → API**.
4. Copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_URL`
   - `anon` / publishable key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` secret → `SUPABASE_SERVICE_ROLE_KEY` (backend `.env` only)
5. Copy `frontend/.env.local.example` → `frontend/.env.local` and fill public values.
6. Fill server values in the root `.env`.
7. Restart backend and frontend.

## Architecture note

- Browser → Express API → Supabase (service role) for users, portfolio, alerts, predictions.
- Browser may also use the anon Supabase client for publishable-safe features.
- Direct browser access to app tables is blocked by RLS + revoked anon/authenticated grants.
