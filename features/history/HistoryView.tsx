"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { apiFetch } from "@/lib/client/api";
import { formatDateTimeVN } from "@/lib/time/vietnam";

interface ActivityLogRow {
  id: string;
  actor_id: string | null;
  actor_name: string;
  entity_type: string;
  entity_id: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
}

const ENTITY_LABELS: Record<string, string> = {
  checklist: "Checklist",
  checklist_item: "Dòng checklist",
  checklist_step: "Công đoạn",
  task: "Yêu cầu / Sự cố",
  item: "Danh mục",
  shift_schedule: "Ca bán",
  employee: "Nhân sự",
};

export function HistoryView() {
  const { context } = useOperationalContext();
  const [entityType, setEntityType] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading, error, refetch } = useQuery<{
    logs: ActivityLogRow[];
    page: number;
    pageSize: number;
    total: number;
  }>({
    queryKey: ["history", entityType, actorFilter, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (entityType) qs.set("entityType", entityType);
      if (actorFilter) qs.set("actorId", actorFilter);
      return apiFetch(`/api/history?${qs.toString()}`);
    },
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible" ? 10000 : false,
  });

  const logs = data?.logs ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <div className="loi-page-sticky">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="loi-h1">Lịch sử</h1>
        <div className="flex gap-1.5">
          <select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            className="loi-select text-xs py-1 px-2"
          >
            <option value="">Tất cả đối tượng</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setPage(1);
            }}
            className="loi-select text-xs py-1 px-2"
          >
            <option value="">Tất cả nhân viên</option>
            {(context?.employees ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.display_name}
              </option>
            ))}
          </select>
        </div>
      </div>
      </div>

      <div className="loi-card px-3 py-1">
        {isLoading ? (
          <div className="py-8 text-center loi-muted">Đang tải lịch sử...</div>
        ) : error ? (
          <div className="py-6 text-center text-xs text-[#b42336]">
            Không thể tải lịch sử.{" "}
            <button type="button" onClick={() => void refetch()} className="underline">
              Thử lại
            </button>
          </div>
        ) : logs.length === 0 ? (
          <div className="py-8 text-center loi-muted">Chưa có thao tác mới.</div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="py-2.5 border-b border-[#edf0f3] last:border-b-0">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong className="text-[13.5px]">{log.actor_name}</strong>
                  <span className="loi-badge loi-badge-neutral">
                    {ENTITY_LABELS[log.entity_type] || log.entity_type}
                  </span>
                  <span className="loi-badge">{log.action}</span>
                </div>
                <span className="loi-muted">{formatDateTimeVN(log.created_at)}</span>
              </div>
              <details className="mt-1 text-xs">
                <summary className="cursor-pointer text-[#246cc4]">Xem dữ liệu trước / sau</summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5">
                  <pre className="p-2 rounded-lg bg-[#f4f6f8] overflow-x-auto text-[11px]">
                    Trước: {log.before ? JSON.stringify(log.before, null, 2) : "—"}
                  </pre>
                  <pre className="p-2 rounded-lg bg-[#f4f6f8] overflow-x-auto text-[11px]">
                    Sau: {log.after ? JSON.stringify(log.after, null, 2) : "—"}
                  </pre>
                </div>
              </details>
            </div>
          ))
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-2 text-xs">
          <span className="loi-muted">
            Trang {page}/{totalPages} ({data?.total ?? 0} bản ghi)
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="loi-btn-sub disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="loi-btn-sub disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
