"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Home, Maximize2, Users } from "lucide-react";
import {
  createOwnerRoom,
  formatMoney,
  loadBoardingHouses,
  loadFacilityBlocks,
} from "@/lib/rentalOps";
import { invalidateOwnerOpsQueries } from "@/utils/queryInvalidation";
import { useToast } from "@/components/ui/Toast";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input, { Label, Select } from "@/components/ui/Input";
import SegmentedControl from "@/components/ui/SegmentedControl";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import SplitWorkspace from "@/components/ui/SplitWorkspace";

export default function NewRoomPage() {
  const { showToast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const requestedFacilityId = searchParams.get("facility_id") || "";
  const housesQuery = useQuery({ queryKey: ["facilities"], queryFn: loadBoardingHouses, staleTime: 60_000 });
  const houses = useMemo(() => housesQuery.data || [], [housesQuery.data]);
  const [form, setForm] = useState({
    facilityId: requestedFacilityId,
    blockId: "",
    name: "",
    price: "",
    area: "20",
    maxPeople: "2",
    status: "AVAILABLE" as "AVAILABLE" | "MAINTENANCE",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!form.facilityId && houses.length === 1) {
      setForm((current) => ({ ...current, facilityId: houses[0].id }));
    }
  }, [form.facilityId, houses]);

  const blocksQuery = useQuery({
    queryKey: ["facility-blocks", form.facilityId],
    queryFn: () => loadFacilityBlocks(form.facilityId),
    enabled: Boolean(form.facilityId),
    staleTime: 30_000,
  });
  const blocks = blocksQuery.data || [];

  const selectedHouse = houses.find((h) => String(h.id) === String(form.facilityId));
  const selectedBlock = blocks.find((b) => String(b.id) === String(form.blockId));
  const numericPrice = Number(form.price || 0);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.facilityId) return setError("Vui lòng chọn cơ sở cho phòng.");
    if (!form.name.trim()) return setError("Vui lòng nhập tên phòng.");
    const price = Number(form.price);
    if (!Number.isFinite(price) || price <= 0) return setError("Vui lòng nhập giá thuê hợp lệ.");

    setSaving(true);
    try {
      await createOwnerRoom(form.facilityId, {
        name: form.name.trim(),
        price,
        area: form.area ? Number(form.area) : undefined,
        maxPeople: form.maxPeople ? Number(form.maxPeople) : undefined,
        blockId: form.blockId || null,
        status: form.status,
      });
      await invalidateOwnerOpsQueries(queryClient, { facilityId: form.facilityId });
      showToast("Đã thêm phòng mới.", "success");
      router.push("/rooms");
    } catch (err: any) {
      setError(err?.message || "Không thể thêm phòng. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer width="split">
      <PageHeader
        title="Thêm phòng mới"
        description="Khai báo vị trí cơ sở, diện tích và đơn giá thuê tiêu chuẩn."
        breadcrumb={
          <Link
            href="/rooms"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft size={14} />
            Sơ đồ phòng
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

      <form onSubmit={handleSubmit}>
        <SplitWorkspace
          asideWidth="default"
          aside={
            <div className="overflow-hidden rounded-xl border border-slate-300/90 bg-[#FFFEFB]">
              <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Home size={15} className="text-blue-600" />
                  Xem trước thẻ phòng
                </div>
                <Badge variant={form.status === "AVAILABLE" ? "success" : "warning"}>
                  {form.status === "AVAILABLE" ? "Phòng trống" : "Bảo trì"}
                </Badge>
              </div>

              <div className="space-y-3.5 p-4">
                <div className="rounded-xl border border-slate-200/90 bg-white p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-base font-semibold text-slate-950">
                        {form.name.trim() || "P101"}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {selectedHouse?.name || "Chưa chọn cơ sở"}
                        {selectedBlock ? ` · ${selectedBlock.name}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold tabular-nums text-blue-700">
                        {numericPrice > 0 ? formatMoney(numericPrice) : "0 ₫"}
                      </div>
                      <div className="text-[11px] text-slate-400">/tháng</div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-4 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Maximize2 size={12} className="text-slate-400" />
                      {form.area || "0"} m²
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Users size={12} className="text-slate-400" />
                      Tối đa {form.maxPeople || "1"} người
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-200/70 text-xs">
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-600">Tiền cọc gợi ý (1 tháng)</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {numericPrice > 0 ? formatMoney(numericPrice) : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-600">Sẵn sàng tạo phiếu cọc QR</span>
                    <span className="font-semibold text-slate-900">
                      {form.status === "AVAILABLE" ? "Có ngay sau khi lưu" : "Tạm khóa (Bảo trì)"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button href="/rooms" type="button" variant="outline" size="lg">
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    className="flex-1"
                    loading={saving}
                    disabled={saving || houses.length === 0}
                  >
                    {saving ? "Đang tạo..." : "Tạo phòng"}
                  </Button>
                </div>
              </div>
            </div>
          }
        >
          <Card className="divide-y divide-slate-100">
            <section className="space-y-3.5 p-4 sm:p-5">
              <div>
                <h2 className="text-sm font-semibold text-[#0B1220]">1. Vị trí phòng</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Chọn cơ sở và dãy để phòng hiển thị đúng nhóm trên sơ đồ vận hành.
                </p>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <Label>Cơ sở *</Label>
                  <Select
                    value={form.facilityId}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, facilityId: event.target.value, blockId: "" }))
                    }
                    disabled={housesQuery.isLoading}
                    required
                  >
                    <option value="">{housesQuery.isLoading ? "Đang tải cơ sở..." : "Chọn cơ sở"}</option>
                    {houses.map((house) => (
                      <option key={house.id} value={house.id}>
                        {house.name}
                      </option>
                    ))}
                  </Select>
                  {!housesQuery.isLoading && houses.length === 0 && (
                    <p className="mt-2 text-xs text-amber-700">
                      Chưa có cơ sở.{" "}
                      <Link className="font-semibold underline" href="/facilities/new">
                        Tạo cơ sở trước
                      </Link>
                      .
                    </p>
                  )}
                </div>
                <div>
                  <Label>
                    Dãy <span className="font-normal text-slate-400">(tùy chọn)</span>
                  </Label>
                  <Select
                    value={form.blockId}
                    onChange={(event) => setForm((current) => ({ ...current, blockId: event.target.value }))}
                    disabled={!form.facilityId || blocksQuery.isLoading}
                  >
                    <option value="">Không phân dãy</option>
                    {blocks.map((block) => (
                      <option key={block.id} value={block.id}>
                        {block.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </section>

            <section className="space-y-3.5 p-4 sm:p-5">
              <div>
                <h2 className="text-sm font-semibold text-[#0B1220]">2. Thông tin & Đơn giá thuê</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Giá thuê tiêu chuẩn sẽ tự động điền khi tạo phiếu đặt cọc hoặc hợp đồng mới.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <Label>Tên / Số phòng *</Label>
                  <Input
                    autoFocus
                    placeholder="VD: P101, P202"
                    value={form.name}
                    onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                    required
                  />
                </div>
                <div>
                  <Label>Giá thuê (₫/tháng) *</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    placeholder="2500000"
                    value={form.price}
                    onChange={(event) => setForm((current) => ({ ...current, price: event.target.value }))}
                    required
                  />
                </div>
                <div>
                  <Label>Diện tích (m²)</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={form.area}
                    onChange={(event) => setForm((current) => ({ ...current, area: event.target.value }))}
                  />
                </div>
                <div>
                  <Label>Số người tối đa</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={20}
                    value={form.maxPeople}
                    onChange={(event) => setForm((current) => ({ ...current, maxPeople: event.target.value }))}
                  />
                </div>
              </div>
            </section>

            <section className="space-y-2.5 p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-[#0B1220]">3. Trạng thái ban đầu</h2>
              <SegmentedControl
                fullWidth
                size="md"
                ariaLabel="Trạng thái ban đầu"
                value={form.status}
                onChange={(status) => setForm((current) => ({ ...current, status }))}
                options={[
                  { value: "AVAILABLE", label: "Sẵn sàng cho thuê" },
                  { value: "MAINTENANCE", label: "Đang bảo trì" },
                ]}
              />
            </section>
          </Card>
        </SplitWorkspace>
      </form>
    </PageContainer>
  );
}
