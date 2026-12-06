import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { handleApiError, jsonOk } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const { searchParams } = new URL(req.url);
    const entityType = searchParams.get("entityType") || "";
    const actorId = searchParams.get("actorId") || "";
    const page = Math.max(1, Number(searchParams.get("page") || "1"));
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get("pageSize") || "30")));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from("activity_logs")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (entityType) query = query.eq("entity_type", entityType);
    if (actorId) query = query.eq("actor_id", actorId);

    const [logsRes, empsRes] = await Promise.all([
      query,
      supabase.from("employees").select("id, display_name"),
    ]);

    if (logsRes.error) {
      throw new Error("Không thể tải lịch sử thao tác.");
    }

    const empMap = new Map(
      (empsRes.data ?? []).map((e) => [e.id as string, e.display_name as string])
    );

    const logs = (logsRes.data ?? []).map((row) => ({
      ...row,
      actor_name: row.actor_id ? empMap.get(row.actor_id as string) ?? "Hệ thống" : "Hệ thống",
    }));

    return jsonOk({
      logs,
      page,
      pageSize,
      total: logsRes.count ?? logs.length,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

