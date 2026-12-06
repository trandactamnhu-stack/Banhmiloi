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

    const { error } = await supabase.from("employees").delete().eq("id", id);
    if (error) {
      // Nếu nhân viên đã có lịch sử thao tác (ràng buộc khóa ngoại), chuyển sang ngừng hoạt động
      await supabase
        .from("employees")
        .update({ active: false })
        .eq("id", id);
      await supabase
        .from("employee_locations")
        .delete()
        .eq("employee_id", id);

      await writeActivityLog({
        actorId: actor.id,
        entityType: "employee",
        entityId: id,
        action: "DEACTIVATED_ON_DELETE",
        before,
        after: { ...before, active: false },
      });

      return jsonOk({
        deleted: false,
        deactivated: true,
        message: "Nhân sự đã có lịch sử nên đã chuyển sang ngừng hoạt động và gỡ phân công.",
      });
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "employee",
      entityId: id,
      action: "DELETED",
      before,
      after: null,
    });

    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

