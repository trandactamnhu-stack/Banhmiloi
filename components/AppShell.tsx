"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useOperationalContext } from "./AppProvider";
import { LoginScreen } from "./LoginScreen";
import { Modal } from "./Modal";
import { apiFetch } from "@/lib/client/api";
import { formatDateTimeVN } from "@/lib/time/vietnam";

interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string;
  target_url: string;
  created_at: string;
  read_at: string | null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    context,
    authenticated,
    actorId,
    actor,
    logout,
    isOnline,
    isLoading,
    error,
    refetchContext,
  } = useOperationalContext();

  const [bellOpen, setBellOpen] = useState(false);
  const [personOpen, setPersonOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const { data: notifData } = useQuery<{
    notifications: NotificationRow[];
    unreadCount: number;
  }>({
    queryKey: ["notifications", actorId],
    queryFn: () =>
      apiFetch("/api/notifications", {
        actorId,
      }),
    enabled: Boolean(actorId),
    refetchInterval: () =>
      typeof document !== "undefined" && document.visibilityState === "visible"
        ? 8000
        : false,
  });

  const markReadMutation = useMutation({
    mutationFn: (payload: { notificationIds?: string[]; markAll?: boolean }) =>
      apiFetch("/api/notifications/read", {
        method: "POST",
        actorId,
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications", actorId] });
    },
  });

  const unreadCount = notifData?.unreadCount ?? 0;
  const notifications = notifData?.notifications ?? [];

  const isMoreActive =
    pathname.startsWith("/reports") ||
    pathname.startsWith("/history");

  // Chế độ giao diện riêng theo vai trò:
  // 1. Hoàng: nhân viên chi nhánh Phước Hải (3 tab: Soạn hàng đi, Soạn hàng về, Báo cáo sự cố)
  // 2. Sang: bếp & Đất Đỏ (4 tab: Soạn hàng đi, Soạn hàng về, Xử lý sự cố, Danh mục)
  // 3. Như: quản lý từ xa (đầy đủ Tổng quan, Danh sách, Xử lý, Thêm + nút +)
  const phuocHaiBranch = (context?.locations ?? []).find(
    (l) => l.type === "BRANCH" && l.name === "Phước Hải"
  );
  const isHoangPhuocHai = actor?.display_name === "Hoàng";
  const isSangKitchen = actor?.display_name === "Sang";
  const phBranchQuery = phuocHaiBranch ? `?branchId=${encodeURIComponent(phuocHaiBranch.id)}` : "";
  const phLocationQuery = phuocHaiBranch
    ? `?locationId=${encodeURIComponent(phuocHaiBranch.id)}`
    : "";

  const isStaffAllowedRoute =
    pathname.startsWith("/outbound") ||
    pathname.startsWith("/returns") ||
    pathname.startsWith("/tasks");

  const isSangAllowedRoute =
    isStaffAllowedRoute || pathname.startsWith("/inventory");

  useEffect(() => {
    if (isHoangPhuocHai && !isStaffAllowedRoute) {
      router.replace(`/outbound${phBranchQuery}`);
    } else if (isSangKitchen && !isSangAllowedRoute) {
      router.replace("/outbound");
    }
  }, [
    isHoangPhuocHai,
    isSangKitchen,
    isStaffAllowedRoute,
    isSangAllowedRoute,
    phBranchQuery,
    router,
  ]);

  if (!isLoading && !error && !authenticated) {
    return <LoginScreen onLoggedIn={refetchContext} />;
  }

  return (
    <div className="loi-shell">
      {/* Offline banner only when disconnected */}
      {!isOnline && (
        <div className="px-3 py-1 text-[11px] bg-[#ffe8e9] text-[#b42336] border-b border-[#f5c2c7] font-semibold text-center flex-none">
          Đang mất kết nối mạng — thao tác chưa được lưu cho đến khi kết nối lại.
        </div>
      )}

      {/* Prototype Header: Brand left, Bell + Actor Selector right */}
      <header className="loi-header">
        <Link
          href={isHoangPhuocHai ? `/outbound${phBranchQuery}` : isSangKitchen ? "/outbound" : "/"}
          className="loi-brand"
        >
          Lõi.
        </Link>

        <div className="flex items-center gap-1.5">
          {/* Notification Bell immediately to the LEFT of employee name */}
          <button
            type="button"
            aria-label="Thông báo"
            onClick={() => setBellOpen(true)}
            className="min-h-[38px] px-2.5 rounded-xl bg-white/80 border border-[#e8edf0] text-[#246cc4] font-semibold text-sm flex items-center gap-1 hover:bg-white"
          >
            <span aria-hidden="true">🔔</span>
            {unreadCount > 0 && (
              <span
                data-testid="unread-badge"
                className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#b42336] text-white text-[11px] font-bold"
              >
                {unreadCount}
              </span>
            )}
          </button>

          {/* Employee Selector Button (also keeps accessible select semantics via modal + quick label) */}
          <button
            type="button"
            aria-label="Chọn nhân viên demo"
            onClick={() => setPersonOpen(true)}
            className="min-h-[38px] px-3 rounded-xl bg-white/80 border border-[#e8edf0] text-[#19232d] font-semibold text-sm flex items-center gap-1 hover:bg-white"
          >
            <span>{actor?.display_name || "Nhân viên"}</span>
            <span className="text-[#596779] text-xs">⌄</span>
          </button>
        </div>
      </header>

      {/* Main scrollable content */}
      <main className="loi-main">
        {isLoading ? (
          <div className="loi-card text-center py-8 loi-muted">
            Đang tải cấu hình vận hành...
          </div>
        ) : error ? (
          <div className="loi-card border-[#f5c2c7] bg-[#fff5f5] text-[#b42336] space-y-2">
            <div className="font-semibold">Không thể tải dữ liệu hệ thống</div>
            <p className="text-xs">{error.message}</p>
            <button type="button" onClick={refetchContext} className="loi-btn-danger">
              Thử lại
            </button>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Prototype Floating Bottom Pill Nav (+ Gradient '+' FAB hidden for Hoàng - Phước Hải) */}
      <footer className="loi-footer">
        <nav className="loi-nav" aria-label="Điều hướng chính">
          {isHoangPhuocHai ? (
            <>
              <Link
                href={`/outbound${phBranchQuery}`}
                className={`loi-nav-item ${pathname.startsWith("/outbound") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ↗
                </span>
                <span>Soạn hàng đi</span>
              </Link>

              <Link
                href={`/returns${phBranchQuery}`}
                className={`loi-nav-item ${pathname.startsWith("/returns") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ↙
                </span>
                <span>Soạn hàng về</span>
              </Link>

              <Link
                href={`/tasks${phLocationQuery}`}
                className={`loi-nav-item ${pathname.startsWith("/tasks") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  △
                </span>
                <span>Báo cáo sự cố</span>
              </Link>
            </>
          ) : isSangKitchen ? (
            <>
              <Link
                href="/outbound"
                className={`loi-nav-item ${pathname.startsWith("/outbound") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ↗
                </span>
                <span>Soạn hàng đi</span>
              </Link>

              <Link
                href="/returns"
                className={`loi-nav-item ${pathname.startsWith("/returns") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ↙
                </span>
                <span>Soạn hàng về</span>
              </Link>

              <Link
                href="/tasks"
                className={`loi-nav-item ${pathname.startsWith("/tasks") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  △
                </span>
                <span>Xử lý sự cố</span>
              </Link>

              <Link
                href="/inventory"
                className={`loi-nav-item ${pathname.startsWith("/inventory") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ◫
                </span>
                <span>Hàng tồn</span>
              </Link>
            </>
          ) : (
            <>
              <Link href="/" className={`loi-nav-item ${pathname === "/" ? "active" : ""}`}>
                <span className="loi-nav-icon" aria-hidden="true">
                  ⌂
                </span>
                <span>Tổng quan</span>
              </Link>

              <Link
                href="/tasks"
                className={`loi-nav-item ${
                  pathname.startsWith("/tasks") || pathname.startsWith("/settings")
                    ? "active"
                    : ""
                }`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  △
                </span>
                <span>Điều phối</span>
              </Link>

              <Link
                href="/inventory"
                className={`loi-nav-item ${pathname.startsWith("/inventory") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ◫
                </span>
                <span>Hàng tồn</span>
              </Link>

              <Link
                href="/catalog?source=SUPPLIER"
                className={`loi-nav-item ${pathname.startsWith("/catalog") ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ☎
                </span>
                <span>Nhà cung cấp</span>
              </Link>

              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className={`loi-nav-item ${isMoreActive ? "active" : ""}`}
              >
                <span className="loi-nav-icon" aria-hidden="true">
                  ···
                </span>
                <span>Thêm</span>
              </button>
            </>
          )}
        </nav>
      </footer>

      {/* Notifications Modal */}
      <Modal open={bellOpen} title={`Thông báo (${unreadCount} chưa đọc)`} onClose={() => setBellOpen(false)}>
        <div className="space-y-2">
          {unreadCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => markReadMutation.mutate({ markAll: true })}
                className="loi-btn-sub text-xs"
              >
                Đánh dấu tất cả đã đọc
              </button>
            </div>
          )}

          {notifications.length === 0 ? (
            <p className="loi-muted text-center py-6">Không có thông báo nào.</p>
          ) : (
            <div className="space-y-2">
              {notifications.map((n) => {
                const isUnread = !n.read_at;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (isUnread) {
                        markReadMutation.mutate({ notificationIds: [n.id] });
                      }
                      setBellOpen(false);
                      router.push(n.target_url || "/");
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border ${
                      isUnread
                        ? "bg-[#f0f7ff] border-[#cfe5fa]"
                        : "bg-white border-[#e8edf0]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-[13px] text-[#19232d]">
                        {n.title}
                      </span>
                      <span
                        className={`loi-badge ${
                          isUnread ? "" : "loi-badge-neutral"
                        }`}
                      >
                        {isUnread ? "Chưa đọc" : "Đã đọc"}
                      </span>
                    </div>
                    {n.body && <p className="text-xs text-[#596779] mt-1">{n.body}</p>}
                    <p className="text-[11px] text-[#7a8796] mt-1">
                      {formatDateTimeVN(n.created_at)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Account / Logout Modal */}
      <Modal
        open={personOpen}
        title="Tài khoản đang đăng nhập"
        onClose={() => setPersonOpen(false)}
      >
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-[#f4f6f8] flex items-center justify-between">
            <div>
              <div className="font-bold text-[15px] text-[#19232d]">
                {actor?.display_name || "Nhân viên"}
              </div>
              <div className="loi-muted">
                {isHoangPhuocHai
                  ? "Nhân viên chi nhánh Phước Hải"
                  : isSangKitchen
                    ? "Bếp & Chi nhánh Đất Đỏ"
                    : "Quản lý vận hành"}
              </div>
            </div>
            <span className="loi-badge loi-badge-ok">Đang hoạt động</span>
          </div>

          <button
            type="button"
            disabled={loggingOut}
            onClick={async () => {
              setLoggingOut(true);
              try {
                await logout();
                setPersonOpen(false);
              } finally {
                setLoggingOut(false);
              }
            }}
            className="loi-btn-danger w-full py-2.5"
          >
            {loggingOut ? "Đang đăng xuất..." : "Đăng xuất"}
          </button>
        </div>
      </Modal>

      {/* More Menu Modal (Như: chỉ Báo cáo Zalo & Lịch sử thao tác) */}
      <Modal open={moreOpen} title="Thêm" onClose={() => setMoreOpen(false)}>
        <div className="space-y-2">
          {[
            { href: "/reports", title: "Báo cáo Zalo", desc: "Tạo, chỉnh sửa và sao chép gửi nhóm Zalo" },
            { href: "/history", title: "Lịch sử thao tác", desc: "Audit log ai làm gì, lúc nào, trước/sau" },
          ].map((item) => (
            <button
              key={item.href}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                router.push(item.href);
              }}
              className="w-full text-left p-3 rounded-xl border border-[#e8edf0] bg-white hover:bg-slate-50"
            >
              <div className="font-semibold text-[14px] text-[#19232d]">{item.title}</div>
              <div className="loi-muted">{item.desc}</div>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
