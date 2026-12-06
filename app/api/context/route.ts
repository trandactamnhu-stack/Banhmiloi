import { getSupabaseAdmin } from "@/lib/server/supabase";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { getBusinessDateVN, DEFAULT_TIMEZONE } from "@/lib/time/vietnam";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();

    const [empsRes, locsRes, empLocsRes, shiftsRes] = await Promise.all([
      supabase
        .from("employees")
        .select("id, display_name, active, is_coordinator, created_at")
        .order("created_at", { ascending: true }),
      supabase
        .from("locations")
        .select("id, name, type, active")
        .order("type", { ascending: true })
        .order("name", { ascending: true }),
      supabase
        .from("employee_locations")
        .select("id, employee_id, location_id, role_label, active"),
      supabase
        .from("shift_schedules")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("start_local", { ascending: true }),
    ]);

    const firstErr =
      empsRes.error || locsRes.error || empLocsRes.error || shiftsRes.error;
    if (firstErr) {
      const code = (firstErr as { code?: string }).code || "";
      const hint =
        code === "42P01" || firstErr.message?.includes("does not exist")
          ? "Chưa chạy đủ 5 file SQL trên Supabase SQL Editor."
          : `Lỗi kết nối Supabase (${code || "DB"}): kiểm tra lại SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY trên Vercel.`;
      throw new ApiHttpError("INTERNAL", hint, 500);
    }

    return jsonOk({
      appMode: process.env.APP_MODE || "demo",
      timezone: DEFAULT_TIMEZONE,
      today: getBusinessDateVN(),
      employees: empsRes.data ?? [],
      locations: locsRes.data ?? [],
      employeeLocations: empLocsRes.data ?? [],
      shifts: shiftsRes.data ?? [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

