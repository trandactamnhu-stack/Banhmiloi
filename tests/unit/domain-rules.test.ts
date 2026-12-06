import { describe, expect, it } from "vitest";
import {
  computeBranchMetrics,
  computeShortageQty,
  evaluateTaskTiming,
  formatTelHref,
  generateZaloReportText,
  sortTasksByPriority,
} from "@/lib/domain/rules";
import { computePolicyDeadline } from "@/lib/time/vietnam";
import {
  addChecklistItemSchema,
  createItemSchema,
  updateStepSchema,
} from "@/lib/validation/schemas";
import type { ChecklistItemView, TaskView } from "@/lib/domain/types";

function makeItem(overrides: Partial<ChecklistItemView>): ChecklistItemView {
  return {
    id: "item-1",
    checklist_id: "cl-1",
    item_id: "cat-1",
    name_snapshot: "Thịt nướng",
    unit_snapshot: "kg",
    source_snapshot: "KITCHEN",
    requested_qty: 3,
    quantity_mode: "EXACT",
    note: "",
    sort_order: 1,
    carry_forward: true,
    needs_recheck: false,
    removed_at: null,
    version: 1,
    steps: {
      PREPARE: {
        id: "s-prep",
        checklist_item_id: "item-1",
        step: "PREPARE",
        state: "PENDING",
        actual_qty: null,
        location_note: null,
        note: "",
        exception_flag: null,
        confirmed_by: null,
        confirmed_at: null,
        version: 1,
        updated_at: "2026-12-04T00:00:00Z",
      },
      PICKUP: {
        id: "s-pick",
        checklist_item_id: "item-1",
        step: "PICKUP",
        state: "PENDING",
        actual_qty: null,
        location_note: null,
        note: "",
        exception_flag: null,
        confirmed_by: null,
        confirmed_at: null,
        version: 1,
        updated_at: "2026-12-04T00:00:00Z",
      },
      RETURN: null,
    },
    ...overrides,
  };
}

describe("Domain Rules — Shortage & Phone", () => {
  it("computes shortage as max(requested - actual, 0)", () => {
    expect(computeShortageQty(3, 2)).toBe(1);
    expect(computeShortageQty(3, 3)).toBe(0);
    expect(computeShortageQty(3, 4)).toBe(0);
    expect(computeShortageQty(null, 2)).toBeNull();
    expect(computeShortageQty(3, null)).toBeNull();
  });

  it("formats valid phone numbers for tel: and rejects empty/invalid", () => {
    expect(formatTelHref("0901 234 567")).toBe("tel:0901234567");
    expect(formatTelHref("+84 901-234-567")).toBe("tel:+84901234567");
    expect(formatTelHref("")).toBeNull();
    expect(formatTelHref(null)).toBeNull();
    expect(formatTelHref("123")).toBeNull();
  });
});

