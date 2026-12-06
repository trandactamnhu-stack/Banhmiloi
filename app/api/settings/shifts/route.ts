import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { writeActivityLog } from "@/lib/server/notifications";
import { upsertShiftSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = upsertShiftSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();

    if (body.id) {
      const { data: before } = await supabase
        .from("shift_schedules")
        .select("*")
        .eq("id", body.id)
        .maybeSingle();

      if (!before) {
        throw new ApiHttpError("NOT_FOUND", "Không tìm thấy ca bán.", 404);
      }

      const { data: updated, error } = await supabase
        .from("shift_schedules")
        .update({
          name: body.name,
          location_id: body.locationId ?? null,
          start_local: body.startLocal,
          end_local: body.endLocal,
          active: body.active,
          remind_before_minutes: body.remindBeforeMinutes ?? null,
          sort_order: body.sortOrder,
        })
        .eq("id", body.id)
        .select("*")
        .single();

      if (error || !updated) {
        throw new ApiHttpError("INTERNAL", "Không thể cập nhật ca bán.", 500);
      }

      await writeActivityLog({
        actorId: actor.id,
        entityType: "shift_schedule",
        entityId: updated.id,
        action: "UPDATED",
        before,
        after: updated,
      });

      return jsonOk({ shift: updated });
    }

    const { data: created, error } = await supabase
      .from("shift_schedules")
      .insert({
        name: body.name,
        location_id: body.locationId ?? null,
        start_local: body.startLocal,
        end_local: body.endLocal,
        active: body.active,
        remind_before_minutes: body.remindBeforeMinutes ?? null,
        sort_order: body.sortOrder,
      })
      .select("*")
      .single();

    if (error || !created) {
      throw new ApiHttpError("INTERNAL", "Không thể tạo ca bán mới.", 500);
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "shift_schedule",
      entityId: created.id,
      action: "CREATED",
      after: created,
    });

    return jsonOk({ shift: created }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const { searchParams } = new URL(req.url);
    const id = uuidSchema.parse(searchParams.get("id"));
    const supabase = getSupabaseAdmin();

    const { data: before } = await supabase
      .from("shift_schedules")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!before) {
      throw new ApiHttpError("NOT_FOUND", "Không tìm thấy ca bán.", 404);
    }

    const { error } = await supabase.from("shift_schedules").delete().eq("id", id);
    if (error) {
      // Nếu ca bán đã gắn với checklist lịch sử, tự tắt ca bán thay vì xóa cứng
      await supabase
        .from("shift_schedules")
        .update({ active: false })
        .eq("id", id);

      await writeActivityLog({
        actorId: actor.id,
        entityType: "shift_schedule",
        entityId: id,
        action: "DEACTIVATED_ON_DELETE",
        before,
        after: { ...before, active: false },
      });

      return jsonOk({
        deleted: false,
        deactivated: true,
        message: "Ca bán đã có danh sách lịch sử nên đã chuyển sang trạng thái tắt.",
      });
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "shift_schedule",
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

