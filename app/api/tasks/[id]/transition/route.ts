import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { transitionTask } from "@/lib/server/services/tasks";
import { transitionTaskSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const body = transitionTaskSchema.parse(await req.json());

    const task = await transitionTask({
      taskId: id,
      toStatus: body.toStatus,
      resolutionNote: body.resolutionNote,
      allowAlternativeResolution: body.allowAlternativeResolution,
      expectedVersion: body.expectedVersion,
      actor,
      requestId: body.requestId,
    });

    return jsonOk({ task });
  } catch (err) {
    return handleApiError(err);
  }
}

