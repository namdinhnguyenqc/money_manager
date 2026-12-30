"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, Users } from "lucide-react";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import DataTable from "@/components/ui/DataTable";
import PageHeader from "@/components/ui/PageHeader";
import { apiClient } from "@/lib/api";

import { translateUserStatus } from "@/utils/translate";

type Owner = {
  id: string;
  name?: string | null;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  provider?: string | null;
  status?: string | null;
  created_at?: string | null;
  last_login_at?: string | null;
};

type OwnerListResponse = {
  data: Owner[];
  pagination: { page: number; total: number; totalPages: number };
};

type ProviderFilter = "" | "GOOGLE" | "LOCAL";

const formatProviderLabel = (provider?: string | null) => {
  const p = String(provider || "").toUpperCase();
  if (p === "GOOGLE") return "Google";
  if (["LOCAL", "PASSWORD", "EMAIL", "USERNAME"].includes(p)) return "Tài khoản & MK";
  return p || "Chưa rõ";
};

export default function AdminOwnersPage() {
  const [owners, setOwners] = useState<Owner[]>([]);
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (nextKeyword = query, nextProvider: ProviderFilter = providerFilter) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ keyword: nextKeyword, limit: "50" });
      if (nextProvider) params.set("provider", nextProvider);
      const data = await apiClient<OwnerListResponse>(`/admin/owners?${params.toString()}`);
      setOwners(data.data || []);
    } catch (err: any) {
      setError(err?.message || "Không thể tải danh sách chủ trọ.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load("", "");
  }, []);

  const search = () => {
    setQuery(keyword);
    void load(keyword, providerFilter);
  };

  const handleProviderChange = (next: ProviderFilter) => {
    setProviderFilter(next);
    void load(keyword, next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        subtitle="Quản lý chủ trọ"
        title="Chủ trọ"
        description="Mở hồ sơ chủ trọ để xem cơ sở, phòng, khách thuê, hợp đồng và hóa đơn liên quan."
        actions={
          <div className="flex w-full gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-72">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && search()}
                placeholder="Tìm tên, username/email, số điện thoại"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <Button onClick={search}>Tìm</Button>
          </div>
        }
      />

      {error && <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</Card>}

      <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <Users size={18} />
          </span>
          <div>
            <p className="text-xs font-bold uppercase text-slate-500">Chủ trọ đang hiển thị</p>
            <p className="text-xl font-black text-slate-950">{owners.length}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ["", "Tất cả"],
            ["GOOGLE", "Google"],
            ["LOCAL", "Tài khoản & MK"],
          ] as [ProviderFilter, string][]).map(([val, label]) => (
            <button
              key={val || "all"}
              type="button"
              onClick={() => handleProviderChange(val)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                providerFilter === val
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
          {loading && <span className="ml-2 text-sm text-slate-500">Đang tải...</span>}
        </div>
      </Card>

      <DataTable headers={["Chủ trọ", "Liên hệ", "Loại đăng nhập", "Trạng thái", "Tạo lúc", "Chi tiết"]}>
        {owners.map((owner) => (
          <tr key={owner.id}>
            <td className="px-4 py-3">
              <p className="font-semibold text-slate-950">{owner.name || owner.full_name || "Chưa có tên"}</p>
              <p className="mt-0.5 max-w-52 truncate font-mono text-xs text-slate-400">{owner.id}</p>
            </td>
            <td className="px-4 py-3">
              <p className="text-slate-700">{owner.email || "-"}</p>
              <p className="text-xs text-slate-500">{owner.phone || "-"}</p>
            </td>
            <td className="px-4 py-3">
              <Badge variant={String(owner.provider || "").toUpperCase() === "GOOGLE" ? "primary" : "neutral"}>
                {formatProviderLabel(owner.provider)}
              </Badge>
            </td>
            <td className="px-4 py-3">
              <Badge variant={owner.status === "BLOCKED" ? "danger" : "success"}>{translateUserStatus(owner.status)}</Badge>
            </td>
            <td className="px-4 py-3 text-slate-600">{owner.created_at ? owner.created_at.slice(0, 10) : "-"}</td>
            <td className="px-4 py-3">
              <Link href={`/admin/owners/${owner.id}`} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-800">
                Mở <ArrowRight size={15} />
              </Link>
            </td>
          </tr>
        ))}
        {!loading && owners.length === 0 && (
          <tr>
            <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">Không tìm thấy chủ trọ.</td>
          </tr>
        )}
      </DataTable>
    </div>
  );
}
