"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertOctagon,
  Check,
  ChevronDown,
  Clock,
  Copy,
  RefreshCw,
  ServerCrash,
  ShieldAlert,
  WifiOff,
  X,
} from "lucide-react";
import {
  SYSTEM_ERROR_EVENT,
  SystemErrorKind,
  SystemErrorPayload,
} from "@/lib/systemError";
import Button from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

const VISUAL_MAP: Record<
  SystemErrorKind,
  { icon: React.ReactNode; badgeBg: string; border: string; accentLabel: string }
> = {
  offline: {
    icon: <WifiOff size={22} />,
    badgeBg: "bg-amber-50 text-amber-600 ring-1 ring-amber-200/80",
    border: "border-amber-200/80",
    accentLabel: "Mất kết nối mạng",
  },
  network: {
    icon: <WifiOff size={22} />,
    badgeBg: "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80",
    border: "border-rose-200/80",
    accentLabel: "Lỗi đường truyền",
  },
  timeout: {
    icon: <Clock size={22} />,
    badgeBg: "bg-amber-50 text-amber-600 ring-1 ring-amber-200/80",
    border: "border-amber-200/80",
    accentLabel: "Quá thời gian chờ",
  },
  server: {
    icon: <ServerCrash size={22} />,
    badgeBg: "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80",
    border: "border-rose-200/80",
    accentLabel: "Sự cố máy chủ",
  },
  rate_limit: {
    icon: <Clock size={22} />,
    badgeBg: "bg-amber-50 text-amber-600 ring-1 ring-amber-200/80",
    border: "border-amber-200/80",
    accentLabel: "Giới hạn tốc độ",
  },
  forbidden: {
    icon: <ShieldAlert size={22} />,
    badgeBg: "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80",
    border: "border-rose-200/80",
    accentLabel: "Không đủ quyền",
  },
  runtime: {
    icon: <AlertOctagon size={22} />,
    badgeBg: "bg-rose-50 text-rose-600 ring-1 ring-rose-200/80",
    border: "border-rose-200/80",
    accentLabel: "Lỗi hệ thống",
  },
};

