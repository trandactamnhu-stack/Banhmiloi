"use client";

import React, { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { Modal } from "@/components/Modal";
import { SettingsView } from "@/features/settings/SettingsView";
import { apiFetch, ApiClientError, createRequestId } from "@/lib/client/api";
import { PRIORITY_LABELS } from "@/lib/domain/rules";
import { formatDateTimeVN, formatTimeVN } from "@/lib/time/vietnam";
import type {
  CatalogItem,
  ChecklistDirection,
  TaskPriority,
  TaskStatus,
  TaskType,
  TaskView,
} from "@/lib/domain/types";

const STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: "Chờ xử lý",
  IN_PROGRESS: "Đang xử lý",
  DONE: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

export function TasksView() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight") || "";
  const queryClient = useQueryClient();
  const { context, actorId, actor } = useOperationalContext();

  const locations = useMemo(
    () => (context?.locations ?? []).filter((l) => l.active),
    [context]
  );
  const branches = useMemo(() => locations.filter((l) => l.type === "BRANCH"), [locations]);
  const isHoangStaff = actor?.display_name === "Hoàng";
  const isSangKitchen = actor?.display_name === "Sang";
  const hoangBranch = useMemo(
    () => branches.find((b) => b.name === "Phước Hải") ?? null,
    [branches]
  );
  const activeEmployees = useMemo(
    () => (context?.employees ?? []).filter((e) => e.active),
    [context]
  );
  const activeShifts = useMemo(
    () => (context?.shifts ?? []).filter((s) => s.active),
    [context]
  );

  // Tabs & compact filters
  const [coordSection, setCoordSection] = useState<"tasks" | "staff_shifts">("tasks");
  const [statusTab, setStatusTab] = useState<"open" | "done" | "all">("open");
  const [locationFilter, setLocationFilter] = useState(searchParams.get("locationId") || "");
  const [assigneeFilter, setAssigneeFilter] = useState(searchParams.get("assigneeId") || "");
  const [priorityFilter, setPriorityFilter] = useState(searchParams.get("priority") || "");

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(searchParams.get("create") === "1");
  const [type, setType] = useState<TaskType>("REQUEST");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [locationId, setLocationId] = useState("");
  const [itemId, setItemId] = useState("");
  const [itemSearch, setItemSearch] = useState("");
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("HIGH");
  const [assigneeId, setAssigneeId] = useState("");
  const [actionPlan, setActionPlan] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [etaLocal, setEtaLocal] = useState("");

  // Task Detail Modal (edit / transition / link-to-checklist)
  const [selectedTask, setSelectedTask] = useState<TaskView | null>(null);
  const [editPriority, setEditPriority] = useState<TaskPriority>("HIGH");
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [editActionPlan, setEditActionPlan] = useState("");
  const [editEtaLocal, setEditEtaLocal] = useState("");
  const [editEtaReason, setEditEtaReason] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [needsAltConfirm, setNeedsAltConfirm] = useState(false);

  // Link to checklist sub-state
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkDir, setLinkDir] = useState<ChecklistDirection>("OUTBOUND");
  const [linkBranchId, setLinkBranchId] = useState("");
  const [linkDate, setLinkDate] = useState("");
  const [linkShiftId, setLinkShiftId] = useState("");

  const { data: catalogData } = useQuery<{ items: CatalogItem[] }>({
    queryKey: ["catalog-active"],
    queryFn: () => apiFetch("/api/items"),
    staleTime: 30_000,
  });

  const filteredCatalogItems = useMemo(() => {
    const list = catalogData?.items ?? [];
    const q = normalizeVN(itemSearch.trim());
    if (!q) {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, "vi"));
    }
    return list
      .filter((i) => normalizeVN(i.name).includes(q))
      .sort((a, b) => {
        const na = normalizeVN(a.name);
        const nb = normalizeVN(b.name);
        const aStarts = na.startsWith(q) ? 0 : 1;
        const bStarts = nb.startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name, "vi");
      });
  }, [catalogData, itemSearch]);

  const effectiveLocationFilter =
    isHoangStaff && hoangBranch ? hoangBranch.id : locationFilter;

  const { data, isLoading, error, refetch } = useQuery<{ tasks: TaskView[] }>({
    queryKey: ["tasks", effectiveLocationFilter, assigneeFilter, priorityFilter, statusTab],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (effectiveLocationFilter) qs.set("locationId", effectiveLocationFilter);
      if (assigneeFilter) qs.set("assigneeId", assigneeFilter);
      if (priorityFilter) qs.set("priority", priorityFilter);
      if (statusTab === "done") qs.set("status", "DONE");
      qs.set("includeClosed", statusTab === "open" ? "false" : "true");
      return apiFetch(`/api/tasks?${qs.toString()}`);
    },
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 8000 : false,
  });

  const openDetailModal = (t: TaskView) => {
    setSelectedTask(t);
    setEditPriority(t.priority);
    setEditAssigneeId(t.assignee_id ?? "");
    setEditActionPlan(t.action_plan);
    setEditEtaLocal(t.eta_at ? toVnLocalInput(t.eta_at) : "");
    setEditEtaReason(t.eta_override_reason ?? "");
    setResolutionNote(t.resolution_note ?? "");
    setNeedsAltConfirm(false);
    setShowLinkForm(false);
    setLinkDir("OUTBOUND");
    setLinkBranchId(
      branches.find((b) => b.id === t.location_id)?.id || branches[0]?.id || ""
    );
    setLinkDate(t.business_date || context?.today || "");
    setLinkShiftId(t.shift_id || activeShifts[0]?.id || "");
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const targetLoc =
        isHoangStaff && hoangBranch ? hoangBranch.id : locationId || locations[0]?.id;
      const etaIso = etaLocal ? new Date(`${etaLocal}:00+07:00`).toISOString() : null;
      return apiFetch("/api/tasks", {
        method: "POST",
        actorId,
        body: {
          type,
          incidentKind: type === "INCIDENT" ? "OTHER" : null,
          title: title.trim(),
          description: description.trim(),
          locationId: targetLoc,
          itemId: itemId || null,
          quantity: quantity.trim() !== "" ? Number(quantity) : null,
          unit: unit.trim() || null,
          businessDate: context?.today ?? null,
          shiftId: shiftId || activeShifts[0]?.id || null,
          priority,
          assigneeId: assigneeId || null,
          actionPlan: actionPlan.trim(),
          etaAt: etaIso,
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setShowCreate(false);
      setTitle("");
      setDescription("");
      setItemId("");
      setItemSearch("");
      setItemDropdownOpen(false);
      setQuantity("");
      setUnit("");
      setActionPlan("");
      setEtaLocal("");
      setBannerError(null);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể tạo công việc.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!selectedTask) throw new Error("Thiếu công việc.");
      const etaIso = editEtaLocal ? new Date(`${editEtaLocal}:00+07:00`).toISOString() : null;
      return apiFetch(`/api/tasks/${selectedTask.id}`, {
        method: "PATCH",
        actorId,
        body: {
          priority: editPriority,
          assigneeId: editAssigneeId || null,
          actionPlan: editActionPlan,
          etaAt: etaIso,
          etaOverrideReason: editEtaReason.trim() || null,
          expectedVersion: selectedTask.version,
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setSelectedTask(null);
      setBannerError(null);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể cập nhật.");
      if (err instanceof ApiClientError && err.status === 409) void refetch();
    },
  });

  const transitionMutation = useMutation({
    mutationFn: (payload: {
      taskId: string;
      toStatus: TaskStatus;
      note: string;
      allowAlternativeResolution: boolean;
      expectedVersion: number;
    }) =>
      apiFetch(`/api/tasks/${payload.taskId}/transition`, {
        method: "POST",
        actorId,
        body: {
          toStatus: payload.toStatus,
          resolutionNote: payload.note,
          allowAlternativeResolution: payload.allowAlternativeResolution,
          expectedVersion: payload.expectedVersion,
          requestId: createRequestId(),
        },
      }),
    onSuccess: () => {
      setSelectedTask(null);
      setNeedsAltConfirm(false);
      setBannerError(null);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      if (
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.details?.requiresAlternativeConfirmation
      ) {
        setNeedsAltConfirm(true);
        setBannerError(err.message);
      } else {
        setBannerError(err instanceof Error ? err.message : "Không thể chuyển trạng thái.");
        if (err instanceof ApiClientError && err.status === 409) void refetch();
      }
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch(`/api/tasks/${taskId}`, {
        method: "DELETE",
        actorId,
      }),
    onSuccess: () => {
      setSelectedTask(null);
      setBannerInfo("Đã xóa yêu cầu / sự cố.");
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể xóa công việc.");
    },
  });

  const linkChecklistMutation = useMutation({
    mutationFn: () => {
      if (!selectedTask) throw new Error("Thiếu dữ liệu.");
      return apiFetch(`/api/tasks/${selectedTask.id}/add-to-checklist`, {
        method: "POST",
        actorId,
        body: {
          direction: linkDir,
          businessDate: linkDate,
          shiftId: linkShiftId,
          branchId: linkBranchId,
          carryScope: "TODAY_ONLY",
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setSelectedTask(null);
      setBannerInfo("Đã chuyển yêu cầu thành dòng trên checklist và liên kết hai chiều.");
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể chuyển sang checklist.");
    },
  });

  const tasks = data?.tasks ?? [];

  const isCoordinatorView = !isHoangStaff && !isSangKitchen;

  return (
    <div>
      <div className="loi-page-sticky">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="loi-h1">
            {isHoangStaff ? "Báo cáo sự cố" : isSangKitchen ? "Xử lý sự cố" : "Điều phối"}
          </h1>
          {isHoangStaff && hoangBranch && (
            <span className="loi-badge">{hoangBranch.name}</span>
          )}
          {isSangKitchen && (
            <span className="loi-badge loi-badge-ok">Bếp & 2 chi nhánh</span>
          )}
        </div>
        {!isSangKitchen && coordSection === "tasks" && (
          <button type="button" onClick={() => setShowCreate(true)} className="loi-btn-sub">
            {isHoangStaff ? "+ Báo sự cố" : "+ Tạo yêu cầu"}
          </button>
        )}
      </div>

      {/* Như (Điều phối): chuyển nhanh giữa Yêu cầu & Sự cố / Nhân sự & Ca bán */}
      {isCoordinatorView && (
        <div className="loi-seg mt-2">
          <button
            type="button"
            onClick={() => setCoordSection("tasks")}
            className={`loi-seg-btn ${coordSection === "tasks" ? "active" : ""}`}
          >
            Yêu cầu & Sự cố
          </button>
          <button
            type="button"
            onClick={() => setCoordSection("staff_shifts")}
            className={`loi-seg-btn ${coordSection === "staff_shifts" ? "active" : ""}`}
          >
            Nhân sự & Ca bán
          </button>
        </div>
      )}
      </div>

      {isCoordinatorView && coordSection === "staff_shifts" ? (
        <div className="mt-2">
          <SettingsView />
        </div>
      ) : (
        <>

      {/* Prototype underline tabs */}
      <div className="loi-tabs">
        <button
          type="button"
          onClick={() => setStatusTab("open")}
          className={`loi-tab ${statusTab === "open" ? "active" : ""}`}
        >
          Đang mở
        </button>
        <button
          type="button"
          onClick={() => setStatusTab("done")}
          className={`loi-tab ${statusTab === "done" ? "active" : ""}`}
        >
          Hoàn thành
        </button>
        <button
          type="button"
          onClick={() => setStatusTab("all")}
          className={`loi-tab ${statusTab === "all" ? "active" : ""}`}
        >
          Tất cả
        </button>
      </div>

      {/* Compact filter strip */}
      <div className="flex flex-wrap gap-1.5 mb-2.5">
        {!isHoangStaff && (
          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="loi-select text-xs py-1 px-2"
          >
            <option value="">Tất cả cơ sở</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        {!isHoangStaff && (
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="loi-select text-xs py-1 px-2"
          >
            <option value="">Tất cả người xử lý</option>
            <option value="UNASSIGNED">Chưa phân công</option>
            {activeEmployees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.display_name}
              </option>
            ))}
          </select>
        )}
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="loi-select text-xs py-1 px-2"
        >
          <option value="">Tất cả ưu tiên</option>
          <option value="URGENT">Khẩn cấp</option>
          <option value="HIGH">Cao</option>
          <option value="MEDIUM">Trung bình</option>
        </select>
      </div>

      {bannerInfo && (
        <div className="loi-card bg-[#f0f7ff] border-[#cfe5fa] text-[#245b90] text-xs flex justify-between">
          <span>{bannerInfo}</span>
          <button type="button" onClick={() => setBannerInfo(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {bannerError && (
        <div className="loi-card bg-[#fff5f5] border-[#f5c2c7] text-[#b42336] text-xs flex justify-between gap-2">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => {
              setBannerError(null);
              void refetch();
            }}
            className="underline shrink-0"
          >
            Tải lại
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="loi-card text-center py-8 loi-muted">Đang tải danh sách...</div>
      ) : error ? (
        <div className="loi-card text-center py-6 text-xs text-[#b42336]">
          Lỗi tải dữ liệu.{" "}
          <button type="button" onClick={() => void refetch()} className="underline">
            Thử lại
          </button>
        </div>
      ) : tasks.length === 0 ? (
        <div className="loi-card text-center py-8 loi-muted">
          Không có yêu cầu hoặc sự cố nào khớp bộ lọc.
        </div>
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => {
            const isClosed = task.status === "DONE" || task.status === "CANCELLED";
            const isHighlighted = highlightId === task.id;
            const barClass = isClosed
              ? "closed"
              : task.priority === "URGENT"
                ? "critical"
                : "";
            const prioBadge =
              task.priority === "URGENT"
                ? "loi-badge-urgent"
                : task.priority === "HIGH"
                  ? "loi-badge-high"
                  : "";

            return (
              <button
                key={task.id}
                type="button"
                onClick={() => openDetailModal(task)}
                className={`loi-card mb-0 w-full text-left hover:border-[#246cc4] ${
                  isHighlighted ? "ring-2 ring-[#246cc4]" : ""
                }`}
              >
                <div className="loi-issue-compact">
                  <div className={`loi-issue-bar ${barClass}`} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className={`loi-badge ${prioBadge}`}>
                        {PRIORITY_LABELS[task.priority]}
                      </span>
                      <span className="loi-badge loi-badge-neutral">
                        {task.type === "INCIDENT" ? "Sự cố" : "Yêu cầu"}
                      </span>
                      <span className="loi-muted">{task.location_name}</span>
                      {task.is_overdue && (
                        <span className="loi-badge loi-badge-urgent">Quá hạn</span>
                      )}
                      {task.eta_exceeds_policy && (
                        <span className="loi-badge loi-badge-high">ETA vượt hạn ca</span>
                      )}
                    </div>

                    <div className="text-[14px] font-bold text-[#19232d]">{task.title}</div>

                    <div className="loi-muted mt-0.5">
                      {task.assignee_name || "Chưa phân công"} ·{" "}
                      {task.eta_at
                        ? `ETA ${formatTimeVN(task.eta_at)}`
                        : task.policy_deadline_at
                          ? `Hạn ${formatDateTimeVN(task.policy_deadline_at)}`
                          : task.priority === "URGENT"
                            ? "Cần xử lý ngay"
                            : "Chưa xác định hạn"}
                    </div>

                    {task.action_plan && (
                      <div className="text-xs text-[#245b90] mt-0.5 truncate">
                        Phương án: {task.action_plan}
                      </div>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    {task.quantity !== null && (
                      <div className="text-[13px] font-bold">
                        {task.quantity} {task.unit || ""}
                      </div>
                    )}
                    <div className="loi-muted">{STATUS_LABELS[task.status]} →</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Create Task Modal */}
      <Modal
        open={showCreate}
        title={isHoangStaff ? "Báo cáo sự cố / Yêu cầu" : "Tạo yêu cầu / sự cố"}
        onClose={() => setShowCreate(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-2.5"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="loi-muted block mb-1">Loại</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as TaskType)}
                className="loi-select w-full"
              >
                <option value="REQUEST">Yêu cầu</option>
                <option value="INCIDENT">Sự cố</option>
              </select>
            </div>
            <div>
              <label className="loi-muted block mb-1">Ưu tiên</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="loi-select w-full"
              >
                <option value="URGENT">Khẩn cấp</option>
                <option value="HIGH">Cao (Trong ca)</option>
                <option value="MEDIUM">Trung bình (Trước ca sau)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="loi-muted block mb-1">Tiêu đề *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Thiếu thịt nướng, hết nước mắm..."
              className="loi-input w-full"
            />
          </div>

          {!isHoangStaff && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="loi-muted block mb-1">Địa điểm</label>
                <select
                  value={locationId || locations[0]?.id || ""}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="loi-select w-full"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="loi-muted block mb-1">Người xử lý</label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="loi-select w-full"
                >
                  <option value="">Chưa phân công</option>
                  {activeEmployees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 relative">
              <label className="loi-muted block mb-1">Mặt hàng (gõ chữ cái đầu để tìm nhanh)</label>
              <div className="relative">
                <input
                  type="text"
                  value={itemSearch}
                  onFocus={() => setItemDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setItemDropdownOpen(false), 150)}
                  onChange={(e) => {
                    setItemSearch(e.target.value);
                    setItemId("");
                    setItemDropdownOpen(true);
                  }}
                  placeholder="Gõ VD: th, nuoc, sot, khay..."
                  className="loi-input w-full pr-7"
                />
                {(itemSearch || itemId) && (
                  <button
                    type="button"
                    aria-label="Xóa mặt hàng đã chọn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setItemSearch("");
                      setItemId("");
                      setUnit("");
                      setItemDropdownOpen(false);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[#596779] hover:text-[#19232d]"
                  >
                    ✕
                  </button>
                )}
              </div>

              {itemDropdownOpen && (
                <div className="absolute left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-[#dce3ea] rounded-xl shadow-lg z-30">
                  {filteredCatalogItems.length === 0 ? (
                    <div className="p-2.5 text-xs text-[#596779]">
                      Không tìm thấy mặt hàng phù hợp
                    </div>
                  ) : (
                    filteredCatalogItems.slice(0, 12).map((i) => (
                      <button
                        key={i.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setItemId(i.id);
                          setItemSearch(i.name);
                          setUnit(i.unit ?? "");
                          setItemDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs border-b border-[#edf0f3] last:border-b-0 flex items-center justify-between hover:bg-[#e9f1fa] ${
                          itemId === i.id ? "bg-[#e9f1fa] font-bold text-[#245b90]" : ""
                        }`}
                      >
                        <span>{i.name}</span>
                        <span className="text-[11px] text-[#596779]">
                          {i.unit || i.category || ""}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <div>
              <label className="loi-muted block mb-1">SL {unit ? `(${unit})` : ""}</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="loi-input w-full"
              />
            </div>
          </div>

          <div className={isHoangStaff ? "" : "grid grid-cols-2 gap-2"}>
            <div>
              <label className="loi-muted block mb-1">Ca liên quan</label>
              <select
                value={shiftId || activeShifts[0]?.id || ""}
                onChange={(e) => setShiftId(e.target.value)}
                className="loi-select w-full"
              >
                <option value="">Không gắn ca</option>
                {activeShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            {!isHoangStaff && (
              <div>
                <label className="loi-muted block mb-1">ETA dự kiến</label>
                <input
                  type="datetime-local"
                  value={etaLocal}
                  onChange={(e) => setEtaLocal(e.target.value)}
                  className="loi-input w-full text-xs"
                />
              </div>
            )}
          </div>

          {!isHoangStaff && (
            <div>
              <label className="loi-muted block mb-1">Phương án xử lý</label>
              <input
                type="text"
                value={actionPlan}
                onChange={(e) => setActionPlan(e.target.value)}
                className="loi-input w-full"
              />
            </div>
          )}

          <div>
            <label className="loi-muted block mb-1">Mô tả chi tiết</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi rõ tình trạng thực tế nếu cần..."
              className="loi-textarea w-full"
            />
          </div>

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="loi-btn-primary w-full"
          >
            {createMutation.isPending
              ? "Đang gửi..."
              : isHoangStaff
                ? "Gửi báo cáo"
                : "Lưu công việc"}
          </button>
        </form>
      </Modal>

      {/* Task Detail / Coordinate / Transition Modal */}
      <Modal
        open={Boolean(selectedTask)}
        title={selectedTask ? "Chi tiết công việc" : ""}
        onClose={() => setSelectedTask(null)}
      >
        {selectedTask && (
          <div className="space-y-3">
            <div>
              <div className="flex flex-wrap gap-1.5 mb-1">
                <span
                  className={`loi-badge ${
                    selectedTask.priority === "URGENT"
                      ? "loi-badge-urgent"
                      : selectedTask.priority === "HIGH"
                        ? "loi-badge-high"
                        : ""
                  }`}
                >
                  {PRIORITY_LABELS[selectedTask.priority]}
                </span>
                <span className="loi-badge loi-badge-neutral">
                  {STATUS_LABELS[selectedTask.status]}
                </span>
                <span className="loi-muted">{selectedTask.location_name}</span>
              </div>
              <div className="font-bold text-[15px]">{selectedTask.title}</div>
              {selectedTask.description && (
                <p className="loi-muted mt-0.5">{selectedTask.description}</p>
              )}
              <p className="loi-muted mt-1">
                Người tạo: {selectedTask.created_by_name} · Hạn:{" "}
                {selectedTask.priority === "URGENT"
                  ? "Cần xử lý ngay"
                  : selectedTask.policy_deadline_at
                    ? formatDateTimeVN(selectedTask.policy_deadline_at)
                    : "Chưa xác định hạn"}
              </p>
            </div>

            {/* Coordinate form (chỉ dành cho Như / Bếp) */}
            {!isHoangStaff &&
              selectedTask.status !== "DONE" &&
              selectedTask.status !== "CANCELLED" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateMutation.mutate();
                }}
                className="space-y-2 pt-2 border-t border-[#edf0f3]"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="loi-muted block mb-1">Người xử lý</label>
                    <select
                      value={editAssigneeId}
                      onChange={(e) => setEditAssigneeId(e.target.value)}
                      className="loi-select w-full"
                    >
                      <option value="">Chưa phân công</option>
                      {activeEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="loi-muted block mb-1">Ưu tiên</label>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                      className="loi-select w-full"
                    >
                      <option value="URGENT">Khẩn cấp</option>
                      <option value="HIGH">Cao</option>
                      <option value="MEDIUM">Trung bình</option>
                    </select>
                  </div>
                </div>

                {!isSangKitchen && (
                  <div>
                    <label className="loi-muted block mb-1">ETA dự kiến (giờ VN)</label>
                    <input
                      type="datetime-local"
                      value={editEtaLocal}
                      onChange={(e) => setEditEtaLocal(e.target.value)}
                      className="loi-input w-full"
                    />
                  </div>
                )}

                <div>
                  <label className="loi-muted block mb-1">Phương án xử lý</label>
                  <input
                    type="text"
                    value={editActionPlan}
                    onChange={(e) => setEditActionPlan(e.target.value)}
                    className="loi-input w-full"
                  />
                </div>

                {!isSangKitchen && (
                  <div>
                    <label className="loi-muted block mb-1">Lý do nếu ETA vượt hạn ca</label>
                    <input
                      type="text"
                      value={editEtaReason}
                      onChange={(e) => setEditEtaReason(e.target.value)}
                      className="loi-input w-full"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="loi-btn-primary w-full"
                >
                  {updateMutation.isPending
                    ? "Đang lưu..."
                    : isSangKitchen
                      ? "Lưu cập nhật"
                      : "Lưu điều phối & ETA"}
                </button>
              </form>
            )}

            {/* Status transitions */}
            <div className="pt-2 border-t border-[#edf0f3] space-y-2">
              {(!isSangKitchen || needsAltConfirm) && (
                <>
                  <label className="loi-muted block">
                    Kết quả thực tế / Lý do hủy hoặc phương án thay thế
                  </label>
                  <input
                    type="text"
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Ghi kết quả xử lý..."
                    className="loi-input w-full"
                  />
                </>
              )}

              {needsAltConfirm && (
                <p className="text-xs text-[#b42336] font-semibold">
                  Công đoạn trên checklist vẫn đang thiếu. Nhập rõ phương án thay thế ở trên rồi bấm &ldquo;Xác nhận hoàn thành (phương án thay thế)&rdquo;.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {selectedTask.status === "OPEN" && (
                  <button
                    type="button"
                    onClick={() =>
                      transitionMutation.mutate({
                        taskId: selectedTask.id,
                        toStatus: "IN_PROGRESS",
                        note: resolutionNote,
                        allowAlternativeResolution: false,
                        expectedVersion: selectedTask.version,
                      })
                    }
                    className="loi-btn-sub flex-1"
                  >
                    Tiếp nhận
                  </button>
                )}

                {(selectedTask.status === "OPEN" || selectedTask.status === "IN_PROGRESS") && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        transitionMutation.mutate({
                          taskId: selectedTask.id,
                          toStatus: "DONE",
                          note: resolutionNote,
                          allowAlternativeResolution: needsAltConfirm,
                          expectedVersion: selectedTask.version,
                        })
                      }
                      className="flex-1 rounded-[9px] py-2 px-3 bg-[#14765d] text-white text-xs font-semibold"
                    >
                      {needsAltConfirm ? "Hoàn thành (thay thế)" : "Hoàn thành"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        transitionMutation.mutate({
                          taskId: selectedTask.id,
                          toStatus: "CANCELLED",
                          note: resolutionNote,
                          allowAlternativeResolution: false,
                          expectedVersion: selectedTask.version,
                        })
                      }
                      className="loi-btn-danger"
                    >
                      Hủy
                    </button>
                  </>
                )}

                {(selectedTask.status === "DONE" || selectedTask.status === "CANCELLED") && (
                  <button
                    type="button"
                    onClick={() =>
                      transitionMutation.mutate({
                        taskId: selectedTask.id,
                        toStatus: "OPEN",
                        note: resolutionNote,
                        allowAlternativeResolution: false,
                        expectedVersion: selectedTask.version,
                      })
                    }
                    className="loi-btn-sub w-full"
                  >
                    Mở lại công việc
                  </button>
                )}
              </div>
            </div>

            {/* Convert/link to checklist */}
            {selectedTask.item_id && !selectedTask.checklist_item_id && (
              <div className="pt-2 border-t border-[#edf0f3] space-y-2">
                {!showLinkForm ? (
                  <button
                    type="button"
                    onClick={() => setShowLinkForm(true)}
                    className="loi-btn-sub w-full"
                  >
                    Chuyển thành dòng checklist →
                  </button>
                ) : (
                  <div className="space-y-2 bg-[#f4f6f8] p-2.5 rounded-xl">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={linkDir}
                        onChange={(e) => setLinkDir(e.target.value as ChecklistDirection)}
                        className="loi-select w-full text-xs"
                      >
                        <option value="OUTBOUND">Mang đi</option>
                        <option value="RETURN">Đem về</option>
                      </select>
                      <select
                        value={linkBranchId}
                        onChange={(e) => setLinkBranchId(e.target.value)}
                        className="loi-select w-full text-xs"
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={linkDate}
                        onChange={(e) => setLinkDate(e.target.value)}
                        className="loi-input w-full text-xs"
                      />
                      <select
                        value={linkShiftId}
                        onChange={(e) => setLinkShiftId(e.target.value)}
                        className="loi-select w-full text-xs"
                      >
                        {activeShifts.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={linkChecklistMutation.isPending}
                      onClick={() => linkChecklistMutation.mutate()}
                      className="loi-btn-primary w-full text-xs"
                    >
                      {linkChecklistMutation.isPending ? "Đang chuyển..." : "Xác nhận thêm vào checklist"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Delete task */}
            <div className="pt-2 border-t border-[#edf0f3]">
              <button
                type="button"
                disabled={deleteTaskMutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Xóa vĩnh viễn "${selectedTask.title}"? Thao tác này không thể hoàn tác.`
                    )
                  ) {
                    deleteTaskMutation.mutate(selectedTask.id);
                  }
                }}
                className="loi-btn-danger w-full"
              >
                {deleteTaskMutation.isPending ? "Đang xóa..." : "Xóa yêu cầu / sự cố"}
              </button>
            </div>
          </div>
        )}
      </Modal>
        </>
      )}
    </div>
  );
}

function normalizeVN(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function toVnLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const vnMs = d.getTime() + 7 * 3600 * 1000;
  return new Date(vnMs).toISOString().slice(0, 16);
}
