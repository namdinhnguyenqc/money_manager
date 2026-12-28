# TrọCare Mobile — Design System v3.0 (Blue–White Light & Midnight Dark Fintech Standard)

## 1. Visual Identity & Dual Theme Tokens (`constants/Colors.ts` + `constants/DesignSystem.ts`)
- **Primary Brand Blue:** Royal Blue `#2563EB` (Light) / Luminous Cobalt `#3B82F6` (Dark).
- **Canvas & Surfaces:**
  - **Light Mode:** Ice-White Canvas `#F4F7FB`, Pure White Surface `#FFFFFF`, Hairline Border `#E5ECF6`.
  - **Dark Mode:** Midnight Canvas `#0B1220`, Elevated Slate `#131D31`, Hairline Border `#223352`.
- **Deep-Glass Hero KPI Cards:** All 3 primary hero headers (`Trang chủ`, `Phòng`, `Thu/Chi`) use Luminous Royal Blue `#2563EB` (`#1A44B8` Dark) with separated deep-navy glass KPI tiles (`rgba(15, 23, 42, 0.22)`), crisp pure-white `#FFFFFF` tabular figures, and small semantic accent icons/dots (never pastel colored numbers directly on blue).
- **Semantic Tokens:** Emerald `success` (`#059669` / `#34D399`), Amber `warning` (`#D97706` / `#FBBF24`), Crimson `danger` (`#DC2626` / `#F87171`), Zalo Blue `zalo` (`#0068FF` / `#389BFF`).
- **Spacing, Radii & Elevation (`constants/DesignSystem.ts`):** Canonical `Spacing` (`4..32`), `Radius` (`xs: 8`, `sm: 10`, `md: 12`, `control: 14`, `card: 16`, `sheet: 24`, `pill: 999`), semantic `ZIndex` ladder (`0..100`), and `getSurfaceShadow(isDark)` (subtle `<= 8px` blur in Light, crisp hairline-only in Dark).

## 2. Unified Iconography (`components/ui/AppIcon.tsx`)
- **100% Lucide SVG (`lucide-react-native` + `react-native-svg`)** — exact visual parity with TrọCare Web Admin (`lucide-react`), zero legacy `@expo/vector-icons` font glyphs.
- **Smart Soft Duotone:** Closed-geometry icons accept `duotone` (`fillOpacity: 0.16`, `strokeWidth: 2.0`) for active tab icons, quick tiles, and semantic badges without SVG path artifacts on open-stroke icons.

## 3. Route-Transition Loading & Motion System (`RouteTransitionBar.tsx` + `Motion.tsx` + `Skeleton.tsx`)
- **Global `RouteTransitionBar`:** Mounted once at root (`app/_layout.tsx`), tracks `usePathname()` and live API network requests via `subscribeNetworkActivity` (`lib/api.ts`), sweeping a crisp 3px progress bar across the top edge on every navigation or fetch.
- **Exponential Product Motion (`MotionTokens`):** Uses `outQuart` (`cubic-bezier(0.25, 1, 0.5, 1)`) and `outExpo` (`cubic-bezier(0.16, 1, 0.3, 1)`), `90–250ms`, zero bounce/elastic, 100% honors `useReducedMotion()`.
  - `TabScreenTransition`: Smooth 170ms cross-fade + 4px glide on every bottom tab switch.
  - `ScreenReveal` & `StaggerItem`: Smooth entrance & capped sibling stagger (`<= 6` items × `28ms`).
  - `PressableScale`: Crisp tactile scale feedback (`0.96–0.985`) with built-in anti-double-tap guard.
  - `SegmentedControl`: Reanimated sliding active pill across multi-tab views (`app-settings`, `reports`, `feedback`).
  - `BottomSheetModal` & `DropdownPicker`: Unified exponential slide-up + backdrop fade sheet across iOS, Android & Web.
- **Skeleton-First Loading:** `BrandBootLoader`, `CardSkeleton`, `ListScreenSkeleton`, `DetailScreenSkeleton`, `ListItemSkeleton`, `TopLoadingBar` — zero raw fullscreen `ActivityIndicator` spinners.

## 4. Information Architecture & Flagship Patterns
- **Bottom 5-Tab Bar:** `Trang chủ` (`House`), `Phòng` (`Building2`), `Hóa đơn` (`ReceiptText`), `Thu/Chi` (`Wallet`), `Tiện ích` (`LayoutGrid`).
- **2-Block Consolidated `Tiện ích` Hub (`settings.tsx`) + 3-Tab `Cài đặt` (`app-settings.tsx`):**
  - 1-tap Light/Dark button in Hero Header, 2×3 Daily Operations Grid (`Hợp đồng`, `Khách thuê`, `Cọc QR`, `Báo cáo`, `Điện nước`, `Ví & Quỹ`), single 3-row Configuration card opening `/app-settings` (`Nhà trọ | Tự động | Hệ thống`).
- **High-Scanability `VietQrCard` (`components/ui/VietQrCard.tsx`):** Shared across Invoice Detail & Deposit Detail using full-bleed `qr_only` (`232×232px` on printable white receipt + `294×294px` Tap-to-Zoom fullscreen modal + 1-tap copy bank details).
- **Vietnamese Date Parity (`lib/dateInput.ts`):** All forms display `DD/MM/YYYY` and serialize strict `YYYY-MM-DD` ISO payloads with month-end clamping.
