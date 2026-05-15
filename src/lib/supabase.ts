import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

// We deliberately leave the client untyped here and rely on hand-rolled
// row types in `./types.ts`. The generated `Database` type from
// supabase-cli is friendlier when available, but for a tiny app this
// keeps things simple while still letting us cast in callers.
export const supabase = createClient(
  url ?? "https://placeholder.supabase.co",
  anonKey ?? "placeholder-anon-key",
  {
    realtime: { params: { eventsPerSecond: 10 } },
  },
);
