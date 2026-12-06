import { getSupabaseAdmin } from "@/lib/server/supabase";
import { ApiHttpError } from "@/lib/server/http";
import {
  emitNotifications,
  getLocationAndCoordinatorRecipients,
  writeActivityLog,
} from "@/lib/server/notifications";
import { evaluateTaskTiming, sortTasksByPriority } from "@/lib/domain/rules";
import { computePolicyDeadline } from "@/lib/time/vietnam";
import { addChecklistItem, ensureChecklist } from "./checklists";
import type {
  ChecklistDirection,
  Employee,
  IncidentKind,
  StepType,
  TaskPriority,
  TaskStatus,
  TaskType,
  TaskView,
} from "@/lib/domain/types";

export async function listTasks(filters?: {
  locationId?: string;
  assigneeId?: string;
  status?: string;
  priority?: string;
  type?: string;
  includeClosed?: boolean;
}): Promise<TaskView[]> {
  const supabase = getSupabaseAdmin();

  let query = supabase.from("tasks").select("*");

  if (filters?.locationId) query = query.eq("location_id", filters.locationId);
  if (filters?.assigneeId === "UNASSIGNED") {
    query = query.is("assignee_id", null);
  } else if (filters?.assigneeId) {
    query = query.eq("assignee_id", filters.assigneeId);
  }
  if (filters?.status) {
    query = query.eq("status", filters.status);
  } else if (filters?.includeClosed === false) {
    query = query.in("status", ["OPEN", "IN_PROGRESS"]);
  }
  if (filters?.priority) query = query.eq("priority", filters.priority);
  if (filters?.type) query = query.eq("type", filters.type);

  const [tasksRes, empsRes, locsRes, itemsRes, shiftsRes] = await Promise.all([
    query,
    supabase.from("employees").select("id, display_name"),
    supabase.from("locations").select("id, name"),
    supabase.from("items").select("id, name"),
    supabase.from("shift_schedules").select("id, name"),
  ]);

  if (tasksRes.error) {
    throw new ApiHttpError("INTERNAL", "Không thể đọc danh sách yêu cầu/sự cố.", 500);
  }

  const empMap = new Map(
    (empsRes.data ?? []).map((e) => [e.id as string, e.display_name as string])
  );
  const locMap = new Map(
    (locsRes.data ?? []).map((l) => [l.id as string, l.name as string])
  );
  const itemMap = new Map(
    (itemsRes.data ?? []).map((i) => [i.id as string, i.name as string])
  );
  const shiftMap = new Map(
    (shiftsRes.data ?? []).map((s) => [s.id as string, s.name as string])
  );

  const now = new Date();
  const mapped: TaskView[] = (tasksRes.data ?? []).map((t) => {
    const base: TaskView = {
      id: t.id as string,
      type: t.type as TaskType,
      incident_kind: t.incident_kind as IncidentKind | null,
      title: t.title as string,
      description: (t.description as string) ?? "",
      location_id: t.location_id as string,
      location_name: locMap.get(t.location_id as string) ?? "",
      checklist_item_id: t.checklist_item_id as string | null,
      first_step: t.first_step as StepType | null,
      item_id: t.item_id as string | null,
      item_name: t.item_id ? itemMap.get(t.item_id as string) ?? null : null,
      quantity: t.quantity !== null ? Number(t.quantity) : null,
      unit: t.unit as string | null,
      business_date: t.business_date as string | null,
      shift_id: t.shift_id as string | null,
      shift_name: t.shift_id ? shiftMap.get(t.shift_id as string) ?? null : null,
      priority: t.priority as TaskPriority,
      status: t.status as TaskStatus,
      created_by: t.created_by as string,
      created_by_name: empMap.get(t.created_by as string) ?? "",
      assignee_id: t.assignee_id as string | null,
      assignee_name: t.assignee_id ? empMap.get(t.assignee_id as string) ?? null : null,
      action_plan: (t.action_plan as string) ?? "",
      created_at: t.created_at as string,
      policy_deadline_at: t.policy_deadline_at as string | null,
      eta_at: t.eta_at as string | null,
      eta_override_reason: t.eta_override_reason as string | null,
      resolution_note: t.resolution_note as string | null,
      resolved_by: t.resolved_by as string | null,
      resolved_at: t.resolved_at as string | null,
      version: Number(t.version),
      updated_at: t.updated_at as string,
    };

    const timing = evaluateTaskTiming(base, now);
    return {
      ...base,
      is_overdue: timing.isOverdue,
      overdue_reason: timing.overdueReason,
      eta_exceeds_policy: timing.etaExceedsPolicy,
    };
  });

  return sortTasksByPriority(mapped, now);
}

