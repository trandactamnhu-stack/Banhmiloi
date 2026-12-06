import crypto from "crypto";
import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "./supabase";
import { ApiHttpError } from "./http";
import type { Employee } from "@/lib/domain/types";

export const SESSION_COOKIE = "loi_session_token";
export const ACTOR_HEADER = "x-actor-id";

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Resolves the authenticated employee from HttpOnly session cookie.
 * Always verifies session is not revoked, not expired, and employee is active.
 */
export async function getOptionalDemoActor(req: NextRequest): Promise<Employee | null> {
  const supabase = getSupabaseAdmin();
  const rawToken = req.cookies.get(SESSION_COOKIE)?.value?.trim();

  if (rawToken) {
    const tokenHash = hashSessionToken(rawToken);
    const { data: session } = await supabase
      .from("employee_sessions")
      .select("employee_id, expires_at, revoked_at")
      .eq("token_hash", tokenHash)
      .is("revoked_at", null)
      .maybeSingle();

    if (session && new Date(session.expires_at as string).getTime() > Date.now()) {
      const { data: emp } = await supabase
        .from("employees")
        .select("id, display_name, active, is_coordinator, created_at")
        .eq("id", session.employee_id as string)
        .eq("active", true)
        .maybeSingle();

      if (emp) return emp as Employee;
    }
  }

  // Allow x-actor-id header ONLY in automated test environment
  if (process.env.NODE_ENV === "test") {
    const actorId = req.headers.get(ACTOR_HEADER)?.trim();
    if (actorId) {
      const { data: emp } = await supabase
        .from("employees")
        .select("id, display_name, active, is_coordinator, created_at")
        .eq("id", actorId)
        .eq("active", true)
        .maybeSingle();
      if (emp) return emp as Employee;
    }
  }

  return null;
}

/**
 * Requires an authenticated, active employee session.
 */
export async function requireDemoActor(req: NextRequest): Promise<Employee> {
  const emp = await getOptionalDemoActor(req);
  if (!emp) {
    throw new ApiHttpError(
      "UNAUTHORIZED",
      "Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại bằng mã nhân viên.",
      401
    );
  }
  return emp;
}
