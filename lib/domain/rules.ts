import { formatTimeVN } from "@/lib/time/vietnam";
import type {
  ChecklistItemView,
  ReportType,
  StepState,
  TaskPriority,
  TaskView,
} from "./types";

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  URGENT: "Khẩn cấp",
  HIGH: "Cao",
  MEDIUM: "Trung bình",
};

export const STEP_STATE_LABELS: Record<StepState, string> = {
  PENDING: "Chưa kiểm tra",
  DONE: "Đủ / Xong",
  SHORT: "Thiếu",
  "N/A": "Không áp dụng",
};

/**
 * Shortage quantity = max(requested - actual, 0) when both are provided.
 */
export function computeShortageQty(
  requestedQty: number | null | undefined,
  actualQty: number | null | undefined
): number | null {
  if (requestedQty == null || actualQty == null) return null;
  const diff = Number((requestedQty - actualQty).toFixed(3));
  return diff > 0 ? diff : 0;
}

/**
 * Formats a Vietnamese phone number for `tel:` href if valid (at least 8 digits).
 * Returns null if missing or invalid. Never fabricates phone numbers.
 */
export function formatTelHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, "");
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (digitsOnly.length < 8 || digitsOnly.length > 15) return null;
  return `tel:${cleaned}`;
}

export interface BranchChecklistMetrics {
  hasOutboundChecklist: boolean;
  hasReturnChecklist: boolean;
  totalOutbound: number;
  kitchenTotal: number;
  preparedDone: number;
  preparedShort: number;
  pickupDone: number;
  pickupShort: number;
  pickupPending: number;
  shortageCount: number;
  uncheckedCount: number;
  returnTotal: number;
  returnDone: number;
  returnShort: number;
  returnPending: number;
  statusLabel:
    | "Không có danh sách"
    | "Không có mục cần kiểm tra"
    | "Có đồ thiếu"
    | "Đã lấy đủ đồ"
    | "Đang chuẩn bị"
    | "Chưa kiểm tra";
}

/**
 * Computes dashboard & report metrics from the exact same checklist items.
 * Rules from Section 8.1:
 * - Prepared denominator counts ONLY KITCHEN items.
 * - Pickup denominator counts ALL outbound items (KITCHEN + SUPPLIER).
 * - Empty checklist is NOT 100% done -> "Không có mục cần kiểm tra".
 * - Never infers "Đã mở bán".
 * - Distinguishes shortage (SHORT) vs unchecked (PENDING).
 */
export function computeBranchMetrics(params: {
  outboundItems: ChecklistItemView[] | null;
  returnItems: ChecklistItemView[] | null;
}): BranchChecklistMetrics {
  const hasOutboundChecklist = params.outboundItems !== null;
  const hasReturnChecklist = params.returnItems !== null;
  const out = (params.outboundItems ?? []).filter((i) => !i.removed_at);
  const ret = (params.returnItems ?? []).filter((i) => !i.removed_at);

  const kitchenItems = out.filter((i) => i.source_snapshot === "KITCHEN");
  const preparedDone = kitchenItems.filter((i) => i.steps.PREPARE?.state === "DONE").length;
  const preparedShort = kitchenItems.filter((i) => i.steps.PREPARE?.state === "SHORT").length;

  const pickupDone = out.filter((i) => i.steps.PICKUP?.state === "DONE").length;
  const pickupShort = out.filter((i) => i.steps.PICKUP?.state === "SHORT").length;
  const pickupPending = out.filter(
    (i) => !i.steps.PICKUP || i.steps.PICKUP.state === "PENDING"
  ).length;

  // Count items with any shortage on outbound (PREPARE or PICKUP) without double counting same item
  const shortageCount = out.filter(
    (i) => i.steps.PREPARE?.state === "SHORT" || i.steps.PICKUP?.state === "SHORT"
  ).length;

  const uncheckedCount = pickupPending;

  const returnDone = ret.filter((i) => i.steps.RETURN?.state === "DONE").length;
  const returnShort = ret.filter((i) => i.steps.RETURN?.state === "SHORT").length;
  const returnPending = ret.filter(
    (i) => !i.steps.RETURN || i.steps.RETURN.state === "PENDING"
  ).length;

  let statusLabel: BranchChecklistMetrics["statusLabel"];
  if (!hasOutboundChecklist) {
    statusLabel = "Không có danh sách";
  } else if (out.length === 0) {
    statusLabel = "Không có mục cần kiểm tra";
  } else if (shortageCount > 0) {
    statusLabel = "Có đồ thiếu";
  } else if (pickupDone === out.length) {
    statusLabel = "Đã lấy đủ đồ";
  } else if (preparedDone > 0 || pickupDone > 0) {
    statusLabel = "Đang chuẩn bị";
  } else {
    statusLabel = "Chưa kiểm tra";
  }

  return {
    hasOutboundChecklist,
    hasReturnChecklist,
    totalOutbound: out.length,
    kitchenTotal: kitchenItems.length,
    preparedDone,
    preparedShort,
    pickupDone,
    pickupShort,
    pickupPending,
    shortageCount,
    uncheckedCount,
    returnTotal: ret.length,
    returnDone,
    returnShort,
    returnPending,
    statusLabel,
  };
}

