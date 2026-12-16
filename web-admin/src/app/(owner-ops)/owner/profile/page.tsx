"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  BadgeCheck,
  Edit3,
  Globe,
  Info,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UserCircle,
} from "lucide-react";
import LoadingSkeleton from "@/components/ops/LoadingSkeleton";
import EmptyState from "@/components/ops/EmptyState";
import { getMyProfile, ProfileResponse } from "@/lib/profile";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import PageContainer from "@/components/ui/PageContainer";
import SplitWorkspace from "@/components/ui/SplitWorkspace";
import Button from "@/components/ui/Button";

function ProfileRow({
  label,
  value,
  placeholder = "Chưa cập nhật",
}: {
  label: string;
  value?: string | null;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 py-2.5">
      <dt className="text-xs font-semibold text-slate-500 shrink-0">{label}</dt>
      <dd
        className={`text-sm sm:text-right ${
          value ? "font-semibold text-slate-900" : "font-normal italic text-slate-400"
        }`}
      >
        {value || placeholder}
      </dd>
    </div>
  );
}

export default function OwnerProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<ProfileResponse | null>(null);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await getMyProfile());
    } catch (err: any) {
      setError(err?.message || "Không tải được hồ sơ.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filledFields = data
    ? [
        data.profile?.fullName || data.user?.name,
        data.profile?.phone,
        data.user?.email,
        data.profile?.provinceName,
        data.profile?.districtName,
        data.profile?.addressLine,
      ].filter(Boolean).length
    : 0;
  const completionPct = Math.round((filledFields / 6) * 100);

  return (
    <PageContainer width="split">
      <PageHeader
        title="Hồ sơ chủ trọ"
        description="Thông tin định danh chủ nhà dùng để tự động điền lên hợp đồng, hóa đơn và phiếu đặt cọc."
        actions={
          <Button
            variant="primary"
            size="md"
            icon={<Edit3 size={15} />}
            onClick={() => router.push("/owner/settings/profile")}
          >
            Chỉnh sửa hồ sơ
          </Button>
        }
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <EmptyState
          icon={<RefreshCw size={22} />}
          message={error}
          action={
            <Button variant="outline" onClick={load}>
              Thử lại
            </Button>
          }
        />
      ) : data ? (
        <SplitWorkspace
          asideWidth="default"
          aside={
            <Card className="divide-y divide-slate-100">
              <div className="flex items-center gap-3.5 p-4">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {data.user?.avatarUrl ? (
                    <Image
                      src={data.user.avatarUrl}
                      alt=""
                      width={56}
                      height={56}
                      unoptimized
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-400">
                      <UserCircle size={34} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-950">
                    {data.profile?.fullName || data.user?.name || "Chủ trọ"}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">{data.user?.email}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge variant="primary">
                      <span className="inline-flex items-center gap-1">
                        <BadgeCheck size={11} />
                        {data.user?.role || "OWNER"}
                      </span>
                    </Badge>
                    <Badge variant="neutral">
                      <span className="inline-flex items-center gap-1">
                        <Globe size={11} />
                        {data.user?.authProvider || "GOOGLE"}
                      </span>
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">Mức độ đầy đủ thông tin</span>
                  <span className="font-semibold tabular-nums text-blue-700">{completionPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
                <p className="text-[11px] leading-4 text-slate-500">
                  Cập nhật đầy đủ số điện thoại và địa chỉ để thông tin in trên hợp đồng thuê luôn chuẩn xác.
                </p>
              </div>

              <div className="flex items-center justify-between bg-slate-50/70 px-4 py-2.5 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Info size={12} className="text-blue-600" />
                  Bảo mật tài khoản
                </span>
                <span className="font-mono font-semibold text-slate-600">
                  ID: {data.user.id.substring(0, 8).toUpperCase()}
                </span>
              </div>
            </Card>
          }
        >
          <Card className="divide-y divide-slate-100">
            <section className="p-4 sm:p-5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Smartphone size={14} className="text-blue-600" />
                Thông tin liên hệ & Định danh
              </div>
              <dl className="divide-y divide-slate-100">
                <ProfileRow
                  label="Họ và tên chủ trọ"
                  value={data.profile?.fullName || data.user?.name}
                />
                <ProfileRow label="Số điện thoại liên hệ" value={data.profile?.phone} />
                <ProfileRow label="Email đăng nhập" value={data.user?.email} />
                <div className="flex items-center justify-between py-2.5">
                  <dt className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <ShieldCheck size={13} className="text-emerald-600" />
                    Trạng thái xác thực
                  </dt>
                  <dd>
                    <Badge variant="success">Đã xác thực</Badge>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="p-4 sm:p-5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-900">
                <MapPin size={14} className="text-blue-600" />
                Địa chỉ thường trú & Xuất chứng từ
              </div>
              <dl className="divide-y divide-slate-100">
                <ProfileRow label="Tỉnh / Thành phố" value={data.profile?.provinceName} />
                <ProfileRow label="Quận / Huyện" value={data.profile?.districtName} />
                <ProfileRow label="Số nhà, đường" value={data.profile?.addressLine} />
                <ProfileRow
                  label="Địa chỉ đầy đủ (In hợp đồng / hóa đơn)"
                  value={data.profile?.fullAddress}
                />
              </dl>
            </section>

            <div className="flex items-center justify-between gap-2 bg-slate-50/60 px-4 py-3 sm:px-5">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Mail size={13} className="text-slate-400" />
                Cần đổi số điện thoại hoặc địa chỉ trên hợp đồng?
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/owner/settings/profile")}
              >
                Cập nhật
              </Button>
            </div>
          </Card>
        </SplitWorkspace>
      ) : null}
    </PageContainer>
  );
}
