import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { emitNotifications, writeActivityLog } from "@/lib/server/notifications";
import { updateItemSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const body = updateItemSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();

    const { data: before } = await supabase
      .from("items")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!before) {
      throw new ApiHttpError("NOT_FOUND", "Không tìm thấy mặt hàng.", 404);
    }

    if (body.name && body.name.trim().toLowerCase() !== (before.name as string).toLowerCase()) {
      const { data: dup } = await supabase
        .from("items")
        .select("id, name")
        .ilike("name", body.name.trim())
        .eq("active", true)
        .neq("id", id)
        .maybeSingle();

      if (dup) {
        throw new ApiHttpError("CONFLICT", `Tên "${dup.name}" đã được sử dụng.`, 409);
      }
    }

    const { data: updated, error } = await supabase
      .from("items")
      .update({
        name: body.name !== undefined ? body.name.trim() : before.name,
        category: body.category !== undefined ? body.category : before.category,
        unit: body.unit !== undefined ? body.unit : before.unit,
        source: body.source ?? before.source,
        supplier_name:
          body.supplierName !== undefined ? body.supplierName : before.supplier_name,
        supplier_phone:
          body.supplierPhone !== undefined ? body.supplierPhone : before.supplier_phone,
        supplier_location:
          body.supplierLocation !== undefined
            ? body.supplierLocation
            : before.supplier_location,
        note: body.note !== undefined ? body.note : before.note,
        active: body.active !== undefined ? body.active : before.active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      throw new ApiHttpError("INTERNAL", "Không thể cập nhật mặt hàng.", 500);
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "item",
      entityId: id,
      action: body.active === false ? "ARCHIVED" : "UPDATED",
      before,
      after: updated,
    });

    // Nếu cập nhật thông tin Nhà cung cấp (tên NCC, SĐT, địa chỉ), thông báo tới các thành viên khác
    const supplierInfoChanged =
      updated.source === "SUPPLIER" &&
      updated.active === true &&
      (updated.supplier_name !== before.supplier_name ||
        updated.supplier_phone !== before.supplier_phone ||
        updated.supplier_location !== before.supplier_location ||
        before.source !== "SUPPLIER");

    if (supplierInfoChanged) {
      const { data: activeEmps } = await supabase
        .from("employees")
        .select("id")
        .eq("active", true);
      const recipientIds = (activeEmps ?? []).map((e) => e.id as string);

      const details = [
        `NCC: ${updated.supplier_name || "Chưa cập nhật"}`,
        `SĐT: ${updated.supplier_phone || "Chưa cập nhật"}`,
        updated.supplier_location ? `Địa chỉ: ${updated.supplier_location}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      await emitNotifications({
        recipientIds,
        excludeActorId: actor.id,
        eventKey: `supplier-updated:${updated.id}:${updated.updated_at}`,
        kind: "SUPPLIER_UPDATED",
        title: `${actor.display_name} cập nhật NCC: ${updated.name}`,
        body: details,
        targetType: "CATALOG",
        targetId: updated.id,
        targetUrl: "/outbound?suppliers=1",
      });
    }

    return jsonOk({ item: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

