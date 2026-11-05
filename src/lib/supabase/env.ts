export const supabaseUrl = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ?? "";
export const supabasePublishableKey =
  (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ?? "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

// Don't crash at import time: public pages must render even without backend config.
// Clients are created lazily and will fail only where the backend is actually used.
if (!isSupabaseConfigured) {
  console.warn("Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.");
}