describe("Domain Rules — Branch Checklist Metrics", () => {
  it("does NOT treat empty checklist as 100% completed", () => {
    const empty = computeBranchMetrics({ outboundItems: [], returnItems: [] });
    expect(empty.statusLabel).toBe("Không có mục cần kiểm tra");
    expect(empty.totalOutbound).toBe(0);

    const missing = computeBranchMetrics({ outboundItems: null, returnItems: null });
    expect(missing.statusLabel).toBe("Không có danh sách");
  });

  it("counts kitchen denominator for PREPARE and all items for PICKUP", () => {
    const kitchenDone = makeItem({
      id: "i1",
      source_snapshot: "KITCHEN",
      steps: {
        PREPARE: {
          id: "p1",
          checklist_item_id: "i1",
          step: "PREPARE",
          state: "DONE",
          actual_qty: 3,
          location_note: "Thùng xanh",
          note: "",
          exception_flag: null,
          confirmed_by: "u1",
          confirmed_at: "2026-12-04T00:00:00Z",
          version: 2,
          updated_at: "2026-12-04T00:00:00Z",
        },
        PICKUP: {
          id: "pk1",
          checklist_item_id: "i1",
          step: "PICKUP",
          state: "DONE",
          actual_qty: 3,
          location_note: null,
          note: "",
          exception_flag: null,
          confirmed_by: "u2",
          confirmed_at: "2026-12-04T00:05:00Z",
          version: 2,
          updated_at: "2026-12-04T00:05:00Z",
        },
        RETURN: null,
      },
    });

    const supplierDone = makeItem({
      id: "i2",
      name_snapshot: "Bánh mì",
      source_snapshot: "SUPPLIER",
      steps: {
        PREPARE: null,
        PICKUP: {
          id: "pk2",
          checklist_item_id: "i2",
          step: "PICKUP",
          state: "DONE",
          actual_qty: 60,
          location_note: null,
          note: "",
          exception_flag: null,
          confirmed_by: "u2",
          confirmed_at: "2026-12-04T00:06:00Z",
          version: 2,
          updated_at: "2026-12-04T00:06:00Z",
        },
        RETURN: null,
      },
    });

    const m = computeBranchMetrics({
      outboundItems: [kitchenDone, supplierDone],
      returnItems: null,
    });
    expect(m.kitchenTotal).toBe(1);
    expect(m.preparedDone).toBe(1);
    expect(m.totalOutbound).toBe(2);
    expect(m.pickupDone).toBe(2);
    expect(m.shortageCount).toBe(0);
    expect(m.uncheckedCount).toBe(0);
    expect(m.statusLabel).toBe("Đã lấy đủ đồ");
  });

  it("distinguishes shortage vs unchecked", () => {
    const shortItem = makeItem({
      id: "i1",
      steps: {
        PREPARE: {
          id: "p1",
          checklist_item_id: "i1",
          step: "PREPARE",
          state: "SHORT",
          actual_qty: 1,
          location_note: null,
          note: "Thiếu 1 chai",
          exception_flag: null,
          confirmed_by: "u1",
          confirmed_at: "2026-12-04T00:00:00Z",
          version: 2,
          updated_at: "2026-12-04T00:00:00Z",
        },
        PICKUP: {
          id: "pk1",
          checklist_item_id: "i1",
          step: "PICKUP",
          state: "PENDING",
          actual_qty: null,
          location_note: null,
          note: "",
          exception_flag: null,
          confirmed_by: null,
          confirmed_at: null,
          version: 1,
          updated_at: "2026-12-04T00:00:00Z",
        },
        RETURN: null,
      },
    });

    const m = computeBranchMetrics({ outboundItems: [shortItem], returnItems: null });
    expect(m.shortageCount).toBe(1);
    expect(m.uncheckedCount).toBe(1);
    expect(m.statusLabel).toBe("Có đồ thiếu");
  });
});

describe("Domain Rules — Policy Deadlines & Task Sorting", () => {
  const shifts = [
    { id: "s1", name: "Ca sáng", start_local: "05:30:00", end_local: "11:00:00", active: true, sort_order: 1 },
    { id: "s2", name: "Ca chiều", start_local: "14:30:00", end_local: "20:30:00", active: true, sort_order: 2 },
  ];

  it("never assigns fake minute SLA to URGENT; HIGH -> end of shift; MEDIUM -> start of next shift", () => {
    expect(
      computePolicyDeadline({ priority: "URGENT", businessDate: "2026-12-04", shiftId: "s1", shifts })
    ).toBeNull();

    expect(
      computePolicyDeadline({ priority: "HIGH", businessDate: "2026-12-04", shiftId: "s1", shifts })
    ).toBe("2026-12-04T04:00:00.000Z"); // 11:00 +07:00

    expect(
      computePolicyDeadline({ priority: "MEDIUM", businessDate: "2026-12-04", shiftId: "s1", shifts })
    ).toBe("2026-12-04T07:30:00.000Z"); // 14:30 +07:00

    // Last shift of day MEDIUM wraps to next day's first shift
    expect(
      computePolicyDeadline({ priority: "MEDIUM", businessDate: "2026-12-04", shiftId: "s2", shifts })
    ).toBe("2026-12-04T22:30:00.000Z"); // 2026-12-05 05:30 +07:00
  });

  it("flags overdue and ETA exceeding policy deadline", () => {
    const now = new Date("2026-12-04T05:00:00.000Z");
    const timing = evaluateTaskTiming(
      {
        status: "OPEN",
        policy_deadline_at: "2026-12-04T04:00:00.000Z",
        eta_at: "2026-12-04T06:00:00.000Z",
      },
      now
    );
    expect(timing.isOverdue).toBe(true);
    expect(timing.etaExceedsPolicy).toBe(true);
  });

  it("sorts URGENT -> overdue -> HIGH -> MEDIUM -> closed", () => {
    const base: TaskView = {
      id: "t1",
      type: "REQUEST",
      incident_kind: null,
      title: "Test",
      description: "",
      location_id: "l1",
      checklist_item_id: null,
      first_step: null,
      item_id: null,
      quantity: null,
      unit: null,
      business_date: "2026-12-04",
      shift_id: "s1",
      priority: "MEDIUM",
      status: "OPEN",
      created_by: "u1",
      assignee_id: null,
      action_plan: "",
      created_at: "2026-12-04T01:00:00Z",
      policy_deadline_at: null,
      eta_at: null,
      eta_override_reason: null,
      resolution_note: null,
      resolved_by: null,
      resolved_at: null,
      version: 1,
      updated_at: "2026-12-04T01:00:00Z",
    };

    const sorted = sortTasksByPriority(
      [
        { ...base, id: "done", priority: "URGENT", status: "DONE" },
        { ...base, id: "med", priority: "MEDIUM" },
        { ...base, id: "overdue", priority: "MEDIUM", policy_deadline_at: "2026-12-04T00:00:00Z" },
        { ...base, id: "urgent", priority: "URGENT" },
      ],
      new Date("2026-12-04T02:00:00Z")
    );

    expect(sorted.map((t) => t.id)).toEqual(["urgent", "overdue", "med", "done"]);
  });
});

