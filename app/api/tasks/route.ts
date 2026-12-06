import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { createTask, listTasks } from "@/lib/server/services/tasks";
import { createTaskSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const tasks = await listTasks({
      locationId: searchParams.get("locationId") || undefined,
      assigneeId: searchParams.get("assigneeId") || undefined,
      status: searchParams.get("status") || undefined,
      priority: searchParams.get("priority") || undefined,
      type: searchParams.get("type") || undefined,
      includeClosed: searchParams.get("includeClosed") !== "false",
    });

    return jsonOk({ tasks });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = createTaskSchema.parse(await req.json());

    const task = await createTask({
      type: body.type,
      incidentKind: body.incidentKind ?? null,
      title: body.title,
      description: body.description,
      locationId: body.locationId,
      checklistItemId: body.checklistItemId ?? null,
      firstStep: body.firstStep ?? null,
      itemId: body.itemId ?? null,
      quantity: body.quantity ?? null,
      unit: body.unit ?? null,
      businessDate: body.businessDate ?? null,
      shiftId: body.shiftId ?? null,
      priority: body.priority,
      assigneeId: body.assigneeId ?? null,
      actionPlan: body.actionPlan,
      etaAt: body.etaAt ?? null,
      etaOverrideReason: body.etaOverrideReason ?? null,
      actor,
      requestId: body.requestId,
    });

    return jsonOk({ task }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

