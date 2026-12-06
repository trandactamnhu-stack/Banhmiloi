import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { getOptionalDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { syncTaskDeadlineNotifications } from "@/lib/server/notifications";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getOptionalDemoActor(req);
    if (!actor) {
      return jsonOk({ notifications: [], unreadCount: 0 });
    }

    await syncTaskDeadlineNotifications();

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("recipient_id", actor.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      throw new Error("Không thể tải thông báo.");
    }

    const rows = data ?? [];
    const unreadCount = rows.filter((n) => !n.read_at).length;

    return jsonOk({
      notifications: rows,
      unreadCount,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

