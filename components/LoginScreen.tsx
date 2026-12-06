"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/client/api";
import type { Employee } from "@/lib/domain/types";

interface LoginScreenProps {
  onLoggedIn: () => Promise<void>;
}

export function LoginScreen({ onLoggedIn }: LoginScreenProps) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loginMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ employee: Employee }>("/api/auth/login", {
        method: "POST",
        body: { employeeCode: code.trim() },
      }),
    onSuccess: async (res) => {
      setErrorMsg(null);
      await onLoggedIn();
      if (res.employee.display_name === "Hoàng" || res.employee.display_name === "Sang") {
        router.replace("/outbound");
      } else {
        router.replace("/");
      }
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : "Đăng nhập thất bại.");
    },
  });

  return (
    <div className="loi-shell items-center justify-center px-4">
      <div className="w-full max-w-[360px] loi-card p-6 shadow-md space-y-4">
        <div className="text-center space-y-1">
          <div className="loi-brand text-[32px]">Lõi.</div>
          <h1 className="text-[18px] font-bold text-[#19232d] m-0">
            Đăng nhập nhân viên
          </h1>
          <p className="loi-muted">Nhập mã nhân viên để bắt đầu làm việc</p>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-[#fff5f5] border border-[#f5c2c7] text-xs text-[#b42336]">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!code.trim()) return;
            loginMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="emp-code" className="loi-muted block mb-1">
              Mã nhân viên
            </label>
            <div className="relative">
              <input
                id="emp-code"
                type={showCode ? "text" : "password"}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Nhập mã (VD: 01, 02, 06...)"
                className="loi-input w-full pr-14 text-base tracking-widest"
              />
              <button
                type="button"
                onClick={() => setShowCode((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#246cc4] font-semibold"
              >
                {showCode ? "Ẩn" : "Hiện"}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loginMutation.isPending || !code.trim()}
            className="loi-btn-primary w-full py-2.5 text-sm"
          >
            {loginMutation.isPending ? "Đang đăng nhập..." : "Đăng nhập"}
          </button>
        </form>
      </div>
    </div>
  );
}
