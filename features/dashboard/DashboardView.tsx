"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { apiFetch } from "@/lib/client/api";
import { PRIORITY_LABELS, type BranchChecklistMetrics } from "@/lib/domain/rules";
import { formatTimeVN } from "@/lib/time/vietnam";
import type { TaskView } from "@/lib/domain/types";

interface DashboardResponse {
  businessDate: string;
  shiftId: string;
  branches: Array<{
    branchId: string;
    branchName: string;
    responsibleNames: string[];
    metrics: BranchChecklistMetrics;
    openTasksCount: number;
    urgentTasksCount: number;
    overdueTasksCount: number;
  }>;
  openTasks: TaskView[];
  totals: {
    openTasks: number;
    urgentTasks: number;
    overdueTasks: number;
  };
}

export function DashboardView() {
  const { context, actor } = useOperationalContext();
  const activeShifts = useMemo(
    () => (context?.shifts ?? []).filter((s) => s.active),
    [context]
  );

  const [businessDate, setBusinessDate] = useState(context?.today || "");
  const [shiftId, setShiftId] = useState("");

  useEffect(() => {
    if (!businessDate && context?.today) setBusinessDate(context.today);
    if (!shiftId && activeShifts.length > 0) setShiftId(activeShifts[0].id);
  }, [context, activeShifts, businessDate, shiftId]);

  const selectedShift = activeShifts.find((s) => s.id === shiftId);

  const { data, isLoading, error, refetch } = useQuery<DashboardResponse>({
    queryKey: ["dashboard", businessDate, shiftId],
    queryFn: () =>
      apiFetch(
        `/api/dashboard?date=${encodeURIComponent(businessDate)}&shiftId=${encodeURIComponent(
          shiftId
        )}`
      ),
    enabled: Boolean(businessDate && shiftId),
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 8000 : false,
  });

  const { data: invData } = useQuery<{
    items: Array<{
      id: string;
      name: string;
      unit: string | null;
      any_low: boolean;
      balances: Array<{
        location_name: string;
        qty_on_hand: number;
        min_threshold: number | null;
        is_low: boolean;
      }>;
    }>;
  }>({
    queryKey: ["dashboard-inventory-low"],
    queryFn: () => apiFetch("/api/inventory"),
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 15000 : false,
  });

  const lowStockItems = useMemo(
    () => (invData?.items ?? []).filter((i) => i.any_low),
    [invData]
  );

  const readyBranchesCount =
    data?.branches.filter((b) => b.metrics.statusLabel === "Đã lấy đủ đồ").length ?? 0;

  return (
    <div>
      <div className="loi-page-sticky">
      {/* Title + compact Date/Shift selectors + quick Zalo Report button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="loi-h1">Tổng quan</h1>
          <Link href="/reports" className="loi-btn-sub text-xs py-1 px-2.5">
            Báo cáo Zalo
          </Link>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="Ngày vận hành"
            value={businessDate}
            onChange={(e) => setBusinessDate(e.target.value)}
            className="loi-input text-xs py-1.5 px-2"
          />
          <select
            aria-label="Chọn ca bán"
            value={shiftId}
            onChange={(e) => setShiftId(e.target.value)}
            className="loi-select text-xs py-1.5 px-2 max-w-[140px]"
          >
            {activeShifts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="loi-muted mt-0.5 mb-0">
        Xin chào, {actor?.display_name || "Nhân viên"} · {selectedShift?.name || "Chưa chọn ca"}
      </p>
      </div>

      {isLoading ? (
        <div className="loi-card text-center py-8 loi-muted">Đang tải tổng quan...</div>
      ) : error ? (
        <div className="loi-card border-[#f5c2c7] bg-[#fff5f5] text-[#b42336] text-sm">
          Không thể tải tổng quan.{" "}
          <button type="button" onClick={() => void refetch()} className="underline font-semibold">
            Thử lại
          </button>
        </div>
      ) : data ? (
        <>
          {/* Compact 3 KPI Cards for Như */}
          <div className="grid grid-cols-3 gap-2 my-2">
            <Link
              href={`/outbound?date=${businessDate}&shiftId=${shiftId}`}
              className="loi-card mb-0 block no-underline hover:border-[#cfe5fa]"
            >
              <div className="loi-muted">Đủ đồ mang đi</div>
              <div className="flex items-end justify-between mt-1">
                <div className="loi-num text-[#14765d]">
                  {readyBranchesCount}/{data.branches.length}
                </div>
                <span className="loi-muted hidden sm:inline">Cơ sở</span>
              </div>
            </Link>

            <Link
              href="/tasks"
              className="loi-card mb-0 block no-underline hover:border-[#f5c2c7]"
            >
              <div className="loi-muted">Việc cần xử lý</div>
              <div className="flex items-end justify-between mt-1">
                <div className="loi-num text-[#b42336]">{data.totals.openTasks}</div>
                <div className="text-right loi-muted text-[11px] leading-tight hidden sm:block">
                  <div>{data.totals.urgentTasks} khẩn</div>
                  <div>{data.totals.overdueTasks} trễ</div>
                </div>
              </div>
            </Link>

            <Link
              href="/inventory"
              className="loi-card mb-0 block no-underline hover:border-[#f3dfa6]"
            >
              <div className="loi-muted">Hàng sắp hết</div>
              <div className="flex items-end justify-between mt-1">
                <div
                  className={`loi-num ${
                    lowStockItems.length > 0 ? "text-[#92530b]" : "text-[#14765d]"
                  }`}
                >
                  {lowStockItems.length}
                </div>
                <span className="loi-muted hidden sm:inline">Cần bổ sung</span>
              </div>
            </Link>
          </div>

          {/* Prototype 2-column homegrid */}
          <div className="loi-homegrid mt-2">
            {/* Left: Hai chi nhánh */}
            <section>
              <div className="flex items-center justify-between mb-1.5">
                <h2 className="loi-h2 m-0">Hai chi nhánh</h2>
                <Link
                  href={`/outbound?date=${businessDate}&shiftId=${shiftId}`}
                  className="loi-btn-sub"
                >
                  Xem danh sách
                </Link>
              </div>

              <div className="flex flex-col gap-2">
                {data.branches.map((br) => {
                  const m = br.metrics;
                  const pct =
                    m.totalOutbound > 0 ? Math.round((m.pickupDone / m.totalOutbound) * 100) : 0;
                  const outboundUrl = `/outbound?date=${businessDate}&branchId=${br.branchId}&shiftId=${shiftId}`;
                  const returnUrl = `/returns?date=${businessDate}&branchId=${br.branchId}&shiftId=${shiftId}`;

                  const badgeClass =
                    m.statusLabel === "Đã lấy đủ đồ"
                      ? "loi-badge-ok"
                      : m.statusLabel === "Có đồ thiếu"
                        ? "loi-badge-urgent"
                        : m.statusLabel === "Đang chuẩn bị"
                          ? "loi-badge-high"
                          : "loi-badge-neutral";

                  return (
                    <div key={br.branchId} className="loi-card mb-0">
                      <Link href={outboundUrl} className="block no-underline text-inherit">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <strong className="text-[15px]">{br.branchName}</strong>
                            <span className="loi-muted ml-1.5">
                              {br.responsibleNames.length > 0
                                ? br.responsibleNames.join(", ")
                                : "Chưa phân công"}
                            </span>
                          </div>
                          <span className={`loi-badge ${badgeClass}`}>{m.statusLabel}</span>
                        </div>

                        <div className="flex items-end justify-between mt-1.5">
                          <div className="flex items-baseline gap-1.5">
                            <span className="loi-num">
                              {m.hasOutboundChecklist ? m.pickupDone : "—"}
                            </span>
                            <span className="loi-muted">
                              {m.hasOutboundChecklist
                                ? `/ ${m.totalOutbound} đã lấy · Bếp soạn ${m.preparedDone}/${m.kitchenTotal}`
                                : "Chưa có danh sách"}
                            </span>
                          </div>
                          <span className="text-[#246cc4] font-bold">→</span>
                        </div>

                        <div className="loi-bar">
                          <i style={{ width: `${pct}%` }} />
                        </div>
                      </Link>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                        <div className="flex items-center gap-2 loi-muted">
                          {m.shortageCount > 0 && (
                            <Link
                              href={`${outboundUrl}&filter=unfinished`}
                              className="text-[#b42336] font-semibold no-underline"
                            >
                              Thiếu {m.shortageCount}
                            </Link>
                          )}
                          {m.uncheckedCount > 0 && (
                            <Link
                              href={`${outboundUrl}&filter=unfinished`}
                              className="text-[#596779] no-underline"
                            >
                              Chưa kiểm tra {m.uncheckedCount}
                            </Link>
                          )}
                          {m.shortageCount === 0 && m.uncheckedCount === 0 && m.totalOutbound > 0 && (
                            <span className="text-[#14765d]">Đã kiểm tra đủ</span>
                          )}
                        </div>

                        <Link
                          href={returnUrl}
                          className="loi-muted hover:text-[#246cc4] no-underline font-medium"
                        >
                          Đem về:{" "}
                          {m.hasReturnChecklist ? `${m.returnDone}/${m.returnTotal}` : "Chưa tạo"} →
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right: Cần chú ý */}
            <section>
              <div className="flex items-center justify-between mb-1.5">
                <h2 className="loi-h2 m-0">Cần chú ý</h2>
                <Link href="/tasks" className="loi-btn-sub">
                  Xem tất cả
                </Link>
              </div>

              <div className="flex flex-col gap-2">
                {data.openTasks.length === 0 ? (
                  <div className="loi-card mb-0 text-[#14765d] font-medium">
                    Không có việc đang mở
                  </div>
                ) : (
                  data.openTasks.slice(0, 6).map((t) => {
                    const barClass =
                      t.status === "DONE"
                        ? "closed"
                        : t.priority === "URGENT"
                          ? "critical"
                          : "";
                    const prioBadge =
                      t.priority === "URGENT"
                        ? "loi-badge-urgent"
                        : t.priority === "HIGH"
                          ? "loi-badge-high"
                          : "";

                    return (
                      <Link
                        key={t.id}
                        href={`/tasks?highlight=${t.id}`}
                        className="loi-card mb-0 block no-underline text-inherit hover:border-[#cfe5fa]"
                      >
                        <div className="loi-issue-compact">
                          <div className={`loi-issue-bar ${barClass}`} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                              <span className={`loi-badge ${prioBadge}`}>
                                {PRIORITY_LABELS[t.priority]}
                              </span>
                              <span className="text-[11px] text-[#596779]">
                                {t.location_name}
                              </span>
                              {t.is_overdue && (
                                <span className="loi-badge loi-badge-urgent">Quá hạn</span>
                              )}
                            </div>
                            <div className="text-[13px] font-bold text-[#19232d] truncate">
                              {t.title}
                            </div>
                            <div className="text-[11px] text-[#596779]">
                              {t.assignee_name || "Chưa phân công"} ·{" "}
                              {t.eta_at
                                ? `ETA ${formatTimeVN(t.eta_at)}`
                                : t.policy_deadline_at
                                  ? `Hạn ${formatTimeVN(t.policy_deadline_at)}`
                                  : t.priority === "URGENT"
                                    ? "Xử lý ngay"
                                    : "Chưa xác định hạn"}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {t.quantity !== null && (
                              <div className="text-[13px] font-bold text-[#19232d]">
                                {t.quantity} {t.unit || ""}
                              </div>
                            )}
                            <div className="text-[11px] text-[#596779]">
                              {t.status === "IN_PROGRESS" ? "Đang xử lý" : "Mới mở"}
                            </div>
                          </div>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>

              {/* Cảnh báo Hàng tồn sắp hết cho Như */}
              {lowStockItems.length > 0 && (
                <div className="mt-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <h2 className="loi-h2 m-0">Hàng tồn sắp hết</h2>
                    <Link href="/inventory" className="loi-btn-sub">
                      Xem kho
                    </Link>
                  </div>
                  <div className="loi-card px-3 py-1">
                    {lowStockItems.slice(0, 5).map((item) => (
                      <Link
                        key={item.id}
                        href="/inventory"
                        className="py-2 border-b border-[#edf0f3] last:border-b-0 flex items-center justify-between gap-2 no-underline text-inherit"
                      >
                        <div className="min-w-0">
                          <strong className="text-[13px]">{item.name}</strong>
                          <div className="loi-muted truncate">
                            {item.balances
                              .filter((b) => b.is_low)
                              .map((b) => `${b.location_name}: còn ${b.qty_on_hand}`)
                              .join(" · ")}
                          </div>
                        </div>
                        <span className="loi-badge loi-badge-urgent shrink-0">Sắp hết</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
