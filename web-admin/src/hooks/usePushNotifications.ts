"use client";

import { useState, useEffect, useCallback } from "react";
import { API_URL } from "@/lib/api";
import { authFetch } from "@/utils/authFetch";
import { isDemoMode } from "@/utils/demoSession";

type PermissionState = "default" | "granted" | "denied" | "unsupported";

export function usePushNotifications() {
  const [permission, setPermission] = useState<PermissionState>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);

  const isSupported =
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window;

  useEffect(() => {
    if (!isSupported) { setPermission("unsupported"); return; }
    setPermission(Notification.permission as PermissionState);

    // Only simulate push state in explicit client-only demo mode
    if (isDemoMode()) {
      const mockSub = localStorage.getItem("push_subscribed") === "true";
      setSubscribed(mockSub);
      if (mockSub) setPermission("granted");
      return;
    }

    navigator.serviceWorker.ready
      .then(async (reg) => {
        const sub = await reg.pushManager.getSubscription();
        setSubscribed(!!sub);
      })
      .catch(() => {
        setSubscribed(false);
      });
  }, [isSupported]);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!isSupported) return false;
    setLoading(true);
    try {
      if (isDemoMode()) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        setPermission("granted");
        setSubscribed(true);
        localStorage.setItem("push_subscribed", "true");
        return true;
      }

      // 1. Request permission
      const perm = await Notification.requestPermission();
      setPermission(perm as PermissionState);
      if (perm !== "granted") return false;

      // 2. Fetch VAPID public key from backend
      const keyRes = await fetch(`${API_URL}/push/vapid-key`);
      if (!keyRes.ok) throw new Error("Push not configured on server");
      const { publicKey } = await keyRes.json();

      // 3. Subscribe via PushManager
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey).buffer as ArrayBuffer,
      });

      // 4. Register subscription with backend via authFetch (supports token refresh)
      const saveRes = await authFetch(`${API_URL}/push/subscribe`, {
        method: "POST",
        body: JSON.stringify(sub.toJSON()),
      });
      if (!saveRes.ok) throw new Error("Failed to save push subscription");

      setSubscribed(true);
      return true;
    } catch (err: any) {
      console.error("Push subscribe error:", err?.message || err);
      return false;
    } finally {
      setLoading(false);
    }
  }, [isSupported]);

  const unsubscribe = useCallback(async (): Promise<void> => {
    if (isDemoMode()) {
      setSubscribed(false);
      localStorage.removeItem("push_subscribed");
      return;
    }

    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) {
      setSubscribed(false);
      return;
    }

    await authFetch(`${API_URL}/push/subscribe`, {
      method: "DELETE",
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {});
    await sub.unsubscribe();
    setSubscribed(false);
  }, []);

  return { permission, subscribed, loading, isSupported, subscribe, unsubscribe };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}
