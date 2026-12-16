export const MONTHLY_COST_UPDATED_EVENT = "trocare-monthly-cost-updated";

export const MONTHLY_COST_KEYS = {
  enabled: "monthly_cost_reminder_enabled",
  reminderDay: "monthly_cost_reminder_day",
  lockEnabled: "monthly_cost_lock_enabled",
  pingSound: "monthly_cost_ping_sound",
  completedPeriods: "monthly_cost_completed_periods",
  fixedItems: "monthly_cost_fixed_items",
} as const;

export type FixedMonthlyCostKind = "wifi" | "trash" | "police" | "other";

export type FixedMonthlyCostItem = {
  id: string;
  name: string;
  kind: FixedMonthlyCostKind;
  amount: number;
  enabled: boolean;
};

export const DEFAULT_FIXED_MONTHLY_COSTS: FixedMonthlyCostItem[] = [
  { id: "fixed-wifi", name: "Phí Internet / Wifi", kind: "wifi", amount: 350000, enabled: true },
  { id: "fixed-trash", name: "Phí Rác / Vệ sinh môi trường", kind: "trash", amount: 120000, enabled: true },
  { id: "fixed-police", name: "Phí công an / tạm trú", kind: "police", amount: 400000, enabled: true },
];

export type MonthlyCostConfig = {
  enabled: boolean;
  reminderDay: number; // 1..28
  lockEnabled: boolean;
  pingSound: boolean;
  completedPeriods: string[]; // ["2026-11", "2026-12"]
  fixedItems: FixedMonthlyCostItem[];
};

export type MonthlyCostStatus = {
  periodKey: string;
  periodLabel: string;
  month: number;
  year: number;
  isCompleted: boolean;
  isDue: boolean;
  isLocked: boolean;
  daysOverdue: number;
  config: MonthlyCostConfig;
};

export function getCurrentPeriodKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function formatPeriodLabel(periodKey: string): string {
  const [y, m] = periodKey.split("-");
  const monthNum = Number(m);
  if (!y || !monthNum) return periodKey;
  return `T${monthNum}/${y}`;
}

function toBool(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (val === null || val === undefined || val === "") return fallback;
  return String(val).trim().toLowerCase() === "true";
}

function toDay(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(28, Math.floor(n));
}

function toStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String).filter(Boolean);
  if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      return val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function normalizeFixedKind(val: unknown): FixedMonthlyCostKind {
  if (val === "wifi" || val === "trash" || val === "police" || val === "other") return val;
  return "other";
}

export function parseFixedMonthlyCosts(val: unknown): FixedMonthlyCostItem[] {
  if (val === undefined || val === null || val === "") {
    return DEFAULT_FIXED_MONTHLY_COSTS.map((item) => ({ ...item }));
  }
  let rawList: unknown = val;
  if (typeof val === "string") {
    try {
      rawList = JSON.parse(val);
    } catch {
      return DEFAULT_FIXED_MONTHLY_COSTS.map((item) => ({ ...item }));
    }
  }
  if (!Array.isArray(rawList)) {
    return DEFAULT_FIXED_MONTHLY_COSTS.map((item) => ({ ...item }));
  }
  return rawList
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, idx) => ({
      id: typeof entry.id === "string" && entry.id.trim() ? entry.id : `fixed-${idx + 1}`,
      name: typeof entry.name === "string" ? entry.name : "",
      kind: normalizeFixedKind(entry.kind),
      amount: Math.max(0, Number(entry.amount) || 0),
      enabled: toBool(entry.enabled, true),
    }));
}

export function parseMonthlyCostConfig(
  rows: Array<{ key: string; value: unknown }> | Record<string, unknown> | null | undefined,
): MonthlyCostConfig {
  const map: Record<string, unknown> = {};
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row && typeof row.key === "string") map[row.key] = row.value;
    }
  } else if (rows && typeof rows === "object") {
    Object.assign(map, rows);
  }

  return {
    enabled: toBool(map[MONTHLY_COST_KEYS.enabled], false),
    reminderDay: toDay(map[MONTHLY_COST_KEYS.reminderDay], 5),
    lockEnabled: toBool(map[MONTHLY_COST_KEYS.lockEnabled], false),
    pingSound: toBool(map[MONTHLY_COST_KEYS.pingSound], false),
    completedPeriods: toStringArray(map[MONTHLY_COST_KEYS.completedPeriods]),
    fixedItems: parseFixedMonthlyCosts(map[MONTHLY_COST_KEYS.fixedItems]),
  };
}

export function evaluateMonthlyCostStatus(
  config: MonthlyCostConfig,
  now: Date = new Date(),
): MonthlyCostStatus {
  const periodKey = getCurrentPeriodKey(now);
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const isCompleted = config.completedPeriods.includes(periodKey);
  const isDue = config.enabled && !isCompleted && now.getDate() >= config.reminderDay;
  const isLocked = isDue && config.lockEnabled;
  const daysOverdue = isDue ? Math.max(0, now.getDate() - config.reminderDay) : 0;

  return {
    periodKey,
    periodLabel: formatPeriodLabel(periodKey),
    month,
    year,
    isCompleted,
    isDue,
    isLocked,
    daysOverdue,
    config,
  };
}

/**
 * Plays a subtle, non-jarring two-tone ping chime using Web Audio API.
 * Silently no-ops if AudioContext is blocked by browser autoplay policy.
 */
export function playGentlePingChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 400);
  } catch {
    // Autoplay or unsupported environment — ignore gracefully
  }
}
