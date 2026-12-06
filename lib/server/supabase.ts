import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createLocalPgClient } from "./local-pg";

let cachedClient: SupabaseClient | null = null;

/**
 * Server-only DB client.
 * - Production / when SUPABASE_URL is set: connects to Supabase PostgreSQL with service_role key.
 * - Local development (NODE_ENV !== "production") without SUPABASE_URL:
 *   automatically uses embedded PostgreSQL (PGlite) with the exact same SQL migrations, RPCs & seed.sql
 *   so you can test locally with zero cloud/Docker setup.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("getSupabaseAdmin() chỉ được gọi ở phía server.");
  }

  const appMode = process.env.APP_MODE || "demo";
  if (appMode !== "demo") {
    throw new Error(
      "MVP chưa có xác thực chính thức. Chỉ cho phép chạy khi APP_MODE=demo với cơ sở dữ liệu mẫu."
    );
  }

  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    if (process.env.NODE_ENV !== "production") {
      if (!cachedClient) {
        cachedClient = createLocalPgClient();
      }
      return cachedClient;
    }

    throw new Error(
      "Thiếu biến môi trường SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  const allowedDemoHost = process.env.ALLOWED_DEMO_SUPABASE_HOST;
  if (allowedDemoHost && !url.includes(allowedDemoHost)) {
    throw new Error(
      "SUPABASE_URL không khớp ALLOWED_DEMO_SUPABASE_HOST. Từ chối kết nối để bảo vệ dữ liệu thật."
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
