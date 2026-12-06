import type { NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase";
import { requireDemoActor } from "@/lib/server/actor";
import { ApiHttpError, handleApiError, jsonOk } from "@/lib/server/http";
import { emitNotifications, writeActivityLog } from "@/lib/server/notifications";
import { createItemSchema } from "@/lib/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin();
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("includeInactive") === "true";
    const q = searchParams.get("q")?.trim().toLowerCase() || "";
    const source = searchParams.get("source");

    let query = supabase.from("items").select("*").order("name", { ascending: true });
    if (!includeInactive) {
      query = query.eq("active", true);
    }
    if (source === "KITCHEN" || source === "SUPPLIER") {
      query = query.eq("source", source);
    }

    const [itemsRes, memRes, empsRes, locsRes] = await Promise.all([
      query,
      supabase.from("position_memory").select("*"),
      supabase.from("employees").select("id, display_name"),
      supabase.from("locations").select("id, name"),
    ]);

    if (itemsRes.error) {
      throw new ApiHttpError("INTERNAL", "Không thể đọc danh mục hàng hóa.", 500);
    }

    const empMap = new Map(
      (empsRes.data ?? []).map((e) => [e.id as string, e.display_name as string])
    );
    const locMap = new Map(
      (locsRes.data ?? []).map((l) => [l.id as string, l.name as string])
    );

    const memByItem = new Map<string, Array<Record<string, unknown>>>();
    for (const m of memRes.data ?? []) {
      const list = memByItem.get(m.item_id as string) ?? [];
      list.push({
        ...m,
        branch_name: locMap.get(m.branch_id as string) ?? "",
        observed_by_name: m.observed_by ? empMap.get(m.observed_by as string) ?? null : null,
      });
      memByItem.set(m.item_id as string, list);
    }

    let rows = (itemsRes.data ?? []).map((item) => ({
      ...item,
      positions: memByItem.get(item.id as string) ?? [],
    }));

    if (q) {
      rows = rows.filter(
        (i) =>
          (i.name as string).toLowerCase().includes(q) ||
          ((i.category as string | null) ?? "").toLowerCase().includes(q)
      );
    }

    return jsonOk({ items: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireDemoActor(req);
    const body = createItemSchema.parse(await req.json());
    const supabase = getSupabaseAdmin();

    // Prevent duplicate active names (Section 3.1)
    const { data: existing } = await supabase
      .from("items")
      .select("id, name")
      .ilike("name", body.name.trim())
      .eq("active", true)
      .maybeSingle();

    if (existing) {
      throw new ApiHttpError(
        "CONFLICT",
        `Mặt hàng "${existing.name}" đã tồn tại trong danh mục.`,
        409,
        { existingItem: existing }
      );
    }

    const { data: created, error } = await supabase
      .from("items")
      .insert({
        name: body.name.trim(),
        category: body.category ?? null,
        unit: body.unit ?? null,
        source: body.source,
        supplier_name: body.supplierName ?? null,
        supplier_phone: body.supplierPhone ?? null,
        supplier_location: body.supplierLocation ?? null,
        note: body.note ?? "",
      })
      .select("*")
      .single();

    if (error || !created) {
      throw new ApiHttpError("INTERNAL", "Không thể thêm mặt hàng.", 500);
    }

    await writeActivityLog({
      actorId: actor.id,
      entityType: "item",
      entityId: created.id,
      action: "CREATED",
      after: created,
    });

    // Nếu thêm mặt hàng Nhà cung cấp, thông báo tới toàn bộ thành viên đang hoạt động (Sang, Hoàng...)
    if (created.source === "SUPPLIER") {
      const { data: activeEmps } = await supabase
        .from("employees")
        .select("id")
        .eq("active", true);
      const recipientIds = (activeEmps ?? []).map((e) => e.id as string);

      const details = [
        `NCC: ${created.supplier_name || "Chưa cập nhật"}`,
        `SĐT: ${created.supplier_phone || "Chưa cập nhật"}`,
        created.supplier_location ? `Địa chỉ: ${created.supplier_location}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      await emitNotifications({
        recipientIds,
        excludeActorId: actor.id,
        eventKey: `supplier-created:${created.id}`,
        kind: "SUPPLIER_ADDED",
        title: `${actor.display_name} thêm nhà cung cấp: ${created.name}`,
        body: details,
        targetType: "CATALOG",
        targetId: created.id,
        targetUrl: "/outbound?suppliers=1",
      });
    }

    return jsonOk({ item: created }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

