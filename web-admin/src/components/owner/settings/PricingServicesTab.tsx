"use client";

import React from "react";
import {
  Coins,
  Edit2,
  Plus,
  Settings,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { ServiceConfig, formatMoney } from "@/lib/rentalOps";
import Button from "@/components/ui/Button";
import Input, { Label, Select as UISelect } from "@/components/ui/Input";

export interface PricingServicesTabProps {
  services: any[];
  saving: boolean;
  showAddService: boolean;
  setShowAddService: (open: boolean) => void;
  newService: { name: string; type: string; unitPrice: number; unitPriceAc: number; unit: string };
  setNewService: React.Dispatch<React.SetStateAction<{ name: string; type: string; unitPrice: number; unitPriceAc: number; unit: string }>>;
  editingServiceId: string | null;
  setEditingServiceId: (id: string | null) => void;
  editingService: any;
  setEditingService: (service: any) => void;
  handleCreateService: () => Promise<void>;
  handleUpdateService: () => Promise<void>;
  handleDeleteService: (id: string) => void;
  handleToggleServiceStatus: (service: ServiceConfig) => Promise<void>;
}

export default function PricingServicesTab({
  services,
  saving,
  showAddService,
  setShowAddService,
  newService,
  setNewService,
  editingServiceId,
  setEditingServiceId,
  editingService,
  setEditingService,
  handleCreateService,
  handleUpdateService,
  handleDeleteService,
  handleToggleServiceStatus,
}: PricingServicesTabProps) {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100">
            <Zap size={20} className="text-amber-600 animate-bounce-slow" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 tracking-tight">Bảng giá dịch vụ</h3>
            <p className="text-xs text-slate-500 font-medium">Cấu hình đơn giá định mức dịch vụ điện, nước, tiện ích phòng trọ.</p>
          </div>
        </div>
        <Button variant="secondary" onClick={() => setShowAddService(!showAddService)} icon={<Plus size={14} />}>
          Thêm dịch vụ mới
        </Button>
      </div>

      {showAddService && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAddService(false); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="add-service-title" className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="add-service-title" className="text-xl font-bold text-slate-950">Thêm dịch vụ phòng trọ mới</h2>
                <p className="mt-1 text-sm text-slate-600">Đơn giá máy lạnh và đơn vị tính có thể bổ sung sau bằng nút Sửa.</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAddService(false)} aria-label="Đóng form" icon={<X size={18} />} />
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleCreateService(); }} className="space-y-4">
              <div>
                <Label>Tên dịch vụ *</Label>
                <Input autoFocus value={newService.name} onChange={(e) => setNewService({ ...newService, name: e.target.value })} placeholder="VD: Rác sinh hoạt..." required />
              </div>
              <div>
                <Label>Loại tính phí</Label>
                <UISelect value={newService.type} onChange={(e) => setNewService({ ...newService, type: e.target.value })}>
                  <option value="metered">Theo số đo (Điện, Nước)</option>
                  <option value="per_person">Theo người (Người/Tháng)</option>
                  <option value="per_room">Theo phòng (Phòng/Tháng)</option>
                  <option value="fixed">Cố định tháng</option>
                </UISelect>
              </div>
              <div>
                <Label>Đơn giá chuẩn *</Label>
                <Input type="number" value={newService.unitPrice} onChange={(e) => setNewService({ ...newService, unitPrice: Number(e.target.value) })} required />
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setShowAddService(false)}>Hủy</Button>
                <Button type="submit" variant="primary" loading={saving}>{saving ? "Đang lưu..." : "Thêm dịch vụ"}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingServiceId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingServiceId(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="edit-service-title" className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="edit-service-title" className="text-xl font-bold text-slate-950">Sửa cấu hình dịch vụ</h2>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditingServiceId(null)} aria-label="Đóng form" icon={<X size={18} />} />
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleUpdateService(); }} className="space-y-4">
              <div>
                <Label>Tên dịch vụ *</Label>
                <Input autoFocus value={editingService.name || ""} onChange={(e) => setEditingService({ ...editingService, name: e.target.value })} required />
              </div>
              <div>
                <Label>Loại tính phí</Label>
                <UISelect value={editingService.type || "metered"} onChange={(e) => setEditingService({ ...editingService, type: e.target.value })}>
                  <option value="metered">Theo số đo (Điện, Nước)</option>
                  <option value="per_person">Theo người (Người/Tháng)</option>
                  <option value="per_room">Theo phòng (Phòng/Tháng)</option>
                  <option value="fixed">Cố định tháng</option>
                </UISelect>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Đơn giá chuẩn *</Label>
                  <Input type="number" value={editingService.unit_price ?? 0} onChange={(e) => setEditingService({ ...editingService, unit_price: Number(e.target.value) })} required />
                </div>
                <div>
                  <Label>Đơn giá máy lạnh (nếu có)</Label>
                  <Input type="number" value={editingService.unit_price_ac ?? 0} onChange={(e) => setEditingService({ ...editingService, unit_price_ac: Number(e.target.value) })} />
                </div>
              </div>
              <div>
                <Label>Đơn vị tính</Label>
                <Input value={editingService.unit || ""} onChange={(e) => setEditingService({ ...editingService, unit: e.target.value })} placeholder="VD: kWh, khối, người..." />
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setEditingServiceId(null)}>Hủy</Button>
                <Button type="submit" variant="primary" loading={saving}>{saving ? "Đang lưu..." : "Lưu thay đổi"}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((service) => {
          const normalizedName = String(service.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
          const isElec = normalizedName.includes("dien") || normalizedName.includes("electric");
          const isWater = normalizedName.includes("nuoc") || normalizedName.includes("water");
          const isTrash = normalizedName.includes("rac") || normalizedName.includes("trash");

          let iconBg = "bg-slate-50 border-slate-100 text-slate-500";
          let IconComponent = Settings;

          if (isElec) {
            iconBg = "bg-amber-50 border-amber-100/50 text-amber-600";
            IconComponent = Zap;
          } else if (isWater) {
            iconBg = "bg-blue-50 border-blue-100/50 text-blue-600";
            IconComponent = Coins;
          } else if (isTrash) {
            iconBg = "bg-rose-50 border-rose-100/50 text-rose-600";
            IconComponent = Trash2;
          } else {
            iconBg = "bg-emerald-50 border-emerald-100/50 text-emerald-600";
            IconComponent = ShieldCheck;
          }

          return (
            <div
              key={service.id}
              className={`group relative rounded-xl border p-5 transition-all duration-300 bg-white ${
                service.active
                  ? "border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300"
                  : "border-slate-200/50 bg-slate-50/50 opacity-75"
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${iconBg}`}>
                  <IconComponent size={20} className={service.active && isElec ? "animate-pulse" : ""} />
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setEditingServiceId(service.id); setEditingService(service); }}
                    title="Sửa dịch vụ"
                    aria-label="Sửa dịch vụ"
                    icon={<Edit2 size={13} />}
                  />
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => handleDeleteService(service.id)}
                    title="Xóa dịch vụ"
                    aria-label="Xóa dịch vụ"
                    icon={<Trash2 size={13} />}
                  />
                </div>
              </div>

              <div className="mt-4 space-y-1">
                <h4 className="font-bold text-slate-900 text-sm tracking-tight">{service.name}</h4>
                <span className="inline-flex items-center rounded-full bg-slate-50 border border-slate-100 px-2 py-0.5 text-[9px] font-black uppercase text-slate-500">
                  {service.type === "metered" ? "Theo số đo" :
                    service.type === "per_person" ? "Theo người" :
                    service.type === "per_room" ? "Theo phòng" : "Cố định"}
                  {service.unit && ` (${service.unit})`}
                </span>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-end justify-between">
                <div className="flex flex-col">
                  <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Đơn giá chuẩn</span>
                  <span className="text-base font-black text-slate-900 mt-0.5">{formatMoney(service.unit_price)}</span>
                </div>

                {service.unit_price_ac > 0 && (
                  <div className="flex flex-col text-right">
                    <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Đơn giá máy lạnh</span>
                    <span className="text-xs font-bold text-slate-700 mt-0.5">{formatMoney(service.unit_price_ac)}</span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between pt-2 border-t border-slate-100/50">
                <span className={`text-[10px] font-extrabold uppercase tracking-wide ${service.active ? "text-emerald-600" : "text-slate-400"}`}>
                  {service.active ? "Đang kích hoạt" : "Tạm dừng"}
                </span>

                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(service.active)}
                  aria-label={`Bật hoặc tắt dịch vụ ${service.name}`}
                  onClick={() => handleToggleServiceStatus(service)}
                  className={`transition-colors rounded-full p-0.5 focus:outline-none ${
                    service.active ? "text-emerald-500 hover:text-emerald-600" : "text-slate-300 hover:text-slate-400"
                  }`}
                >
                  {service.active ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
