import { describe, expect, it } from "vitest";
import { classifyHttpSystemError, classifyThrownSystemError } from "@/lib/systemError";

describe("systemError classifier", () => {
  it("classifies 5xx and 429 HTTP errors into standardized Vietnamese popups", () => {
    const err503 = classifyHttpSystemError(503, "Service Unavailable", "https://api.test/owner/dashboard-init");
    expect(err503?.kind).toBe("server");
    expect(err503?.code).toBe("HTTP_503");
    expect(err503?.endpoint).toBe("/owner/dashboard-init");

    const err500 = classifyHttpSystemError(500, "Internal error", "/invoices");
    expect(err500?.kind).toBe("server");
    expect(err500?.code).toBe("HTTP_500");

    const err429 = classifyHttpSystemError(429, "Too many requests", "/invoices");
    expect(err429?.kind).toBe("rate_limit");
    expect(err429?.code).toBe("HTTP_429");
  });

  it("ignores normal validation and auth statuses (400, 401, 404, 422, onboarding 403)", () => {
    expect(classifyHttpSystemError(400, "Bad input")).toBeNull();
    expect(classifyHttpSystemError(401, "Unauthorized")).toBeNull();
    expect(classifyHttpSystemError(404, "Not found")).toBeNull();
    expect(classifyHttpSystemError(422, "Invalid field")).toBeNull();
    expect(classifyHttpSystemError(403, "Complete profile", "/me", "PROFILE_REQUIRED")).toBeNull();
    expect(classifyHttpSystemError(403, "Pending approval", "/me", "ACCOUNT_PENDING_APPROVAL")).toBeNull();
  });

  it("classifies timeout and network fetch errors cleanly", () => {
    const timeout = classifyThrownSystemError(new Error("Request timed out after 20000ms"), "/owner/rooms");
    expect(timeout?.kind).toBe("timeout");
    expect(timeout?.code).toBe("ERR_TIMEOUT");

    const network = classifyThrownSystemError(new TypeError("Failed to fetch"), "/owner/rooms");
    expect(network?.kind).toBe("network");
    expect(network?.code).toBe("ERR_NETWORK");
  });
});