export async function createTask(params: {
  type: TaskType;
  incidentKind?: IncidentKind | null;
  title: string;
  description?: string;
  locationId: string;
  checklistItemId?: string | null;
  firstStep?: StepType | null;
  itemId?: string | null;
  quantity?: number | null;
  unit?: string | null;
  businessDate?: string | null;
  shiftId?: string | null;
  priority: TaskPriority;
  assigneeId?: string | null;
  actionPlan?: string;
  etaAt?: string | null;
  etaOverrideReason?: string | null;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: shifts } = await supabase
    .from("shift_schedules")
    .select("id, name, start_local, end_local, active, sort_order");

  const policyDeadlineAt = computePolicyDeadline({
    priority: params.priority,
    businessDate: params.businessDate ?? null,
    shiftId: params.shiftId ?? null,
    shifts: (shifts ?? []) as Array<{
      id: string;
      name: string;
      start_local: string;
      end_local: string;
      active: boolean;
      sort_order: number;
    }>,
  });

  const { data: created, error } = await supabase
    .from("tasks")
    .insert({
      type: params.type,
      incident_kind: params.type === "INCIDENT" ? params.incidentKind ?? "OTHER" : null,
      title: params.title,
      description: params.description ?? "",
      location_id: params.locationId,
      checklist_item_id: params.checklistItemId ?? null,
      first_step: params.firstStep ?? null,
      item_id: params.itemId ?? null,
      quantity: params.quantity ?? null,
      unit: params.unit ?? null,
      business_date: params.businessDate ?? null,
      shift_id: params.shiftId ?? null,
      priority: params.priority,
      status: "OPEN",
      created_by: params.actor.id,
      assignee_id: params.assigneeId ?? null,
      action_plan: params.actionPlan ?? "",
      policy_deadline_at: policyDeadlineAt,
      eta_at: params.etaAt ?? null,
      eta_override_reason: params.etaOverrideReason ?? null,
    })
    .select("*")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      throw new ApiHttpError(
        "CONFLICT",
        "Dòng checklist này đã có một sự cố thiếu đang mở.",
        409
      );
    }
    throw new ApiHttpError("INTERNAL", "Không thể tạo yêu cầu/sự cố.", 500);
  }

  await supabase.from("task_events").insert({
    task_id: created.id,
    actor_id: params.actor.id,
    event_type: "CREATED",
    payload: {
      priority: params.priority,
      assignee_id: params.assigneeId ?? null,
      eta_at: params.etaAt ?? null,
    },
  });

  await writeActivityLog({
    actorId: params.actor.id,
    entityType: "task",
    entityId: created.id,
    action: "CREATED",
    after: created,
    requestId: params.requestId,
  });

  // Notify relevant staff
  const recipients = await getLocationAndCoordinatorRecipients({
    locationIds: [params.locationId],
    includeKitchen: params.priority === "URGENT" || params.type === "INCIDENT",
    includeCoordinators: true,
  });
  if (params.assigneeId) recipients.push(params.assigneeId);

  await emitNotifications({
    recipientIds: recipients,
    excludeActorId: params.actor.id,
    eventKey: `task-created:${created.id}`,
    kind: params.priority === "URGENT" ? "URGENT_INCIDENT" : "TASK_CREATED",
    title:
      params.priority === "URGENT"
        ? `[KHẨN CẤP] ${params.title}`
        : `${params.actor.display_name} tạo ${params.type === "INCIDENT" ? "sự cố" : "yêu cầu"}: ${params.title}`,
    body: params.description || params.actionPlan || "Nhấn để xem chi tiết và phân công.",
    targetType: "TASK",
    targetId: created.id,
    targetUrl: `/tasks?highlight=${created.id}`,
  });

  return created;
}

