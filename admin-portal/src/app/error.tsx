"use client";

import { useEffect } from "react";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[admin-portal] Route error boundary caught:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Đã xảy ra lỗi</h2>
        <p className="mt-2 text-sm text-slate-600">Cổng quản trị gặp sự cố tạm thời. Vui lòng thử lại.</p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Thử lại
        </button>
      </div>
    </div>
  );
}
