"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { CheckCircle, XCircle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let nextId = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastType = "info") => {
    const id = ++nextId;
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
    const duration = type === "error" ? 6000 : 3600;
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const dismiss = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {/* Anchored top-right on desktop / top-bar on mobile (z-50 semantic layer) so it NEVER covers QR bills or bottom nav */}
      <div
        role="region"
        aria-label="Thông báo"
        className="pointer-events-none fixed inset-x-3 top-14 z-50 flex flex-col items-end gap-2 sm:inset-x-auto sm:right-5 sm:top-[64px] sm:w-full sm:max-w-sm"
      >
        {toasts.map((toast) => (
          <ToastBubble key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastBubble({ toast, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const colorMap: Record<ToastType, string> = {
    success: "bg-[#0B1220] text-white border-emerald-500/35",
    error: "bg-red-600 text-white border-red-500",
    info: "bg-[#0B1220] text-white border-slate-700",
  };

  const IconMap: Record<ToastType, React.ReactNode> = {
    success: <CheckCircle size={15} className="mt-0.5 shrink-0 text-emerald-400" />,
    error: <XCircle size={15} className="mt-0.5 shrink-0 text-white" />,
    info: <Info size={15} className="mt-0.5 shrink-0 text-blue-400" />,
  };

  return (
    <div
      role={toast.type === "error" ? "alert" : "status"}
      className={`pointer-events-auto flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-[0_8px_24px_-4px_rgba(11,18,32,0.22)] transition-all duration-200 motion-reduce:transition-none ${colorMap[toast.type]} ${
        visible ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
      }`}
    >
      {IconMap[toast.type]}
      <span className="min-w-0 flex-1 break-words text-[13px] font-medium leading-5">
        {toast.message}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 rounded-md p-1 opacity-75 transition-opacity hover:opacity-100"
        aria-label="Đóng"
      >
        <X size={14} />
      </button>
    </div>
  );
}
