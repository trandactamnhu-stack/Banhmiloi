export type LocationType = "KITCHEN" | "BRANCH";
export type ItemSource = "KITCHEN" | "SUPPLIER";
export type ChecklistDirection = "OUTBOUND" | "RETURN";
export type QuantityMode = "EXACT" | "CHECK_ONLY" | "REMAINDER";
export type StepType = "PREPARE" | "PICKUP" | "RETURN";
export type StepState = "PENDING" | "DONE" | "SHORT" | "N/A";
export type PositionContext = "PREPARE" | "RETURN";
export type TaskType = "REQUEST" | "INCIDENT";
export type IncidentKind = "SHORTAGE" | "MISSING" | "DELAY" | "OTHER";
export type TaskPriority = "URGENT" | "HIGH" | "MEDIUM";
export type TaskStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED";
export type ReportType = "SHIFT_START" | "INCIDENT_UPDATE" | "SHIFT_END" | "DAILY_SUMMARY";

export interface Employee {
  id: string;
  display_name: string;
  active: boolean;
  is_coordinator: boolean;
  created_at: string;
}

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  active: boolean;
}

export interface EmployeeLocation {
  id: string;
  employee_id: string;
  location_id: string;
  role_label: string;
  active: boolean;
}

export interface ShiftSchedule {
  id: string;
  name: string;
  location_id: string | null;
  start_local: string;
  end_local: string;
  active: boolean;
  weekdays: number[] | null;
  timezone: string;
  remind_before_minutes: number | null;
  sort_order: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  category: string | null;
  unit: string | null;
  source: ItemSource;
  supplier_name: string | null;
  supplier_phone: string | null;
  supplier_location: string | null;
  note: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PositionMemory {
  id: string;
  item_id: string;
  branch_id: string;
  context: PositionContext;
  location_note: string;
  observed_by: string | null;
  observed_by_name?: string | null;
  observed_at: string;
  source_step_id: string | null;
}

export interface ChecklistStep {
  id: string;
  checklist_item_id: string;
  step: StepType;
  state: StepState;
  actual_qty: number | null;
  location_note: string | null;
  note: string;
  exception_flag: string | null;
  confirmed_by: string | null;
  confirmed_by_name?: string | null;
  confirmed_at: string | null;
  version: number;
  updated_at: string;
}

export interface ChecklistItemView {
  id: string;
  checklist_id: string;
  item_id: string;
  name_snapshot: string;
  category?: string | null;
  unit_snapshot: string | null;
  source_snapshot: ItemSource;
  requested_qty: number | null;
  quantity_mode: QuantityMode;
  note: string;
  sort_order: number;
  carry_forward: boolean;
  needs_recheck: boolean;
  removed_at: string | null;
  version: number;
  steps: {
    PREPARE: ChecklistStep | null;
    PICKUP: ChecklistStep | null;
    RETURN: ChecklistStep | null;
  };
  supplier?: {
    name: string | null;
    phone: string | null;
    location: string | null;
  } | null;
  suggested_position?: PositionMemory | null;
  open_shortage_task_id?: string | null;
}

export interface ChecklistView {
  id: string;
  business_date: string;
  shift_id: string;
  branch_id: string;
  direction: ChecklistDirection;
  copied_from_id: string | null;
  created_at: string;
  items: ChecklistItemView[];
}

export interface TaskView {
  id: string;
  type: TaskType;
  incident_kind: IncidentKind | null;
  title: string;
  description: string;
  location_id: string;
  location_name?: string;
  checklist_item_id: string | null;
  first_step: StepType | null;
  item_id: string | null;
  item_name?: string | null;
  quantity: number | null;
  unit: string | null;
  business_date: string | null;
  shift_id: string | null;
  shift_name?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  created_by: string;
  created_by_name?: string;
  assignee_id: string | null;
  assignee_name?: string | null;
  action_plan: string;
  created_at: string;
  policy_deadline_at: string | null;
  eta_at: string | null;
  eta_override_reason: string | null;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  version: number;
  updated_at: string;
  // Derived fields
  is_overdue?: boolean;
  overdue_reason?: string | null;
  eta_exceeds_policy?: boolean;
}

