import { getSupabaseAdmin } from "@/lib/server/supabase";
import { loadChecklistView } from "./checklists";
import { listTasks } from "./tasks";
import {
  computeBranchMetrics,
  generateZaloReportText,
  type BranchChecklistMetrics,
  type ShiftReportBlock,
} from "@/lib/domain/rules";
import type { ReportType, TaskView } from "@/lib/domain/types";

export interface DashboardBranchSummary {
  branchId: string;
  branchName: string;
  responsibleNames: string[];
  metrics: BranchChecklistMetrics;
  openTasksCount: number;
  urgentTasksCount: number;
  overdueTasksCount: number;
}

export async function getDashboardSummary(params: {
  businessDate: string;
  shiftId: string;
}) {
  const supabase = getSupabaseAdmin();

  const [branchesRes, empLocsRes, empsRes, openTasks] = await Promise.all([
    supabase
      .from("locations")
      .select("id, name, type, active")
      .eq("type", "BRANCH")
      .eq("active", true)
      .order("name", { ascending: true }),
    supabase
      .from("employee_locations")
      .select("employee_id, location_id, active")
      .eq("active", true),
    supabase.from("employees").select("id, display_name, active, is_coordinator").eq("active", true),
    listTasks({ includeClosed: false }),
  ]);

  const activeEmpMap = new Map(
    (empsRes.data ?? []).map((e) => [
      e.id as string,
      { name: e.display_name as string, isCoordinator: Boolean(e.is_coordinator) },
    ])
  );

  const branches = branchesRes.data ?? [];

  const branchSummaries: DashboardBranchSummary[] = await Promise.all(
    branches.map(async (br) => {
      const branchId = br.id as string;
      const [outbound, ret] = await Promise.all([
        loadChecklistView({
          businessDate: params.businessDate,
          branchId,
          shiftId: params.shiftId,
          direction: "OUTBOUND",
        }),
        loadChecklistView({
          businessDate: params.businessDate,
          branchId,
          shiftId: params.shiftId,
          direction: "RETURN",
        }),
      ]);

      const metrics = computeBranchMetrics({
        outboundItems: outbound ? outbound.items : null,
        returnItems: ret ? ret.items : null,
      });

      const responsibleNames = (empLocsRes.data ?? [])
        .filter((el) => el.location_id === branchId)
        .map((el) => activeEmpMap.get(el.employee_id as string))
        .filter((e): e is { name: string; isCoordinator: boolean } => Boolean(e) && !e!.isCoordinator)
        .map((e) => e.name);

      const branchOpenTasks = openTasks.filter((t) => t.location_id === branchId);

      return {
        branchId,
        branchName: br.name as string,
        responsibleNames,
        metrics,
        openTasksCount: branchOpenTasks.length,
        urgentTasksCount: branchOpenTasks.filter((t) => t.priority === "URGENT").length,
        overdueTasksCount: branchOpenTasks.filter((t) => t.is_overdue).length,
      };
    })
  );

  return {
    businessDate: params.businessDate,
    shiftId: params.shiftId,
    branches: branchSummaries,
    openTasks,
    totals: {
      openTasks: openTasks.length,
      urgentTasks: openTasks.filter((t) => t.priority === "URGENT").length,
      overdueTasks: openTasks.filter((t) => t.is_overdue).length,
    },
  };
}

export async function buildZaloReport(params: {
  businessDate: string;
  shiftId?: string | null;
  reportType: ReportType;
}): Promise<{ text: string; generatedAt: string; openTasks: TaskView[] }> {
  const supabase = getSupabaseAdmin();

  const [shiftsRes, branchesRes, empLocsRes, empsRes, openTasks] = await Promise.all([
    supabase
      .from("shift_schedules")
      .select("id, name, start_local, end_local, active, sort_order")
      .eq("active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("locations")
      .select("id, name")
      .eq("type", "BRANCH")
      .eq("active", true)
      .order("name", { ascending: true }),
    supabase
      .from("employee_locations")
      .select("employee_id, location_id, active")
      .eq("active", true),
    supabase.from("employees").select("id, display_name, active, is_coordinator").eq("active", true),
    listTasks({ includeClosed: false }),
  ]);

  const activeEmpMap = new Map(
    (empsRes.data ?? []).map((e) => [
      e.id as string,
      { name: e.display_name as string, isCoordinator: Boolean(e.is_coordinator) },
    ])
  );

  const allShifts = shiftsRes.data ?? [];
  const targetShifts =
    params.reportType === "DAILY_SUMMARY"
      ? allShifts
      : allShifts.filter((s) => s.id === params.shiftId);

  const branches = branchesRes.data ?? [];

  const shiftBlocks: ShiftReportBlock[] = await Promise.all(
    targetShifts.map(async (sh) => {
      const branchSections = await Promise.all(
        branches.map(async (br) => {
          const branchId = br.id as string;
          const [outbound, ret] = await Promise.all([
            loadChecklistView({
              businessDate: params.businessDate,
              branchId,
              shiftId: sh.id as string,
              direction: "OUTBOUND",
            }),
            loadChecklistView({
              businessDate: params.businessDate,
              branchId,
              shiftId: sh.id as string,
              direction: "RETURN",
            }),
          ]);

          const metrics = computeBranchMetrics({
            outboundItems: outbound ? outbound.items : null,
            returnItems: ret ? ret.items : null,
          });

          const responsibleNames = (empLocsRes.data ?? [])
            .filter((el) => el.location_id === branchId)
            .map((el) => activeEmpMap.get(el.employee_id as string))
            .filter((e): e is { name: string; isCoordinator: boolean } => Boolean(e) && !e!.isCoordinator)
            .map((e) => e.name);

          return {
            branchName: br.name as string,
            responsibleNames,
            metrics,
          };
        })
      );

      return {
        shiftName: sh.name as string,
        branches: branchSections,
      };
    })
  );

  const generatedAt = new Date();
  const selectedShiftName =
    targetShifts.length === 1 ? (targetShifts[0].name as string) : null;

  const text = generateZaloReportText({
    reportType: params.reportType,
    businessDate: params.businessDate,
    generatedAt,
    shiftName: selectedShiftName,
    shiftBlocks,
    tasks: openTasks,
  });

  return {
    text,
    generatedAt: generatedAt.toISOString(),
    openTasks,
  };
}

