import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { writeActivityLog } from "@/lib/server/notifications";
import { updateEmployeeSettingSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = updateEmployeeSettingSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();

    const { data: before } = await supabase
      .from("employees")
      .select("id, display_name, active, is_coordinator")
      .eq("id", body.id)
      .maybeSingle();

    if (!before) {
      throw new ApiHttpError("NOT_FOUND", "Không tìm thấy nhân viên.", 404);
    }

    const { data: updated, error } = await supabase
      .from("employees")
      .update({
        display_name: body.displayName ?? before.display_name,
        active: body.active ?? before.active,
        is_coordinator: body.isCoordinator ?? before.is_coordinator,
      })
      .eq("id", body.id)
      .select("id, display_name, active, is_coordinator, created_at")
      .single();

    if (error || !updated) {
      throw new ApiHttpError("INTERNAL", "Không thể cập nhật nhân sự.", 500);
    }

    if (body.locations) {
      // Upsert location assignments
      for (const loc of body.locations) {
        await supabase.from("employee_locations").upsert(
          {
            employee_id: body.id,
            location_id: loc.locationId,
            role_label: loc.roleLabel,
            active: loc.active,
          },
          { onConflict: "employee_id,location_id" }
        );
      }
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "employee",
      entityId: body.id,
      action: "UPDATED",
      before,
      after: updated,
    });

    return jsonOk({ employee: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const { searchParams } = new URL(req.url);
    const id = uuidSchema.parse(searchParams.get("id"));

    if (id === actor.id) {
      throw new ApiHttpError(
        "VALIDATION",
        "Không thể xóa nhân viên đang được chọn thao tác.",
        400
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: before } = await supabase
      .from("employees")
      .select("id, display_name, active, is_coordinator")
      .eq("id", id)
      .maybeSingle();

    if (!before) {
      throw new ApiHttpError("NOT_FOUND", "Không tìm thấy nhân viên.", 404);
    }

    // Chuyển tham chiếu bắt buộc (NOT NULL FK) sang người thực hiện xóa để xóa cứng nhân sự
    await Promise.all([
      supabase.from("tasks").update({ created_by: actor.id }).eq("created_by", id),
      supabase.from("task_events").update({ actor_id: actor.id }).eq("actor_id", id),
      supabase.from("inventory_movements").update({ actor_id: actor.id }).eq("actor_id", id),
      supabase.from("mutation_receipts").delete().eq("actor_id", id),
    ]);

    const { error } = await supabase.from("employees").delete().eq("id", id);
    if (error) {
      throw new ApiHttpError("INTERNAL", "Không thể xóa nhân sự.", 500);
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "employee",
      entityId: id,
      action: "DELETED",
      before,
      after: null,
    });

    return jsonOk({ deleted: true, message: "Đã xóa nhân sự." });
  } catch (err) {
    return handleApiError(err);
  }
}