export async function updateTask(params: {
  taskId: string;
  title?: string;
  description?: string;
  priority?: TaskPriority;
  assigneeId?: string | null;
  actionPlan?: string;
  etaAt?: string | null;
  etaOverrideReason?: string | null;
  expectedVersion: number;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: existing } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", params.taskId)
    .maybeSingle();

  if (!existing) {
    throw new ApiHttpError("NOT_FOUND", "Không tìm thấy yêu cầu/sự cố.", 404);
  }

  if (Number(existing.version) !== params.expectedVersion) {
    throw new ApiHttpError(
      "CONFLICT",
      "Công việc đã được người khác cập nhật. Vui lòng tải lại.",
      409,
      { currentTask: existing }
    );
  }

  const nextPriority = params.priority ?? (existing.priority as TaskPriority);
  let nextPolicyDeadline = existing.policy_deadline_at as string | null;

  if (params.priority && params.priority !== existing.priority) {
    const { data: shifts } = await supabase
      .from("shift_schedules")
      .select("id, name, start_local, end_local, active, sort_order");
    nextPolicyDeadline = computePolicyDeadline({
      priority: nextPriority,
      businessDate: existing.business_date as string | null,
      shiftId: existing.shift_id as string | null,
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

  const nextAssignee =
    params.assigneeId !== undefined ? params.assigneeId : (existing.assignee_id as string | null);
  const nextEta =
    params.etaAt !== undefined ? params.etaAt : (existing.eta_at as string | null);

  const { data: updated, error } = await supabase
    .from("tasks")
    .update({
      title: params.title ?? existing.title,
      description: params.description ?? existing.description,
      priority: nextPriority,
      assignee_id: nextAssignee,
      action_plan: params.actionPlan ?? existing.action_plan,
      policy_deadline_at: nextPolicyDeadline,
      eta_at: nextEta,
      eta_override_reason:
        params.etaOverrideReason !== undefined
          ? params.etaOverrideReason
          : existing.eta_override_reason,
      version: Number(existing.version) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id)
    .eq("version", params.expectedVersion)
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    throw new ApiHttpError("CONFLICT", "Xung đột cập nhật công việc.", 409);
  }

  await supabase.from("task_events").insert({
    task_id: existing.id,
    actor_id: params.actor.id,
    event_type: "UPDATED",
    payload: {
      assignee_id: nextAssignee,
      priority: nextPriority,
      eta_at: nextEta,
      action_plan: updated.action_plan,
    },
  });

  await writeActivityLog({
    actorId: params.actor.id,
    entityType: "task",
    entityId: existing.id,
    action: "UPDATED",
    before: existing,
    after: updated,
    requestId: params.requestId,
  });

  // Notify on assignment or ETA change
  const assigneeChanged = nextAssignee && nextAssignee !== existing.assignee_id;
  const etaChanged = nextEta !== existing.eta_at;
  if (assigneeChanged || etaChanged) {
    const recipients = await getLocationAndCoordinatorRecipients({
      locationIds: [],
      includeCoordinators: true,
    });
    if (nextAssignee) recipients.push(nextAssignee);
    if (existing.created_by) recipients.push(existing.created_by as string);

    await emitNotifications({
      recipientIds: recipients,
      excludeActorId: params.actor.id,
      eventKey: `task-updated:${existing.id}:v${updated.version}`,
      kind: assigneeChanged ? "TASK_ASSIGNED" : "TASK_ETA_CHANGED",
      title: assigneeChanged
        ? `Phân công xử lý: ${updated.title}`
        : `Cập nhật dự kiến hoàn thành: ${updated.title}`,
      body: `${params.actor.display_name} đã cập nhật thông tin xử lý.`,
      targetType: "TASK",
      targetId: existing.id,
      targetUrl: `/tasks?highlight=${existing.id}`,
    });
  }

  return updated;
}

export async function transitionTask(params: {
  taskId: string;
  toStatus: TaskStatus;
  resolutionNote: string;
  allowAlternativeResolution: boolean;
  expectedVersion: number;
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: existing } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", params.taskId)
    .maybeSingle();

  if (!existing) {
    throw new ApiHttpError("NOT_FOUND", "Không tìm thấy công việc.", 404);
  }

  if (Number(existing.version) !== params.expectedVersion) {
    throw new ApiHttpError(
      "CONFLICT",
      "Công việc đã được người khác cập nhật. Vui lòng tải lại.",
      409,
      { currentTask: existing }
    );
  }

  // Section 7.2: For shortage incidents linked to a checklist item, verify actual fulfillment or accepted alternative before DONE
  if (
    params.toStatus === "DONE" &&
    existing.type === "INCIDENT" &&
    existing.incident_kind === "SHORTAGE" &&
    existing.checklist_item_id
  ) {
    const { data: steps } = await supabase
      .from("checklist_steps")
      .select("step, state, actual_qty")
      .eq("checklist_item_id", existing.checklist_item_id);

    const targetStep = (steps ?? []).find((s) => s.step === existing.first_step);
    const stepStillShort = targetStep && targetStep.state === "SHORT";

    if (stepStillShort && !params.allowAlternativeResolution) {
      throw new ApiHttpError(
        "CONFLICT",
        "Công đoạn liên kết trên checklist vẫn đang báo thiếu. Vui lòng cập nhật lượng bổ sung thực tế trên checklist trước, hoặc xác nhận đóng bằng phương án thay thế kèm ghi chú.",
        409,
        { requiresAlternativeConfirmation: true }
      );
    }

    if (stepStillShort && params.allowAlternativeResolution && !params.resolutionNote.trim()) {
      throw new ApiHttpError(
        "VALIDATION",
        "Cần ghi rõ phương án thay thế được chấp nhận khi hoàn thành sự cố thiếu.",
        400
      );
    }
  }

  if (params.toStatus === "CANCELLED" && !params.resolutionNote.trim()) {
    throw new ApiHttpError("VALIDATION", "Cần nhập lý do khi hủy yêu cầu/sự cố.", 400);
  }

  const nowIso = new Date().toISOString();
  const isClosing = params.toStatus === "DONE" || params.toStatus === "CANCELLED";

  const { data: updated, error } = await supabase
    .from("tasks")
    .update({
      status: params.toStatus,
      assignee_id:
        params.toStatus === "IN_PROGRESS" && !existing.assignee_id
          ? params.actor.id
          : existing.assignee_id,
      resolution_note: isClosing
        ? params.resolutionNote.trim() || existing.resolution_note
        : params.resolutionNote.trim() || existing.resolution_note,
      resolved_by: isClosing ? params.actor.id : null,
      resolved_at: isClosing ? nowIso : null,
      version: Number(existing.version) + 1,
      updated_at: nowIso,
    })
    .eq("id", existing.id)
    .eq("version", params.expectedVersion)
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    throw new ApiHttpError("CONFLICT", "Xung đột khi chuyển trạng thái công việc.", 409);
  }

  await supabase.from("task_events").insert({
    task_id: existing.id,
    actor_id: params.actor.id,
    event_type: `STATUS_${params.toStatus}`,
    payload: {
      from: existing.status,
      to: params.toStatus,
      resolution_note: params.resolutionNote,
      allow_alternative: params.allowAlternativeResolution,
    },
  });

  await writeActivityLog({
    actorId: params.actor.id,
    entityType: "task",
    entityId: existing.id,
    action: `TRANSITION_${params.toStatus}`,
    before: existing,
    after: updated,
    requestId: params.requestId,
  });

  if (isClosing) {
    const recipients = await getLocationAndCoordinatorRecipients({
      locationIds: [existing.location_id as string],
      includeCoordinators: true,
    });
    if (existing.created_by) recipients.push(existing.created_by as string);

    await emitNotifications({
      recipientIds: recipients,
      excludeActorId: params.actor.id,
      eventKey: `task-closed:${existing.id}:v${updated.version}`,
      kind: params.toStatus === "DONE" ? "TASK_DONE" : "TASK_CANCELLED",
      title: `${params.actor.display_name} ${params.toStatus === "DONE" ? "đã hoàn thành" : "đã hủy"}: ${existing.title}`,
      body: params.resolutionNote || "Đã cập nhật trạng thái công việc.",
      targetType: "TASK",
      targetId: existing.id,
      targetUrl: `/tasks?highlight=${existing.id}`,
    });
  }

  return updated;
}

export async function addTaskToChecklist(params: {
  taskId: string;
  direction: ChecklistDirection;
  businessDate: string;
  shiftId: string;
  branchId: string;
  carryScope: "CARRY_FORWARD" | "TODAY_ONLY";
  actor: Employee;
  requestId?: string;
}) {
  const supabase = getSupabaseAdmin();

  const { data: task } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", params.taskId)
    .maybeSingle();

  if (!task) {
    throw new ApiHttpError("NOT_FOUND", "Không tìm thấy yêu cầu.", 404);
  }

  if (!task.item_id) {
    throw new ApiHttpError(
      "VALIDATION",
      "Yêu cầu này chưa gắn mặt hàng cụ thể nên không thể tự chuyển thành dòng checklist.",
      400
    );
  }

  const ensured = await ensureChecklist({
    businessDate: params.businessDate,
    branchId: params.branchId,
    shiftId: params.shiftId,
    direction: params.direction,
    actor: params.actor,
    requestId: params.requestId,
  });

  if (!ensured.checklist) {
    throw new ApiHttpError("INTERNAL", "Không thể khởi tạo danh sách checklist đích.", 500);
  }

  // Check if item already exists in target checklist; if so, link to it instead of duplicating
  let checklistItemId: string;
  const existingItem = ensured.checklist.items.find((i) => i.item_id === task.item_id);
  if (existingItem) {
    checklistItemId = existingItem.id;
  } else {
    const added = await addChecklistItem({
      checklistId: ensured.checklist.id,
      itemId: task.item_id as string,
      requestedQty: task.quantity !== null ? Number(task.quantity) : null,
      quantityMode: task.quantity !== null ? "EXACT" : "CHECK_ONLY",
      note: task.title as string,
      carryScope: params.carryScope,
      actor: params.actor,
      requestId: params.requestId,
    });
    checklistItemId = added.id as string;
  }

  const { data: updatedTask } = await supabase
    .from("tasks")
    .update({
      checklist_item_id: checklistItemId,
      business_date: params.businessDate,
      shift_id: params.shiftId,
      version: Number(task.version) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", task.id)
    .select("*")
    .single();

  await supabase.from("task_events").insert({
    task_id: task.id,
    actor_id: params.actor.id,
    event_type: "LINKED_TO_CHECKLIST",
    payload: {
      checklist_id: ensured.checklist.id,
      checklist_item_id: checklistItemId,
      direction: params.direction,
      business_date: params.businessDate,
    },
  });

  return {
    task: updatedTask,
    checklistId: ensured.checklist.id,
    checklistItemId,
  };
}

