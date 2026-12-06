import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { addChecklistItem } from "@/lib/server/services/checklists";
import { addChecklistItemSchema, uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireDemoActor(req);
    const { id } = await context.params;
    uuidSchema.parse(id);
    const body = addChecklistItemSchema.parse(await req.json());

    const item = await addChecklistItem({
      checklistId: id,
      itemId: body.itemId,
      newItem: body.newItem,
      requestedQty: body.requestedQty ?? null,
      quantityMode: body.quantityMode,
      note: body.note,
      carryScope: body.carryScope,
      actor,
      requestId: body.requestId,
    });

    return jsonOk({ item }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

