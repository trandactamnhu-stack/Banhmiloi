import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { writeActivityLog } from "@/lib/server/notifications";
import { updateTask } from "@/lib/server/services/tasks";
import { updateTaskSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const body = updateTaskSchema.parse(await req.json());

    const task = await updateTask({
      taskId: id,
      title: body.title,
      description: body.description,
      priority: body.priority,
      assigneeId: body.assigneeId,
      actionPlan: body.actionPlan,
      etaAt: body.etaAt,
      etaOverrideReason: body.etaOverrideReason,
      expectedVersion: body.expectedVersion,
      actor,
      requestId: body.requestId,
    });

    return jsonOk({ task });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const supabase = getSupabaseAdmin();

    const { data: before } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!before) {
      throw new ApiHttpError("NOT_FOUND", "Không tìm thấy yêu cầu / sự cố.", 404);
    }

    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) {
      throw new ApiHttpError("INTERNAL", "Không thể xóa yêu cầu / sự cố.", 500);
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "task",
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