export function SystemErrorDialog({
  error,
  occurrences = 1,
  onClose,
  onRetry,
}: {
  error: SystemErrorPayload;
  occurrences?: number;
  onClose?: () => void;
  onRetry: () => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const visual = VISUAL_MAP[error.kind] || VISUAL_MAP.runtime;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose && !error.fatal) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, error.fatal]);

  const copyTechnicalInfo = async () => {
    const text = [
      `Mã lỗi: ${error.code}`,
      error.status ? `HTTP: ${error.status}` : "",
      error.endpoint ? `Đường dẫn: ${error.endpoint}` : "",
      `Thời gian: ${new Date(error.timestamp).toLocaleString("vi-VN")}`,
      error.detail ? `Chi tiết: ${error.detail}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="system-error-title"
      aria-describedby="system-error-desc"
      data-testid="system-error-popup"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (onClose && !error.fatal) onClose();
      }}
    >
      <div
        className={`w-full max-w-md overflow-hidden rounded-2xl border bg-white shadow-2xl ${visual.border}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-start gap-3.5">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${visual.badgeBg}`}>
              {visual.icon}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {visual.accentLabel}
                </span>
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                  {error.code}
                </span>
                {occurrences > 1 && (
                  <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                    ×{occurrences}
                  </span>
                )}
              </div>
              <h2 id="system-error-title" className="mt-1 text-base font-semibold text-slate-900">
                {error.title}
              </h2>
            </div>
          </div>
          {onClose && !error.fatal && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label="Đóng thông báo lỗi"
              onClick={onClose}
              className="h-8 w-8 p-0 shrink-0 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={16} />
            </Button>
          )}
        </div>

        <div className="px-5 pb-4">
          <p id="system-error-desc" className="text-sm leading-6 text-slate-600">
            {error.message}
          </p>

          {/* Collapsible technical details */}
          <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70">
            <button
              type="button"
              onClick={() => setDetailsOpen((prev) => !prev)}
              aria-expanded={detailsOpen}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span>Chi tiết kỹ thuật</span>
              <ChevronDown
                size={14}
                className={`transition-transform duration-150 ${detailsOpen ? "rotate-180" : ""}`}
              />
            </button>
            {detailsOpen && (
              <div className="space-y-1.5 border-t border-slate-200/80 px-3 py-2.5 text-[11px] text-slate-600">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Mã lỗi:</span>
                  <span className="font-mono font-medium text-slate-800">{error.code}</span>
                </div>
                {error.endpoint && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">API:</span>
                    <span className="truncate font-mono text-slate-800">{error.endpoint}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Thời gian:</span>
                  <span className="tabular-nums text-slate-800">
                    {new Date(error.timestamp).toLocaleTimeString("vi-VN")}
                  </span>
                </div>
                {error.detail && (
                  <div className="mt-1 rounded-lg bg-white p-2 font-mono text-[10px] leading-4 text-slate-600 break-all border border-slate-200/70">
                    {error.detail}
                  </div>
                )}
                <div className="pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    icon={copied ? <Check size={12} /> : <Copy size={12} />}
                    onClick={copyTechnicalInfo}
                  >
                    {copied ? "Đã sao chép" : "Sao chép mã lỗi"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          {onClose && !error.fatal && (
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Đóng
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={onRetry}
          >
            {error.fatal ? "Tải lại trang" : "Thử lại"}
          </Button>
        </div>
      </div>
    </div>
  );
}

type BoundaryState = { crash: SystemErrorPayload | null };

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { crash: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      crash: {
        kind: "runtime",
        title: "Trang gặp sự cố hiển thị",
        message: "Ứng dụng vừa gặp lỗi không mong muốn. Dữ liệu của bạn vẫn an toàn — hãy tải lại trang để tiếp tục.",
        code: "ERR_UI_CRASH",
        detail: error?.message || "Unexpected render error",
        timestamp: new Date().toISOString(),
        fatal: true,
      },
    };
  }

  componentDidCatch(error: Error) {
    console.error("[SystemErrorBoundary]", error);
  }

  render() {
    if (this.state.crash) {
      return (
        <div className="min-h-screen bg-[#F6F8FC]">
          <SystemErrorDialog
            error={this.state.crash}
            onRetry={() => window.location.reload()}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export default function SystemErrorProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [activeError, setActiveError] = useState<SystemErrorPayload | null>(null);
  const [occurrences, setOccurrences] = useState(1);
  const dismissedUntilRef = useRef<number>(0);

  const handleClose = useCallback(() => {
    dismissedUntilRef.current = Date.now() + 3000;
    setActiveError(null);
    setOccurrences(1);
  }, []);

  const handleRetry = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showToast("Thiết bị vẫn đang mất kết nối Internet.", "error");
      return;
    }
    const wasFatal = activeError?.fatal;
    setActiveError(null);
    setOccurrences(1);
    if (wasFatal) {
      window.location.reload();
      return;
    }
    void queryClient.invalidateQueries();
  }, [activeError?.fatal, queryClient, showToast]);

  useEffect(() => {
    const onSystemError = (event: Event) => {
      const payload = (event as CustomEvent<SystemErrorPayload>).detail;
      if (!payload) return;
      if (!payload.fatal && Date.now() < dismissedUntilRef.current) return;

      setActiveError((prev) => {
        if (prev && prev.kind === payload.kind && prev.code === payload.code) {
          setOccurrences((n) => n + 1);
          return payload;
        }
        setOccurrences(1);
        return payload;
      });
    };

    const onOffline = () => {
      setOccurrences(1);
      setActiveError({
        kind: "offline",
        title: "Mất kết nối Internet",
        message: "Thiết bị hiện đang ngoại tuyến. Vui lòng kiểm tra Wi-Fi hoặc mạng di động 4G/5G rồi nhấn Thử lại.",
        code: "ERR_OFFLINE",
        detail: "Trình duyệt phát hiện mất kết nối mạng (offline event).",
        timestamp: new Date().toISOString(),
      });
    };

    const onOnline = () => {
      setActiveError((prev) => (prev?.kind === "offline" || prev?.kind === "network" ? null : prev));
      setOccurrences(1);
      showToast("Đã kết nối lại mạng Internet.", "success");
      void queryClient.invalidateQueries();
    };

    window.addEventListener(SYSTEM_ERROR_EVENT, onSystemError);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener(SYSTEM_ERROR_EVENT, onSystemError);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [queryClient, showToast]);

  return (
    <AppErrorBoundary>
      {children}
      {activeError && (
        <SystemErrorDialog
          error={activeError}
          occurrences={occurrences}
          onClose={handleClose}
          onRetry={handleRetry}
        />
      )}
    </AppErrorBoundary>
  );
}
