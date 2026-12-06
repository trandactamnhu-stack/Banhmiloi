import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createLocalPgClient } from "./local-pg";
import { ApiHttpError } from "./http";

let cachedClient: SupabaseClient | null = null;

/**
 * Server-only DB client.
 * - Production / when SUPABASE_URL is set: connects to Supabase PostgreSQL using server secret key.
 * - Local development (NODE_ENV !== "production") without SUPABASE_URL:
 *   uses embedded PostgreSQL (PGlite) with migrations + seed.sql.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("getSupabaseAdmin() chỉ được gọi ở phía server.");
  }

  const rawUrl =
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    "";
  let url = rawUrl;
  if (rawUrl) {
    try {
      // Strip any accidental trailing slash or /rest/v1 path so PostgREST never returns PGRST125
      url = new URL(rawUrl).origin;
    } catch {
      url = rawUrl.replace(/\/+$/, "");
    }
  }
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    "";

  if (!url || !serviceRoleKey) {
    if (process.env.NODE_ENV !== "production") {
      if (!cachedClient) {
        cachedClient = createLocalPgClient();
      }
      return cachedClient;
    }

    const missing: string[] = [];
    if (!url) missing.push("SUPABASE_URL");
    if (!serviceRoleKey) missing.push("SUPABASE_SERVICE_ROLE_KEY");

    throw new ApiHttpError(
      "INTERNAL",
      `Thiếu biến môi trường trên Vercel: ${missing.join(", ")}. Vào Vercel → Settings → Environment Variables để thêm rồi Redeploy.`,
      500
    );
  }

  if (!cachedClient) {
    cachedClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return cachedClient;
}
