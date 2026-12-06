"use client";

import React, { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { Modal } from "@/components/Modal";
import { apiFetch, createRequestId } from "@/lib/client/api";
import { formatDateTimeVN } from "@/lib/time/vietnam";
import type { Location } from "@/lib/domain/types";

interface BalanceRow {
  id: string;
  location_id: string;
  location_name: string;
  qty_on_hand: number;
  qty_damaged: number;
  min_threshold: number | null;
  is_low: boolean;
  note: string;
  updated_by_name: string | null;
  updated_at: string;
}

interface InventoryItemRow {
  id: string;
  name: string;
  category: string | null;
  unit: string | null;
  source: string;
  note: string;
  total_qty: number;
  any_low: boolean;
  balances: BalanceRow[];
}

interface MovementRow {
  id: string;
  item_id: string;
  item_name: string;
  unit: string | null;
  location_id: string;
  location_name: string;
  movement_type: string;
  delta_qty: number;
  before_qty: number;
  after_qty: number;
  note: string;
  actor_name: string;
  created_at: string;
}

type MovementType =
  | "IN_PURCHASE"
  | "IN_PRODUCED"
  | "STOCKTAKE"
  | "OUT_USE"
  | "DAMAGED"
  | "THRESHOLD_SET";

const MOVEMENT_LABELS: Record<string, string> = {
  IN_PURCHASE: "Nhập mua",
  IN_PRODUCED: "Bếp làm thêm",
  RETURN_IN: "Đem hàng về",
  STOCKTAKE: "Kiểm kê",
  OUT_USE: "Xuất / Lấy đi",
  DAMAGED: "Hỏng / Hủy",
  THRESHOLD_SET: "Đặt ngưỡng nhắc",
};

const PACKAGING_NAMES = new Set([
  "Bao giấy",
  "Bao nilong",
  "Ly lớn",
  "Nắp ly lớn",
  "Ly nhỏ",
  "Nắp ly nhỏ",
  "Than",
]);

const TOOL_KEYWORDS = ["thớt", "thao", "spatula", "muỗng", "khay", "kẹp gắp", "dao"];

type InventoryGroup = "Thực phẩm" | "Bao bì & Than" | "Dụng cụ";

function getInventoryGroup(item: Pick<InventoryItemRow, "name" | "category">): InventoryGroup {
  const lower = item.name.trim().toLowerCase();
  if (PACKAGING_NAMES.has(item.name) || lower.includes("than")) return "Bao bì & Than";
  if (TOOL_KEYWORDS.some((kw) => lower.includes(kw))) return "Dụng cụ";
  if (item.category === "Bánh mì" || item.category === "Nước") return "Thực phẩm";
  return "Dụng cụ";
}

function normalizeVN(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function InventoryView() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { actorId } = useOperationalContext();

  const [locationId, setLocationId] = useState<string>(
    searchParams.get("locationId") || ""
  );
  const [viewTab, setViewTab] = useState<
    "all" | "low" | "food" | "packaging" | "tools" | "history"
  >("all");
  const [search, setSearch] = useState("");
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Modal state for recording stock movement
  const [selectedItem, setSelectedItem] = useState<InventoryItemRow | null>(null);
  const [modalLocId, setModalLocId] = useState<string>("");
  const [movementType, setMovementType] = useState<MovementType>("STOCKTAKE");
  const [qtyInput, setQtyInput] = useState<string>("");
  const [thresholdInput, setThresholdInput] = useState<string>("");
  const [noteInput, setNoteInput] = useState<string>("");

  const { data, isLoading, error, refetch } = useQuery<{
    locations: Location[];
    items: InventoryItemRow[];
    movements: MovementRow[];
  }>({
    queryKey: ["inventory", locationId],
    queryFn: () => {
      const qs = locationId ? `?locationId=${encodeURIComponent(locationId)}` : "";
      return apiFetch(`/api/inventory${qs}`);
    },
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 10000 : false,
  });

  const locations = useMemo(() => data?.locations ?? [], [data]);
  const allItems = useMemo(() => data?.items ?? [], [data]);
  const movements = useMemo(() => data?.movements ?? [], [data]);

  const lowCount = useMemo(() => allItems.filter((i) => i.any_low).length, [allItems]);

  const filteredItems = useMemo(() => {
    const q = normalizeVN(search.trim());
    return allItems.filter((item) => {
      const grp = getInventoryGroup(item);
      if (viewTab === "low" && !item.any_low) return false;
      if (viewTab === "food" && grp !== "Thực phẩm") return false;
      if (viewTab === "packaging" && grp !== "Bao bì & Than") return false;
      if (viewTab === "tools" && grp !== "Dụng cụ") return false;
      if (q && !normalizeVN(item.name).includes(q)) return false;
      return true;
    });
  }, [allItems, viewTab, search]);

  const groupedItems = useMemo(() => {
    const order: InventoryGroup[] = ["Thực phẩm", "Bao bì & Than", "Dụng cụ"];
    const map = new Map<InventoryGroup, InventoryItemRow[]>();
    for (const item of filteredItems) {
      const grp = getInventoryGroup(item);
      const list = map.get(grp) ?? [];
      list.push(item);
      map.set(grp, list);
    }

    return order
      .filter((g) => (map.get(g)?.length ?? 0) > 0)
      .map((g) => [g, map.get(g)!] as [InventoryGroup, InventoryItemRow[]]);
  }, [filteredItems]);

  const openStockModal = (item: InventoryItemRow, preferredLocId?: string) => {
    const defaultLoc =
      preferredLocId ||
      locationId ||
      item.balances[0]?.location_id ||
      locations[0]?.id ||
      "";
    const existingBal = item.balances.find((b) => b.location_id === defaultLoc);

    setSelectedItem(item);
    setModalLocId(defaultLoc);
    setMovementType("STOCKTAKE");
    setQtyInput(existingBal ? String(existingBal.qty_on_hand) : "0");
    setThresholdInput(
      existingBal?.min_threshold !== null && existingBal?.min_threshold !== undefined
        ? String(existingBal.min_threshold)
        : ""
    );
    setNoteInput("");
  };

  const moveMutation = useMutation({
    mutationFn: () => {
      if (!selectedItem || !modalLocId) throw new Error("Thiếu thông tin mặt hàng hoặc địa điểm.");
      return apiFetch("/api/inventory/move", {
        method: "POST",
        actorId,
        body: {
          itemId: selectedItem.id,
          locationId: modalLocId,
          movementType,
          qty:
            movementType !== "THRESHOLD_SET" && qtyInput.trim() !== ""
              ? Number(qtyInput)
              : null,
          minThreshold:
            movementType === "THRESHOLD_SET" && thresholdInput.trim() !== ""
              ? Number(thresholdInput)
              : null,
          clearThreshold: movementType === "THRESHOLD_SET" && thresholdInput.trim() === "",
          note: noteInput.trim(),
          requestId: createRequestId(),
        },
      });
    },
    onSuccess: () => {
      setSelectedItem(null);
      setBannerError(null);
      setBannerInfo("Đã cập nhật hàng tồn và ghi sổ lịch sử kho.");
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể cập nhật tồn kho.");
    },
  });

  const deleteBalanceMutation = useMutation({
    mutationFn: (params: { itemId: string; locationId: string }) =>
      apiFetch(
        `/api/inventory?itemId=${encodeURIComponent(params.itemId)}&locationId=${encodeURIComponent(
          params.locationId
        )}`,
        {
          method: "DELETE",
          actorId,
        }
      ),
    onSuccess: () => {
      setSelectedItem(null);
      setBannerInfo("Đã xóa số liệu tồn kho tại cơ sở này.");
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-inventory-low"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể xóa hàng tồn.");
    },
  });

  const createRestockTaskMutation = useMutation({
    mutationFn: (params: { item: InventoryItemRow; locId: string; locName: string }) =>
      apiFetch("/api/tasks", {
        method: "POST",
        actorId,
        body: {
          type: "REQUEST",
          title: `${PACKAGING_NAMES.has(params.item.name) ? "Mua / bổ sung" : "Làm thêm / nhập"} ${params.item.name} (${params.locName})`,
          description: `Tạo từ cảnh báo hàng tồn tại ${params.locName}.`,
          locationId: params.locId,
          itemId: params.item.id,
          unit: params.item.unit,
          priority: "HIGH",
          requestId: createRequestId(),
        },
      }),
    onSuccess: () => {
      setSelectedItem(null);
      setBannerInfo("Đã tạo yêu cầu mua / làm thêm trong mục Xử lý sự cố.");
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
    onError: (err) => {
      setBannerError(err instanceof Error ? err.message : "Không thể tạo yêu cầu.");
    },
  });

  const selectedLocBalance = useMemo(() => {
    if (!selectedItem || !modalLocId) return null;
    return selectedItem.balances.find((b) => b.location_id === modalLocId) ?? null;
  }, [selectedItem, modalLocId]);

  return (
    <div>
      <div className="loi-page-sticky">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="loi-h1">Hàng tồn</h1>
          {lowCount > 0 && (
            <span className="loi-badge loi-badge-urgent">Sắp hết: {lowCount}</span>
          )}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm món, bao bì, than..."
          className="loi-input text-xs py-1.5 px-2.5 w-44 sm:w-52"
        />
      </div>

      {/* Location segmented bar: Tất cả | Bếp | Phước Hải | Đất Đỏ */}
      <div className="loi-seg mt-2">
        <button
          type="button"
          onClick={() => setLocationId("")}
          className={`loi-seg-btn ${locationId === "" ? "active" : ""}`}
        >
          Tất cả
        </button>
        {locations.map((loc) => (
          <button
            key={loc.id}
            type="button"
            onClick={() => setLocationId(loc.id)}
            className={`loi-seg-btn ${locationId === loc.id ? "active" : ""}`}
          >
            {loc.name}
          </button>
        ))}
      </div>

      {/* View filter tabs */}
      <div className="loi-tabs">
        <button
          type="button"
          onClick={() => setViewTab("all")}
          className={`loi-tab ${viewTab === "all" ? "active" : ""}`}
        >
          Tất cả ({allItems.length})
        </button>
        <button
          type="button"
          onClick={() => setViewTab("low")}
          className={`loi-tab ${viewTab === "low" ? "active" : ""}`}
        >
          Sắp hết ({lowCount})
        </button>
        <button
          type="button"
          onClick={() => setViewTab("food")}
          className={`loi-tab ${viewTab === "food" ? "active" : ""}`}
        >
          Thực phẩm
        </button>
        <button
          type="button"
          onClick={() => setViewTab("packaging")}
          className={`loi-tab ${viewTab === "packaging" ? "active" : ""}`}
        >
          Bao bì & Than
        </button>
        <button
          type="button"
          onClick={() => setViewTab("tools")}
          className={`loi-tab ${viewTab === "tools" ? "active" : ""}`}
        >
          Dụng cụ
        </button>
        <button
          type="button"
          onClick={() => setViewTab("history")}
          className={`loi-tab ${viewTab === "history" ? "active" : ""}`}
        >
          Lịch sử kho
        </button>
      </div>
      </div>

      {bannerInfo && (
        <div className="loi-card bg-[#e0f3eb] border-[#b7e4d1] text-[#14765d] text-xs flex justify-between">
          <span>{bannerInfo}</span>
          <button type="button" onClick={() => setBannerInfo(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {bannerError && (
        <div className="loi-card bg-[#fff5f5] border-[#f5c2c7] text-[#b42336] text-xs flex justify-between">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError(null)} className="underline">
            Đóng
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="loi-card text-center py-8 loi-muted">Đang tải hàng tồn...</div>
      ) : error ? (
        <div className="loi-card text-center py-6 text-xs text-[#b42336]">
          Không thể tải hàng tồn.{" "}
          <button type="button" onClick={() => void refetch()} className="underline">
            Thử lại
          </button>
        </div>
      ) : viewTab === "history" ? (
        <div className="loi-card px-3 py-1">
          {movements.length === 0 ? (
            <div className="py-8 text-center loi-muted">Chưa có giao dịch tồn kho nào.</div>
          ) : (
            movements.map((m) => (
              <div
                key={m.id}
                className="py-2.5 border-b border-[#edf0f3] last:border-b-0 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-[13.5px]">{m.item_name}</strong>
                    <span className="loi-badge loi-badge-neutral">{m.location_name}</span>
                    <span
                      className={`loi-badge ${
                        m.movement_type === "DAMAGED"
                          ? "loi-badge-urgent"
                          : m.movement_type === "IN_PURCHASE" ||
                              m.movement_type === "IN_PRODUCED" ||
                              m.movement_type === "RETURN_IN"
                            ? "loi-badge-ok"
                            : ""
                      }`}
                    >
                      {MOVEMENT_LABELS[m.movement_type] || m.movement_type}
                    </span>
                  </div>
                  <div className="loi-muted mt-0.5">
                    {m.before_qty} → <strong>{m.after_qty}</strong>{" "}
                    {m.unit || ""} · {m.actor_name} · {formatDateTimeVN(m.created_at)}
                  </div>
                  {m.note && <div className="text-xs text-[#19232d] mt-0.5">{m.note}</div>}
                </div>
                {m.delta_qty !== 0 && (
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      m.delta_qty > 0 ? "text-[#14765d]" : "text-[#b42336]"
                    }`}
                  >
                    {m.delta_qty > 0 ? `+${m.delta_qty}` : m.delta_qty}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="loi-card px-2.5 py-1">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center loi-muted">
              Không có mặt hàng nào khớp bộ lọc.
            </div>
          ) : (
            groupedItems.map(([categoryName, categoryItems], groupIdx) => (
              <div key={categoryName} className={groupIdx > 0 ? "mt-3" : "mt-1"}>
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
                  const singleBal = locationId
                    ? item.balances.find((b) => b.location_id === locationId) ?? null
                    : null;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openStockModal(item)}
                      className="w-full text-left py-2.5 border-b border-[#edf0f3] last:border-b-0 flex items-center justify-between gap-2 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-[13.5px] text-[#19232d]">
                            {idx + 1}. {item.name}
                          </strong>
                          {item.unit && (
                            <span className="loi-badge loi-badge-neutral">{item.unit}</span>
                          )}
                          {item.any_low && (
                            <span className="loi-badge loi-badge-urgent">Sắp hết</span>
                          )}
                        </div>

                        {/* All locations view: show stock pill per location */}
                        {!locationId ? (
                          <div className="flex flex-wrap gap-1.5">
                            {item.balances.length === 0 ? (
                              <span className="loi-muted">Chưa kiểm kê</span>
                            ) : (
                              item.balances.map((b) => (
                                <span
                                  key={b.id}
                                  className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                                    b.is_low
                                      ? "bg-[#ffe8e9] text-[#b42336]"
                                      : "bg-[#f1f5f9] text-[#334155]"
                                  }`}
                                >
                                  {b.location_name}: <strong>{b.qty_on_hand}</strong>
                                  {b.min_threshold !== null ? ` (nhắc ≤${b.min_threshold})` : ""}
                                </span>
                              ))
                            )}
                          </div>
                        ) : (
                          <div className="loi-muted">
                            {singleBal ? (
                              <>
                                {singleBal.min_threshold !== null
                                  ? `Ngưỡng nhắc: ≤${singleBal.min_threshold}`
                                  : "Chưa đặt ngưỡng"}
                                {singleBal.qty_damaged > 0
                                  ? ` · Hỏng: ${singleBal.qty_damaged}`
                                  : ""}
                                {singleBal.updated_by_name
                                  ? ` · ${singleBal.updated_by_name}`
                                  : ""}
                                {singleBal.note ? ` · ${singleBal.note}` : ""}
                              </>
                            ) : (
                              "Chưa kiểm kê tại cơ sở này"
                            )}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-[15px] font-bold ${
                            item.any_low ? "text-[#b42336]" : "text-[#19232d]"
                          }`}
                        >
                          {locationId ? (singleBal ? singleBal.qty_on_hand : "—") : item.total_qty}
                        </div>
                        <div className="text-[11px] text-[#246cc4] font-medium">Cập nhật →</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}

      {/* Update Stock Modal */}
      <Modal
        open={Boolean(selectedItem)}
        title={selectedItem ? `Hàng tồn: ${selectedItem.name}` : ""}
        onClose={() => setSelectedItem(null)}
      >
        {selectedItem && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              moveMutation.mutate();
            }}
            className="space-y-3"
          >
            <div>
              <label className="loi-muted block mb-1">Địa điểm</label>
              <div className="loi-seg">
                {locations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      setModalLocId(loc.id);
                      const bal = selectedItem.balances.find((b) => b.location_id === loc.id);
                      setQtyInput(
                        movementType === "STOCKTAKE"
                          ? bal
                            ? String(bal.qty_on_hand)
                            : "0"
                          : ""
                      );
                      setThresholdInput(
                        bal?.min_threshold !== null && bal?.min_threshold !== undefined
                          ? String(bal.min_threshold)
                          : ""
                      );
                    }}
                    className={`loi-seg-btn ${modalLocId === loc.id ? "active" : ""}`}
                  >
                    {loc.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#f4f6f8] text-xs flex items-center justify-between">
              <span>
                Tồn hiện tại:{" "}
                <strong>
                  {selectedLocBalance ? selectedLocBalance.qty_on_hand : 0}{" "}
                  {selectedItem.unit || ""}
                </strong>
              </span>
              <span className="loi-muted">
                {selectedLocBalance?.min_threshold !== null &&
                selectedLocBalance?.min_threshold !== undefined
                  ? `Nhắc khi ≤ ${selectedLocBalance.min_threshold}`
                  : "Chưa đặt ngưỡng"}
              </span>
            </div>

            <div>
              <label className="loi-muted block mb-1">Thao tác</label>
              <select
                value={movementType}
                onChange={(e) => {
                  const next = e.target.value as MovementType;
                  setMovementType(next);
                  if (next === "STOCKTAKE") {
                    setQtyInput(
                      selectedLocBalance ? String(selectedLocBalance.qty_on_hand) : "0"
                    );
                  } else {
                    setQtyInput("");
                  }
                }}
                className="loi-select w-full"
              >
                <option value="STOCKTAKE">Kiểm kê (nhập số tồn thực tế)</option>
                <option value="IN_PURCHASE">+ Nhập mua thêm</option>
                <option value="IN_PRODUCED">+ Bếp làm thêm</option>
                <option value="OUT_USE">- Xuất dùng / chuyển đi</option>
                <option value="DAMAGED">- Báo hỏng / hủy</option>
                <option value="THRESHOLD_SET">Đặt ngưỡng nhắc sắp hết</option>
              </select>
            </div>

            {movementType === "THRESHOLD_SET" ? (
              <div>
                <label className="loi-muted block mb-1">
                  Ngưỡng nhắc sắp hết ({selectedItem.unit || "SL"}) — để trống để tắt nhắc
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={thresholdInput}
                  onChange={(e) => setThresholdInput(e.target.value)}
                  placeholder="VD: 2"
                  className="loi-input w-full"
                />
              </div>
            ) : (
              <div>
                <label className="loi-muted block mb-1">
                  {movementType === "STOCKTAKE"
                    ? `Số lượng thực tế hiện có (${selectedItem.unit || "SL"}) *`
                    : `Số lượng (${selectedItem.unit || "SL"}) *`}
                </label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  required
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  placeholder="Nhập số lượng..."
                  className="loi-input w-full"
                />
              </div>
            )}

            <div>
              <label className="loi-muted block mb-1">Ghi chú</label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="VD: Mới nhập 5 bịch, hoặc 1 bịch bị rách..."
                className="loi-input w-full"
              />
            </div>

            <button
              type="submit"
              disabled={moveMutation.isPending}
              className="loi-btn-primary w-full"
            >
              {moveMutation.isPending ? "Đang lưu..." : "Lưu cập nhật tồn kho"}
            </button>

            <button
              type="button"
              disabled={createRestockTaskMutation.isPending}
              onClick={() => {
                const locName =
                  locations.find((l) => l.id === modalLocId)?.name || "Bếp";
                createRestockTaskMutation.mutate({
                  item: selectedItem,
                  locId: modalLocId,
                  locName,
                });
              }}
              className="loi-btn-sub w-full"
            >
              + Tạo yêu cầu mua / làm thêm cho món này
            </button>

            {selectedLocBalance && (
              <button
                type="button"
                disabled={deleteBalanceMutation.isPending}
                onClick={() => {
                  const locName =
                    locations.find((l) => l.id === modalLocId)?.name || "";
                  if (
                    window.confirm(
                      `Xóa số liệu tồn kho của "${selectedItem.name}" tại ${locName}?`
                    )
                  ) {
                    deleteBalanceMutation.mutate({
                      itemId: selectedItem.id,
                      locationId: modalLocId,
                    });
                  }
                }}
                className="loi-btn-danger w-full"
              >
                {deleteBalanceMutation.isPending
                  ? "Đang xóa..."
                  : "Xóa tồn kho tại cơ sở này"}
              </button>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
}

