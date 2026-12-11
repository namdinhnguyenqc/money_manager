import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearClientSession,
  getLoginPath,
  getStoredAccessToken,
  getStoredSessionUser,
  setClientSession,
} from "@/utils/session";

describe("client session management", () => {
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

  beforeEach(() => {
    localStorage.clear();
    clearClientSession({ broadcast: false });
  });

  afterEach(() => {
    warnSpy.mockClear();
  });

  it("stores and retrieves access token and user metadata", () => {
    setClientSession({
      accessToken: "tok-123",
      role: "OWNER",
      name: "Nguyễn Văn A",
      email: "owner@trocare.vn",
      status: "ACTIVE",
      approvalStatus: "APPROVED",
      isProfileCompleted: true,
      onboardingStep: "DONE",
    });

    expect(getStoredAccessToken()).toBe("tok-123");
    expect(getStoredSessionUser()).toEqual({
      role: "OWNER",
      name: "Nguyễn Văn A",
      email: "owner@trocare.vn",
      status: "ACTIVE",
      approvalStatus: "APPROVED",
      isProfileCompleted: true,
      onboardingStep: "DONE",
    });
  });

  it("parses missing and false isProfileCompleted accurately", () => {
    expect(getStoredSessionUser().isProfileCompleted).toBeNull();

    setClientSession({ accessToken: "tok-false", isProfileCompleted: false });
    expect(getStoredSessionUser().isProfileCompleted).toBe(false);
  });

  it("clears auth, permission, push, supabase, and owner dashboard cache keys while keeping unrelated keys", () => {
    setClientSession({ accessToken: "tok-secret", role: "OWNER", name: "Owner" });
    localStorage.setItem("userPermissions", JSON.stringify(["rooms.read"]));
    localStorage.setItem("push_subscribed", "true");
    localStorage.setItem("owner_dashboard_cache:2026-12", '{"total":100}');
    localStorage.setItem("owner_dashboard_cache:all", '{"total":200}');
    localStorage.setItem("sb-project-auth-token", "legacy-sb");
    localStorage.setItem("unrelated_ui_pref", "compact");

    const onCleared = vi.fn();
    window.addEventListener("session-cleared", onCleared);

    clearClientSession({ broadcast: false });

    window.removeEventListener("session-cleared", onCleared);

    expect(getStoredAccessToken()).toBeNull();
    expect(localStorage.getItem("accessToken")).toBeNull();
    expect(localStorage.getItem("userRole")).toBeNull();
    expect(localStorage.getItem("userPermissions")).toBeNull();
    expect(localStorage.getItem("push_subscribed")).toBeNull();
    expect(localStorage.getItem("owner_dashboard_cache:2026-12")).toBeNull();
    expect(localStorage.getItem("owner_dashboard_cache:all")).toBeNull();
    expect(localStorage.getItem("sb-project-auth-token")).toBeNull();
    expect(localStorage.getItem("unrelated_ui_pref")).toBe("compact");
    expect(onCleared).toHaveBeenCalledTimes(1);
  });

  it("broadcasts logout across tabs via BroadcastChannel unless disabled", () => {
    const postMessage = vi.fn();
    const close = vi.fn();
    const originalBC = (window as any).BroadcastChannel;

    class MockBroadcastChannel {
      name: string;
      constructor(name: string) {
        this.name = name;
      }
      postMessage = postMessage;
      close = close;
    }

    (window as any).BroadcastChannel = MockBroadcastChannel;
    try {
      clearClientSession();
      expect(postMessage).toHaveBeenCalledWith({ type: "logout" });
      expect(close).toHaveBeenCalledTimes(1);

      postMessage.mockClear();
      clearClientSession({ broadcast: false });
      expect(postMessage).not.toHaveBeenCalled();
    } finally {
      (window as any).BroadcastChannel = originalBC;
    }
  });

  it("resolves login path consistently for owner and default routes", () => {
    expect(getLoginPath("/owner/dashboard", "OWNER")).toBe("/login");
    expect(getLoginPath("/rooms", "OWNER")).toBe("/login");
    expect(getLoginPath("/", null)).toBe("/login");
  });
});
