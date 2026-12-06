"use client";

import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useOperationalContext } from "@/components/AppProvider";
import { apiFetch } from "@/lib/client/api";
import type { ShiftSchedule } from "@/lib/domain/types";

export function SettingsView() {
  const { context, actorId, refetchContext } = useOperationalContext();
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [shiftName, setShiftName] = useState("");
  const [startLocal, setStartLocal] = useState("05:30");
  const [endLocal, setEndLocal] = useState("11:00");
  const [remindMin, setRemindMin] = useState("30");

  const upsertShiftMutation = useMutation({
    mutationFn: (payload: {
      id?: string;
      name: string;
      startLocal: string;
      endLocal: string;
      active: boolean;
      remindBeforeMinutes: number | null;
      sortOrder: number;
    }) =>
      apiFetch("/api/settings/shifts", {
        method: "POST",
        actorId,
        body: payload,
      }),
    onSuccess: () => {
      setShiftName("");
      setMessage("Đã lưu cấu hình ca bán.");
      setErrorMsg(null);
      refetchContext();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu ca bán.");
    },
  });

  const updateEmployeeMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      active?: boolean;
      locations?: Array<{ locationId: string; roleLabel: string; active: boolean }>;
    }) =>
      apiFetch("/api/settings/employees", {
        method: "PATCH",
        actorId,
        body: payload,
      }),
    onSuccess: () => {
      setMessage("Đã cập nhật nhân sự mẫu.");
      setErrorMsg(null);
      refetchContext();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Không thể cập nhật nhân sự.");
    },
  });

  const deleteShiftMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ deleted: boolean; message?: string }>(
        `/api/settings/shifts?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          actorId,
        }
      ),
    onSuccess: (res) => {
      setMessage(res.message || "Đã xóa ca bán.");
      setErrorMsg(null);
      refetchContext();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa ca bán.");
    },
  });

  const deleteEmployeeMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ deleted: boolean; message?: string }>(
        `/api/settings/employees?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          actorId,
        }
      ),
    onSuccess: (res) => {
      setMessage(res.message || "Đã xóa nhân sự.");
      setErrorMsg(null);
      refetchContext();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa nhân sự.");
    },
  });

  const shifts = context?.shifts ?? [];
  const employees = context?.employees ?? [];
  const locations = context?.locations ?? [];
  const empLocs = context?.employeeLocations ?? [];

  const handleToggleShift = (s: ShiftSchedule) => {
    upsertShiftMutation.mutate({
      id: s.id,
      name: s.name,
      startLocal: s.start_local.slice(0, 5),
      endLocal: s.end_local.slice(0, 5),
      active: !s.active,
      remindBeforeMinutes: s.remind_before_minutes,
      sortOrder: s.sort_order,
    });
  };

  return (
    <div className="space-y-3">
      <div>
        <h1 className="loi-h1">Cấu hình</h1>
        <p className="loi-muted">
          Ca bán ({context?.timezone}), thời gian nhắc hạn và phân công nhân sự mẫu.
        </p>
      </div>

      {message && (
        <div className="loi-card bg-[#e0f3eb] border-[#b7e4d1] text-[#14765d] text-xs">
          {message}
        </div>
      )}
      {errorMsg && (
        <div className="loi-card bg-[#fff5f5] border-[#f5c2c7] text-[#b42336] text-xs">
          {errorMsg}
        </div>
      )}

      {/* Shifts */}
      <section className="loi-card space-y-2.5">
        <h2 className="loi-h2 m-0">Ca bán</h2>
        <div className="divide-y divide-[#edf0f3]">
          {shifts.map((s) => (
            <div key={s.id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <strong className="text-[13.5px]">{s.name}</strong>
                <div className="loi-muted">
                  {s.start_local.slice(0, 5)} – {s.end_local.slice(0, 5)}
                  {s.remind_before_minutes !== null
                    ? ` · Nhắc trước ${s.remind_before_minutes} phút`
                    : ""}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleToggleShift(s)}
                  className={`loi-badge border-0 ${s.active ? "loi-badge-ok" : "loi-badge-neutral"}`}
                >
                  {s.active ? "Đang bật" : "Đang tắt"}
                </button>
                <button
                  type="button"
                  disabled={deleteShiftMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`Xóa ca bán "${s.name}"?`)) {
                      deleteShiftMutation.mutate(s.id);
                    }
                  }}
                  className="loi-badge loi-badge-urgent border-0"
                >
                  Xóa
                </button>
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            upsertShiftMutation.mutate({
              name: shiftName.trim(),
              startLocal,
              endLocal,
              active: true,
              remindBeforeMinutes: remindMin.trim() !== "" ? Number(remindMin) : null,
              sortOrder: shifts.length + 1,
            });
          }}
          className="pt-2 border-t border-[#edf0f3] grid grid-cols-2 sm:grid-cols-5 gap-2 items-end"
        >
          <input
            type="text"
            required
            value={shiftName}
            onChange={(e) => setShiftName(e.target.value)}
            placeholder="Tên ca mới"
            className="loi-input col-span-2 sm:col-span-1 text-xs"
          />
          <input
            type="time"
            required
            value={startLocal}
            onChange={(e) => setStartLocal(e.target.value)}
            className="loi-input text-xs"
          />
          <input
            type="time"
            required
            value={endLocal}
            onChange={(e) => setEndLocal(e.target.value)}
            className="loi-input text-xs"
          />
          <input
            type="number"
            min="0"
            value={remindMin}
            onChange={(e) => setRemindMin(e.target.value)}
            placeholder="Nhắc (phút)"
            className="loi-input text-xs"
          />
          <button
            type="submit"
            disabled={upsertShiftMutation.isPending}
            className="loi-btn-primary text-xs py-2"
          >
            + Thêm ca
          </button>
        </form>
      </section>

      {/* Employees */}
      <section className="loi-card space-y-2">
        <h2 className="loi-h2 m-0">Nhân sự mẫu & Phân công cơ sở</h2>
        <div className="divide-y divide-[#edf0f3]">
          {employees.map((emp) => {
            const assignedLocIds = new Set(
              empLocs
                .filter((el) => el.employee_id === emp.id && el.active)
                .map((el) => el.location_id)
            );
            return (
              <div key={emp.id} className="py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <strong className="text-[14px]">{emp.display_name}</strong>
                    {emp.is_coordinator && <span className="loi-badge">Điều phối</span>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateEmployeeMutation.mutate({
                          id: emp.id,
                          active: !emp.active,
                        })
                      }
                      className={`loi-badge border-0 ${
                        emp.active ? "loi-badge-ok" : "loi-badge-neutral"
                      }`}
                    >
                      {emp.active ? "Đang hoạt động" : "Ngừng hoạt động"}
                    </button>
                    {emp.id !== actorId && (
                      <button
                        type="button"
                        disabled={deleteEmployeeMutation.isPending}
                        onClick={() => {
                          if (window.confirm(`Xóa nhân sự "${emp.display_name}"?`)) {
                            deleteEmployeeMutation.mutate(emp.id);
                          }
                        }}
                        className="loi-badge loi-badge-urgent border-0"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs text-[#596779]">
                  {locations.map((loc) => {
                    const checked = assignedLocIds.has(loc.id);
                    return (
                      <label key={loc.id} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            updateEmployeeMutation.mutate({
                              id: emp.id,
                              locations: [
                                {
                                  locationId: loc.id,
                                  roleLabel: loc.type === "KITCHEN" ? "Bếp" : "Chi nhánh",
                                  active: !checked,
                                },
                              ],
                            })
                          }
                        />
                        {loc.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
