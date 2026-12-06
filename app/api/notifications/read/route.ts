import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { markNotificationsReadSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = markNotificationsReadSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    if (body.markAll) {
      await supabase
        .from("notifications")
        .update({ read_at: nowIso })
        .eq("recipient_id", actor.id)
        .is("read_at", null);
    } else if (body.notificationIds && body.notificationIds.length > 0) {
      await supabase
        .from("notifications")
        .update({ read_at: nowIso })
        .eq("recipient_id", actor.id)
        .in("id", body.notificationIds)
        .is("read_at", null);
    }

    return jsonOk({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

