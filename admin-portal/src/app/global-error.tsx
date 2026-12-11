"use client";

export default function AdminGlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body className="flex min-h-screen items-center justify-center bg-slate-50 p-6 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Lỗi hệ thống quản trị</h2>
          <p className="mt-2 text-sm text-slate-600">Vui lòng tải lại trang để tiếp tục.</p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Tải lại
          </button>
        </div>
      </body>
    </html>
  );
}
