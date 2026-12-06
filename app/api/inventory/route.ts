import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { writeActivityLog } from "@/lib/server/notifications";
import { uuidSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

function isExcludedFromInventory(name: string): boolean {
  // Ổ bánh mì lấy theo ngày từ lò, không phải hàng tồn
  return name.trim().toLowerCase() === "bánh mì";
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const { searchParams } = new URL(req.url);
    const locationId = searchParams.get("locationId") || "";

    const [itemsRes, locsRes, balRes, movRes, empsRes] = await Promise.all([
      supabase
        .from("items")
        .select("id, name, category, unit, source, note, active")
        .eq("active", true)
        .order("name", { ascending: true }),
      supabase
        .from("locations")
        .select("id, name, type, active")
        .eq("active", true)
        .order("type", { ascending: false }) // KITCHEN first, then BRANCH
        .order("name", { ascending: true }),
      locationId
        ? supabase.from("inventory_balances").select("*").eq("location_id", locationId)
        : supabase.from("inventory_balances").select("*"),
      supabase
        .from("inventory_movements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
      supabase.from("employees").select("id, display_name"),
    ]);

    const firstErr = itemsRes.error || locsRes.error || balRes.error || movRes.error;
    if (firstErr) {
      const code = (firstErr as { code?: string }).code || "UNKNOWN";
      console.error("[INVENTORY_DB_ERROR]", code, firstErr.message);
      throw new ApiHttpError(
        "INTERNAL",
        `Lỗi tải hàng tồn (${code}): ${firstErr.message}`,
        500
      );
    }

    const empMap = new Map(
      (empsRes.data ?? []).map((e) => [e.id as string, e.display_name as string])
    );
    const locMap = new Map(
      (locsRes.data ?? []).map((l) => [l.id as string, l.name as string])
    );
    const itemNameMap = new Map(
      (itemsRes.data ?? []).map((i) => [
        i.id as string,
        { name: i.name as string, unit: i.unit as string | null },
      ])
    );

    const balancesByItem = new Map<
      string,
      Array<{
        id: string;
        location_id: string;
        location_name: string;
        qty_on_hand: number;
        qty_damaged: number;
        min_threshold: number | null;
        is_low: boolean;
        note: string;
        updated_by_name: string | null;
        updated_at: string;
      }>
    >();

    for (const b of balRes.data ?? []) {
      const qty = Number(b.qty_on_hand ?? 0);
      const minT = b.min_threshold !== null ? Number(b.min_threshold) : null;
      const list = balancesByItem.get(b.item_id as string) ?? [];
      list.push({
        id: b.id as string,
        location_id: b.location_id as string,
        location_name: locMap.get(b.location_id as string) ?? "",
        qty_on_hand: qty,
        qty_damaged: Number(b.qty_damaged ?? 0),
        min_threshold: minT,
        is_low: minT !== null && qty <= minT,
        note: (b.note as string) ?? "",
        updated_by_name: b.updated_by ? empMap.get(b.updated_by as string) ?? null : null,
        updated_at: b.updated_at as string,
      });
      balancesByItem.set(b.item_id as string, list);
    }

    const items = (itemsRes.data ?? [])
      .filter((i) => !isExcludedFromInventory(i.name as string))
      .map((i) => {
        const balances = balancesByItem.get(i.id as string) ?? [];
        const totalQty = Number(
          balances.reduce((sum, b) => sum + b.qty_on_hand, 0).toFixed(3)
        );
        const anyLow = balances.some((b) => b.is_low);
        return {
          id: i.id as string,
          name: i.name as string,
          category: i.category as string | null,
          unit: i.unit as string | null,
          source: i.source as string,
          note: (i.note as string) ?? "",
          total_qty: totalQty,
          any_low: anyLow,
          balances,
        };
      });

    const movements = (movRes.data ?? []).map((m) => {
      const itemInfo = itemNameMap.get(m.item_id as string);
      return {
        id: m.id as string,
        item_id: m.item_id as string,
        item_name: itemInfo?.name ?? "",
        unit: itemInfo?.unit ?? null,
        location_id: m.location_id as string,
        location_name: locMap.get(m.location_id as string) ?? "",
        movement_type: m.movement_type as string,
        delta_qty: Number(m.delta_qty ?? 0),
        before_qty: Number(m.before_qty ?? 0),
        after_qty: Number(m.after_qty ?? 0),
        note: (m.note as string) ?? "",
        actor_name: empMap.get(m.actor_id as string) ?? "",
        created_at: m.created_at as string,
      };
    });

    return jsonOk({
      locations: locsRes.data ?? [],
      items,
      movements,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const { searchParams } = new URL(req.url);
    const itemId = uuidSchema.parse(searchParams.get("itemId"));
    const locationIdParam = searchParams.get("locationId");
    const locationId = locationIdParam ? uuidSchema.parse(locationIdParam) : null;

    const supabase = getSupabaseAdmin();

    let query = supabase
      .from("inventory_balances")
      .select("*")
      .eq("item_id", itemId);
    if (locationId) query = query.eq("location_id", locationId);
    const { data: beforeRows } = await query;

    let delQuery = supabase
      .from("inventory_balances")
      .delete()
      .eq("item_id", itemId);
    if (locationId) delQuery = delQuery.eq("location_id", locationId);

    const { error } = await delQuery;
    if (error) {
      throw new ApiHttpError("INTERNAL", "Không thể xóa dữ liệu hàng tồn.", 500);
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "inventory_balance",
      entityId: itemId,
      action: "DELETED",
      before: beforeRows ?? [],
      after: null,
    });

    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}