/**
 * Evaluates derived overdue status & ETA-vs-policy warning (Section 7.1 & 12.5).
 */
export function evaluateTaskTiming(
  task: Pick<TaskView, "status" | "policy_deadline_at" | "eta_at">,
  now: Date = new Date()
): {
  isOverdue: boolean;
  overdueReason: string | null;
  etaExceedsPolicy: boolean;
} {
  const etaExceedsPolicy = Boolean(
    task.eta_at &&
      task.policy_deadline_at &&
      new Date(task.eta_at).getTime() > new Date(task.policy_deadline_at).getTime()
  );

  if (task.status === "DONE" || task.status === "CANCELLED") {
    return { isOverdue: false, overdueReason: null, etaExceedsPolicy };
  }

  const nowMs = now.getTime();
  const overPolicy = Boolean(
    task.policy_deadline_at && nowMs > new Date(task.policy_deadline_at).getTime()
  );
  const overEta = Boolean(task.eta_at && nowMs > new Date(task.eta_at).getTime());

  if (overPolicy && overEta) {
    return {
      isOverdue: true,
      overdueReason: "Quá hạn ca & quá ETA dự kiến",
      etaExceedsPolicy,
    };
  }
  if (overPolicy) {
    return {
      isOverdue: true,
      overdueReason: "Quá hạn nghiệp vụ theo ca",
      etaExceedsPolicy,
    };
  }
  if (overEta) {
    return {
      isOverdue: true,
      overdueReason: "Quá thời gian dự kiến (ETA)",
      etaExceedsPolicy,
    };
  }

  return { isOverdue: false, overdueReason: null, etaExceedsPolicy };
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
};

/**
 * Section 7.2 sorting:
 * 1. URGENT unfinished
 * 2. Overdue unfinished
 * 3. Remaining priority (HIGH -> MEDIUM)
 * 4. Earliest deadline (eta_at or policy_deadline_at)
 * 5. Completed/Cancelled at the bottom
 */
