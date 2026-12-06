import { getSupabaseAdmin } from "@/lib/server/supabase";
import { ApiHttpError, hashPayload } from "@/lib/server/http";
import {
  emitNotifications,
  getLocationAndCoordinatorRecipients,
  writeActivityLog,
} from "@/lib/server/notifications";
import { computePolicyDeadline } from "@/lib/time/vietnam";
import type {
  ChecklistDirection,
  ChecklistItemView,
  ChecklistStep,
  ChecklistView,
  Employee,
  PositionMemory,
  StepType,
} from "@/lib/domain/types";

export async function loadChecklistView(params: {
  businessDate: string;
  branchId: string;
  shiftId: string;
  direction: ChecklistDirection;
}): Promise<ChecklistView | null> {
  const supabase = getSupabaseAdmin();

  const { data: cl, error: clErr } = await supabase
    .from("checklists")
    .select("*")
    .eq("business_date", params.businessDate)
    .eq("branch_id", params.branchId)
    .eq("shift_id", params.shiftId)
    .eq("direction", params.direction)
    .maybeSingle();

  if (clErr) {
    throw new ApiHttpError("INTERNAL", "Không thể đọc danh sách checklist.", 500);
  }
  if (!cl) return null;

  const { data: rawItems, error: itemsErr } = await supabase
    .from("checklist_items")
    .select("*")
    .eq("checklist_id", cl.id)
    .is("removed_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (itemsErr) {
    throw new ApiHttpError("INTERNAL", "Không thể đọc các dòng checklist.", 500);
  }

  const ciRows = rawItems ?? [];
  const ciIds = ciRows.map((r) => r.id as string);
  const itemIds = Array.from(new Set(ciRows.map((r) => r.item_id as string)));

  const [stepsRes, catalogRes, memRes, tasksRes, empsRes] = await Promise.all([
    ciIds.length > 0
      ? supabase.from("checklist_steps").select("*").in("checklist_item_id", ciIds)
      : Promise.resolve({ data: [] }),
    itemIds.length > 0
      ? supabase
          .from("items")
          .select("id, category, supplier_name, supplier_phone, supplier_location")
          .in("id", itemIds)
      : Promise.resolve({ data: [] }),
    itemIds.length > 0
      ? supabase
          .from("position_memory")
          .select("*")
          .eq("branch_id", params.branchId)
          .eq("context", params.direction === "OUTBOUND" ? "PREPARE" : "RETURN")
          .in("item_id", itemIds)
      : Promise.resolve({ data: [] }),
    ciIds.length > 0
      ? supabase
          .from("tasks")
          .select("id, checklist_item_id")
          .in("checklist_item_id", ciIds)
          .eq("type", "INCIDENT")
          .eq("incident_kind", "SHORTAGE")
          .in("status", ["OPEN", "IN_PROGRESS"])
      : Promise.resolve({ data: [] }),
    supabase.from("employees").select("id, display_name"),
  ]);

  const empNameMap = new Map(
    (empsRes.data ?? []).map((e) => [e.id as string, e.display_name as string])
  );

  const categoryMap = new Map(
    (catalogRes.data ?? []).map((i) => [i.id as string, (i.category as string | null) ?? null])
  );

  const supplierMap = new Map(
    (catalogRes.data ?? []).map((i) => [
      i.id as string,
      {
        name: i.supplier_name as string | null,
        phone: i.supplier_phone as string | null,
        location: i.supplier_location as string | null,
      },
    ])
  );

  const memoryMap = new Map<string, PositionMemory>();
  for (const m of memRes.data ?? []) {
    memoryMap.set(m.item_id as string, {
      id: m.id as string,
      item_id: m.item_id as string,
      branch_id: m.branch_id as string,
      context: m.context as "PREPARE" | "RETURN",
      location_note: m.location_note as string,
      observed_by: m.observed_by as string | null,
      observed_by_name: m.observed_by ? empNameMap.get(m.observed_by as string) ?? null : null,
      observed_at: m.observed_at as string,
      source_step_id: m.source_step_id as string | null,
    });
  }

  const openTaskMap = new Map<string, string>();
  for (const t of tasksRes.data ?? []) {
    if (t.checklist_item_id) {
      openTaskMap.set(t.checklist_item_id as string, t.id as string);
    }
  }

  const stepsByCi = new Map<string, ChecklistItemView["steps"]>();
  for (const s of stepsRes.data ?? []) {
    const ciId = s.checklist_item_id as string;
    const entry = stepsByCi.get(ciId) ?? { PREPARE: null, PICKUP: null, RETURN: null };
    const mapped: ChecklistStep = {
      id: s.id as string,
      checklist_item_id: ciId,
      step: s.step as StepType,
      state: s.state as ChecklistStep["state"],
      actual_qty: s.actual_qty !== null ? Number(s.actual_qty) : null,
      location_note: s.location_note as string | null,
      note: (s.note as string) ?? "",
      exception_flag: s.exception_flag as string | null,
      confirmed_by: s.confirmed_by as string | null,
      confirmed_by_name: s.confirmed_by ? empNameMap.get(s.confirmed_by as string) ?? null : null,
      confirmed_at: s.confirmed_at as string | null,
      version: Number(s.version),
      updated_at: s.updated_at as string,
    };
    entry[mapped.step] = mapped;
    stepsByCi.set(ciId, entry);
  }

  const items: ChecklistItemView[] = ciRows.map((r) => ({
    id: r.id as string,
    checklist_id: r.checklist_id as string,
    item_id: r.item_id as string,
    name_snapshot: r.name_snapshot as string,
    category: categoryMap.get(r.item_id as string) ?? null,
    unit_snapshot: r.unit_snapshot as string | null,
    source_snapshot: r.source_snapshot as "KITCHEN" | "SUPPLIER",
    requested_qty: r.requested_qty !== null ? Number(r.requested_qty) : null,
    quantity_mode: r.quantity_mode as ChecklistItemView["quantity_mode"],
    note: (r.note as string) ?? "",
    sort_order: Number(r.sort_order),
    carry_forward: Boolean(r.carry_forward),
    needs_recheck: Boolean(r.needs_recheck),
    removed_at: r.removed_at as string | null,
    version: Number(r.version),
    steps: stepsByCi.get(r.id as string) ?? { PREPARE: null, PICKUP: null, RETURN: null },
    supplier: supplierMap.get(r.item_id as string) ?? null,
    suggested_position: memoryMap.get(r.item_id as string) ?? null,
    open_shortage_task_id: openTaskMap.get(r.id as string) ?? null,
  }));

  return {
    id: cl.id as string,
    business_date: cl.business_date as string,
    shift_id: cl.shift_id as string,
    branch_id: cl.branch_id as string,
    direction: cl.direction as ChecklistDirection,
    copied_from_id: cl.copied_from_id as string | null,
    created_at: cl.created_at as string,
    items,
  };
}

