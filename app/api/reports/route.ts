import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { buildZaloReport } from "@/lib/server/services/dashboard";
import {
  businessDateSchema,
  reportTypeSchema,
  uuidSchema,
} from "@/lib/validation/schemas";
import { getBusinessDateVN } from "@/lib/time/vietnam";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const businessDate = businessDateSchema.parse(
      searchParams.get("date") || getBusinessDateVN()
    );
    const reportType = reportTypeSchema.parse(
      searchParams.get("type") || "SHIFT_START"
    );
    const shiftIdParam = searchParams.get("shiftId");
    const shiftId = shiftIdParam ? uuidSchema.parse(shiftIdParam) : null;

    const result = await buildZaloReport({
      businessDate,
      shiftId,
      reportType,
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

