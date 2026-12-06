import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import {
  deleteChecklistItem,
  updateChecklistItem,
} from "@/lib/server/services/checklists";
import {
  deleteChecklistItemSchema,
  updateChecklistItemSchema,
  uuidSchema,
} from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const body = updateChecklistItemSchema.parse(await req.json());

    const item = await updateChecklistItem({
      checklistItemId: id,
      requestedQty: body.requestedQty,
      quantityMode: body.quantityMode,
      note: body.note,
      carryScope: body.carryScope,
      expectedVersion: body.expectedVersion,
      actor,
      requestId: body.requestId,
    });

    return jsonOk({ item });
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
    const body = deleteChecklistItemSchema.parse(await req.json());

    const item = await deleteChecklistItem({
      checklistItemId: id,
      reason: body.reason,
      carryScope: body.carryScope,
      openIncidentAction: body.openIncidentAction,
      expectedVersion: body.expectedVersion,
      actor,
      requestId: body.requestId,
    });

    return jsonOk({ item });
  } catch (err) {
    return handleApiError(err);
  }
}

