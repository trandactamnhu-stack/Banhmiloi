"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { Modal } from "@/components/Modal";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { formatTelHref } from "@/lib/domain/rules";
import { formatDateTimeVN } from "@/lib/time/vietnam";
import type { CatalogItem, ItemSource } from "@/lib/domain/types";

interface CatalogItemWithPositions extends CatalogItem {
  positions: Array<{
    id: string;
    branch_id: string;
    branch_name: string;
    context: "PREPARE" | "RETURN";
    location_note: string;
    observed_by_name: string | null;
    observed_at: string;
  }>;
}

export function CatalogView() {
  const searchParams = useSearchParams();
  const { actorId } = useOperationalContext();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>(
    searchParams.get("source") || "SUPPLIER"
  );
  const [includeInactive, setIncludeInactive] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("");
  const [source, setSource] = useState<ItemSource>("SUPPLIER");
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierLocation, setSupplierLocation] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [editingItem, setEditingItem] = useState<CatalogItemWithPositions | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    category: string;
    unit: string;
    source: ItemSource;
    supplierName: string;
    supplierPhone: string;
    supplierLocation: string;
    note: string;
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery<{ items: CatalogItemWithPositions[] }>({
    queryKey: ["catalog-items", search, sourceFilter, includeInactive],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (sourceFilter) qs.set("source", sourceFilter);
      if (includeInactive) qs.set("includeInactive", "true");
      return apiFetch(`/api/items?${qs.toString()}`);
    },
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 10000 : false,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/items", {
        method: "POST",
        actorId,
        body: {
          name,
          category: category.trim() || null,
          unit: unit.trim() || null,
          source,
          supplierName: source === "SUPPLIER" ? supplierName.trim() || null : null,
          supplierPhone: source === "SUPPLIER" ? supplierPhone.trim() || null : null,
          supplierLocation: source === "SUPPLIER" ? supplierLocation.trim() || null : null,
          note,
        },
      }),
    onSuccess: () => {
      setName("");
      setCategory("");
      setUnit("");
      setSource("KITCHEN");
      setSupplierName("");
      setSupplierPhone("");
      setSupplierLocation("");
      setNote("");
      setFormError(null);
      setShowCreate(false);
      void queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Không thể thêm hàng.");
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; body: Record<string, unknown> }) =>
      apiFetch(`/api/items/${payload.id}`, {
        method: "PATCH",
        actorId,
        body: payload.body,
      }),
    onSuccess: () => {
      setEditingItem(null);
      setEditDraft(null);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ["catalog-items"] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiClientError ? err.message : "Không thể cập nhật mặt hàng."
      );
    },
  });

  const items = data?.items ?? [];

  return (
    <div>
      <div className="loi-page-sticky">
      <div className="flex items-center justify-between gap-2">
        <h1 className="loi-h1">
          {sourceFilter === "SUPPLIER" ? "Nhà cung cấp" : "Danh mục hàng hóa"}
        </h1>
        <button type="button" onClick={() => setShowCreate(true)} className="loi-btn-sub">
          {sourceFilter === "SUPPLIER" ? "+ Thêm NCC" : "+ Thêm hàng"}
        </button>
      </div>

      {formError && (
        <div className="loi-card mt-2 bg-[#fff5f5] border-[#f5c2c7] text-[#b42336] text-xs">
          {formError}
        </div>
      )}

      {/* Search & filters */}
      <div className="flex flex-wrap items-center gap-2 my-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm mặt hàng..."
          className="loi-input flex-1 min-w-[160px]"
        />
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="loi-select text-xs"
        >
          <option value="">Tất cả nguồn</option>
          <option value="KITCHEN">Bếp</option>
          <option value="SUPPLIER">Nhà cung cấp</option>
        </select>
        <label className="flex items-center gap-1.5 loi-muted">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(e) => setIncludeInactive(e.target.checked)}
          />
          Đã lưu trữ
        </label>
      </div>
      </div>

      {/* Prototype compact list card */}
      <div className="loi-card px-3 py-1">
        {isLoading ? (
          <div className="py-8 text-center loi-muted">Đang tải danh mục...</div>
        ) : error ? (
          <div className="py-6 text-center text-xs text-[#b42336]">
            Không thể tải danh mục.{" "}
            <button type="button" onClick={() => void refetch()} className="underline">
              Thử lại
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-8 text-center loi-muted">Chưa có mặt hàng nào phù hợp.</div>
        ) : (
          items.map((item) => {
            const telHref = formatTelHref(item.supplier_phone);
            return (
              <div
                key={item.id}
                className={`py-2.5 border-b border-[#edf0f3] last:border-b-0 flex items-start justify-between gap-2 ${
                  !item.active ? "opacity-60" : ""
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-[14px]">{item.name}</strong>
                    {item.unit && (
                      <span className="loi-badge loi-badge-neutral">{item.unit}</span>
                    )}
                    <span
                      className={`loi-badge ${
                        item.source === "SUPPLIER" ? "loi-badge-high" : "loi-badge-ok"
                      }`}
                    >
                      {item.source === "SUPPLIER" ? "Nhà cung cấp" : "Bếp"}
                    </span>
                    {!item.active && (
                      <span className="loi-badge loi-badge-neutral">Lưu trữ</span>
                    )}
                  </div>

                  {item.source === "SUPPLIER" && (
                    <div className="loi-muted flex flex-wrap gap-2">
                      <span>{item.supplier_name || "NCC chưa cập nhật"}</span>
                      <span>
                        SĐT:{" "}
                        {telHref ? (
                          <a href={telHref} className="text-[#246cc4] underline font-semibold">
                            {item.supplier_phone} (Gọi)
                          </a>
                        ) : (
                          item.supplier_phone || "Chưa cập nhật"
                        )}
                      </span>
                    </div>
                  )}

                  {item.positions.length > 0 && (
                    <div className="text-[11.5px] text-[#596779] space-y-0.5 pt-0.5">
                      {item.positions.map((pos) => (
                        <div key={pos.id}>
                          • <strong>{pos.branch_name}</strong> (
                          {pos.context === "PREPARE" ? "Soạn" : "Đặt bếp"}):{" "}
                          <span className="text-[#19232d]">{pos.location_note}</span>{" "}
                          <span className="text-[11px]">
                            ({pos.observed_by_name || "NV"} · {formatDateTimeVN(pos.observed_at)})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(item);
                    setEditDraft({
                      name: item.name,
                      category: item.category ?? "",
                      unit: item.unit ?? "",
                      source: item.source,
                      supplierName: item.supplier_name ?? "",
                      supplierPhone: item.supplier_phone ?? "",
                      supplierLocation: item.supplier_location ?? "",
                      note: item.note ?? "",
                    });
                  }}
                  className="loi-btn-sub shrink-0"
                >
                  Sửa
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Create Item Modal */}
      <Modal open={showCreate} title="Thêm mặt hàng mới" onClose={() => setShowCreate(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-2.5"
        >
          <div>
            <label className="loi-muted block mb-1">Tên hàng *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="loi-input w-full"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="loi-muted block mb-1">Đơn vị tính</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg, chai, ổ..."
                className="loi-input w-full"
              />
            </div>
            <div>
              <label className="loi-muted block mb-1">Nguồn lấy</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as ItemSource)}
                className="loi-select w-full"
              >
                <option value="KITCHEN">Bếp</option>
                <option value="SUPPLIER">Nhà cung cấp</option>
              </select>
            </div>
          </div>
          <div>
            <label className="loi-muted block mb-1">Nhóm hàng</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="loi-input w-full"
            />
          </div>
          {source === "SUPPLIER" && (
            <div className="space-y-2 p-2.5 rounded-xl bg-[#f4f6f8]">
              <input
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Tên nhà cung cấp"
                className="loi-input w-full"
              />
              <input
                type="text"
                value={supplierPhone}
                onChange={(e) => setSupplierPhone(e.target.value)}
                placeholder="Số điện thoại NCC (để trống nếu chưa có)"
                className="loi-input w-full"
              />
              <input
                type="text"
                value={supplierLocation}
                onChange={(e) => setSupplierLocation(e.target.value)}
                placeholder="Địa điểm lấy hàng"
                className="loi-input w-full"
              />
            </div>
          )}
          <div>
            <label className="loi-muted block mb-1">Ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="loi-input w-full"
            />
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="loi-btn-primary w-full"
          >
            {createMutation.isPending ? "Đang lưu..." : "Lưu mặt hàng"}
          </button>
        </form>
      </Modal>

      {/* Edit Item Modal */}
      <Modal
        open={Boolean(editingItem && editDraft)}
        title={editingItem ? `Sửa: ${editingItem.name}` : ""}
        onClose={() => {
          setEditingItem(null);
          setEditDraft(null);
        }}
      >
        {editingItem && editDraft && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMutation.mutate({
                id: editingItem.id,
                body: {
                  name: editDraft.name,
                  category: editDraft.category.trim() || null,
                  unit: editDraft.unit.trim() || null,
                  source: editDraft.source,
                  supplierName:
                    editDraft.source === "SUPPLIER" ? editDraft.supplierName.trim() || null : null,
                  supplierPhone:
                    editDraft.source === "SUPPLIER" ? editDraft.supplierPhone.trim() || null : null,
                  supplierLocation:
                    editDraft.source === "SUPPLIER"
                      ? editDraft.supplierLocation.trim() || null
                      : null,
                  note: editDraft.note,
                },
              });
            }}
            className="space-y-2.5"
          >
            <div>
              <label className="loi-muted block mb-1">Tên hàng</label>
              <input
                type="text"
                required
                value={editDraft.name}
                onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                className="loi-input w-full"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="loi-muted block mb-1">Đơn vị</label>
                <input
                  type="text"
                  value={editDraft.unit}
                  onChange={(e) => setEditDraft({ ...editDraft, unit: e.target.value })}
                  className="loi-input w-full"
                />
              </div>
              <div>
                <label className="loi-muted block mb-1">Nguồn lấy</label>
                <select
                  value={editDraft.source}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, source: e.target.value as ItemSource })
                  }
                  className="loi-select w-full"
                >
                  <option value="KITCHEN">Bếp</option>
                  <option value="SUPPLIER">Nhà cung cấp</option>
                </select>
              </div>
            </div>
            {editDraft.source === "SUPPLIER" && (
              <div className="space-y-2 p-2.5 rounded-xl bg-[#f4f6f8]">
                <input
                  type="text"
                  value={editDraft.supplierName}
                  onChange={(e) => setEditDraft({ ...editDraft, supplierName: e.target.value })}
                  placeholder="Tên NCC"
                  className="loi-input w-full"
                />
                <input
                  type="text"
                  value={editDraft.supplierPhone}
                  onChange={(e) => setEditDraft({ ...editDraft, supplierPhone: e.target.value })}
                  placeholder="Số điện thoại NCC"
                  className="loi-input w-full"
                />
                <input
                  type="text"
                  value={editDraft.supplierLocation}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, supplierLocation: e.target.value })
                  }
                  placeholder="Địa điểm lấy"
                  className="loi-input w-full"
                />
              </div>
            )}
            <div>
              <label className="loi-muted block mb-1">Ghi chú</label>
              <input
                type="text"
                value={editDraft.note}
                onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                className="loi-input w-full"
              />
            </div>

            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="loi-btn-primary w-full"
            >
              {updateMutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}
            </button>

            <button
              type="button"
              onClick={() =>
                updateMutation.mutate({
                  id: editingItem.id,
                  body: { active: !editingItem.active },
                })
              }
              className="loi-btn-danger w-full"
            >
              {editingItem.active ? "Lưu trữ (ngừng sử dụng)" : "Khôi phục mặt hàng"}
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
