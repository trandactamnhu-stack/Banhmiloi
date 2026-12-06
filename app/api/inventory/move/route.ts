import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import {
  emitNotifications,
  getLocationAndCoordinatorRecipients,
} from "@/lib/server/notifications";
import { recordInventoryMovementSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = recordInventoryMovementSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase.rpc("rpc_record_inventory_movement", {
      p_item_id: body.itemId,
      p_location_id: body.locationId,
      p_movement_type: body.movementType,
      p_qty: body.qty ?? null,
      p_min_threshold: body.minThreshold ?? null,
      p_clear_threshold: body.clearThreshold,
      p_note: body.note,
      p_actor_id: actor.id,
      p_request_id: body.requestId ?? null,
    });

    if (error || !data) {
      throw new ApiHttpError("INTERNAL", "Không thể cập nhật hàng tồn.", 500);
    }

    if (data.ok === false) {
      throw new ApiHttpError("VALIDATION", (data.message as string) || "Dữ liệu không hợp lệ.", 400);
    }

    // Notify Như & Sang if balance drops to/below threshold
    if (data.is_low) {
      const [itemRes, locRes] = await Promise.all([
        supabase.from("items").select("name, unit").eq("id", body.itemId).maybeSingle(),
        supabase.from("locations").select("name").eq("id", body.locationId).maybeSingle(),
      ]);

      const recipients = await getLocationAndCoordinatorRecipients({
        locationIds: [body.locationId],
        includeKitchen: true,
        includeCoordinators: true,
      });

      const bal = data.balance as { qty_on_hand?: number; version?: number } | undefined;
      await emitNotifications({
        recipientIds: recipients,
        excludeActorId: actor.id,
        eventKey: `low-stock:${body.itemId}:${body.locationId}:v${bal?.version ?? 1}`,
        kind: "LOW_STOCK",
        title: `Sắp hết: ${itemRes.data?.name || "Hàng hóa"} (${locRes.data?.name || ""})`,
        body: `Tồn hiện tại: ${bal?.qty_on_hand ?? 0}${itemRes.data?.unit ? " " + itemRes.data.unit : ""}. Cần mua hoặc làm thêm.`,
        targetType: "CATALOG",
        targetId: body.itemId,
        targetUrl: `/inventory?locationId=${body.locationId}`,
      });
    }

    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}

