import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { writeActivityLog } from "@/lib/server/notifications";
import { updateEmployeeSettingSchema } from "@/lib/validation/schemas";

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

