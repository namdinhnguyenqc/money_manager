"use client";

import Logo from "@/components/ui/Logo";
import Button from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen w-full flex-col items-center justify-center bg-[#F8FAFC] px-6 text-center">
      <div className="max-w-md space-y-6 flex flex-col items-center">
        <Logo />
        <h1 className="text-8xl font-black text-blue-600 tracking-tight">404</h1>
        <h2 className="text-2xl font-bold text-slate-800">Không tìm thấy trang</h2>
        <p className="text-sm font-medium text-slate-500 leading-relaxed">
          Đường dẫn bạn truy cập không tồn tại hoặc đã bị di chuyển. Vui lòng kiểm tra lại địa chỉ hoặc sử dụng các nút dưới đây để quay lại.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-4 w-full">
          <Button href="/" variant="primary" size="lg" className="flex-1">
            Quay về Trang chủ
          </Button>
          <Button href="/owner/dashboard" variant="outline" size="lg" className="flex-1">
            Vào Trang quản lý
          </Button>
        </div>
      </div>
    </main>
  );
}
