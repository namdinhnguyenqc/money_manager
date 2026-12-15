import { describe, expect, it } from "vitest";
import { heldDeposit } from "../src/utils/contractDeposit.js";

// Real cases from the owner's data (Dec 2026).
describe("heldDeposit — the deposit move-out refunds", () => {
  it("P108: contract edited to 1.700.000 but the ledger holds 2.200.000", () => {
    const held = heldDeposit({ deposit: 1_700_000 }, [
      { type: "contract", status: "active", amount: 2_200_000, paid_amount: 2_200_000 },
      // The reservation deposit was moved into the contract row above.
      { type: "reservation", status: "transferred", amount: 500_000, paid_amount: 500_000 },
    ]);
    expect(held).toEqual({ held: 2_200_000, contractDeposit: 1_700_000, source: "ledger", mismatch: true });
  });

  it("P107: the deposit was cancelled, so nothing is held", () => {
    expect(heldDeposit({ deposit: 2_200_000 }, [{ type: "contract", status: "cancelled", amount: 2_200_000, paid_amount: 0 }]).held).toBe(0);
  });

  it("P102: a typo on the contract does not change what is refunded", () => {
    expect(heldDeposit({ deposit: 1_899_998 }, [{ type: "contract", status: "active", amount: 1_900_000, paid_amount: 1_900_000 }]).held).toBe(1_900_000);
  });

  it("counts only what was paid on a deposit still waiting for its QR", () => {
    expect(heldDeposit({ deposit: 2_000_000 }, [{ type: "contract", status: "pending", amount: 2_000_000, paid_amount: 500_000 }]).held).toBe(500_000);
  });

  it("falls back to the contract when there is no ledger row", () => {
    expect(heldDeposit({ deposit: 1_000_000 }, [])).toEqual({ held: 1_000_000, contractDeposit: 1_000_000, source: "contract", mismatch: false });
  });

  it("agrees when both say the same", () => {
    expect(heldDeposit({ deposit: 1_000_000 }, [{ type: "contract", status: "active", amount: 1_000_000, paid_amount: 1_000_000 }]).mismatch).toBe(false);
  });
});