export function sortTasksByPriority(tasks: TaskView[], now: Date = new Date()): TaskView[] {
  return [...tasks].sort((a, b) => {
    const aClosed = a.status === "DONE" || a.status === "CANCELLED" ? 1 : 0;
    const bClosed = b.status === "DONE" || b.status === "CANCELLED" ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;

    const aUrgent = a.priority === "URGENT" && !aClosed ? 0 : 1;
    const bUrgent = b.priority === "URGENT" && !bClosed ? 0 : 1;
    if (aUrgent !== bUrgent) return aUrgent - bUrgent;

    const aOver = evaluateTaskTiming(a, now).isOverdue ? 0 : 1;
    const bOver = evaluateTaskTiming(b, now).isOverdue ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;

    if (PRIORITY_WEIGHT[a.priority] !== PRIORITY_WEIGHT[b.priority]) {
      return PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    }

    const aDeadline = a.eta_at ?? a.policy_deadline_at;
    const bDeadline = b.eta_at ?? b.policy_deadline_at;
    if (aDeadline && bDeadline) {
      return new Date(aDeadline).getTime() - new Date(bDeadline).getTime();
    }
    if (aDeadline) return -1;
    if (bDeadline) return 1;

    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export interface BranchReportSection {
  branchName: string;
  responsibleNames: string[];
  metrics: BranchChecklistMetrics;
}

export interface ShiftReportBlock {
  shiftName: string;
  branches: BranchReportSection[];
}

/**
 * Generates Vietnamese Zalo report text with real newlines (Section 8.3).
 * - Only renders sections that have data.
 * - Distinguishes shortage vs unchecked.
 * - Uses actual assigned staff names (never hardcoded).
 * - Daily summary groups by shift and deduplicates ongoing tasks.
 */
export function generateZaloReportText(params: {
  reportType: ReportType;
  businessDate: string;
  generatedAt: Date;
  shiftName?: string | null;
  shiftBlocks: ShiftReportBlock[];
  tasks: TaskView[];
}): string {
  const { reportType, businessDate, generatedAt, shiftName, shiftBlocks, tasks } = params;
  const timeStr = formatTimeVN(generatedAt);

  const typeTitleMap: Record<ReportType, string> = {
    SHIFT_START: `BÁO CÁO VẬN HÀNH LÕI – ${shiftName ? shiftName.toUpperCase() : "ĐẦU CA"} | ${timeStr}`,
    INCIDENT_UPDATE: `BÁO CÁO PHÁT SINH LÕI – ${shiftName ? shiftName.toUpperCase() : businessDate} | ${timeStr}`,
    SHIFT_END: `BÁO CÁO CUỐI CA LÕI – ${shiftName ? shiftName.toUpperCase() : businessDate} | ${timeStr}`,
    DAILY_SUMMARY: `BÁO CÁO TỔNG HỢP NGÀY LÕI – ${businessDate} | ${timeStr}`,
  };

  const lines: string[] = [typeTitleMap[reportType]];

  if (reportType === "DAILY_SUMMARY") {
    for (const block of shiftBlocks) {
      const activeBranches = block.branches.filter(
        (b) => b.metrics.hasOutboundChecklist || b.metrics.hasReturnChecklist
      );
      if (activeBranches.length === 0) continue;

      lines.push("", `=== ${block.shiftName.toUpperCase()} ===`);
      for (const br of activeBranches) {
        appendBranchLines(lines, br, true);
      }
    }
  } else {
    const firstBlock = shiftBlocks[0];
    if (firstBlock) {
      for (const br of firstBlock.branches) {
        appendBranchLines(lines, br, reportType === "SHIFT_END");
      }
    }
  }

  // Deduplicate tasks by id (so daily summary never double-counts multi-shift tasks)
  const uniqueOpenTasks = Array.from(
    new Map(
      tasks
        .filter((t) => t.status === "OPEN" || t.status === "IN_PROGRESS")
        .map((t) => [t.id, t])
    ).values()
  );

  const urgentTasks = uniqueOpenTasks.filter((t) => t.priority === "URGENT");
  const highTasks = uniqueOpenTasks.filter((t) => t.priority === "HIGH");
  const mediumTasks = uniqueOpenTasks.filter((t) => t.priority === "MEDIUM");

  if (urgentTasks.length > 0) {
    lines.push("", "KHẨN CẤP");
    for (const t of urgentTasks) {
      lines.push(`- ${formatTaskBullet(t)}`);
    }
  }

  if (highTasks.length > 0) {
    lines.push("", "CẦN XỬ LÝ TRONG CA");
    for (const t of highTasks) {
      lines.push(`- ${formatTaskBullet(t)}`);
    }
  }

  if (mediumTasks.length > 0) {
    lines.push("", "CA TIẾP THEO");
    for (const t of mediumTasks) {
      lines.push(`- ${formatTaskBullet(t)}`);
    }
  }

  if (lines.length === 1) {
    lines.push("", "Chưa có dữ liệu danh sách hoặc vấn đề phát sinh.");
  }

  return lines.join("\n");
}

function appendBranchLines(
  lines: string[],
  branch: BranchReportSection,
  includeReturn: boolean
) {
  const who =
    branch.responsibleNames.length > 0
      ? branch.responsibleNames.join(", ")
      : "Chưa phân công";
  lines.push("", `${branch.branchName.toUpperCase()} – ${who}`);

  const m = branch.metrics;
  if (!m.hasOutboundChecklist) {
    lines.push("- Mang đi: Không có danh sách.");
  } else if (m.totalOutbound === 0) {
    lines.push("- Mang đi: Không có mục cần kiểm tra.");
  } else if (m.pickupDone === m.totalOutbound && m.shortageCount === 0) {
    lines.push(`- Đã lấy đủ ${m.pickupDone}/${m.totalOutbound} mặt hàng.`);
  } else {
    const parts: string[] = [
      `Đã lấy đủ ${m.pickupDone}/${m.totalOutbound} mặt hàng`,
    ];
    if (m.kitchenTotal > 0) {
      parts.push(`bếp đã soạn ${m.preparedDone}/${m.kitchenTotal}`);
    }
    if (m.shortageCount > 0) {
      parts.push(`thiếu ${m.shortageCount}`);
    }
    if (m.uncheckedCount > 0) {
      parts.push(`chưa kiểm tra ${m.uncheckedCount}`);
    }
    lines.push(`- ${parts.join("; ")}.`);
  }

  if (includeReturn && m.hasReturnChecklist) {
    if (m.returnTotal === 0) {
      lines.push("- Đem về: Không có mục cần kiểm tra.");
    } else if (m.returnDone === m.returnTotal && m.returnShort === 0) {
      lines.push(`- Đem về: Đã xác nhận đủ ${m.returnDone}/${m.returnTotal} mục.`);
    } else {
      const rParts: string[] = [`Đem về: Đã xác nhận ${m.returnDone}/${m.returnTotal}`];
      if (m.returnShort > 0) rParts.push(`thiếu ${m.returnShort}`);
      if (m.returnPending > 0) rParts.push(`chưa kiểm tra ${m.returnPending}`);
      lines.push(`- ${rParts.join("; ")}.`);
    }
  }
}

function formatTaskBullet(t: TaskView): string {
  const assignee = t.assignee_name ? `${t.assignee_name} xử lý` : "chưa phân công";
  const eta = t.eta_at ? `, dự kiến ${formatTimeVN(t.eta_at)}` : "";
  const plan = t.action_plan ? ` (${t.action_plan})` : "";
  return `${t.title} – ${assignee}${eta}${plan}.`;
}

