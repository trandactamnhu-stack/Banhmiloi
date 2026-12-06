import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { addTaskToChecklist } from "@/lib/server/services/tasks";
import { addTaskToChecklistSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const body = addTaskToChecklistSchema.parse(await req.json());

    const result = await addTaskToChecklist({
      taskId: id,
      direction: body.direction,
      businessDate: body.businessDate,
      shiftId: body.shiftId,
      branchId: body.branchId,
      carryScope: body.carryScope,
      actor,
      requestId: body.requestId,
    });

    return jsonOk(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

