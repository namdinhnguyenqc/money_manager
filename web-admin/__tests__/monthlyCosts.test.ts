import { describe, expect, it } from "vitest";
import {
  DEFAULT_FIXED_MONTHLY_COSTS,
  MONTHLY_COST_KEYS,
  evaluateMonthlyCostStatus,
  formatPeriodLabel,
  getCurrentPeriodKey,
  parseFixedMonthlyCosts,
  parseMonthlyCostConfig,
} from "@/lib/monthlyCosts";

describe("monthlyCosts", () => {
  it("parses settings rows safely with defaults, bounds reminder day, and supplies default fixed items", () => {
    const cfg = parseMonthlyCostConfig([
      { key: MONTHLY_COST_KEYS.enabled, value: "true" },
      { key: MONTHLY_COST_KEYS.reminderDay, value: 35 },
      { key: MONTHLY_COST_KEYS.lockEnabled, value: true },
      { key: MONTHLY_COST_KEYS.pingSound, value: "false" },
      { key: MONTHLY_COST_KEYS.completedPeriods, value: JSON.stringify(["2026-11"]) },
    ]);
    expect(cfg).toEqual({
      enabled: true,
      reminderDay: 28,
      lockEnabled: true,
      pingSound: false,
      completedPeriods: ["2026-11"],
      fixedItems: DEFAULT_FIXED_MONTHLY_COSTS,
    });
    expect(cfg.fixedItems.find((i) => i.kind === "police")?.amount).toBe(400000);
    expect(cfg.fixedItems.find((i) => i.kind === "wifi")?.amount).toBe(350000);
    expect(cfg.fixedItems.find((i) => i.kind === "trash")?.amount).toBe(120000);
  });

  it("parses custom configured fixed monthly costs and preserves disabled toggles", () => {
    const custom = [
      { id: "f1", name: "Internet FPT", kind: "wifi", amount: 280000, enabled: true },
      { id: "f2", name: "Phí công an", kind: "police", amount: 450000, enabled: true },
      { id: "f3", name: "Rác", kind: "trash", amount: 100000, enabled: false },
    ];
    const parsed = parseFixedMonthlyCosts(JSON.stringify(custom));
    expect(parsed).toEqual(custom);
  });

  it("triggers due + lock when today >= reminderDay and period is not completed", () => {
    const now = new Date(2026, 11, 16); // Dec 16, 2026
    const cfg = parseMonthlyCostConfig([
      { key: MONTHLY_COST_KEYS.enabled, value: true },
      { key: MONTHLY_COST_KEYS.reminderDay, value: 5 },
      { key: MONTHLY_COST_KEYS.lockEnabled, value: true },
      { key: MONTHLY_COST_KEYS.completedPeriods, value: JSON.stringify(["2026-11"]) },
    ]);

    const status = evaluateMonthlyCostStatus(cfg, now);
    expect(status.periodKey).toBe("2026-12");
    expect(status.periodLabel).toBe("T12/2026");
    expect(status.isCompleted).toBe(false);
    expect(status.isDue).toBe(true);
    expect(status.isLocked).toBe(true);
    expect(status.daysOverdue).toBe(11);
  });

  it("unlocks immediately once current period is marked completed", () => {
    const now = new Date(2026, 11, 16);
    const periodKey = getCurrentPeriodKey(now);
    const cfg = parseMonthlyCostConfig([
      { key: MONTHLY_COST_KEYS.enabled, value: true },
      { key: MONTHLY_COST_KEYS.reminderDay, value: 5 },
      { key: MONTHLY_COST_KEYS.lockEnabled, value: true },
      { key: MONTHLY_COST_KEYS.completedPeriods, value: JSON.stringify(["2026-11", periodKey]) },
    ]);

    const status = evaluateMonthlyCostStatus(cfg, now);
    expect(status.isCompleted).toBe(true);
    expect(status.isDue).toBe(false);
    expect(status.isLocked).toBe(false);
    expect(formatPeriodLabel("2026-12")).toBe("T12/2026");
  });

  it("stays idle before the configured monthly reminder day", () => {
    const now = new Date(2026, 11, 3); // Dec 3, 2026 < day 5
    const cfg = parseMonthlyCostConfig([
      { key: MONTHLY_COST_KEYS.enabled, value: true },
      { key: MONTHLY_COST_KEYS.reminderDay, value: 5 },
      { key: MONTHLY_COST_KEYS.lockEnabled, value: true },
      { key: MONTHLY_COST_KEYS.completedPeriods, value: JSON.stringify(["2026-11"]) },
    ]);

    const status = evaluateMonthlyCostStatus(cfg, now);
    expect(status.isDue).toBe(false);
    expect(status.isLocked).toBe(false);
  });
});
