import { getSupabaseAdmin } from "@/lib/server/supabase";
import { handleApiError, jsonOk } from "@/lib/server/http";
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

    if (empsRes.error || locsRes.error || empLocsRes.error || shiftsRes.error) {
      throw new Error("Không thể tải cấu hình hệ thống.");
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

