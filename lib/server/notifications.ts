import { getSupabaseAdmin } from "./supabase";

export interface NotificationInput {
  recipientIds: string[];
  excludeActorId?: string | null;
  eventKey: string;
  kind: string;
  title: string;
  body: string;
  targetType: "CHECKLIST" | "TASK" | "CATALOG" | "DASHBOARD";
  targetId?: string | null;
  targetUrl: string;
}

/**
 * Inserts deduplicated notifications ONLY for active employees.
 * Excludes the actor who triggered routine events (Section 8.2).
 */
export async function emitNotifications(input: NotificationInput): Promise<void> {
  const supabase = getSupabaseAdmin();

  const candidateIds = Array.from(
    new Set(
      input.recipientIds.filter(
        (id) => Boolean(id) && (!input.excludeActorId || id !== input.excludeActorId)
      )
    )
  );

  if (candidateIds.length === 0) return;

  // Verify only active employees receive notifications (Section 8.2)
  const { data: activeEmployees } = await supabase
    .from("employees")
    .select("id")
    .in("id", candidateIds)
    .eq("active", true);

  const activeIds = (activeEmployees ?? []).map((e) => e.id as string);
  if (activeIds.length === 0) return;

  const rows = activeIds.map((recipientId) => ({
    recipient_id: recipientId,
    event_key: input.eventKey,
    kind: input.kind,
    title: input.title,
    body: input.body,
    target_type: input.targetType,
    target_id: input.targetId ?? null,
    target_url: input.targetUrl,
  }));

  await supabase
    .from("notifications")
    .upsert(rows, { onConflict: "recipient_id,event_key", ignoreDuplicates: true });
}

/**
 * Finds active employees linked to given location IDs plus active coordinators (e.g. Như).
 */
export async function getLocationAndCoordinatorRecipients(params: {
  locationIds: string[];
  includeCoordinators?: boolean;
  includeKitchen?: boolean;
}): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  const ids = new Set<string>();

  const locIds = [...params.locationIds];
  if (params.includeKitchen) {
    const { data: kitchens } = await supabase
      .from("locations")
      .select("id")
      .eq("type", "KITCHEN")
      .eq("active", true);
    for (const k of kitchens ?? []) {
      locIds.push(k.id as string);
    }
  }

  if (locIds.length > 0) {
    const { data: empLocs } = await supabase
      .from("employee_locations")
      .select("employee_id")
      .in("location_id", locIds)
      .eq("active", true);
    for (const row of empLocs ?? []) {
      ids.add(row.employee_id as string);
    }
  }

  if (params.includeCoordinators !== false) {
    const { data: coords } = await supabase
      .from("employees")
      .select("id")
      .eq("active", true)
      .eq("is_coordinator", true);
    for (const c of coords ?? []) {
      ids.add(c.id as string);
    }
  }

  return Array.from(ids);
}

/**
 * Writes an append-only audit entry into activity_logs.
 */
export async function writeActivityLog(params: {
  actorId: string | null;
  entityType: string;
  entityId: string;
  action: string;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  await supabase.from("activity_logs").insert({
    actor_id: params.actorId,
    entity_type: params.entityType,
    entity_id: params.entityId,
    action: params.action,
    before: params.before ?? null,
    after: params.after ?? null,
    request_id: params.requestId ?? null,
  });
}

/**
 * Generates idempotent due-soon / overdue notifications for open tasks on read/refetch (Section 12.5).
 */
export async function syncTaskDeadlineNotifications(): Promise<void> {
  const supabase = getSupabaseAdmin();
  const now = new Date();

  const { data: openTasks } = await supabase
    .from("tasks")
    .select("id, title, priority, status, assignee_id, policy_deadline_at, eta_at, shift_id")
    .in("status", ["OPEN", "IN_PROGRESS"]);

  if (!openTasks || openTasks.length === 0) return;

  const { data: shifts } = await supabase
    .from("shift_schedules")
    .select("id, remind_before_minutes");
  const shiftMap = new Map(
    (shifts ?? []).map((s) => [s.id as string, s.remind_before_minutes as number | null])
  );

  const { data: coords } = await supabase
    .from("employees")
    .select("id")
    .eq("active", true)
    .eq("is_coordinator", true);
  const coordIds = (coords ?? []).map((c) => c.id as string);

  for (const t of openTasks) {
    const deadlineIso = (t.eta_at as string | null) ?? (t.policy_deadline_at as string | null);
    if (!deadlineIso) continue;
    const deadlineMs = new Date(deadlineIso).getTime();
    const diffMinutes = (deadlineMs - now.getTime()) / 60000;

    const recipients = [...coordIds];
    if (t.assignee_id) recipients.push(t.assignee_id as string);

    if (diffMinutes < 0) {
      await emitNotifications({
        recipientIds: recipients,
        eventKey: `task-overdue:${t.id}:${deadlineIso}`,
        kind: "TASK_OVERDUE",
        title: `Quá hạn: ${t.title}`,
        body: "Công việc đã quá thời hạn xử lý hoặc ETA dự kiến.",
        targetType: "TASK",
        targetId: t.id as string,
        targetUrl: `/tasks?highlight=${t.id}`,
      });
    } else {
      const remindMin = t.shift_id ? shiftMap.get(t.shift_id as string) ?? null : null;
      if (remindMin !== null && diffMinutes <= remindMin) {
        await emitNotifications({
          recipientIds: recipients,
          eventKey: `task-due-soon:${t.id}:${deadlineIso}`,
          kind: "TASK_DUE_SOON",
          title: `Sắp đến hạn: ${t.title}`,
          body: `Còn khoảng ${Math.max(1, Math.ceil(diffMinutes))} phút tới hạn.`,
          targetType: "TASK",
          targetId: t.id as string,
          targetUrl: `/tasks?highlight=${t.id}`,
        });
      }
    }
  }
}

