# TrọCare — Nền tảng Quản lý Phòng trọ & Tài chính

Monorepo cho hệ sinh thái **TrọCare**, phục vụ quản lý dãy trọ, phòng, khách thuê, đặt cọc VietQR, hợp đồng, điện nước, hóa đơn, đối soát SePay, gửi nhắc Zalo và sổ quỹ thu chi.

## Kiến trúc hệ thống

```mermaid
flowchart LR
  OwnerWeb["web-admin/ (Next.js — Web Chủ trọ)"] --> API
  AdminPortal["admin-portal/ (Next.js — Cổng Admin)"] --> API
  OwnerApp["mobile/ (Expo — App Chủ trọ)"] --> API
  TenantApp["tenant-mobile/ (Expo — App Người thuê)"] --> API
  API["backend/ (Hono API — Vercel sin1)"] --> DB[("Supabase PostgreSQL")]
  API --> Redis[("Upstash Redis — Cache / Rate-limit")]
  API --> Zalo["Zalo (zca-js / OA)"]
  SePay["SePay Webhook"] --> API
```

## Cấu trúc thư mục

| Thư mục | Vai trò thực tế | Deploy | Workspace |
|---|---|---|---|
| `web-admin/` | **Web cho chủ trọ** *(không phải cổng admin)* | Vercel (`trocare-production`) | Root npm workspace |
| `admin-portal/` | **Cổng Admin nội bộ** (`/admin/owners`, `/admin/users`, CMS) | Vercel (`tcare.production`) | Độc lập (có lockfile riêng) |
| `backend/` | **Hono REST API** (Node.js / Vercel Serverless `sin1`) | Vercel (`trocare-api`) | Root npm workspace |
| `mobile/` | **App chủ trọ** (Expo / React Native) | Gradle APK / EAS | Root npm workspace |
| `tenant-mobile/` | **App người thuê** (Expo / React Native) | Gradle APK / EAS | Độc lập |
| `tools/` | Script vận hành: `clean.mjs`, `smoke-test.mjs`, `perf-benchmark.mjs` | Local / CI | — |

> ⚠️ **Lưu ý quan trọng khi deploy:** **Không thêm `vercel.json` ở thư mục gốc.** Mỗi app (`web-admin/`, `admin-portal/`, `backend/`) đã có `vercel.json` riêng; file `vercel.json` ở root sẽ ghi đè cấu hình project trên Vercel và gây deploy nhầm ứng dụng.

---

## Yêu cầu môi trường

- **Node.js 22+** (CI chạy Node 22)
- **JDK 17+** & **Android SDK** (nếu build APK local)

### Biến môi trường

Copy từ file `.env.example` tương ứng (tuyệt đối không commit file `.env` thật):

| App | File env | Biến chính |
|---|---|---|
| `backend/` | `backend/.env` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `GOOGLE_CLIENT_ID(S)`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `SEPAY_*`, `UPSTASH_REDIS_REST_*` |
| `web-admin/` | `web-admin/.env.local` | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` |
| `mobile/` | `mobile/.env` | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` |

---

## Chạy Local

```bash
# Cài dependencies cho toàn bộ workspace (backend, web-admin, mobile)
npm install

# Chạy song song Backend (:8787) và Web chủ trọ (:3001)
npm run local
```

Chạy riêng từng app:

```bash
npm run local:backend   # http://localhost:8787
npm run local:ui        # http://localhost:3001
npm --prefix admin-portal install && npm --prefix admin-portal run dev  # http://localhost:3011
```

> **Chế độ Demo UI (không chạm DB thật):** Trên `web-admin`, bật `localStorage.setItem('trocare.demoMode', '1')` hoặc truy cập `/demo`.

---

## Build APK Android (`mobile/`)

```powershell
# 1. Prebuild native Android (nếu chưa có thư mục mobile/android)
cd mobile
npx expo prebuild --platform android --no-install

# 2. Build bản release trỏ về API production
cd android
$env:EXPO_PUBLIC_API_URL = "https://trocare-api.vercel.app"
.\gradlew.bat assembleRelease --no-daemon
```

File APK đầu ra: `mobile/android/app/build/outputs/apk/release/app-release.apk`.

---

## Kiểm thử, Benchmark & Dọn dung lượng

```bash
# Kiểm tra kiểu, lint và unit test
npm run typecheck
npm run lint
npm test                              # backend + web-admin
npm --prefix admin-portal test        # admin-portal

# Smoke test cả 3 host sau khi deploy
node tools/smoke-test.mjs             # toàn bộ
node tools/smoke-test.mjs admin       # chỉ 1 target

# Benchmark độ trễ HTTP (avg / p50 / p95 / p99)
node tools/perf-benchmark.mjs https://trocare-api.vercel.app/health --requests 30 --concurrency 5

# Dọn cache build (.next, dist, Gradle/.cxx) để giải phóng dung lượng sau khi build APK/Web
npm run clean                         # giữ nguyên node_modules
npm run clean:all                     # xóa cả node_modules
```

---

## Database & Quy tắc nghiệp vụ cốt lõi

### Migration
- Migration mới đặt tại `backend/supabase/migrations/` theo định dạng `YYYYMMDD_ten_migration.sql` (chỉ thêm, không phá: `IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`).
- Chạy tay trong **Supabase Dashboard → SQL Editor** trước khi deploy code sử dụng bảng/cột mới, kèm `NOTIFY pgrst, 'reload schema';` ở cuối file.

### Quy tắc hệ thống
- **Cách ly dữ liệu (Multi-tenant):** Backend dùng Service Role (bỏ qua RLS), nên mọi truy vấn phải lọc chặt theo `user_id` / `owner_id`.
- **Thao tác tiền nguyên tử (Atomic SQL RPC):** Thu tiền dùng `apply_invoice_payment_atomic`, trả phòng dùng `terminate_contract_atomic`, điều chỉnh ví dùng `adjust_wallet_balance`.
- **Trạng thái phòng & Hóa đơn:** Tạo hợp đồng → `occupied`; trả phòng → `vacant`. Mỗi phòng/hợp đồng chỉ có 1 hóa đơn mỗi kỳ (ngày chốt 1–28); tháng đầu không trọn tháng hỗ trợ tính theo ngày ở.
- **Bảo vệ serverless:** Mọi lời gọi mạng ra ngoài (`Zalo`, `Expo Push`, `VietQR`, `revalidate`) đều đi qua `fetchWithTimeout` (`backend/src/lib/http.ts`); rate-limit, admin lockout, token revocation và Zalo bulk jobs tự động dùng **Upstash Redis** khi cấu hình biến môi trường (có fallback RAM an toàn).
