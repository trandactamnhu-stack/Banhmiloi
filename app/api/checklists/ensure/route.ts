import type { NextRequest } from "next/server";
import { requireDemoActor } from "@/lib/server/actor";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { ensureChecklist } from "@/lib/server/services/checklists";
import { ensureChecklistSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = ensureChecklistSchema.parse(await req.json());

    const result = await ensureChecklist({
      businessDate: body.businessDate,
      branchId: body.branchId,
      shiftId: body.shiftId,
      direction: body.direction,
      actor,
      requestId: body.requestId,
    });

    return jsonOk(result, result.created ? 201 : 200);
  } catch (err) {
    return handleApiError(err);
  }
}

