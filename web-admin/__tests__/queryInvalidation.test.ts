import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryClient } from "@tanstack/react-query";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";

describe("invalidateOwnerOpsQueries", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("invalidates core owner operational queries with refetchType='active'", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const mockClient = { invalidateQueries } as unknown as QueryClient;

    await invalidateOwnerOpsQueries(mockClient);

    const calledKeys = invalidateQueries.mock.calls.map(([arg]) => JSON.stringify(arg.queryKey));
    expect(calledKeys).toContain(JSON.stringify(["owner", "dashboard-summary"]));
    expect(calledKeys).toContain(JSON.stringify(["owner", "cashflow-summary"]));
    expect(calledKeys).toContain(JSON.stringify(["pending-billing"]));
    expect(calledKeys).toContain(JSON.stringify(["invoices"]));
    expect(calledKeys).toContain(JSON.stringify(["rooms"]));
    expect(calledKeys).toContain(JSON.stringify(["facilities"]));
    expect(calledKeys).toContain(JSON.stringify(["transactions"]));
    expect(calledKeys).toContain(JSON.stringify(["contracts"]));
    expect(calledKeys).toContain(JSON.stringify(["deposits"]));
    expect(calledKeys).toContain(JSON.stringify(["wallets"]));
    expect(calledKeys).toContain(JSON.stringify(["payment-channels"]));

    for (const [arg] of invalidateQueries.mock.calls) {
      expect(arg.refetchType).toBe("active");
    }
  });

  it("appends entity-scoped keys without duplicates when options are provided", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const mockClient = { invalidateQueries } as unknown as QueryClient;

    await invalidateOwnerOpsQueries(mockClient, {
      facilityId: "fac-1",
      roomId: "room-2",
      contractId: "ct-3",
      invoiceId: "inv-4",
    });

    const calledKeys = invalidateQueries.mock.calls.map(([arg]) => JSON.stringify(arg.queryKey));
    expect(new Set(calledKeys).size).toBe(calledKeys.length);
    expect(calledKeys).toContain(JSON.stringify(["facility", "fac-1"]));
    expect(calledKeys).toContain(JSON.stringify(["rooms", { facilityId: "fac-1" }]));
    expect(calledKeys).toContain(JSON.stringify(["room", "room-2"]));
    expect(calledKeys).toContain(JSON.stringify(["contracts", "ct-3", "invoices"]));
    expect(calledKeys).toContain(JSON.stringify(["invoices", "inv-4"]));
  });

  it("writes cross-tab cache sync marker in localStorage", async () => {
    const invalidateQueries = vi.fn().mockResolvedValue(undefined);
    const mockClient = { invalidateQueries } as unknown as QueryClient;

    await invalidateOwnerOpsQueries(mockClient);

    const marker = localStorage.getItem("trocare-cache-sync");
    expect(marker).toBeTruthy();
    expect(Number(marker)).toBeGreaterThan(0);
  });
});
