import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { getDashboardSummary } from "@/lib/server/services/dashboard";
import { syncTaskDeadlineNotifications } from "@/lib/server/notifications";
import { businessDateSchema, uuidSchema } from "@/lib/validation/schemas";
import { getBusinessDateVN } from "@/lib/time/vietnam";
import { getSupabaseAdmin } from "@/lib/server/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date") || getBusinessDateVN();
    const businessDate = businessDateSchema.parse(dateParam);

    let shiftId = searchParams.get("shiftId") || "";
    if (!shiftId) {
      const supabase = getSupabaseAdmin();
      const { data: firstShift } = await supabase
        .from("shift_schedules")
        .select("id")
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .limit(1)
        .maybeSingle();
      shiftId = (firstShift?.id as string) ?? "";
    }

    if (shiftId) {
      uuidSchema.parse(shiftId);
    }

    // Idempotent deadline notification check on refetch (Section 12.5)
    await syncTaskDeadlineNotifications();

    const summary = await getDashboardSummary({ businessDate, shiftId });
    return jsonOk(summary);
  } catch (err) {
    return handleApiError(err);
  }
}

