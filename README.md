# Lõi Operations MVP

Ứng dụng web hỗ trợ vận hành hàng ngày cho mô hình gia đình **Lõi** (1 Bếp + 2 Chi nhánh: Phước Hải, Đất Đỏ): soạn hàng, lấy hàng, đem về, yêu cầu/sự cố, danh mục & vị trí tự ghi nhớ, thông báo cá nhân, báo cáo Zalo và lịch sử kiểm toán.

> **Lưu ý phạm vi MVP:** Chưa triển khai đăng nhập chính thức, tồn kho tự động, mua hàng/sản xuất định lượng hay bước nhận hàng tại điểm bán. Bản MVP chạy với `APP_MODE=demo` và chỉ dùng dữ liệu mẫu.

## 1. Công nghệ sử dụng

- **Frontend & API:** Next.js (App Router) + TypeScript + Tailwind CSS + TanStack Query
- **Validation:** Zod (kiểm tra phía server trên toàn bộ API)
- **Database:** Supabase PostgreSQL (migration SQL versioned, transactional RPC, RLS bật mặc định khóa quyền `anon`/`authenticated`)
- **Kiểm thử:** Vitest (unit & DB integration) + Playwright (E2E)
- **Triển khai:** Vercel

## 2. Cấu trúc thư mục

```text
app/
  (operations)/         # 8 route: /, /outbound, /returns, /tasks, /catalog, /reports, /history, /settings
  api/                  # REST Route Handlers (no-store, server-only DB access)
components/             # AppProvider, AppShell (chuông thông báo + bộ chọn nhân viên demo)
features/               # UI chức năng từng module (dashboard, checklists, tasks, catalog, reports, history, settings)
lib/
  domain/               # Kiểu dữ liệu & quy tắc nghiệp vụ thuần (dễ unit test)
  time/                 # Múi giờ Asia/Ho_Chi_Minh & tính hạn theo lịch ca
  validation/           # Zod schemas
  server/               # Supabase server-only client, demo actor guard, notification/audit & services
  client/               # API fetch client (x-actor-id, requestId, xử lý 409 & mất mạng)
supabase/
  migrations/           # 0001_initial_schema.sql, 0002_rpc_functions.sql
  seed.sql              # Dữ liệu mẫu (DEMO ONLY)
scripts/
  db-apply.ts           # Script chạy migration và seed qua DATABASE_URL
tests/
  unit/                 # Unit tests nghiệp vụ & validation
  integration/          # Integration tests trực tiếp trên PostgreSQL (chạy khi có DATABASE_URL)
  e2e/                  # Playwright E2E smoke tests
```

## 3. Cài đặt và chạy Local

### Bước 1: Cài dependencies

```bash
npm install
```

### Bước 2: Chạy ngay trên Local (KHÔNG cần cài Supabase hay Docker)

Ở chế độ local (`npm run dev`), nếu chưa cấu hình `SUPABASE_URL`, ứng dụng sẽ **tự động khởi tạo PostgreSQL nhúng (PGlite)** trong thư mục `.local-pgdata/`, tự chạy đúng các file migration SQL, RPC functions và dữ liệu mẫu `seed.sql`.

```bash
npm run dev
```

Mở `http://localhost:3000` để kiểm thử toàn bộ chức năng ngay lập tức.

### Bước 3 (Khi muốn nối Supabase Cloud / chuẩn bị Deploy Vercel)

1. Tạo một Supabase project riêng cho môi trường **demo** (không dùng DB dữ liệu thật khi chưa có xác thực).
2. Sao chép `.env.example` thành `.env.local` và điền thông tin:

```bash
cp .env.example .env.local
```

Các biến cần thiết trong `.env.local`:
- `SUPABASE_URL`: Project URL của Supabase demo
- `SUPABASE_SERVICE_ROLE_KEY`: Service role key (chỉ dùng phía server, tuyệt đối không đặt dưới `NEXT_PUBLIC_`)
- `DATABASE_URL`: PostgreSQL connection string (chỉ dùng cho script migration/seed/integration test)
- `APP_MODE=demo` (bắt buộc ở bản MVP chưa đăng nhập)
- `APP_TIMEZONE=Asia/Ho_Chi_Minh`
- `ALLOWED_DEMO_SUPABASE_HOST`: (khuyến nghị) đặt khớp host của project demo để chặn nối nhầm DB thật

### Bước 3: Chạy Migration & Seed dữ liệu mẫu

Cách 1 — dùng script có sẵn (cần `DATABASE_URL`):

```bash
npm run db:migrate
npm run db:seed
```

Cách 2 — chạy trực tiếp trong Supabase SQL Editor theo đúng thứ tự:
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rpc_functions.sql`
3. `supabase/migrations/0003_inventory.sql`
4. `supabase/migrations/0004_checklist_inventory_sync.sql`
5. `supabase/seed.sql` (cấu hình địa điểm, nhân sự, ca bán, danh mục & danh sách chuẩn Phước Hải / Đất Đỏ; không chứa số liệu tồn kho/sự cố giả)

### Bước 4: Chạy ứng dụng local

```bash
npm run dev
```

Mở `http://localhost:3000`.

## 4. Lệnh kiểm tra chất lượng & Kiểm thử

```bash
npm run typecheck   # Kiểm tra TypeScript
npm run lint        # Kiểm tra ESLint
npm run test        # Chạy Vitest (unit tests; tự động chạy thêm DB integration tests nếu có DATABASE_URL)
npm run build       # Production build
npm run test:e2e    # Chạy Playwright E2E (khi app đang chạy ở http://localhost:3000)
```

## 5. Quy trình triển khai Vercel (Preview / Demo)

1. Push repository lên GitHub (đảm bảo `.env.local` không được commit).
2. Import repository vào Vercel với framework preset **Next.js**.
3. Cấu hình Environment Variables trên Vercel (Preview/Development):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `APP_MODE=demo`
   - `APP_TIMEZONE=Asia/Ho_Chi_Minh`
   - `ALLOWED_DEMO_SUPABASE_HOST`
4. Bật **Vercel Deployment Protection** cho Preview nếu muốn giới hạn người xem.
5. **Quan trọng về bảo mật:** Không kết nối Production với dữ liệu thật hoặc SĐT nhà cung cấp thật cho đến khi triển khai hệ thống đăng nhập, phân quyền và thu hồi phiên chính thức.

## 6. Các giả định kỹ thuật & điểm cấu hình linh hoạt

- **Ca bán & giờ nhắc hạn:** Seed tạo `Ca sáng (minh họa)` và `Ca chiều (minh họa)` để kiểm thử; có thể sửa/thêm/tắt trực tiếp trong `/settings`.
- **Nhân sự mẫu:** `Như`, `Sang` (phụ trách cả Bếp và Đất Đỏ — không tạo 2 tài khoản), `Hoàng` (Phước Hải) đang hoạt động; `Nhân viên A` mặc định ngừng hoạt động và không tự nhận thông báo.
- **Số điện thoại nhà cung cấp:** Không bịa số thật trong seed; hiển thị `"Chưa cập nhật"` cho đến khi người dùng nhập trong `/catalog`.
- **Đồng bộ gần thời gian thực:** Refetch sau mutation, khi focus/reconnect và polling mỗi 8 giây khi tab đang mở (`Cache-Control: no-store`).
- **Chống ghi đè & retry:** Optimistic concurrency qua `version` (`409 CONFLICT`) + idempotency receipt (`mutation_receipts`) trong PostgreSQL RPC.

