"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { Modal } from "@/components/Modal";
import { apiFetch, ApiClientError, createRequestId } from "@/lib/client/api";
import { computeShortageQty, formatTelHref } from "@/lib/domain/rules";
import { formatDateTimeVN } from "@/lib/time/vietnam";
import type {
  CatalogItem,
  ChecklistDirection,
  ChecklistItemView,
  ChecklistStep,
  ChecklistView,
  ItemSource,
  QuantityMode,
  StepType,
  TaskPriority,
} from "@/lib/domain/types";

interface Props {
  direction: ChecklistDirection;
}

export function ChecklistWorkspace({ direction }: Props) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { context, actorId, actor } = useOperationalContext();

  const branches = useMemo(
    () => (context?.locations ?? []).filter((l) => l.type === "BRANCH" && l.active),
    [context]
  );
  const shifts = useMemo(
    () => (context?.shifts ?? []).filter((s) => s.active),
    [context]
  );

  const [businessDate, setBusinessDate] = useState<string>(
    searchParams.get("date") || context?.today || ""
  );
  const [branchId, setBranchId] = useState<string>(searchParams.get("branchId") || "");
  const [shiftId, setShiftId] = useState<string>(searchParams.get("shiftId") || "");
  const [search, setSearch] = useState("");
  const [tabFilter, setTabFilter] = useState<"all" | "todo" | "done">(
    searchParams.get("filter") === "unfinished" ? "todo" : "all"
  );

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);
  const [pendingSteps, setPendingSteps] = useState<Record<string, boolean>>({});

  // Add item modal state
  const [showAdd, setShowAdd] = useState(searchParams.get("add") === "1");
  const [showSuppliers, setShowSuppliers] = useState(searchParams.get("suppliers") === "1");
  const [addMode, setAddMode] = useState<"EXISTING" | "NEW">("EXISTING");
  const [selectedItemId, setSelectedItemId] = useState("");
  const [itemQuery, setItemQuery] = useState("");
  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [newSource, setNewSource] = useState<ItemSource>("KITCHEN");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newSupplierPhone, setNewSupplierPhone] = useState("");
  const [addQtyMode, setAddQtyMode] = useState<QuantityMode>(
    direction === "RETURN" ? "CHECK_ONLY" : "EXACT"
  );
  const [addQty, setAddQty] = useState("");
  const [addNote, setAddNote] = useState("");
  const [addCarryScope, setAddCarryScope] = useState<"CARRY_FORWARD" | "TODAY_ONLY">(
    "CARRY_FORWARD"
  );

  // Sleek Item Detail Modal (combines demand edit, step update, shortage report, and remove)
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<"STEP" | "DEMAND" | "REMOVE">("STEP");

  // Step draft inside modal
  const [stepDraft, setStepDraft] = useState<{
    step: StepType;
    state: "DONE" | "SHORT" | "PENDING";
    actualQty: string;
    locationNote: string;
    note: string;
    shortagePriority: TaskPriority;
  } | null>(null);

  // Demand draft inside modal
  const [demandDraft, setDemandDraft] = useState<{
    requestedQty: string;
    quantityMode: QuantityMode;
    note: string;
    carryScope: "CARRY_FORWARD" | "TODAY_ONLY";
  } | null>(null);

  // Remove draft inside modal
  const [removeDraft, setRemoveDraft] = useState<{
    reason: string;
    carryScope: "TODAY_ONLY" | "REMOVE_PERMANENT";
    requiresIncidentDecision?: boolean;
    openTaskTitle?: string;
    openIncidentAction?: "KEEP_OPEN" | "CANCEL_WITH_REASON";
  }>({ reason: "", carryScope: "TODAY_ONLY" });

  const isHoangStaff = actor?.display_name === "Hoàng";
  const isSangKitchen = actor?.display_name === "Sang";
  const hoangBranch = useMemo(
    () => branches.find((b) => b.name === "Phước Hải") ?? null,
    [branches]
  );

  const urlBranchId = searchParams.get("branchId") || "";
  useEffect(() => {
    if (isHoangStaff && hoangBranch) {
      if (branchId !== hoangBranch.id) setBranchId(hoangBranch.id);
      return;
    }
    if (urlBranchId && urlBranchId !== branchId) {
      setBranchId(urlBranchId);
    }
  }, [isHoangStaff, hoangBranch, urlBranchId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!businessDate && context?.today) setBusinessDate(context.today);
    if (!branchId && branches.length > 0) {
      if (isHoangStaff && hoangBranch) {
        setBranchId(hoangBranch.id);
      } else {
        const assignedBranchIds = (context?.employeeLocations ?? [])
          .filter((el) => el.employee_id === actor?.id && el.active)
          .map((el) => el.location_id)
          .filter((locId) => branches.some((b) => b.id === locId));
        setBranchId(assignedBranchIds.length === 1 ? assignedBranchIds[0] : branches[0].id);
      }
    }
    if (!shiftId && shifts.length > 0) setShiftId(shifts[0].id);
  }, [context, actor, isHoangStaff, hoangBranch, branches, shifts, businessDate, branchId, shiftId]);

  const checklistQueryKey = ["checklist", direction, businessDate, branchId, shiftId];

  const { data: clData, isLoading, error, refetch } = useQuery<{
    checklist: ChecklistView | null;
  }>({
    queryKey: checklistQueryKey,
    queryFn: () =>
      apiFetch(
        `/api/checklists?date=${encodeURIComponent(businessDate)}&branchId=${encodeURIComponent(
          branchId
        )}&shiftId=${encodeURIComponent(shiftId)}&direction=${direction}`
      ),
    enabled: Boolean(businessDate && branchId && shiftId),
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 8000 : false,
  });

  const { data: catalogData } = useQuery<{ items: CatalogItem[] }>({
    queryKey: ["catalog-active"],
    queryFn: () => apiFetch("/api/items"),
    staleTime: 10_000,
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 10000 : false,
  });

  const supplierItems = useMemo(
    () => (catalogData?.items ?? []).filter((i) => i.source === "SUPPLIER"),
    [catalogData]
  );

  const ensureMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        created: boolean;
        copiedCount: number;
        checklist: ChecklistView | null;
      }>("/api/checklists/ensure", {
        method: "POST",
        actorId,
        body: {
          businessDate,
          branchId,
          shiftId,
          direction,
          requestId: createRequestId(),
        },
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(checklistQueryKey, { checklist: res.checklist });
      if (res.created && res.copiedCount > 0) {
        setBannerInfo(`Đã tự kế thừa ${res.copiedCount} mục từ ngày gần nhất (đã đặt lại tick).`);
      }
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể khởi tạo danh sách.");
    },
  });

  const ensuredKeyRef = useRef<string>("");
  useEffect(() => {
    const key = `${direction}:${businessDate}:${branchId}:${shiftId}`;
    if (
      !isLoading &&
      !error &&
      clData &&
      clData.checklist === null &&
      actorId &&
      businessDate &&
      branchId &&
      shiftId &&
      ensuredKeyRef.current !== key &&
      !ensureMutation.isPending
    ) {
      ensuredKeyRef.current = key;
      ensureMutation.mutate();
    }
  }, [isLoading, error, clData, actorId, businessDate, branchId, shiftId, direction, ensureMutation]);

  const checklist = clData?.checklist ?? null;
  const allItems = useMemo(() => checklist?.items ?? [], [checklist]);

  const detailItem = useMemo(
    () => allItems.find((i) => i.id === detailItemId) ?? null,
    [allItems, detailItemId]
  );

  const openItemModal = (
    item: ChecklistItemView,
    initialTab: "STEP" | "DEMAND" | "REMOVE" = "STEP",
    preferredStep?: StepType,
    preferredState?: "DONE" | "SHORT" | "PENDING"
  ) => {
    const defaultStep: StepType =
      preferredStep ??
      (direction === "RETURN"
        ? "RETURN"
        : item.source_snapshot === "SUPPLIER" || isHoangStaff
          ? "PICKUP"
          : item.steps.PREPARE?.state !== "DONE"
            ? "PREPARE"
            : "PICKUP");

    const stepObj = item.steps[defaultStep];
    const resolvedState: "DONE" | "SHORT" | "PENDING" =
      preferredState ??
      (stepObj?.state === "SHORT"
        ? "SHORT"
        : stepObj?.state === "DONE"
          ? "DONE"
          : "DONE");

    setDetailItemId(item.id);
    setModalTab(initialTab);
    setStepDraft({
      step: defaultStep,
      state: resolvedState,
      actualQty:
        stepObj?.actual_qty !== null && stepObj?.actual_qty !== undefined
          ? String(stepObj.actual_qty)
          : item.requested_qty !== null
            ? String(item.requested_qty)
            : "",
      locationNote:
        stepObj?.location_note ??
        (defaultStep === "PREPARE" || defaultStep === "RETURN"
          ? item.suggested_position?.location_note ?? ""
          : ""),
      note: stepObj?.note ?? "",
      shortagePriority: "HIGH",
    });
    setDemandDraft({
      requestedQty: item.requested_qty !== null ? String(item.requested_qty) : "",
      quantityMode: item.quantity_mode,
      note: item.note,
      carryScope: "CARRY_FORWARD",
    });
    setRemoveDraft({ reason: "", carryScope: "TODAY_ONLY" });
  };

  const addItemMutation = useMutation({
    mutationFn: async () => {
      if (!checklist) throw new Error("Danh sách chưa sẵn sàng.");
      const parsedQty = addQty.trim() !== "" ? Number(addQty) : null;
      return apiFetch(`/api/checklists/${checklist.id}/items`, {
        method: "POST",
        actorId,
        body: {
          itemId: addMode === "EXISTING" ? selectedItemId : undefined,
          newItem:
            addMode === "NEW"
              ? {
                  name: newName.trim(),
                  unit: newUnit.trim() || null,
                  source: newSource,
                  supplierName: newSource === "SUPPLIER" ? newSupplierName.trim() || null : null,
                  supplierPhone: newSource === "SUPPLIER" ? newSupplierPhone.trim() || null : null,
                }
              : undefined,
          requestedQty: parsedQty,
          quantityMode: addQtyMode,
          note: addNote.trim(),
          carryScope: addCarryScope,
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setShowAdd(false);
      setSelectedItemId("");
      setItemQuery("");
      setNewName("");
      setNewUnit("");
      setNewSupplierName("");
      setNewSupplierPhone("");
      setAddQty("");
      setAddNote("");
      setBannerError(null);
      void queryClient.invalidateQueries({ queryKey: checklistQueryKey });
      void queryClient.invalidateQueries({ queryKey: ["catalog-active"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể thêm dòng.");
    },
  });

  const stepMutation = useMutation({
    mutationFn: (payload: {
      checklistItemId: string;
      step: StepType;
      state: "PENDING" | "DONE" | "SHORT";
      actualQty: number | null;
      locationNote: string | null;
      note: string;
      shortagePriority?: TaskPriority;
      expectedVersion: number;
      expectedItemVersion: number;
      requestId: string;
    }) =>
      apiFetch<{
        ok: boolean;
        step?: ChecklistStep;
        task_id?: string | null;
        task_created?: boolean;
      }>(`/api/checklist-items/${payload.checklistItemId}/steps/${payload.step}`, {
        method: "PATCH",
        actorId,
        body: {
          state: payload.state,
          actualQty: payload.actualQty,
          locationNote: payload.locationNote,
          note: payload.note,
          shortagePriority: payload.shortagePriority ?? "HIGH",
          expectedVersion: payload.expectedVersion,
          expectedItemVersion: payload.expectedItemVersion,
          requestId: payload.requestId,
        },
      }),
    onMutate: async (payload) => {
      const stepKey = `${payload.checklistItemId}:${payload.step}`;
      setPendingSteps((prev) => ({ ...prev, [stepKey]: true }));
      await queryClient.cancelQueries({ queryKey: checklistQueryKey });

      const previousData = queryClient.getQueryData<{ checklist: ChecklistView | null }>(
        checklistQueryKey
      );

      // Cập nhật giao diện tức thì (0ms) — sẽ tự hoàn tác ngay nếu server báo lỗi hoặc mất mạng
      queryClient.setQueryData<{ checklist: ChecklistView | null }>(
        checklistQueryKey,
        (old) => {
          if (!old?.checklist) return old;
          return {
            checklist: {
              ...old.checklist,
              items: old.checklist.items.map((it) => {
                if (it.id !== payload.checklistItemId) return it;
                const prevStep = it.steps[payload.step];
                if (!prevStep) return it;
                return {
                  ...it,
                  needs_recheck: payload.state === "PENDING" ? it.needs_recheck : false,
                  steps: {
                    ...it.steps,
                    [payload.step]: {
                      ...prevStep,
                      state: payload.state,
                      actual_qty: payload.state === "PENDING" ? null : payload.actualQty,
                      location_note: payload.state === "PENDING" ? null : payload.locationNote,
                      note: payload.note,
                      confirmed_by: payload.state === "PENDING" ? null : actorId,
                      confirmed_by_name:
                        payload.state === "PENDING" ? null : actor?.display_name ?? null,
                      confirmed_at:
                        payload.state === "PENDING" ? null : new Date().toISOString(),
                    },
                  },
                };
              }),
            },
          };
        }
      );

      return { previousData, stepKey };
    },
    onSuccess: (res, payload) => {
      setDetailItemId(null);
      setBannerError(null);

      // Đồng bộ trực tiếp version & dữ liệu thật từ server vào cache (không cần tải lại cả danh sách)
      if (res?.step) {
        const serverStep = res.step;
        queryClient.setQueryData<{ checklist: ChecklistView | null }>(
          checklistQueryKey,
          (old) => {
            if (!old?.checklist) return old;
            return {
              checklist: {
                ...old.checklist,
                items: old.checklist.items.map((it) => {
                  if (it.id !== payload.checklistItemId) return it;
                  const existing = it.steps[payload.step];
                  return {
                    ...it,
                    open_shortage_task_id:
                      payload.state === "SHORT" && res.task_id
                        ? res.task_id
                        : it.open_shortage_task_id,
                    steps: {
                      ...it.steps,
                      [payload.step]: {
                        ...(existing ?? serverStep),
                        ...serverStep,
                        actual_qty:
                          serverStep.actual_qty !== null ? Number(serverStep.actual_qty) : null,
                        version: Number(serverStep.version),
                        confirmed_by_name:
                          serverStep.state === "PENDING"
                            ? null
                            : actor?.display_name ?? existing?.confirmed_by_name ?? null,
                      },
                    },
                  };
                }),
              },
            };
          }
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: checklistQueryKey });
      }

      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-inventory-low"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (err, _payload, ctx) => {
      // Hoàn tác giao diện ngay lập tức nếu backend chưa xác nhận
      if (ctx?.previousData) {
        queryClient.setQueryData(checklistQueryKey, ctx.previousData);
      }
      if (err instanceof ApiClientError && err.status === 409) {
        setBannerError(
          `${err.message} Hệ thống đã tải lại dữ liệu mới nhất — vui lòng kiểm tra lại.`
        );
        void refetch();
      } else {
        setBannerError(err instanceof Error ? err.message : "Thao tác chưa được lưu.");
      }
    },
    onSettled: (_data, _err, _payload, ctx) => {
      if (ctx?.stepKey) {
        setPendingSteps((prev) => {
          const next = { ...prev };
          delete next[ctx.stepKey];
          return next;
        });
      }
    },
  });

  const updateDemandMutation = useMutation({
    mutationFn: () => {
      if (!detailItem || !demandDraft) throw new Error("Thiếu dữ liệu.");
      return apiFetch(`/api/checklist-items/${detailItem.id}`, {
        method: "PATCH",
        actorId,
        body: {
          requestedQty:
            demandDraft.requestedQty.trim() !== "" ? Number(demandDraft.requestedQty) : null,
          quantityMode: demandDraft.quantityMode,
          note: demandDraft.note,
          carryScope: demandDraft.carryScope,
          expectedVersion: detailItem.version,
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setDetailItemId(null);
      setBannerError(null);
      void queryClient.invalidateQueries({ queryKey: checklistQueryKey });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể cập nhật nhu cầu.");
      if (err instanceof ApiClientError && err.status === 409) void refetch();
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: () => {
      if (!detailItem) throw new Error("Thiếu dữ liệu.");
      return apiFetch(`/api/checklist-items/${detailItem.id}`, {
        method: "DELETE",
        actorId,
        body: {
          reason: removeDraft.reason,
          carryScope: removeDraft.carryScope,
          openIncidentAction: removeDraft.openIncidentAction,
          expectedVersion: detailItem.version,
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setDetailItemId(null);
      setBannerError(null);
      void queryClient.invalidateQueries({ queryKey: checklistQueryKey });
    },
    onError: (err) => {
      if (
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.details?.requiresIncidentDecision
      ) {
        const openTask = err.details.openTask as { title?: string } | undefined;
        setRemoveDraft((prev) => ({
          ...prev,
          requiresIncidentDecision: true,
          openTaskTitle: openTask?.title || "Sự cố đang mở",
          openIncidentAction: "KEEP_OPEN",
        }));
      } else {
        setBannerError(err instanceof Error ? err.message : "Không thể bỏ mục.");
        if (err instanceof ApiClientError && err.status === 409) void refetch();
      }
    },
  });

  const isRowDone = (item: ChecklistItemView) =>
    direction === "OUTBOUND"
      ? item.steps.PICKUP?.state === "DONE" && item.steps.PREPARE?.state !== "SHORT"
      : item.steps.RETURN?.state === "DONE";

  const doneCount = useMemo(() => allItems.filter(isRowDone).length, [allItems, direction]); // eslint-disable-line react-hooks/exhaustive-deps
  const progressPct = allItems.length > 0 ? Math.round((doneCount / allItems.length) * 100) : 0;

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !item.name_snapshot.toLowerCase().includes(q) &&
          !item.note.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      const done = isRowDone(item);
      if (tabFilter === "todo" && done) return false;
      if (tabFilter === "done" && !done) return false;
      return true;
    });
  }, [allItems, search, tabFilter, direction]); // eslint-disable-line react-hooks/exhaustive-deps

  const groupedItems = useMemo(() => {
    const order = ["Bánh mì", "Nước", "Dụng cụ - Bao bì"];
    const map = new Map<string, ChecklistItemView[]>();
    for (const item of filteredItems) {
      const rawCat = item.category?.trim() || "Khác";
      const cat =
        rawCat === "Bao bì - Thiết bị" || rawCat === "Bao bì - Dụng cụ"
          ? "Dụng cụ - Bao bì"
          : rawCat;
      const list = map.get(cat) ?? [];
      list.push(item);
      map.set(cat, list);
    }

    // Trong "Dụng cụ - Bao bì", luôn đưa Dụng cụ lên trước Bao bì/Than
    const packagingNames = new Set([
      "Bao giấy",
      "Bao nilong",
      "Ly lớn",
      "Nắp ly lớn",
      "Ly nhỏ",
      "Nắp ly nhỏ",
      "Than",
    ]);
    const toolGroup = map.get("Dụng cụ - Bao bì");
    if (toolGroup) {
      toolGroup.sort((a, b) => {
        const aPack = packagingNames.has(a.name_snapshot) ? 1 : 0;
        const bPack = packagingNames.has(b.name_snapshot) ? 1 : 0;
        if (aPack !== bPack) return aPack - bPack;
        return a.sort_order - b.sort_order;
      });
    }

    return Array.from(map.entries()).sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a[0].localeCompare(b[0], "vi");
    });
  }, [filteredItems]);

  const catalogSuggestions = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    const list = catalogData?.items ?? [];
    if (!q) return list;
    return list.filter((i) => i.name.toLowerCase().includes(q));
  }, [catalogData, itemQuery]);

  const handleQuickTick = (item: ChecklistItemView, step: StepType, stepObj: ChecklistStep) => {
    // Nếu đang báo thiếu (SHORT), mở modal để xem/cập nhật chi tiết
    if (stepObj.state === "SHORT") {
      openItemModal(item, "STEP", step, "SHORT");
      return;
    }

    // Nếu đã tick (DONE) -> untick 1 chạm về PENDING (tự hoàn trả tồn kho nếu là PICKUP/RETURN)
    if (stepObj.state === "DONE") {
      stepMutation.mutate({
        checklistItemId: item.id,
        step,
        state: "PENDING",
        actualQty: null,
        locationNote: null,
        note: "",
        expectedVersion: stepObj.version,
        expectedItemVersion: item.version,
        requestId: createRequestId(),
      });
      return;
    }

    const suggestedLoc =
      step === "PREPARE" || step === "RETURN"
        ? stepObj.location_note || item.suggested_position?.location_note || null
        : null;

    stepMutation.mutate({
      checklistItemId: item.id,
      step,
      state: "DONE",
      actualQty: item.quantity_mode === "EXACT" ? item.requested_qty : null,
      locationNote: suggestedLoc,
      note: stepObj.note || "",
      expectedVersion: stepObj.version,
      expectedItemVersion: item.version,
      requestId: createRequestId(),
    });
  };

  const querySuffix = `?date=${encodeURIComponent(businessDate)}&branchId=${encodeURIComponent(
    branchId
  )}&shiftId=${encodeURIComponent(shiftId)}`;

  return (
    <div>
      <div className="loi-page-sticky">
      {/* Compact Header: Title + Date/Shift */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="loi-h1">
            {isHoangStaff || isSangKitchen
              ? direction === "OUTBOUND"
                ? "Soạn hàng đi"
                : "Soạn hàng về"
              : "Danh sách"}
          </h1>
          {isHoangStaff && hoangBranch && (
            <span className="loi-badge">{hoangBranch.name}</span>
          )}
          {isSangKitchen && (
            <span className="loi-badge loi-badge-ok">Bếp & Đất Đỏ</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            aria-label="Ngày vận hành"
            value={businessDate}
            onChange={(e) => {
              setBusinessDate(e.target.value);
              setBannerInfo(null);
            }}
            className="loi-input text-xs py-1.5 px-2"
          />
          <select
            aria-label="Chọn ca bán"
            value={shiftId}
            onChange={(e) => {
              setShiftId(e.target.value);
              setBannerInfo(null);
            }}
            className="loi-select text-xs py-1.5 px-2 max-w-[140px]"
          >
            {shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sang (Bếp & Đất Đỏ): chọn nhanh 1 chạm giữa Phước Hải / Đất Đỏ */}
      {isSangKitchen && branches.length > 0 && (
        <div className="loi-seg mt-2">
          {branches.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setBranchId(b.id);
                setBannerInfo(null);
              }}
              className={`loi-seg-btn ${branchId === b.id ? "active" : ""}`}
            >
              {b.name}
            </button>
          ))}
        </div>
      )}

      {/* Như (Quản lý): chọn chi nhánh + chuyển đổi Mang đi / Đem về */}
      {!isHoangStaff && !isSangKitchen && (
        <div className="flex items-center gap-2 mt-2">
          <select
            aria-label="Chọn chi nhánh"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setBannerInfo(null);
            }}
            className="loi-select flex-1 py-1.5"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <div className="loi-seg flex-[1.4]">
            <Link
              href={`/outbound${querySuffix}`}
              className={`loi-seg-btn ${direction === "OUTBOUND" ? "active" : ""}`}
            >
              Mang đi
            </Link>
            <Link
              href={`/returns${querySuffix}`}
              className={`loi-seg-btn ${direction === "RETURN" ? "active" : ""}`}
            >
              Đem về
            </Link>
          </div>
        </div>
      )}

      {/* Progress summary + Supplier directory + Add button */}
      <div className="flex items-center gap-2 mt-2.5">
        <strong className="text-[13.5px] whitespace-nowrap">
          {direction === "OUTBOUND" ? "Đã lấy" : "Đã đem về"} {doneCount}/{allItems.length}
        </strong>
        <div className="loi-bar flex-1 m-0">
          <i style={{ width: `${progressPct}%` }} />
        </div>
        {direction === "OUTBOUND" && supplierItems.length > 0 && (
          <button
            type="button"
            onClick={() => setShowSuppliers(true)}
            className="loi-btn-sub whitespace-nowrap"
          >
            ☎ NCC ({supplierItems.length})
          </button>
        )}
        {checklist && (
          <button type="button" onClick={() => setShowAdd(true)} className="loi-btn-sub">
            + Thêm
          </button>
        )}
      </div>

      {/* Underline tabs + search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="loi-tabs m-0 border-0">
          <button
            type="button"
            onClick={() => setTabFilter("all")}
            className={`loi-tab ${tabFilter === "all" ? "active" : ""}`}
          >
            Tất cả ({allItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTabFilter("todo")}
            className={`loi-tab ${tabFilter === "todo" ? "active" : ""}`}
          >
            Chưa xong ({allItems.length - doneCount})
          </button>
          <button
            type="button"
            onClick={() => setTabFilter("done")}
            className={`loi-tab ${tabFilter === "done" ? "active" : ""}`}
          >
            Đã xong ({doneCount})
          </button>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm món..."
          className="loi-input text-xs py-1 px-2.5 w-36 sm:w-44"
        />
      </div>
      </div>

      {bannerInfo && (
        <div className="loi-card mt-2 bg-[#f0f7ff] border-[#cfe5fa] text-[#245b90] text-xs flex items-center justify-between">
          <span>{bannerInfo}</span>
          <button type="button" onClick={() => setBannerInfo(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {bannerError && (
        <div className="loi-card mt-2 bg-[#fff5f5] border-[#f5c2c7] text-[#b42336] text-xs flex items-center justify-between gap-2">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => {
              setBannerError(null);
              void refetch();
            }}
            className="loi-btn-danger py-1 px-2 text-xs shrink-0"
          >
            Tải lại
          </button>
        </div>
      )}

      {/* Compact Checklist Card */}
      <div className="loi-card px-2.5 py-1 mt-2">
        {isLoading || ensureMutation.isPending ? (
          <div className="py-8 text-center loi-muted">Đang tải danh sách...</div>
        ) : error ? (
          <div className="py-6 text-center text-xs text-[#b42336]">
            Lỗi tải danh sách.{" "}
            <button type="button" onClick={() => void refetch()} className="underline font-semibold">
              Thử lại
            </button>
          </div>
        ) : !checklist ? (
          <div className="py-6 text-center loi-muted space-y-2">
            <p>Chưa có danh sách cho ngày/ca/chi nhánh này.</p>
            <button
              type="button"
              onClick={() => ensureMutation.mutate()}
              className="loi-btn-primary"
            >
              Khởi tạo danh sách
            </button>
          </div>
        ) : (
          <>
            {/* Column header */}
            <div
              className={`loi-line min-h-[28px] py-0 text-[11px] text-[#596779] ${
                direction === "RETURN" ? "loi-line-return" : ""
              }`}
            >
              <span>Mặt hàng / vị trí</span>
              {direction === "OUTBOUND" && <span className="text-center">Soạn</span>}
              <span className="text-center">{direction === "OUTBOUND" ? "Lấy" : "Về"}</span>
            </div>

            {filteredItems.length === 0 ? (
              <div className="py-6 text-center loi-muted">
                {allItems.length === 0
                  ? "Danh sách rỗng (không có mục cần kiểm tra). Bấm '+ Thêm' để thêm mặt hàng."
                  : "Không có mục nào khớp bộ lọc."}
              </div>
            ) : (
              groupedItems.map(([categoryName, categoryItems], groupIdx) => (
                <div key={categoryName} className={groupIdx > 0 ? "mt-3" : "mt-1"}>
                  {/* Thanh chia ngang từng category */}
                  <div className="flex items-center gap-2 py-2 -mx-2.5 px-2.5 bg-[#eef4fb] border-y-2 border-[#246cc4]/30">
                    <span className="text-[12px] font-extrabold uppercase tracking-wide text-[#1d4f8a]">
                      {categoryName}
                    </span>
                    <span className="h-[1px] flex-1 bg-[#246cc4]/25" />
                    <span className="text-[11px] font-semibold text-[#596779]">
                      {categoryItems.length} mục
                    </span>
                  </div>
                  {categoryItems.map((item, idx) => {
                const prep = item.steps.PREPARE;
                const pickup = item.steps.PICKUP;
                const ret = item.steps.RETURN;

                const qtyLabel =
                  item.quantity_mode === "EXACT" && item.requested_qty !== null
                    ? `${item.requested_qty}${item.unit_snapshot ? " " + item.unit_snapshot : ""}`
                    : item.quantity_mode === "REMAINDER"
                      ? "Phần dư"
                      : "";

                const subtitle =
                  item.source_snapshot === "SUPPLIER" && direction === "OUTBOUND"
                    ? `NCC: ${item.supplier?.name || "Chưa cập nhật"}${
                        item.supplier?.phone ? ` · SĐT: ${item.supplier.phone}` : ""
                      }${item.supplier?.location ? ` · Đ/c: ${item.supplier.location}` : ""}`
                    : prep?.location_note ||
                      ret?.location_note ||
                      item.suggested_position?.location_note ||
                      "Chưa ghi vị trí";

                const actorHint =
                  pickup?.confirmed_by_name ||
                  prep?.confirmed_by_name ||
                  ret?.confirmed_by_name ||
                  "";

                return (
                  <div
                    key={item.id}
                    className={`loi-line ${direction === "RETURN" ? "loi-line-return" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => openItemModal(item, "STEP")}
                      className="text-left min-w-0 py-1 pr-1"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-[13.5px] text-[#19232d]">
                          {idx + 1}. {item.name_snapshot}
                          {qtyLabel ? ` · ${qtyLabel}` : ""}
                        </strong>
                        {item.needs_recheck && (
                          <span className="loi-badge loi-badge-urgent">Kiểm tra lại</span>
                        )}
                        {item.open_shortage_task_id && (
                          <span className="loi-badge loi-badge-urgent">Đang thiếu</span>
                        )}
                        {!item.carry_forward && (
                          <span className="loi-badge loi-badge-neutral">Chỉ hôm nay</span>
                        )}
                      </div>
                      <span className="block text-[11.5px] text-[#596779] truncate">
                        {subtitle}
                        {actorHint ? ` · ${actorHint}` : ""}
                        {item.note ? ` · ${item.note}` : ""}
                      </span>
                    </button>

                    {direction === "OUTBOUND" && (
                      <div className="text-center">
                        {item.source_snapshot === "SUPPLIER" || !prep ? (
                          <span className="text-[#9ba5af] text-xs" title="Không áp dụng (NCC)">
                            N/A
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(pendingSteps[`${item.id}:PREPARE`])}
                            aria-label={`Soạn ${item.name_snapshot}`}
                            onClick={() => handleQuickTick(item, "PREPARE", prep)}
                            className={`loi-tick ${
                              prep.state === "DONE"
                                ? "done"
                                : prep.state === "SHORT"
                                  ? "short"
                                  : ""
                            } ${pendingSteps[`${item.id}:PREPARE`] ? "opacity-60" : ""}`}
                          >
                            {prep.state === "DONE" ? "✓" : prep.state === "SHORT" ? "!" : "○"}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="text-center">
                      {direction === "OUTBOUND" && pickup && (
                        <button
                          type="button"
                          disabled={Boolean(pendingSteps[`${item.id}:PICKUP`])}
                          aria-label={`Lấy ${item.name_snapshot}`}
                          onClick={() => handleQuickTick(item, "PICKUP", pickup)}
                          className={`loi-tick ${
                            pickup.state === "DONE"
                              ? "done"
                              : pickup.state === "SHORT"
                                ? "short"
                                : ""
                          } ${pendingSteps[`${item.id}:PICKUP`] ? "opacity-60" : ""}`}
                        >
                          {pickup.state === "DONE" ? "✓" : pickup.state === "SHORT" ? "!" : "○"}
                        </button>
                      )}
                      {direction === "RETURN" && ret && (
                        <button
                          type="button"
                          disabled={Boolean(pendingSteps[`${item.id}:RETURN`])}
                          aria-label={`Đem về ${item.name_snapshot}`}
                          onClick={() => handleQuickTick(item, "RETURN", ret)}
                          className={`loi-tick ${
                            ret.state === "DONE"
                              ? "done"
                              : ret.state === "SHORT"
                                ? "short"
                                : ""
                          } ${pendingSteps[`${item.id}:RETURN`] ? "opacity-60" : ""}`}
                        >
                          {ret.state === "DONE" ? "✓" : ret.state === "SHORT" ? "!" : "○"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
                </div>
              ))
            )}
          </>
        )}
      </div>

      {/* Live Supplier Directory Modal (đồng bộ trực tiếp từ trang Nhà cung cấp của Như) */}
      <Modal
        open={showSuppliers}
        title={`Danh bạ Nhà cung cấp (${supplierItems.length})`}
        onClose={() => setShowSuppliers(false)}
      >
        {supplierItems.length === 0 ? (
          <p className="loi-muted text-center py-6">Chưa có nhà cung cấp nào.</p>
        ) : (
          <div className="space-y-2">
            {supplierItems.map((sup) => {
              const tel = formatTelHref(sup.supplier_phone);
              return (
                <div
                  key={sup.id}
                  className="p-3 rounded-xl border border-[#e8edf0] bg-white space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[14px] text-[#19232d]">{sup.name}</strong>
                    {tel && (
                      <a href={tel} className="loi-btn-sub py-1 px-2.5 text-xs">
                        ☎ Gọi ngay
                      </a>
                    )}
                  </div>
                  <div className="text-xs text-[#19232d]">
                    <strong>NCC:</strong> {sup.supplier_name || "Chưa cập nhật"}
                  </div>
                  <div className="text-xs text-[#596779]">
                    <strong>SĐT:</strong> {sup.supplier_phone || "Chưa cập nhật"}
                  </div>
                  <div className="text-xs text-[#596779]">
                    <strong>Địa chỉ:</strong> {sup.supplier_location || "Chưa cập nhật"}
                  </div>
                  {sup.note && <div className="text-[11.5px] text-[#596779]">{sup.note}</div>}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Add Item Modal */}
      <Modal
        open={showAdd}
        title={direction === "OUTBOUND" ? "Thêm đồ mang đi" : "Thêm đồ đem về"}
        onClose={() => setShowAdd(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addItemMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="loi-seg">
            <button
              type="button"
              onClick={() => setAddMode("EXISTING")}
              className={`loi-seg-btn ${addMode === "EXISTING" ? "active" : ""}`}
            >
              Từ danh mục
            </button>
            <button
              type="button"
              onClick={() => setAddMode("NEW")}
              className={`loi-seg-btn ${addMode === "NEW" ? "active" : ""}`}
            >
              Tạo món mới
            </button>
          </div>

          {addMode === "EXISTING" ? (
            <div className="space-y-2">
              <input
                type="text"
                value={itemQuery}
                onChange={(e) => setItemQuery(e.target.value)}
                placeholder="Gõ tên để lọc gợi ý..."
                className="loi-input w-full"
              />
              <select
                required
                value={selectedItemId}
                onChange={(e) => setSelectedItemId(e.target.value)}
                className="loi-select w-full"
              >
                <option value="">-- Chọn mặt hàng --</option>
                {catalogSuggestions.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} {i.unit ? `(${i.unit})` : ""} ·{" "}
                    {i.source === "SUPPLIER" ? "NCC" : "Bếp"}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Tên hàng mới *"
                className="loi-input w-full"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="Đơn vị (tùy chọn)"
                  className="loi-input w-full"
                />
                <select
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value as ItemSource)}
                  className="loi-select w-full"
                >
                  <option value="KITCHEN">Nguồn: Bếp</option>
                  <option value="SUPPLIER">Nguồn: NCC</option>
                </select>
              </div>
              {newSource === "SUPPLIER" && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newSupplierName}
                    onChange={(e) => setNewSupplierName(e.target.value)}
                    placeholder="Tên NCC"
                    className="loi-input w-full"
                  />
                  <input
                    type="text"
                    value={newSupplierPhone}
                    onChange={(e) => setNewSupplierPhone(e.target.value)}
                    placeholder="SĐT NCC (tùy chọn)"
                    className="loi-input w-full"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="loi-muted block mb-1">Kiểu số lượng</label>
              <select
                value={addQtyMode}
                onChange={(e) => setAddQtyMode(e.target.value as QuantityMode)}
                className="loi-select w-full"
              >
                <option value="EXACT">Số lượng cụ thể</option>
                <option value="CHECK_ONLY">Chỉ tick có/không</option>
                {direction === "RETURN" && <option value="REMAINDER">Phần còn dư</option>}
              </select>
            </div>
            <div>
              <label className="loi-muted block mb-1">
                Số lượng {addQtyMode === "EXACT" ? "*" : ""}
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                required={addQtyMode === "EXACT"}
                value={addQty}
                onChange={(e) => setAddQty(e.target.value)}
                placeholder="Chưa nhập"
                className="loi-input w-full"
              />
            </div>
          </div>

          <div>
            <label className="loi-muted block mb-1">Phạm vi áp dụng</label>
            <select
              value={addCarryScope}
              onChange={(e) =>
                setAddCarryScope(e.target.value as "CARRY_FORWARD" | "TODAY_ONLY")
              }
              className="loi-select w-full"
            >
              <option value="CARRY_FORWARD">Từ hôm nay (kế thừa ngày sau)</option>
              <option value="TODAY_ONLY">Chỉ hôm nay (tạm thời)</option>
            </select>
          </div>

          <div>
            <label className="loi-muted block mb-1">Ghi chú</label>
            <input
              type="text"
              value={addNote}
              onChange={(e) => setAddNote(e.target.value)}
              placeholder="VD: Chia 2 thùng..."
              className="loi-input w-full"
            />
          </div>

          <button
            type="submit"
            disabled={addItemMutation.isPending}
            className="loi-btn-primary w-full"
          >
            {addItemMutation.isPending ? "Đang thêm..." : "Thêm vào danh sách"}
          </button>
        </form>
      </Modal>

      {/* Item & Step Detail Modal */}
      <Modal
        open={Boolean(detailItem)}
        title={detailItem ? detailItem.name_snapshot : ""}
        onClose={() => setDetailItemId(null)}
      >
        {detailItem && (
          <div className="space-y-3">
            {/* Supplier info & call link if SUPPLIER */}
            {detailItem.source_snapshot === "SUPPLIER" && direction === "OUTBOUND" && (
              <div className="p-2.5 rounded-xl bg-[#f5f0ff] text-xs space-y-1">
                <div>
                  <strong>Nhà cung cấp:</strong> {detailItem.supplier?.name || "Chưa cập nhật"}
                </div>
                {detailItem.supplier?.location && (
                  <div>
                    <strong>Địa chỉ:</strong> {detailItem.supplier.location}
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span>
                    <strong>SĐT:</strong> {detailItem.supplier?.phone || "Chưa cập nhật"}
                  </span>
                  {formatTelHref(detailItem.supplier?.phone) && (
                    <a
                      href={formatTelHref(detailItem.supplier?.phone)!}
                      className="loi-btn-sub py-1 px-2 text-xs"
                    >
                      Gọi NCC
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Open shortage link */}
            {detailItem.open_shortage_task_id && (
              <Link
                href={`/tasks?highlight=${detailItem.open_shortage_task_id}`}
                className="block p-2 rounded-xl bg-[#ffe8e9] text-[#b42336] text-xs font-semibold no-underline"
              >
                Đang có sự cố thiếu mở · Nhấn để xem & điều phối →
              </Link>
            )}

            {/* Position memory hint */}
            {detailItem.suggested_position && (
              <p className="loi-muted bg-[#f4f6f8] p-2 rounded-lg">
                <strong>Vị trí ghi nhận gần nhất:</strong>{" "}
                {detailItem.suggested_position.location_note} (
                {detailItem.suggested_position.observed_by_name || "NV"} ·{" "}
                {formatDateTimeVN(detailItem.suggested_position.observed_at)})
              </p>
            )}

            {/* Modal sub-tabs */}
            <div className="loi-seg">
              <button
                type="button"
                onClick={() => setModalTab("STEP")}
                className={`loi-seg-btn ${modalTab === "STEP" ? "active" : ""}`}
              >
                Xác nhận / Thiếu
              </button>
              <button
                type="button"
                onClick={() => setModalTab("DEMAND")}
                className={`loi-seg-btn ${modalTab === "DEMAND" ? "active" : ""}`}
              >
                Sửa SL / Ghi chú
              </button>
              <button
                type="button"
                onClick={() => setModalTab("REMOVE")}
                className={`loi-seg-btn ${modalTab === "REMOVE" ? "active" : ""}`}
              >
                Bỏ món
              </button>
            </div>

            {/* Tab 1: Step update */}
            {modalTab === "STEP" && stepDraft && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const stepObj = detailItem.steps[stepDraft.step];
                  if (!stepObj) return;
                  const parsedActual =
                    stepDraft.actualQty.trim() !== "" ? Number(stepDraft.actualQty) : null;
                  stepMutation.mutate({
                    checklistItemId: detailItem.id,
                    step: stepDraft.step,
                    state: stepDraft.state,
                    actualQty: stepDraft.state === "PENDING" ? null : parsedActual,
                    locationNote:
                      stepDraft.state === "PENDING"
                        ? null
                        : stepDraft.locationNote.trim() || null,
                    note: stepDraft.note,
                    shortagePriority: stepDraft.shortagePriority,
                    expectedVersion: stepObj.version,
                    expectedItemVersion: detailItem.version,
                    requestId: createRequestId(),
                  });
                }}
                className="space-y-2.5"
              >
                {direction === "OUTBOUND" && detailItem.source_snapshot === "KITCHEN" && (
                  <div>
                    <label className="loi-muted block mb-1">Công đoạn</label>
                    <select
                      value={stepDraft.step}
                      onChange={(e) => {
                        const nextStep = e.target.value as StepType;
                        const s = detailItem.steps[nextStep];
                        setStepDraft({
                          ...stepDraft,
                          step: nextStep,
                          state:
                            s?.state === "SHORT"
                              ? "SHORT"
                              : s?.state === "DONE"
                                ? "DONE"
                                : "DONE",
                          actualQty:
                            s?.actual_qty !== null && s?.actual_qty !== undefined
                              ? String(s.actual_qty)
                              : detailItem.requested_qty !== null
                                ? String(detailItem.requested_qty)
                                : "",
                          locationNote:
                            s?.location_note ??
                            (nextStep === "PREPARE"
                              ? detailItem.suggested_position?.location_note ?? ""
                              : ""),
                          note: s?.note ?? "",
                        });
                      }}
                      className="loi-select w-full"
                    >
                      <option value="PREPARE">1. Soạn hàng (Bếp)</option>
                      <option value="PICKUP">2. Lấy hàng</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="loi-muted block mb-1">Trạng thái xác nhận</label>
                  <select
                    value={stepDraft.state}
                    onChange={(e) =>
                      setStepDraft({
                        ...stepDraft,
                        state: e.target.value as "DONE" | "SHORT" | "PENDING",
                      })
                    }
                    className="loi-select w-full"
                  >
                    <option value="DONE">Đủ / Đã hoàn thành</option>
                    <option value="SHORT">Thiếu (tạo/cập nhật sự cố)</option>
                    <option value="PENDING">Bỏ xác nhận (chưa kiểm tra)</option>
                  </select>
                </div>

                {stepDraft.state !== "PENDING" && (
                  <div>
                    <label className="loi-muted block mb-1">
                      Số lượng thực tế{" "}
                      {detailItem.requested_qty !== null
                        ? `(yêu cầu: ${detailItem.requested_qty} ${detailItem.unit_snapshot || ""})`
                        : "(bỏ trống nếu không đếm)"}
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={stepDraft.actualQty}
                      onChange={(e) =>
                        setStepDraft({ ...stepDraft, actualQty: e.target.value })
                      }
                      className="loi-input w-full"
                    />
                    {stepDraft.state === "SHORT" &&
                      detailItem.requested_qty !== null &&
                      stepDraft.actualQty.trim() !== "" && (
                        <p className="text-xs text-[#b42336] font-semibold mt-1">
                          Thiếu dự tính:{" "}
                          {computeShortageQty(
                            detailItem.requested_qty,
                            Number(stepDraft.actualQty)
                          )}{" "}
                          {detailItem.unit_snapshot || ""}
                        </p>
                      )}
                  </div>
                )}

                {stepDraft.state === "SHORT" && (
                  <div>
                    <label className="loi-muted block mb-1">Ưu tiên sự cố</label>
                    <select
                      value={stepDraft.shortagePriority}
                      onChange={(e) =>
                        setStepDraft({
                          ...stepDraft,
                          shortagePriority: e.target.value as TaskPriority,
                        })
                      }
                      className="loi-select w-full"
                    >
                      <option value="URGENT">Khẩn cấp (Xử lý ngay)</option>
                      <option value="HIGH">Cao (Trong ca hiện tại)</option>
                      <option value="MEDIUM">Trung bình (Trước ca tiếp theo)</option>
                    </select>
                  </div>
                )}

                {stepDraft.state !== "PENDING" &&
                  (stepDraft.step === "PREPARE" || stepDraft.step === "RETURN") && (
                    <div>
                      <label className="loi-muted block mb-1">
                        Vị trí thực tế tại bếp (ghi nhớ cho lần sau)
                      </label>
                      <input
                        type="text"
                        value={stepDraft.locationNote}
                        onChange={(e) =>
                          setStepDraft({ ...stepDraft, locationNote: e.target.value })
                        }
                        placeholder="VD: Thùng xanh, kệ inox..."
                        className="loi-input w-full"
                      />
                    </div>
                  )}

                <div>
                  <label className="loi-muted block mb-1">
                    Ghi chú / Lý do thiếu / Tình trạng thực tế
                  </label>
                  <input
                    type="text"
                    value={stepDraft.note}
                    onChange={(e) => setStepDraft({ ...stepDraft, note: e.target.value })}
                    className="loi-input w-full"
                  />
                </div>

                {direction === "RETURN" &&
                  detailItem.quantity_mode === "REMAINDER" &&
                  detailItem.steps.RETURN && (
                    <button
                      type="button"
                      onClick={() =>
                        stepMutation.mutate({
                          checklistItemId: detailItem.id,
                          step: "RETURN",
                          state: "DONE",
                          actualQty: 0,
                          locationNote: null,
                          note: "Không còn dư",
                          expectedVersion: detailItem.steps.RETURN!.version,
                          expectedItemVersion: detailItem.version,
                          requestId: createRequestId(),
                        })
                      }
                      className="loi-btn-sub w-full"
                    >
                      Xác nhận 0 (Không còn dư — không báo thiếu)
                    </button>
                  )}

                <button
                  type="submit"
                  disabled={stepMutation.isPending}
                  className="loi-btn-primary w-full"
                >
                  {stepMutation.isPending ? "Đang lưu..." : "Lưu xác nhận"}
                </button>
              </form>
            )}

            {/* Tab 2: Demand edit */}
            {modalTab === "DEMAND" && demandDraft && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateDemandMutation.mutate();
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="loi-muted block mb-1">Kiểu số lượng</label>
                    <select
                      value={demandDraft.quantityMode}
                      onChange={(e) =>
                        setDemandDraft({
                          ...demandDraft,
                          quantityMode: e.target.value as QuantityMode,
                        })
                      }
                      className="loi-select w-full"
                    >
                      <option value="EXACT">Số lượng cụ thể</option>
                      <option value="CHECK_ONLY">Chỉ tick có/không</option>
                      {direction === "RETURN" && (
                        <option value="REMAINDER">Phần còn dư</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="loi-muted block mb-1">Số lượng cần</label>
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required={demandDraft.quantityMode === "EXACT"}
                      value={demandDraft.requestedQty}
                      onChange={(e) =>
                        setDemandDraft({ ...demandDraft, requestedQty: e.target.value })
                      }
                      className="loi-input w-full"
                    />
                  </div>
                </div>

                <div>
                  <label className="loi-muted block mb-1">Phạm vi kế thừa</label>
                  <select
                    value={demandDraft.carryScope}
                    onChange={(e) =>
                      setDemandDraft({
                        ...demandDraft,
                        carryScope: e.target.value as "CARRY_FORWARD" | "TODAY_ONLY",
                      })
                    }
                    className="loi-select w-full"
                  >
                    <option value="CARRY_FORWARD">Từ hôm nay (kế thừa ngày sau)</option>
                    <option value="TODAY_ONLY">Chỉ hôm nay</option>
                  </select>
                </div>

                <div>
                  <label className="loi-muted block mb-1">Ghi chú dòng</label>
                  <input
                    type="text"
                    value={demandDraft.note}
                    onChange={(e) => setDemandDraft({ ...demandDraft, note: e.target.value })}
                    className="loi-input w-full"
                  />
                </div>

                <button
                  type="submit"
                  disabled={updateDemandMutation.isPending}
                  className="loi-btn-primary w-full"
                >
                  {updateDemandMutation.isPending ? "Đang lưu..." : "Lưu thay đổi nhu cầu"}
                </button>
              </form>
            )}

            {/* Tab 3: Remove */}
            {modalTab === "REMOVE" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  deleteItemMutation.mutate();
                }}
                className="space-y-2.5"
              >
                <div>
                  <label className="loi-muted block mb-1">Phạm vi bỏ món</label>
                  <select
                    value={removeDraft.carryScope}
                    onChange={(e) =>
                      setRemoveDraft({
                        ...removeDraft,
                        carryScope: e.target.value as "TODAY_ONLY" | "REMOVE_PERMANENT",
                      })
                    }
                    className="loi-select w-full"
                  >
                    <option value="TODAY_ONLY">Chỉ hôm nay (ngày sau vẫn khôi phục)</option>
                    <option value="REMOVE_PERMANENT">Bỏ lâu dài (không kế thừa ngày sau)</option>
                  </select>
                </div>

                <div>
                  <label className="loi-muted block mb-1">Lý do bỏ</label>
                  <input
                    type="text"
                    value={removeDraft.reason}
                    onChange={(e) =>
                      setRemoveDraft({ ...removeDraft, reason: e.target.value })
                    }
                    placeholder="VD: Hôm nay không cần món này"
                    className="loi-input w-full"
                  />
                </div>

                {removeDraft.requiresIncidentDecision && (
                  <div className="p-2.5 rounded-xl bg-[#fff5f5] border border-[#f5c2c7] text-xs space-y-1.5">
                    <p className="font-semibold text-[#b42336]">
                      Mục này đang có sự cố mở (&ldquo;{removeDraft.openTaskTitle}&rdquo;):
                    </p>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name="incAction"
                        checked={removeDraft.openIncidentAction === "KEEP_OPEN"}
                        onChange={() =>
                          setRemoveDraft({ ...removeDraft, openIncidentAction: "KEEP_OPEN" })
                        }
                      />
                      Giữ sự cố mở để theo dõi
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name="incAction"
                        checked={removeDraft.openIncidentAction === "CANCEL_WITH_REASON"}
                        onChange={() =>
                          setRemoveDraft({
                            ...removeDraft,
                            openIncidentAction: "CANCEL_WITH_REASON",
                          })
                        }
                      />
                      Hủy sự cố kèm lý do ở trên
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={deleteItemMutation.isPending}
                  className="loi-btn-danger w-full py-2.5"
                >
                  {deleteItemMutation.isPending ? "Đang bỏ..." : "Xác nhận bỏ khỏi danh sách"}
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
