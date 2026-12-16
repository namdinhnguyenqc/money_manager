"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import Logo from "@/components/ui/Logo";
import { isLocalBrowserHost, startDemoSession } from "@/utils/demoSession";

/**
 * Local-only instant preview entry: opens /owner/dashboard immediately with rich dummy data
 * (3 boarding houses, blocks, 12 rooms, deposits, invoices, payments) without OAuth login.
 */
export default function DemoEntryPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isLocalBrowserHost()) {
      router.replace("/login");
      return;
    }
    queryClient.clear();
    startDemoSession({ name: "Admin Local", email: "admin@trocare.local" });
    router.replace("/owner/dashboard");
  }, [queryClient, router]);

  return (
    <main className="flex h-screen w-full items-center justify-center bg-[#F6F8FC]">
      <div className="flex flex-col items-center gap-3">
        <Logo compact />
        <p className="text-xs text-slate-600">Đang khởi tạo dữ liệu mẫu môi trường local...</p>
      </div>
    </main>
  );
}
