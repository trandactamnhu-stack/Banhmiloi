import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { updateChecklistStep } from "@/lib/server/services/checklists";
import {
  stepTypeSchema,
  updateStepSchema,
  uuidSchema,
} from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; step: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id, step } = await context.params;
    uuidSchema.parse(id);
    const parsedStep = stepTypeSchema.parse(step.toUpperCase());
    const body = updateStepSchema.parse(await req.json());

    const result = await updateChecklistStep({
      checklistItemId: id,
      step: parsedStep,
      state: body.state,
      actualQty: body.actualQty,
      locationNote: body.locationNote,
      note: body.note,
      shortagePriority: body.shortagePriority,
      expectedVersion: body.expectedVersion,
      expectedItemVersion: body.expectedItemVersion,
      actor,
      requestId: body.requestId,
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

