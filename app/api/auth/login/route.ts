import crypto from "crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { hashSessionToken, SESSION_COOKIE } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, NO_STORE_HEADERS } from "@/lib/server/http";
import { writeActivityLog } from "@/lib/server/notifications";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  employeeCode: z.string().trim().min(1, "Vui lòng nhập mã nhân viên").max(32),
});

// Simple per-IP rate limiter (15 failed attempts per 10 minutes)
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_FAILS = 15;
const WINDOW_MS = 10 * 60 * 1000;

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const now = Date.now();
    const record = failedAttempts.get(ip);
    if (record && record.resetAt > now && record.count >= MAX_FAILS) {
      throw new ApiHttpError(
        "FORBIDDEN",
        "Bạn nhập sai mã quá nhiều lần. Vui lòng thử lại sau vài phút.",
        429 as 403
      );
    }

    const body = loginSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();

    const { data: emp, error } = await supabase
      .from("employees")
      .select("id, display_name, active, is_coordinator, created_at")
      .eq("employee_code", body.employeeCode)
      .maybeSingle();

    if (error) {
      throw new ApiHttpError(
        "INTERNAL",
        "Lỗi xác thực. Đảm bảo đã chạy file 0005_employee_auth.sql trên Supabase.",
        500
      );
    }

    if (!emp || !emp.active) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      failedAttempts.set(ip, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + WINDOW_MS,
      });
      throw new ApiHttpError(
        "UNAUTHORIZED",
        "Mã nhân viên không đúng hoặc tài khoản đã ngừng hoạt động.",
        401
      );
    }

    // Clear rate limit counter on success
    failedAttempts.delete(ip);

    // Create 30-day session
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(now + 30 * 24 * 60 * 60 * 1000);

    const { error: sessErr } = await supabase.from("employee_sessions").insert({
      employee_id: emp.id,
      token_hash: tokenHash,
      expires_at: expiresAt.toISOString(),
    });

    if (sessErr) {
      throw new ApiHttpError(
        "INTERNAL",
        "Không thể tạo phiên đăng nhập. Đảm bảo đã chạy 0005_employee_auth.sql trên Supabase.",
        500
      );
    }

    await writeActivityLog({
      actorId: emp.id as string,
      entityType: "employee",
      entityId: emp.id as string,
      action: "LOGIN",
      after: { display_name: emp.display_name },
    });

    const res = NextResponse.json(
      { employee: emp },
      { status: 200, headers: NO_STORE_HEADERS }
    );

    res.cookies.set(SESSION_COOKIE, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
