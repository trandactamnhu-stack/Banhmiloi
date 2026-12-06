import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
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

