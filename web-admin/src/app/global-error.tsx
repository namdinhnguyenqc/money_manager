"use client";

import Button from "@/components/ui/Button";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body className="flex min-h-screen items-center justify-center bg-slate-50 p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Ứng dụng gặp sự cố bất ngờ</h2>
          <p className="mt-2 text-sm text-slate-600">Vui lòng thử tải lại trang.</p>
          <Button type="button" variant="primary" onClick={reset} className="mt-5">
            Tải lại
          </Button>
        </div>
      </body>
    </html>
  );
}