describe("Domain Rules — Zalo Report Generator", () => {
  it("generates readable Vietnamese report with real newlines and deduplicated tasks", () => {
    const task: TaskView = {
      id: "t-urgent",
      type: "INCIDENT",
      incident_kind: "SHORTAGE",
      title: "Thiếu 1 kg thịt nướng",
      description: "",
      location_id: "l1",
      checklist_item_id: null,
      first_step: "PICKUP",
      item_id: null,
      quantity: 1,
      unit: "kg",
      business_date: "2026-12-04",
      shift_id: "s1",
      priority: "URGENT",
      status: "OPEN",
      created_by: "u1",
      assignee_id: "u2",
      assignee_name: "Sang",
      action_plan: "",
      created_at: "2026-12-04T01:00:00Z",
      policy_deadline_at: null,
      eta_at: "2026-12-03T23:00:00.000Z", // 06:00 VN
      eta_override_reason: null,
      resolution_note: null,
      resolved_by: null,
      resolved_at: null,
      version: 1,
      updated_at: "2026-12-04T01:00:00Z",
    };

    const text = generateZaloReportText({
      reportType: "DAILY_SUMMARY",
      businessDate: "2026-12-04",
      generatedAt: new Date("2026-12-03T22:30:00.000Z"),
      shiftBlocks: [
        {
          shiftName: "Ca sáng",
          branches: [
            {
              branchName: "Phước Hải",
              responsibleNames: ["Hoàng"],
              metrics: {
                hasOutboundChecklist: true,
                hasReturnChecklist: false,
                totalOutbound: 6,
                kitchenTotal: 4,
                preparedDone: 4,
                preparedShort: 0,
                pickupDone: 6,
                pickupShort: 0,
                pickupPending: 0,
                shortageCount: 0,
                uncheckedCount: 0,
                returnTotal: 0,
                returnDone: 0,
                returnShort: 0,
                returnPending: 0,
                statusLabel: "Đã lấy đủ đồ",
              },
            },
          ],
        },
      ],
      tasks: [task, task], // duplicate input should be deduplicated
    });

    expect(text).toContain("BÁO CÁO TỔNG HỢP NGÀY LÕI");
    expect(text).toContain("PHƯỚC HẢI – Hoàng");
    expect(text).toContain("Đã lấy đủ 6/6 mặt hàng.");
    expect(text).toContain("KHẨN CẤP");
    expect(text.match(/Thiếu 1 kg thịt nướng/g)?.length).toBe(1);
    expect(text).not.toContain("CA TIẾP THEO"); // empty section omitted
  });
});

describe("Validation Schemas", () => {
  it("requires requestedQty when quantityMode is EXACT and allows null for CHECK_ONLY/REMAINDER", () => {
    expect(
      addChecklistItemSchema.safeParse({
        itemId: "44444444-4444-4444-8444-444444444401",
        quantityMode: "EXACT",
        requestedQty: null,
      }).success
    ).toBe(false);

    expect(
      addChecklistItemSchema.safeParse({
        itemId: "44444444-4444-4444-8444-444444444401",
        quantityMode: "REMAINDER",
        requestedQty: null,
      }).success
    ).toBe(true);
  });

  it("rejects negative quantities", () => {
    expect(
      updateStepSchema.safeParse({
        state: "DONE",
        actualQty: -1,
        expectedVersion: 1,
      }).success
    ).toBe(false);
  });

  it("requires item name when creating catalog item", () => {
    expect(createItemSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(createItemSchema.safeParse({ name: "Thịt nướng", source: "KITCHEN" }).success).toBe(true);
  });
});

