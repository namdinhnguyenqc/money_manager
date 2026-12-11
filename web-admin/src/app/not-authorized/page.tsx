"use client";

import React from 'react'
import Button from '@/components/ui/Button'

export default function NotAuthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-[8px] border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-950">Không đủ quyền truy cập</h1>
        <p className="mt-3 text-sm leading-6 text-slate-500">Tài khoản hiện tại không có quyền vào trang này. Hãy quay lại đúng cổng đăng nhập theo vai trò.</p>
        <div className="mt-6 flex flex-col gap-3">
          <Button href="/login" variant="primary" size="lg" className="w-full">Vào owner login</Button>
          <Button href="/login" variant="outline" size="lg" className="w-full">Vào admin login</Button>
        </div>
      </div>
    </main>
  )
}
