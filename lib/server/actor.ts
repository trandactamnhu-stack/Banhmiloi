import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "./supabase";
import { ApiHttpError } from "./http";
import type { Employee } from "@/lib/domain/types";

export const ACTOR_HEADER = "x-actor-id";
export const ACTOR_COOKIE = "loi_demo_actor_id";

/**
 * Resolves and validates the demo actor on the server.
 * Section 12.4: Server must verify the demo actor exists AND is active.
 */
export async function requireDemoActor(req: NextRequest): Promise<Employee> {
  const actorId =
    req.headers.get(ACTOR_HEADER)?.trim() ||
    req.cookies.get(ACTOR_COOKIE)?.value?.trim();

  if (!actorId) {
    throw new ApiHttpError(
      "UNAUTHORIZED",
      "Chưa chọn nhân viên thao tác (chế độ demo).",
      401
    );
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("employees")
    .select("id, display_name, active, is_coordinator, created_at")
    .eq("id", actorId)
    .maybeSingle();

  if (error) {
    throw new ApiHttpError("INTERNAL", "Không thể xác minh nhân viên.", 500);
  }

  if (!data) {
    throw new ApiHttpError("UNAUTHORIZED", "Nhân viên không tồn tại.", 401);
  }

  if (!data.active) {
    throw new ApiHttpError(
      "FORBIDDEN",
      "Nhân viên đang ngừng hoạt động, không thể thực hiện thao tác.",
      403
    );
  }

  return data as Employee;
}

export async function getOptionalDemoActor(req: NextRequest): Promise<Employee | null> {
  const actorId =
    req.headers.get(ACTOR_HEADER)?.trim() ||
    req.cookies.get(ACTOR_COOKIE)?.value?.trim();

  if (!actorId) return null;

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("employees")
    .select("id, display_name, active, is_coordinator, created_at")
    .eq("id", actorId)
    .eq("active", true)
    .maybeSingle();

  return (data as Employee) ?? null;
}

