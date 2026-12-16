"use client";

import React from "react";
import { Plus, Trash2, Users } from "lucide-react";
import type { CoTenant } from "@/lib/coTenants";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

type Props = {
  items: CoTenant[];
  onChange: (next: CoTenant[]) => void;
  /** Optional callback invoked when adding/removing rows so caller can keep occupant_count synced (1 + roommates). */
  onSuggestedOccupantCount?: (suggestedCount: number) => void;
  compact?: boolean;
};

export default function CoTenantsEditor({
  items,
  onChange,
  onSuggestedOccupantCount,
  compact = false,
}: Props) {
  const handleAdd = () => {
    const next: CoTenant[] = [
      ...items,
      {
        id: `ct-${Date.now()}-${items.length + 1}`,
        name: "",
        phone: "",
        idCard: "",
        relationship: "",
      },
    ];
    onChange(next);
    onSuggestedOccupantCount?.(1 + next.length);
  };

  const handleUpdate = (id: string, patch: Partial<CoTenant>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleRemove = (id: string) => {
    const next = items.filter((item) => item.id !== id);
    onChange(next);
    onSuggestedOccupantCount?.(Math.max(1, 1 + next.length));
  };

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Users size={15} />
          </span>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <span>Người ở cùng</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                Không bắt buộc
              </span>
              {items.length > 0 && (
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 tabular-nums">
                  +{items.length} người
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Phòng có 2–3 người ở? Ghi thêm bạn cùng phòng (mọi ô đều tùy chọn — phục vụ theo dõi & khai báo tạm trú).
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="soft-primary"
          size="xs"
          icon={<Plus size={13} />}
          onClick={handleAdd}
        >
          Thêm người ở cùng
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-3.5 py-3 text-xs text-slate-500">
          Chưa có người ở cùng. Bạn có thể bỏ qua nếu phòng chỉ có 1 người thuê, hoặc bấm <strong>Thêm người ở cùng</strong> bất cứ lúc nào.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((person, idx) => (
            <div
              key={person.id}
              className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Người ở cùng #{idx + 1}
                </span>
                <Button
                  type="button"
                  variant="danger-ghost"
                  size="xs"
                  aria-label={`Xóa người ở cùng ${idx + 1}`}
                  onClick={() => handleRemove(person.id)}
                  className="h-7 w-7 p-0"
                >
                  <Trash2 size={14} />
                </Button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Họ và tên <span className="font-normal text-slate-400">(tùy chọn)</span>
                  </label>
                  <Input
                    aria-label={`Họ tên người ở cùng ${idx + 1}`}
                    placeholder="VD: Trần Minh Quân"
                    value={person.name}
                    onChange={(e) => handleUpdate(person.id, { name: e.target.value })}
                    className="bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Số điện thoại <span className="font-normal text-slate-400">(tùy chọn)</span>
                  </label>
                  <Input
                    aria-label={`SĐT người ở cùng ${idx + 1}`}
                    inputMode="numeric"
                    placeholder="VD: 0912345678"
                    value={person.phone || ""}
                    onChange={(e) =>
                      handleUpdate(person.id, { phone: e.target.value.replace(/\D/g, "").slice(0, 11) })
                    }
                    className="bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    CCCD / CMND <span className="font-normal text-slate-400">(tạm trú · tùy chọn)</span>
                  </label>
                  <Input
                    aria-label={`CCCD người ở cùng ${idx + 1}`}
                    inputMode="numeric"
                    placeholder="Số CCCD 12 chữ số"
                    value={person.idCard || ""}
                    onChange={(e) =>
                      handleUpdate(person.id, { idCard: e.target.value.replace(/\D/g, "").slice(0, 12) })
                    }
                    className="bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Quan hệ / Ghi chú <span className="font-normal text-slate-400">(tùy chọn)</span>
                  </label>
                  <Input
                    aria-label={`Quan hệ người ở cùng ${idx + 1}`}
                    placeholder="VD: Bạn cùng phòng, vợ/chồng..."
                    value={person.relationship || ""}
                    onChange={(e) => handleUpdate(person.id, { relationship: e.target.value })}
                    className="bg-white"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
