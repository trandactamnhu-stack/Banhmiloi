import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { hashSessionToken, SESSION_COOKIE } from "@/lib/server/actor";
import { handleApiError, NO_STORE_HEADERS } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rawToken = req.cookies.get(SESSION_COOKIE)?.value?.trim();
    if (rawToken) {
      const supabase = getSupabaseAdmin();
      const tokenHash = hashSessionToken(rawToken);
      await supabase
        .from("employee_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("token_hash", tokenHash)
        .is("revoked_at", null);
    }

    const res = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
    res.cookies.set(SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
