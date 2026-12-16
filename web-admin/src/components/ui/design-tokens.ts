/**
 * TrọCare Design System v3 — Mercury/Stripe Architectural Warmth & Craft
 * Strictly valid Tailwind CSS 3.4 utilities (zero phantom v4 classes).
 * Only className strings & maps. No runtime logic.
 */

/* ── Color palette ──────────────────────────────────────────────── */
export const colors = {
  primary: "#2563EB",
  primaryDark: "#1D4ED8",
  primaryLight: "#EFF6FF",
  navy: "#0B1220",
  success: "#10B981",
  warning: "#F59E0B",
  danger: "#EF4444",
  paper: "#FFFFFF",
  canvas: "#F6F8FC",
  rail: "#FFFFFF",
  border: "#E2E8F0",
  slate: {
    50: "#F6F8FC",
    100: "#EEF2F7",
    200: "#E2E8F0",
    400: "#64748B",
    500: "#525B6B",
    600: "#475569",
    900: "#0B1220",
  },
} as const;

/* ── Button variant class maps (Tactile Stripe/Mercury micro-elevation) */
export const buttonVariants = {
  primary:
    "bg-blue-600 text-white border border-blue-700/80 hover:bg-blue-700 hover:border-blue-800 shadow-[0_1px_2px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.16)] active:translate-y-[0.5px] focus-visible:ring-blue-500",
  "soft-primary":
    "bg-blue-50 text-blue-700 border border-blue-200/85 hover:bg-blue-100/90 hover:border-blue-300 hover:text-blue-800 shadow-[0_1px_2px_rgba(37,99,235,0.06)] focus-visible:ring-blue-500",
  secondary:
    "bg-[#0B1220] text-white border border-[#0B1220] hover:bg-slate-800 shadow-[0_1px_2px_rgba(11,18,32,0.18)] focus-visible:ring-slate-500",
  outline:
    "bg-white text-[#0B1220] border border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)] focus-visible:ring-slate-400",
  ghost:
    "bg-transparent text-slate-600 border border-transparent hover:bg-slate-100 hover:text-[#0B1220] focus-visible:ring-slate-400",
  warning:
    "bg-amber-50 text-amber-900 border border-amber-300/90 hover:bg-amber-100 hover:border-amber-400 focus-visible:ring-amber-500",
  danger:
    "bg-red-600 text-white border border-red-700/80 hover:bg-red-700 shadow-[0_1px_2px_rgba(220,38,38,0.25),inset_0_1px_0_rgba(255,255,255,0.14)] focus-visible:ring-red-500",
  "danger-outline":
    "bg-white text-red-700 border border-red-200 hover:bg-red-50 hover:border-red-300 shadow-[0_1px_2px_rgba(11,18,32,0.03)] focus-visible:ring-red-400",
  "danger-ghost":
    "bg-transparent text-red-600 border border-transparent hover:bg-red-50 hover:text-red-700 focus-visible:ring-red-400",
} as const;

/* ── Calibrated 4-tier button scale (mobile-friendly touch targets, crisp 500 weight) ─ */
export const buttonSizes = {
  xs: "min-h-8 sm:min-h-7 px-2.5 py-1 text-xs font-medium gap-1 rounded-md",
  sm: "min-h-9 sm:min-h-8 px-3 py-1 text-xs font-medium gap-1.5 rounded-lg",
  md: "min-h-10 sm:min-h-9 px-3.5 py-1.5 text-[13px] leading-5 font-medium gap-1.5 rounded-lg",
  lg: "min-h-11 sm:min-h-10 px-4 py-2 text-sm font-medium gap-2 rounded-lg",
} as const;

/* ── SegmentedControl tokens (clean cool slate track + crisp active pill) */
export const segmentedTrack =
  "inline-grid shrink-0 auto-cols-fr grid-flow-col gap-1 rounded-lg bg-slate-100/90 p-1 border border-slate-200/80";
export const segmentedTrackFull =
  "grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-slate-100/90 p-1 border border-slate-200/80 w-full";
export const segmentedItemSizes = {
  sm: "min-h-8 sm:min-h-7 px-2 sm:px-2.5 py-1 text-xs",
  md: "min-h-9 sm:min-h-8 px-2 sm:px-3 py-1 text-xs sm:text-[13px] leading-4",
} as const;
export const segmentedItemBase =
  "inline-flex items-center justify-center gap-1.5 rounded-md text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 disabled:pointer-events-none";
export const segmentedItemActive =
  "bg-white text-[#0B1220] font-medium shadow-[0_1px_2px_rgba(11,18,32,0.10),0_0_0_1px_rgba(11,18,32,0.05)]";
export const segmentedItemInactive =
  "bg-transparent text-slate-600 font-normal hover:text-[#0B1220]";

