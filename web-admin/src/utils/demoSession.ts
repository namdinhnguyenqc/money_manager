"use client";

// Client-only demo mode. When active, authFetch serves mock data instead of
// hitting the backend, so nothing is written to the database.

import { clearClientSession, getStoredAccessToken, setClientSession } from "@/utils/session";

const DEMO_FLAG = "trocare.demoMode";
export const DEMO_ENABLED_EVENT = "trocare-demo-enabled";

export function isLocalBrowserHost(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("127.") ||
    host.endsWith(".local") ||
    host.startsWith("192.168.") ||
    host.startsWith("10.")
  );
}

/**
 * True only in a real local HTTP browser session (e.g. http://localhost:3001).
 * Always false on production HTTPS (trocare-production.vercel.app) and in
 * jsdom unit tests where protocol is set to https:.
 */
export function isLocalHttpOrigin(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "http:" && isLocalBrowserHost();
}

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(DEMO_FLAG) === "1";
}

export function startDemoSession(opts?: { name?: string; email?: string }) {
  if (typeof window === "undefined") return;
  localStorage.setItem(DEMO_FLAG, "1");
  // Sync both localStorage and cookies via setClientSession so all guards recognize the demo session.
  setClientSession({
    accessToken: "demo-token",
    role: "OWNER",
    name: opts?.name || "Admin Local",
    email: opts?.email || "admin@trocare.local",
    status: "ACTIVE",
    approvalStatus: "APPROVED",
    isProfileCompleted: true,
    onboardingStep: "DONE",
  });
  sessionStorage.setItem("justLoggedIn", "true");
  window.dispatchEvent(new Event(DEMO_ENABLED_EVENT));
}

/**
 * Local-only graceful recovery: if a stale non-demo session on http://localhost
 * fails to reach the API (e.g. CORS or local API server not started), switch
 * seamlessly into local demo mode instead of showing "Failed to fetch" everywhere.
 */
export function enableLocalDemoFallback(): boolean {
  if (!isLocalHttpOrigin()) return false;
  if (!isDemoMode()) {
    const existingName = localStorage.getItem("userName") || "Admin Local";
    const existingEmail = localStorage.getItem("userEmail") || "admin@trocare.local";
    localStorage.setItem(DEMO_FLAG, "1");
    if (!getStoredAccessToken() || getStoredAccessToken() !== "demo-token") {
      setClientSession({
        accessToken: "demo-token",
        role: "OWNER",
        name: existingName,
        email: existingEmail,
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        isProfileCompleted: true,
        onboardingStep: "DONE",
      });
    }
    window.dispatchEvent(new Event(DEMO_ENABLED_EVENT));
  }
  return true;
}

export function exitDemoSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(DEMO_FLAG);
  localStorage.removeItem("trocare.demoSettings");
  localStorage.removeItem("trocare.demoExtraTxs");
  localStorage.removeItem("trocare.demoContractsPatch");
  clearClientSession({ broadcast: false });
}
