import { z } from "zod";

export const uuidSchema = z.string().uuid("ID không hợp lệ");
export const businessDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày vận hành phải theo định dạng YYYY-MM-DD");

export const nonNegativeNumberSchema = z.number().min(0, "Số lượng không được âm");

export const itemSourceSchema = z.enum(["KITCHEN", "SUPPLIER"]);
export const directionSchema = z.enum(["OUTBOUND", "RETURN"]);
export const quantityModeSchema = z.enum(["EXACT", "CHECK_ONLY", "REMAINDER"]);
export const stepTypeSchema = z.enum(["PREPARE", "PICKUP", "RETURN"]);
export const stepStateSchema = z.enum(["PENDING", "DONE", "SHORT"]);
export const taskTypeSchema = z.enum(["REQUEST", "INCIDENT"]);
export const incidentKindSchema = z.enum(["SHORTAGE", "MISSING", "DELAY", "OTHER"]);
export const taskPrioritySchema = z.enum(["URGENT", "HIGH", "MEDIUM"]);
export const taskStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]);
export const reportTypeSchema = z.enum([
  "SHIFT_START",
  "INCIDENT_UPDATE",
  "SHIFT_END",
  "DAILY_SUMMARY",
]);

export const createItemSchema = z.object({
  name: z.string().trim().min(1, "Tên hàng là bắt buộc").max(160),
  category: z.string().trim().max(80).nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  source: itemSourceSchema.default("KITCHEN"),
  supplierName: z.string().trim().max(120).nullable().optional(),
  supplierPhone: z.string().trim().max(40).nullable().optional(),
  supplierLocation: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(500).optional().default(""),
});

export const updateItemSchema = z.object({
  name: z.string().trim().min(1, "Tên hàng là bắt buộc").max(160).optional(),
  category: z.string().trim().max(80).nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  source: itemSourceSchema.optional(),
  supplierName: z.string().trim().max(120).nullable().optional(),
  supplierPhone: z.string().trim().max(40).nullable().optional(),
  supplierLocation: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(500).optional(),
  active: z.boolean().optional(),
});

