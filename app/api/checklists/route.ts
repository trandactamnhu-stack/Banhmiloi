import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { loadChecklistView } from "@/lib/server/services/checklists";
import {
  businessDateSchema,
  directionSchema,
  uuidSchema,
} from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

/**
 * Pure READ endpoint — never writes data (Section 11).
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const businessDate = businessDateSchema.parse(searchParams.get("date"));
    const branchId = uuidSchema.parse(searchParams.get("branchId"));
    const shiftId = uuidSchema.parse(searchParams.get("shiftId"));
    const direction = directionSchema.parse(searchParams.get("direction"));

    const checklist = await loadChecklistView({
      businessDate,
      branchId,
      shiftId,
      direction,
    });

    return jsonOk({ checklist });
  } catch (err) {
    return handleApiError(err);
  }
}

