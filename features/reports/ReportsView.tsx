"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { apiFetch } from "@/lib/client/api";
import { formatDateTimeVN } from "@/lib/time/vietnam";
import type { ReportType } from "@/lib/domain/types";

const REPORT_TYPES: Array<{ value: ReportType; label: string }> = [
  { value: "SHIFT_START", label: "Đầu ca" },
  { value: "INCIDENT_UPDATE", label: "Phát sinh" },
  { value: "SHIFT_END", label: "Cuối ca" },
  { value: "DAILY_SUMMARY", label: "Tổng hợp ngày" },
];

export function ReportsView() {
  const { context } = useOperationalContext();
  const activeShifts = useMemo(
    () => (context?.shifts ?? []).filter((s) => s.active),
    [context]
  );

  const [businessDate, setBusinessDate] = useState(context?.today || "");
  const [shiftId, setShiftId] = useState("");
  const [reportType, setReportType] = useState<ReportType>("SHIFT_START");

  const [draftText, setDraftText] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!businessDate && context?.today) setBusinessDate(context.today);
    if (!shiftId && activeShifts.length > 0) setShiftId(activeShifts[0].id);
  }, [context, activeShifts, businessDate, shiftId]);

  const { data, isLoading, error, refetch, isFetching } = useQuery<{
    text: string;
    generatedAt: string;
  }>({
    queryKey: ["zalo-report", businessDate, shiftId, reportType],
    queryFn: () => {
      const qs = new URLSearchParams({
        date: businessDate,
        type: reportType,
      });
      if (reportType !== "DAILY_SUMMARY" && shiftId) {
        qs.set("shiftId", shiftId);
      }
      return apiFetch(`/api/reports?${qs.toString()}`);
    },
    enabled: Boolean(businessDate && (reportType === "DAILY_SUMMARY" || shiftId)),
  });

  useEffect(() => {
    if (data?.text !== undefined && !isDirty) {
      setDraftText(data.text);
    }
  }, [data, isDirty]);

  const handleRegenerate = async () => {
    if (isDirty && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }
    setConfirmOverwrite(false);
    const res = await refetch();
    if (res.data) {
      setDraftText(res.data.text);
      setIsDirty(false);
      setCopyStatus("Đã cập nhật báo cáo từ dữ liệu mới nhất.");
    }
  };

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(draftText);
        setCopyStatus("Đã sao chép. Dán trực tiếp vào nhóm Zalo.");
        return;
      }
      throw new Error("Clipboard unavailable");
    } catch {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.select();
      }
      setCopyStatus("Đã bôi đen toàn bộ văn bản — bấm Ctrl+C để sao chép thủ công.");
    }
  };

  return (
    <div>
      <div className="loi-page-sticky">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="loi-h1">Báo cáo</h1>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={businessDate}
            onChange={(e) => {
              setBusinessDate(e.target.value);
              setIsDirty(false);
              setConfirmOverwrite(false);
            }}
            className="loi-input text-xs py-1.5 px-2"
          />
          {reportType !== "DAILY_SUMMARY" && (
            <select
              value={shiftId}
              onChange={(e) => {
                setShiftId(e.target.value);
                setIsDirty(false);
                setConfirmOverwrite(false);
              }}
              className="loi-select text-xs py-1.5 px-2 max-w-[140px]"
            >
              {activeShifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Report type tabs */}
      <div className="loi-tabs">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.value}
            type="button"
            onClick={() => {
              setReportType(rt.value);
              setIsDirty(false);
              setConfirmOverwrite(false);
            }}
            className={`loi-tab ${reportType === rt.value ? "active" : ""}`}
          >
            {rt.label}
          </button>
        ))}
      </div>
      </div>

      {confirmOverwrite && (
        <div className="loi-card bg-[#fff0dc] border-[#f3dfa6] text-[#92530b] text-xs flex flex-wrap items-center justify-between gap-2">
          <span>Bạn đã sửa văn bản. Tạo lại sẽ ghi đè nội dung vừa sửa?</span>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => void handleRegenerate()} className="loi-btn-primary py-1 px-2 text-xs">
              Ghi đè
            </button>
            <button type="button" onClick={() => setConfirmOverwrite(false)} className="loi-btn-sub py-1 px-2 text-xs">
              Giữ lại
            </button>
          </div>
        </div>
      )}

      {copyStatus && (
        <div className="loi-card bg-[#e0f3eb] border-[#b7e4d1] text-[#14765d] text-xs">
          {copyStatus}
        </div>
      )}

      <div className="loi-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <strong className="text-[14px]">Gửi nhóm Zalo</strong>
            <div className="loi-muted">
              {data?.generatedAt ? `Sinh lúc ${formatDateTimeVN(data.generatedAt)}` : ""}
              {isDirty ? " · Đã sửa tay" : ""}
            </div>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={isFetching}
              onClick={() => void handleRegenerate()}
              className="loi-btn-sub"
            >
              {isFetching ? "..." : "Tạo lại"}
            </button>
            <button type="button" onClick={() => void handleCopy()} className="loi-btn-primary">
              Sao chép
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-8 text-center loi-muted">Đang tổng hợp dữ liệu...</div>
        ) : error ? (
          <div className="py-6 text-center text-xs text-[#b42336]">Không thể tạo báo cáo.</div>
        ) : (
          <textarea
            ref={textareaRef}
            rows={16}
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              setIsDirty(true);
            }}
            className="loi-textarea w-full leading-relaxed"
          />
        )}
      </div>
    </div>
  );
}
