"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Building2, CheckCircle2, Layers, MapPin } from "lucide-react";
import { createBoardingHouse, createFacilityBlock } from "@/lib/rentalOps";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import FacilityBlocksField, { createFacilityBlocks } from "@/components/ops/FacilityBlocksField";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Textarea } from "@/components/ui/Input";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import SplitWorkspace from "@/components/ui/SplitWorkspace";

export default function NewFacilityPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", address: "", description: "" });
  const [blockNames, setBlockNames] = useState<string[]>([]);
  const [error, setError] = useState("");

  const mutation = useMutation({
    mutationFn: createBoardingHouse,
    onSuccess: async (facility) => {
      await createFacilityBlocks(facility.id, blockNames, createFacilityBlock);
      await invalidateOwnerOpsQueries(queryClient, { facilityId: facility.id });
      router.push(`/rooms?facility_id=${encodeURIComponent(facility.id)}`);
    },
    onError: (err: any) => setError(err?.message || "Không tạo được cơ sở."),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.name.trim()) {
      setError("Tên cơ sở là bắt buộc.");
      return;
    }
    mutation.mutate({
      name: form.name.trim(),
      address: form.address.trim(),
      description: form.description.trim(),
    });
  };

  const cleanedBlocks = blockNames.map((b) => b.trim()).filter(Boolean);

  return (
    <PageContainer width="split">
      <PageHeader
        title="Thêm cơ sở nhà trọ"
        description="Khai báo thông tin tòa nhà hoặc khu trọ mới để quản lý sơ đồ phòng và hợp đồng."
        breadcrumb={
          <Link
            href="/facilities"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft size={14} />
            Danh sách cơ sở
          </Link>
        }
      />

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={submit}>
        <SplitWorkspace
          asideWidth="default"
          aside={
            <div className="overflow-hidden rounded-xl border border-slate-300/90 bg-[#FFFEFB]">
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Building2 size={15} className="text-blue-600" />
                  Tóm tắt cơ sở mới
                </div>
                <Badge variant="success">Đang hoạt động</Badge>
              </div>

              <div className="space-y-3.5 p-4">
                <div>
                  <div className="text-sm font-semibold text-slate-950">
                    {form.name.trim() || "Chưa nhập tên cơ sở"}
                  </div>
                  <div className="mt-1 flex items-start gap-1.5 text-xs text-slate-500">
                    <MapPin size={13} className="mt-0.5 shrink-0 text-slate-400" />
                    <span>{form.address.trim() || "Chưa cập nhật địa chỉ"}</span>
                  </div>
                </div>

                <div className="divide-y divide-slate-200/70 border-y border-slate-200/70 text-xs">
                  <div className="flex items-center justify-between py-2">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <Layers size={13} className="text-slate-400" />
                      Phân khu / Dãy
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {cleanedBlocks.length > 0 ? `${cleanedBlocks.length} dãy` : "Không phân dãy"}
                    </span>
                  </div>
                  {cleanedBlocks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 py-2">
                      {cleanedBlocks.map((b, i) => (
                        <Badge key={`${b}-${i}`} variant="neutral">
                          {b}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-3 text-xs text-slate-600 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <CheckCircle2 size={13} className="text-emerald-600" />
                    Bước tiếp theo sau khi lưu
                  </div>
                  <p className="leading-5 text-slate-500">
                    Hệ thống sẽ mở ngay <strong>Sơ đồ phòng</strong> của cơ sở này để bạn thêm phòng và tạo phiếu cọc hoặc hợp đồng.
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button href="/facilities" variant="outline" size="lg">
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="flex-1"
                    loading={mutation.isPending}
                  >
                    {mutation.isPending ? "Đang tạo..." : "Tạo cơ sở"}
                  </Button>
                </div>
              </div>
            </div>
          }
        >
          <Card className="divide-y divide-slate-100">
            <section className="space-y-3.5 p-4 sm:p-5">
              <div>
                <h2 className="text-sm font-semibold text-[#0B1220]">1. Định danh & Địa chỉ cơ sở</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tên và địa chỉ sẽ hiển thị trên hợp đồng thuê, phiếu đặt cọc QR và hóa đơn gửi khách.
                </p>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="facility-name">Tên cơ sở *</Label>
                  <Input
                    id="facility-name"
                    autoFocus
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Ví dụ: Nhà trọ Lương Thế Vinh"
                  />
                </div>
                <div>
                  <Label htmlFor="facility-addr">Địa chỉ</Label>
                  <Input
                    id="facility-addr"
                    value={form.address}
                    onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                    placeholder="Số nhà, đường, phường/xã, quận/huyện"
                  />
                </div>
              </div>
            </section>

            <section className="p-4 sm:p-5">
              <FacilityBlocksField value={blockNames} onChange={setBlockNames} dense headingPrefix="2." />
            </section>

            <section className="space-y-2 p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[#0B1220]">3. Ghi chú vận hành nội bộ</h2>
              <Textarea
                id="facility-desc"
                aria-label="Ghi chú vận hành nội bộ"
                rows={3}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="VD: Giờ đóng cổng 23h30, mã khóa cổng hoặc quy định gửi xe..."
              />
            </section>
          </Card>
        </SplitWorkspace>
      </form>
    </PageContainer>
  );
}
