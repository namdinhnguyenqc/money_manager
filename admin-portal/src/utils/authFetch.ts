"use client";

import { clearClientSession, getLoginPath, getStoredAccessToken, setClientSession } from "@/utils/session";
import { API_URL } from "@/lib/apiUrl";

type AuthFetchOptions = RequestInit & {
  auth?: boolean;
  skipRefresh?: boolean;
  _retried?: boolean;
};

let refreshPromise: Promise<string | null> | null = null;
const REFRESH_LOCK_KEY = "trocare.refresh.lock";
const REFRESH_LOCK_TTL_MS = 8000;
const REFRESH_WAIT_TIMEOUT_MS = 10000;
const REFRESH_WAIT_INTERVAL_MS = 120;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTabId() {
  if (typeof window === "undefined") return "server";
  const key = "trocare.tab.id";
  let tabId = sessionStorage.getItem(key);
  if (!tabId) {
    tabId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(key, tabId);
  }
  return tabId;
}

function readRefreshLock(): { owner: string; expiresAt: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(REFRESH_LOCK_KEY);
    return value ? JSON.parse(value) : null;
  } catch {
    localStorage.removeItem(REFRESH_LOCK_KEY);
    return null;
  }
}

function tryAcquireRefreshLock(owner: string) {
  if (typeof window === "undefined") return true;
  const now = Date.now();
  const current = readRefreshLock();
  if (current && current.expiresAt > now && current.owner !== owner) {
    return false;
  }

  localStorage.setItem(REFRESH_LOCK_KEY, JSON.stringify({ owner, expiresAt: now + REFRESH_LOCK_TTL_MS }));
  return readRefreshLock()?.owner === owner;
}

function releaseRefreshLock(owner: string) {
  if (typeof window === "undefined") return;
  const current = readRefreshLock();
  if (!current || current.owner === owner || current.expiresAt <= Date.now()) {
    localStorage.removeItem(REFRESH_LOCK_KEY);
  }
}

async function waitForPeerRefresh(previousToken: string | null) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < REFRESH_WAIT_TIMEOUT_MS) {
    const currentToken = getStoredAccessToken();
    if (currentToken && currentToken !== previousToken) {
      return currentToken;
    }

    const currentLock = readRefreshLock();
    if (!currentLock || currentLock.expiresAt <= Date.now()) {
      return null;
    }

    await sleep(REFRESH_WAIT_INTERVAL_MS);
  }
  return null;
}

const redirectToLogin = () => {
  if (typeof window === "undefined") return;
  clearClientSession();
  window.location.replace(getLoginPath(window.location.pathname));
};

export async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  let lastRefreshWasAuthFailure = false;

  refreshPromise = (async () => {
    const previousToken = getStoredAccessToken();
    const owner = getTabId();

    if (!tryAcquireRefreshLock(owner)) {
      const peerToken = await waitForPeerRefresh(previousToken);
      if (peerToken) return peerToken;
      if (!tryAcquireRefreshLock(owner)) return null;
    }

    let res: Response;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      });
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      releaseRefreshLock(owner);
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        lastRefreshWasAuthFailure = true;
      }
      return null;
    }

    const accessToken = data.session?.access_token || data.accessToken;
    if (!accessToken) {
      lastRefreshWasAuthFailure = true;
      return null;
    }

    setClientSession({
      accessToken,
      role: localStorage.getItem("userRole") || undefined,
      name: localStorage.getItem("userName") || undefined,
      email: localStorage.getItem("userEmail") || undefined,
      isProfileCompleted: localStorage.getItem("isProfileCompleted") === "true",
      onboardingStep: localStorage.getItem("onboardingStep") || undefined,
    });

    return accessToken;
  })().finally(() => {
    refreshPromise = null;
  });

  const token = await refreshPromise;
  if (!token && lastRefreshWasAuthFailure) {
    redirectToLogin();
  }
  return token;
}

const pendingRequests = new Map<string, Promise<Response>>();

const isMultipartOrBinaryBody = (body: BodyInit | null | undefined) =>
  (typeof FormData !== "undefined" && body instanceof FormData) ||
  (typeof Blob !== "undefined" && body instanceof Blob) ||
  (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams);

const fetchWithTimeout = async (input: string, init: RequestInit, timeoutMs = 20_000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: init.signal ?? controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

export async function authFetch(input: string, init: AuthFetchOptions = {}) {
  const method = (init.method || "GET").toUpperCase();
  const url = input.toString();

  const isGet = method === "GET";
  const authScope = init.auth === false ? "anon" : (getStoredAccessToken()?.slice(-12) || "none");
  const dedupeKey = isGet ? `${authScope}:${url}` : null;

  if (dedupeKey && pendingRequests.has(dedupeKey)) {
    const res = await pendingRequests.get(dedupeKey)!;
    return res.clone();
  }

  const doFetch = async () => {
    const headers = new Headers(init.headers || {});
    if (!headers.has("Content-Type") && init.body !== undefined && init.body !== null && !isMultipartOrBinaryBody(init.body)) {
      headers.set("Content-Type", "application/json");
    }

    if (init.auth !== false) {
      const token = getStoredAccessToken();
      if (token) headers.set("Authorization", `Bearer ${token}`);
    }

    const res = await fetchWithTimeout(input, { ...init, headers, credentials: init.credentials ?? "include", cache: "no-store" });
    if (res.status !== 401 || init.auth === false || init.skipRefresh || init._retried) {
      return res;
    }

    const nextToken = await refreshAccessToken();
    if (!nextToken) {
      return res;
    }

    const retryHeaders = new Headers(init.headers || {});
    if (!retryHeaders.has("Content-Type") && init.body !== undefined && init.body !== null && !isMultipartOrBinaryBody(init.body)) {
      retryHeaders.set("Content-Type", "application/json");
    }
    retryHeaders.set("Authorization", `Bearer ${nextToken}`);
    return fetchWithTimeout(input, { ...init, headers: retryHeaders, credentials: init.credentials ?? "include", cache: "no-store", _retried: true } as RequestInit);
  };

  if (dedupeKey) {
    const fetchPromise = doFetch();
    pendingRequests.set(dedupeKey, fetchPromise);
    fetchPromise.catch(() => {
      if (pendingRequests.get(dedupeKey) === fetchPromise) {
        pendingRequests.delete(dedupeKey);
      }
    });

    setTimeout(() => {
      if (pendingRequests.get(dedupeKey) === fetchPromise) {
        pendingRequests.delete(dedupeKey);
      }
    }, 200);

    const res = await fetchPromise;
    return res.clone();
  }

  return doFetch();
}

export function handleUnauthorizedLogout() {
  redirectToLogin();
}