export const ensureChecklistSchema = z.object({
  businessDate: businessDateSchema,
  branchId: uuidSchema,
  shiftId: uuidSchema,
  direction: directionSchema,
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const addChecklistItemSchema = z
  .object({
    itemId: uuidSchema.optional(),
    newItem: createItemSchema.optional(),
    requestedQty: nonNegativeNumberSchema.nullable().optional(),
    quantityMode: quantityModeSchema.default("CHECK_ONLY"),
    note: z.string().trim().max(500).optional().default(""),
    carryScope: z.enum(["CARRY_FORWARD", "TODAY_ONLY"]).default("CARRY_FORWARD"),
    requestId: z.string().trim().min(1).max(120).optional(),
  })
  .refine((data) => Boolean(data.itemId || data.newItem), {
    message: "Cần chọn mặt hàng hoặc nhập thông tin mặt hàng mới",
  })
  .refine(
    (data) => data.quantityMode !== "EXACT" || data.requestedQty !== null && data.requestedQty !== undefined,
    {
      message: "Chế độ số lượng chính xác cần nhập số lượng yêu cầu",
    }
  );

export const updateChecklistItemSchema = z
  .object({
    requestedQty: nonNegativeNumberSchema.nullable().optional(),
    quantityMode: quantityModeSchema.optional(),
    note: z.string().trim().max(500).optional(),
    carryScope: z.enum(["CARRY_FORWARD", "TODAY_ONLY"]).default("CARRY_FORWARD"),
    expectedVersion: z.number().int().min(1),
    requestId: z.string().trim().min(1).max(120).optional(),
  })
  .refine(
    (data) =>
      data.quantityMode !== "EXACT" ||
      (data.requestedQty !== null && data.requestedQty !== undefined),
    {
      message: "Chế độ số lượng chính xác cần nhập số lượng yêu cầu",
    }
  );

export const deleteChecklistItemSchema = z.object({
  reason: z.string().trim().max(300).optional().default(""),
  carryScope: z.enum(["REMOVE_PERMANENT", "TODAY_ONLY"]).default("TODAY_ONLY"),
  openIncidentAction: z.enum(["KEEP_OPEN", "CANCEL_WITH_REASON"]).optional(),
  expectedVersion: z.number().int().min(1),
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const updateStepSchema = z.object({
  state: stepStateSchema,
  actualQty: nonNegativeNumberSchema.nullable().optional(),
  locationNote: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(500).optional().default(""),
  shortagePriority: taskPrioritySchema.optional().default("HIGH"),
  expectedVersion: z.number().int().min(1),
  expectedItemVersion: z.number().int().min(1).optional(),
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const createTaskSchema = z.object({
  type: taskTypeSchema,
  incidentKind: incidentKindSchema.nullable().optional(),
  title: z.string().trim().min(1, "Tiêu đề là bắt buộc").max(200),
  description: z.string().trim().max(1000).optional().default(""),
  locationId: uuidSchema,
  checklistItemId: uuidSchema.nullable().optional(),
  firstStep: stepTypeSchema.nullable().optional(),
  itemId: uuidSchema.nullable().optional(),
  quantity: nonNegativeNumberSchema.nullable().optional(),
  unit: z.string().trim().max(40).nullable().optional(),
  businessDate: businessDateSchema.nullable().optional(),
  shiftId: uuidSchema.nullable().optional(),
  priority: taskPrioritySchema.default("HIGH"),
  assigneeId: uuidSchema.nullable().optional(),
  actionPlan: z.string().trim().max(500).optional().default(""),
  etaAt: z.string().datetime({ offset: true }).nullable().optional(),
  etaOverrideReason: z.string().trim().max(300).nullable().optional(),
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).optional(),
  priority: taskPrioritySchema.optional(),
  assigneeId: uuidSchema.nullable().optional(),
  actionPlan: z.string().trim().max(500).optional(),
  etaAt: z.string().datetime({ offset: true }).nullable().optional(),
  etaOverrideReason: z.string().trim().max(300).nullable().optional(),
  expectedVersion: z.number().int().min(1),
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const transitionTaskSchema = z.object({
  toStatus: taskStatusSchema,
  resolutionNote: z.string().trim().max(1000).optional().default(""),
  allowAlternativeResolution: z.boolean().optional().default(false),
  expectedVersion: z.number().int().min(1),
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const addTaskToChecklistSchema = z.object({
  direction: directionSchema,
  businessDate: businessDateSchema,
  shiftId: uuidSchema,
  branchId: uuidSchema,
  carryScope: z.enum(["CARRY_FORWARD", "TODAY_ONLY"]).default("TODAY_ONLY"),
  requestId: z.string().trim().min(1).max(120).optional(),
});

export const markNotificationsReadSchema = z.object({
  notificationIds: z.array(uuidSchema).optional(),
  markAll: z.boolean().optional().default(false),
});

export const upsertShiftSchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().min(1, "Tên ca là bắt buộc").max(80),
  locationId: uuidSchema.nullable().optional(),
  startLocal: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Giờ bắt đầu dạng HH:MM"),
  endLocal: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Giờ kết thúc dạng HH:MM"),
  active: z.boolean().default(true),
  remindBeforeMinutes: z.number().int().min(0).max(720).nullable().optional(),
  sortOrder: z.number().int().min(0).default(0),
});

export const updateEmployeeSettingSchema = z.object({
  id: uuidSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
  active: z.boolean().optional(),
  isCoordinator: z.boolean().optional(),
  locations: z
    .array(
      z.object({
        locationId: uuidSchema,
        roleLabel: z.string().trim().max(100).default(""),
        active: z.boolean().default(true),
      })
    )
    .optional(),
});

export const inventoryMovementTypeSchema = z.enum([
  "IN_PURCHASE",
  "IN_PRODUCED",
  "STOCKTAKE",
  "OUT_USE",
  "DAMAGED",
  "THRESHOLD_SET",
]);

export const recordInventoryMovementSchema = z.object({
  itemId: uuidSchema,
  locationId: uuidSchema,
  movementType: inventoryMovementTypeSchema,
  qty: nonNegativeNumberSchema.nullable().optional(),
  minThreshold: nonNegativeNumberSchema.nullable().optional(),
  clearThreshold: z.boolean().optional().default(false),
  note: z.string().trim().max(400).optional().default(""),
  requestId: z.string().trim().min(1).max(120).optional(),
});