/* ── FilterToolbar tab tokens (scroll-safe on mobile, tactile active pill) */
export const filterTabTrack =
  "inline-flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-lg bg-slate-100/90 p-1 border border-slate-200/80";
export const filterTabActive =
  "inline-flex shrink-0 items-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.10),0_0_0_1px_rgba(11,18,32,0.05)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
export const filterTabInactive =
  "inline-flex shrink-0 items-center gap-1.5 rounded-md border border-transparent px-2.5 py-1.5 sm:py-1 text-xs font-normal text-slate-600 hover:text-[#0B1220] hover:bg-white/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

/* ── Badge variant class maps (WCAG AA compliant text on tint) ──── */
export const badgeVariants = {
  primary: "bg-blue-50 text-blue-800 border-blue-200/90",
  success: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
  warning: "bg-amber-50 text-amber-900 border-amber-200/90",
  danger: "bg-red-50 text-red-800 border-red-200/90",
  neutral: "bg-[#EFEFEF] text-slate-700 border-[#DFDFDF]",
  orange: "bg-orange-50 text-orange-800 border-orange-200/90",
} as const;

/* ── Input & Select base classes (36px height + AA placeholder contrast) */
export const inputBase =
  "h-10 sm:h-9 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-[#0B1220] shadow-[inset_0_1px_1px_rgba(15,23,42,0.02)] outline-none transition-colors placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

export const selectBase =
  "h-10 sm:h-9 w-full appearance-none cursor-pointer rounded-lg border border-slate-200 bg-white pl-3 pr-8 py-1.5 text-sm text-[#0B1220] shadow-[0_1px_2px_rgba(15,23,42,0.03)] outline-none transition-colors hover:border-slate-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

export const labelBase =
  "mb-1.5 block text-xs font-medium text-slate-700";

/* ── Card classes (Crisp white surfaces lifted off airy #F6F8FC canvas) */
export const cardBase =
  "rounded-xl border border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

export const cardHover =
  "rounded-xl border border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-150 hover:border-slate-300 hover:shadow-[0_4px_12px_rgba(15,23,42,0.06)]";

/* ── Typography scale (Strict 3-weight Linear/Mercury grammar: 400 / 500 / 600) */
export const typography = {
  pageTitle: "text-xl sm:text-[22px] font-semibold leading-7 tracking-[-0.025em] text-[#0B1220]",
  pageSubtitle: "text-xs font-medium text-blue-600",
  pageDescription: "mt-0.5 text-[13px] font-normal leading-5 text-slate-600",
  sectionTitle: "text-sm font-semibold tracking-[-0.01em] text-[#0B1220]",
  label: "text-xs font-medium text-slate-700",
  body: "text-sm font-normal text-slate-600",
  caption: "text-xs font-normal text-slate-600",
  money: "font-medium tabular-nums text-[#0B1220] whitespace-nowrap",
  moneyTotal: "font-semibold tabular-nums text-[#0B1220] whitespace-nowrap",
  date: "text-[13px] font-normal tabular-nums text-slate-600 whitespace-nowrap",
  phone: "text-[13px] font-normal tabular-nums whitespace-nowrap",
  idCode: "font-mono text-xs font-medium text-slate-600 truncate",
} as const;

/* ── Legacy filter pill classes ─────────────────────────────────── */
export const filterPillActive =
  "border-blue-600 bg-blue-600 text-white font-medium";
export const filterPillInactive =
  "border-[#D8DBD8] bg-white text-slate-600 hover:bg-[#F7F8F7] hover:border-[#C2C6C2] font-normal";

/* ── Radius scale ───────────────────────────────────────────────── */
export const radius = {
  control: "rounded-lg",
  surface: "rounded-xl",
  pill: "rounded-full",
} as const;

/* ── Spacing scale ──────────────────────────────────────────────── */
export const spacing = {
  tight: "gap-2",
  field: "gap-3.5",
  section: "space-y-5",
  grid: "gap-4",
} as const;

/* ── Page layout widths ─────────────────────────────────────────── */
export const pageWidth = {
  wide: "mx-auto w-full max-w-[1360px]",
  split: "mx-auto w-full max-w-6xl",
  default: "mx-auto w-full max-w-5xl",
  narrow: "mx-auto w-full max-w-3xl",
} as const;

export const surfacePadding = "p-4 sm:p-5";

/* ── Table classes (Vietnamese sentence-case headers) ───────────── */
export const tableHeaderCell =
  "px-3.5 py-2.5 text-left text-xs font-medium text-slate-500";
export const tableCell = "px-3.5 py-2.5 text-sm font-normal text-slate-700";
export const tableRow = "border-t border-slate-100 transition-colors hover:bg-slate-50/80";