export async function ensureChecklist(params: {
  businessDate: string;
  branchId: string;
  shiftId: string;
  direction: ChecklistDirection;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("rpc_ensure_checklist", {
    p_business_date: params.businessDate,
    p_branch_id: params.branchId,
    p_shift_id: params.shiftId,
    p_direction: params.direction,
    p_actor_id: params.actor.id,
    p_request_id: params.requestId ?? null,
  });

  if (error) {
    throw new ApiHttpError("INTERNAL", "Không thể khởi tạo danh sách checklist.", 500);
  }

  const checklist = await loadChecklistView({
    businessDate: params.businessDate,
    branchId: params.branchId,
    shiftId: params.shiftId,
    direction: params.direction,
  });

  return {
    created: Boolean(data?.created),
    copiedFromId: (data?.copied_from_id as string | null) ?? null,
    copiedCount: Number(data?.copied_count ?? 0),
    checklist,
  };
}

export async function addChecklistItem(params: {
  checklistId: string;
  itemId?: string;
  newItem?: {
    name: string;
    category?: string | null;
    unit?: string | null;
    source: "KITCHEN" | "SUPPLIER";
    supplierName?: string | null;
    supplierPhone?: string | null;
    supplierLocation?: string | null;
    note?: string;
  };
  requestedQty?: number | null;
  quantityMode: "EXACT" | "CHECK_ONLY" | "REMAINDER";
  note?: string;
  carryScope: "CARRY_FORWARD" | "TODAY_ONLY";
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: cl } = await supabase
    .from("checklists")
    .select("*")
    .eq("id", params.checklistId)
    .maybeSingle();

  if (!cl) {
    throw new ApiHttpError("NOT_FOUND", "Không tìm thấy checklist.", 404);
  }

  let targetItemId = params.itemId;
  type ItemSnapshotRow = {
    id: string;
    name: string;
    unit: string | null;
    source: "KITCHEN" | "SUPPLIER";
    active: boolean;
  };
  let itemRow: ItemSnapshotRow | null = null;

  if (!targetItemId && params.newItem) {
    // Create new item in catalog on the fly (Section 3.1)
    const { data: existingByName } = await supabase
      .from("items")
      .select("id, name, unit, source, active")
      .ilike("name", params.newItem.name.trim())
      .eq("active", true)
      .maybeSingle();

    if (existingByName) {
      throw new ApiHttpError(
        "CONFLICT",
        `Mặt hàng "${existingByName.name}" đã có trong danh mục. Vui lòng chọn từ gợi ý.`,
        409,
        { existingItem: existingByName }
      );
    }

    const { data: created, error: createErr } = await supabase
      .from("items")
      .insert({
        name: params.newItem.name.trim(),
        category: params.newItem.category ?? null,
        unit: params.newItem.unit ?? null,
        source: params.newItem.source,
        supplier_name: params.newItem.supplierName ?? null,
        supplier_phone: params.newItem.supplierPhone ?? null,
        supplier_location: params.newItem.supplierLocation ?? null,
        note: params.newItem.note ?? "",
      })
      .select("id, name, unit, source, active")
      .single();

    if (createErr || !created) {
      throw new ApiHttpError("INTERNAL", "Không thể tạo mặt hàng mới.", 500);
    }

    targetItemId = created.id as string;
    itemRow = created as ItemSnapshotRow;

    await writeActivityLog({
      actorId: params.actor.id,
      entityType: "item",
      entityId: targetItemId,
      action: "CREATED_FROM_CHECKLIST",
      after: created,
      requestId: params.requestId,
    });
  } else if (targetItemId) {
    const { data: foundItem } = await supabase
      .from("items")
      .select("id, name, unit, source, active")
      .eq("id", targetItemId)
      .maybeSingle();

    if (!foundItem || !foundItem.active) {
      throw new ApiHttpError("NOT_FOUND", "Mặt hàng không tồn tại hoặc đã ngừng sử dụng.", 404);
    }
    itemRow = foundItem as ItemSnapshotRow;
  }

  if (!itemRow) {
    throw new ApiHttpError("VALIDATION", "Thiếu thông tin mặt hàng.", 400);
  }

  // Ensure item is not already active in this checklist
  const { data: dup } = await supabase
    .from("checklist_items")
    .select("id")
    .eq("checklist_id", params.checklistId)
    .eq("item_id", itemRow.id)
    .is("removed_at", null)
    .maybeSingle();

  if (dup) {
    throw new ApiHttpError(
      "CONFLICT",
      `"${itemRow.name}" đã có trong danh sách này. Nếu cần chia nhiều phần, hãy dùng ghi chú.`,
      409
    );
  }

  const { data: maxOrderRow } = await supabase
    .from("checklist_items")
    .select("sort_order")
    .eq("checklist_id", params.checklistId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const sortOrder = (maxOrderRow?.sort_order ?? 0) + 1;
  const carryForward = params.carryScope === "CARRY_FORWARD";
  const requestedQty = params.requestedQty ?? null;
  const note = params.note ?? "";

  const payload = carryForward
    ? {
        item_id: itemRow.id,
        requested_qty: requestedQty,
        quantity_mode: params.quantityMode,
        note,
        sort_order: sortOrder,
      }
    : null;

  const { data: inserted, error: insertErr } = await supabase
    .from("checklist_items")
    .insert({
      checklist_id: params.checklistId,
      item_id: itemRow.id,
      name_snapshot: itemRow.name,
      unit_snapshot: itemRow.unit,
      source_snapshot: itemRow.source,
      requested_qty: requestedQty,
      quantity_mode: params.quantityMode,
      note,
      sort_order: sortOrder,
      carry_forward: carryForward,
      carry_forward_payload: payload,
      created_by: params.actor.id,
    })
    .select("*")
    .single();

  if (insertErr || !inserted) {
    throw new ApiHttpError("INTERNAL", "Không thể thêm mặt hàng vào danh sách.", 500);
  }

  // Create appropriate steps
  const stepsToInsert: Array<{ checklist_item_id: string; step: StepType; state: "PENDING" }> =
    cl.direction === "OUTBOUND"
      ? itemRow.source === "KITCHEN"
        ? [
            { checklist_item_id: inserted.id, step: "PREPARE", state: "PENDING" },
            { checklist_item_id: inserted.id, step: "PICKUP", state: "PENDING" },
          ]
        : [{ checklist_item_id: inserted.id, step: "PICKUP", state: "PENDING" }]
      : [{ checklist_item_id: inserted.id, step: "RETURN", state: "PENDING" }];

  const { error: stepErr } = await supabase.from("checklist_steps").insert(stepsToInsert);
  if (stepErr) {
    throw new ApiHttpError("INTERNAL", "Không thể khởi tạo công đoạn cho dòng checklist.", 500);
  }

  await writeActivityLog({
    actorId: params.actor.id,
    entityType: "checklist_item",
    entityId: inserted.id,
    action: "ADDED",
    after: inserted,
    requestId: params.requestId,
  });

  // Notify relevant staff of list change
  const recipients = await getLocationAndCoordinatorRecipients({
    locationIds: [cl.branch_id as string],
    includeKitchen: itemRow.source === "KITCHEN" || cl.direction === "RETURN",
  });

  const targetPath = cl.direction === "OUTBOUND" ? "/outbound" : "/returns";
  await emitNotifications({
    recipientIds: recipients,
    excludeActorId: params.actor.id,
    eventKey: `checklist-item-added:${inserted.id}`,
    kind: "CHECKLIST_CHANGED",
    title: `${params.actor.display_name} thêm "${itemRow.name}" vào danh sách ${cl.direction === "OUTBOUND" ? "mang đi" : "đem về"}`,
    body: requestedQty !== null ? `Số lượng cần: ${requestedQty}${itemRow.unit ? " " + itemRow.unit : ""}` : note || "Kiểm tra thực tế",
    targetType: "CHECKLIST",
    targetId: cl.id as string,
    targetUrl: `${targetPath}?date=${cl.business_date}&branchId=${cl.branch_id}&shiftId=${cl.shift_id}`,
  });

  return inserted;
}

export async function updateChecklistItem(params: {
  checklistItemId: string;
  requestedQty?: number | null;
  quantityMode?: "EXACT" | "CHECK_ONLY" | "REMAINDER";
  note?: string;
  carryScope: "CARRY_FORWARD" | "TODAY_ONLY";
  expectedVersion: number;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: existing } = await supabase
    .from("checklist_items")
    .select("*")
    .eq("id", params.checklistItemId)
    .is("removed_at", null)
    .maybeSingle();

  if (!existing) {
    throw new ApiHttpError("NOT_FOUND", "Không tìm thấy dòng checklist.", 404);
  }

  if (Number(existing.version) !== params.expectedVersion) {
    throw new ApiHttpError(
      "CONFLICT",
      "Dòng danh sách đã được người khác cập nhật. Vui lòng tải lại.",
      409,
      { currentItem: existing }
    );
  }

  const nextMode = params.quantityMode ?? (existing.quantity_mode as "EXACT" | "CHECK_ONLY" | "REMAINDER");
  const nextQty =
    params.requestedQty !== undefined
      ? params.requestedQty
      : existing.requested_qty !== null
        ? Number(existing.requested_qty)
        : null;
  const nextNote = params.note !== undefined ? params.note : (existing.note as string);

  if (nextMode === "EXACT" && nextQty === null) {
    throw new ApiHttpError("VALIDATION", "Chế độ số lượng chính xác cần nhập số lượng.", 400);
  }

  // Check if any already-confirmed step now has actual_qty < nextQty (Section 4.2: flag needs_recheck, never auto-raise actual_qty)
  let needsRecheck = Boolean(existing.needs_recheck);
  if (nextQty !== null) {
    const { data: steps } = await supabase
      .from("checklist_steps")
      .select("state, actual_qty")
      .eq("checklist_item_id", existing.id);

    const anyConfirmedBelow = (steps ?? []).some(
      (s) =>
        (s.state === "DONE" || s.state === "SHORT") &&
        s.actual_qty !== null &&
        Number(s.actual_qty) < nextQty
    );
    if (anyConfirmedBelow) {
      needsRecheck = true;
    }
  }

  // Carry-forward payload handling (Section 10.2)
  const nextCarryForward =
    params.carryScope === "CARRY_FORWARD" ? true : Boolean(existing.carry_forward);
  const nextPayload =
    params.carryScope === "CARRY_FORWARD"
      ? {
          item_id: existing.item_id,
          requested_qty: nextQty,
          quantity_mode: nextMode,
          note: nextNote,
          sort_order: existing.sort_order,
        }
      : existing.carry_forward_payload;

  const { data: updated, error: updErr } = await supabase
    .from("checklist_items")
    .update({
      requested_qty: nextQty,
      quantity_mode: nextMode,
      note: nextNote,
      carry_forward: nextCarryForward,
      carry_forward_payload: nextPayload,
      needs_recheck: needsRecheck,
      version: Number(existing.version) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .eq("version", params.expectedVersion)
    .select("*")
    .maybeSingle();

  if (updErr) {
    throw new ApiHttpError("INTERNAL", "Không thể cập nhật dòng checklist.", 500);
  }
  if (!updated) {
    throw new ApiHttpError(
      "CONFLICT",
      "Dòng danh sách vừa được người khác cập nhật.",
      409
    );
  }

  await writeActivityLog({
    actorId: params.actor.id,
    entityType: "checklist_item",
    entityId: existing.id,
    action: "UPDATED",
    before: existing,
    after: updated,
    requestId: params.requestId,
  });

  return updated;
}

export async function deleteChecklistItem(params: {
  checklistItemId: string;
  reason: string;
  carryScope: "REMOVE_PERMANENT" | "TODAY_ONLY";
  openIncidentAction?: "KEEP_OPEN" | "CANCEL_WITH_REASON";
  expectedVersion: number;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: existing } = await supabase
    .from("checklist_items")
    .select("*")
    .eq("id", params.checklistItemId)
    .is("removed_at", null)
    .maybeSingle();

  if (!existing) {
    throw new ApiHttpError("NOT_FOUND", "Không tìm thấy dòng checklist.", 404);
  }

  if (Number(existing.version) !== params.expectedVersion) {
    throw new ApiHttpError(
      "CONFLICT",
      "Dòng danh sách đã được cập nhật bởi người khác.",
      409,
      { currentItem: existing }
    );
  }

  // Check if there is an open incident linked to this checklist item (Section 4.2)
  const { data: openTask } = await supabase
    .from("tasks")
    .select("id, title, status")
    .eq("checklist_item_id", existing.id)
    .in("status", ["OPEN", "IN_PROGRESS"])
    .maybeSingle();

  if (openTask && !params.openIncidentAction) {
    throw new ApiHttpError(
      "CONFLICT",
      `Mục này đang có sự cố mở ("${openTask.title}"). Vui lòng chọn giữ mở hoặc hủy kèm lý do.`,
      409,
      {
        requiresIncidentDecision: true,
        openTask,
      }
    );
  }

  if (openTask && params.openIncidentAction === "CANCEL_WITH_REASON") {
    if (!params.reason.trim()) {
      throw new ApiHttpError(
        "VALIDATION",
        "Cần nhập lý do khi hủy sự cố đang mở.",
        400
      );
    }

    const nowIso = new Date().toISOString();
    await supabase
      .from("tasks")
      .update({
        status: "CANCELLED",
        resolution_note: `Hủy do bỏ món khỏi danh sách: ${params.reason.trim()}`,
        resolved_by: params.actor.id,
        resolved_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", openTask.id);

    await supabase.from("task_events").insert({
      task_id: openTask.id,
      actor_id: params.actor.id,
      event_type: "CANCELLED_WITH_CHECKLIST_REMOVE",
      payload: { reason: params.reason.trim() },
    });
  }

  const keepPayloadForNextDay = params.carryScope === "TODAY_ONLY";
  const nowIso = new Date().toISOString();

  const { data: updated, error: delErr } = await supabase
    .from("checklist_items")
    .update({
      removed_at: nowIso,
      removed_by: params.actor.id,
      remove_reason: params.reason.trim() || null,
      carry_forward: keepPayloadForNextDay ? Boolean(existing.carry_forward) : false,
      carry_forward_payload: keepPayloadForNextDay ? existing.carry_forward_payload : null,
      version: Number(existing.version) + 1,
      updated_at: nowIso,
    })
    .eq("id", existing.id)
    .eq("version", params.expectedVersion)
    .select("*")
    .maybeSingle();

  if (delErr || !updated) {
    throw new ApiHttpError("CONFLICT", "Không thể bỏ dòng danh sách do xung đột phiên bản.", 409);
  }

  await writeActivityLog({
    actorId: params.actor.id,
    entityType: "checklist_item",
    entityId: existing.id,
    action: "SOFT_DELETED",
    before: existing,
    after: updated,
    requestId: params.requestId,
  });

  return updated;
}

export async function updateChecklistStep(params: {
  checklistItemId: string;
  step: StepType;
  state: "PENDING" | "DONE" | "SHORT";
  actualQty?: number | null;
  locationNote?: string | null;
  note?: string;
  shortagePriority?: "URGENT" | "HIGH" | "MEDIUM";
  expectedVersion: number;
  expectedItemVersion?: number;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  // Pre-compute policy deadline for potential shortage incident
  let policyDeadlineAt: string | null = null;
  if (params.state === "SHORT") {
    const { data: ci } = await supabase
      .from("checklist_items")
      .select("checklist_id")
      .eq("id", params.checklistItemId)
      .maybeSingle();

    if (ci) {
      const { data: cl } = await supabase
        .from("checklists")
        .select("business_date, shift_id")
        .eq("id", ci.checklist_id)
        .maybeSingle();

      if (cl) {
        const { data: shifts } = await supabase
          .from("shift_schedules")
          .select("id, name, start_local, end_local, active, sort_order");

        policyDeadlineAt = computePolicyDeadline({
          priority: params.shortagePriority ?? "HIGH",
          businessDate: cl.business_date as string,
          shiftId: cl.shift_id as string,
          shifts: (shifts ?? []) as Array<{
            id: string;
            name: string;
            start_local: string;
            end_local: string;
            active: boolean;
            sort_order: number;
          }>,
        });
      }
    }
  }

  const payloadHash = hashPayload({
    checklistItemId: params.checklistItemId,
    step: params.step,
    state: params.state,
    actualQty: params.actualQty ?? null,
    locationNote: params.locationNote ?? null,
    note: params.note ?? "",
    shortagePriority: params.shortagePriority ?? "HIGH",
    expectedVersion: params.expectedVersion,
    expectedItemVersion: params.expectedItemVersion ?? null,
  });

  const { data, error } = await supabase.rpc("rpc_update_checklist_step", {
    p_checklist_item_id: params.checklistItemId,
    p_step: params.step,
    p_state: params.state,
    p_actual_qty: params.actualQty ?? null,
    p_location_note: params.locationNote ?? null,
    p_note: params.note ?? "",
    p_expected_step_version: params.expectedVersion,
    p_expected_item_version: params.expectedItemVersion ?? null,
    p_actor_id: params.actor.id,
    p_request_id: params.requestId ?? null,
    p_payload_hash: payloadHash,
    p_shortage_priority: params.shortagePriority ?? "HIGH",
    p_policy_deadline_at: policyDeadlineAt,
  });

  if (error || !data) {
    throw new ApiHttpError("INTERNAL", "Không thể cập nhật trạng thái công đoạn.", 500);
  }

  if (data.ok === false) {
    if (data.error_code === "CONFLICT" || data.error_code === "IDEMPOTENCY_CONFLICT") {
      throw new ApiHttpError("CONFLICT", data.message as string, 409, {
        errorCode: data.error_code,
        currentStep: data.current_step,
        currentItem: data.current_item,
      });
    }
    if (data.error_code === "NOT_FOUND") {
      throw new ApiHttpError("NOT_FOUND", data.message as string, 404);
    }
    throw new ApiHttpError("INTERNAL", data.message as string, 500);
  }

  // Notifications (deduped, no spam on every tick — Section 8.2)
  const branchId = data.branch_id as string;
  const checklistId = data.checklist_id as string;
  const businessDate = data.business_date as string;
  const shiftId = data.shift_id as string;
  const direction = data.direction as ChecklistDirection;

  if (data.task_created || data.task_updated) {
    const recipients = await getLocationAndCoordinatorRecipients({
      locationIds: [branchId],
      includeKitchen: true,
      includeCoordinators: true,
    });
    await emitNotifications({
      recipientIds: recipients,
      excludeActorId: params.actor.id,
      eventKey: `shortage:${data.task_id}:v${data.step?.version ?? 1}`,
      kind: params.shortagePriority === "URGENT" ? "URGENT_INCIDENT" : "SHORTAGE_REPORTED",
      title: `${params.actor.display_name} báo thiếu hàng`,
      body: params.note || "Vui lòng kiểm tra và điều phối bổ sung.",
      targetType: "TASK",
      targetId: data.task_id as string,
      targetUrl: `/tasks?highlight=${data.task_id}`,
    });
  } else if (params.step === "PREPARE" && params.state === "DONE" && direction === "OUTBOUND") {
    // Check if ALL kitchen items on this checklist are now PREPARE === DONE
    const { data: kitchenItems } = await supabase
      .from("checklist_items")
      .select("id")
      .eq("checklist_id", checklistId)
      .eq("source_snapshot", "KITCHEN")
      .is("removed_at", null);

    const kitchenIds = (kitchenItems ?? []).map((i) => i.id as string);
    if (kitchenIds.length > 0) {
      const { data: prepSteps } = await supabase
        .from("checklist_steps")
        .select("state")
        .in("checklist_item_id", kitchenIds)
        .eq("step", "PREPARE");

      const allPrepared =
        (prepSteps ?? []).length === kitchenIds.length &&
        (prepSteps ?? []).every((s) => s.state === "DONE");

      if (allPrepared) {
        const recipients = await getLocationAndCoordinatorRecipients({
          locationIds: [branchId],
          includeKitchen: false,
          includeCoordinators: true,
        });
        await emitNotifications({
          recipientIds: recipients,
          excludeActorId: params.actor.id,
          eventKey: `all-prepared:${checklistId}`,
          kind: "ALL_PREPARED",
          title: `Bếp đã soạn đủ ${kitchenIds.length}/${kitchenIds.length} mục`,
          body: "Hàng bếp đã sẵn sàng để lấy đi chi nhánh.",
          targetType: "CHECKLIST",
          targetId: checklistId,
          targetUrl: `/outbound?date=${businessDate}&branchId=${branchId}&shiftId=${shiftId}`,
        });
      }
    }
  }

  return data;
}
