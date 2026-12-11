"use client";

import { useEffect } from "react";
import Button from "@/components/ui/Button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[web-admin] Route error boundary caught:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Đã xảy ra lỗi hiển thị</h2>
        <p className="mt-2 text-sm text-slate-600">
          Trang gặp sự cố tạm thời. Bạn có thể thử tải lại hoặc quay về trang tổng quan.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Button type="button" variant="primary" onClick={reset}>
            Thử lại
          </Button>
          <Button href="/owner/dashboard" variant="outline">
            Về tổng quan
          </Button>
        </div>
      </div>
    </div>
  );
}
