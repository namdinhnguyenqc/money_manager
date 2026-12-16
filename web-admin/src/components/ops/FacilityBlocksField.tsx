"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

type FacilityBlocksFieldProps = {
  value: string[];
  onChange: (next: string[]) => void;
  /** Compact spacing for use inside a dialog rather than a full page. */
  dense?: boolean;
  headingPrefix?: string;
};

/**
 * The "dãy trọ" (block/wing) list used while creating a facility.
 *
 * Extracted so the full-page create form and the in-tab dialog share one
 * implementation. They were drifting: the page form offered blocks and the
 * dialog did not, which quietly removed the ability to split a facility into
 * wings depending on which entry point the owner happened to use.
 *
 * Blocks are optional and are only collected at creation time — renaming them
 * or moving rooms between them happens on the rooms screen, where the rooms are
 * actually visible.
 */
export default function FacilityBlocksField({ value, onChange, dense: _dense = false, headingPrefix }: FacilityBlocksFieldProps) {
  const add = () => onChange([...value, ""]);
  const update = (index: number, name: string) => onChange(value.map((item, i) => (i === index ? name : item)));
  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

  return (
    <div>
      <div className="mb-2.5 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0B1220]">
            {headingPrefix ? `${headingPrefix} ` : ""}Phân dãy / Tầng <span className="font-normal text-slate-500">(tùy chọn)</span>
          </h3>
          <p className="mt-0.5 text-xs leading-5 text-slate-500">
            Bỏ qua nếu cơ sở không cần phân dãy. Có thể thêm hoặc chuyển phòng vào dãy sau này.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          icon={<Plus size={13} />}
          onClick={add}
          className="shrink-0"
        >
          Thêm dãy
        </Button>
      </div>

      {value.length > 0 ? (
        <div className="space-y-2">
          {value.map((name, index) => (
            <div key={index} className="flex items-center gap-2">
              <Input
                className="flex-1"
                value={name}
                onChange={(event) => update(index, event.target.value)}
                placeholder={`Ví dụ: Dãy ${String.fromCharCode(65 + index)}`}
              />
              <Button
                type="button"
                variant="danger-ghost"
                size="xs"
                aria-label="Xóa dãy"
                onClick={() => remove(index)}
                className="h-9 w-9 shrink-0 px-0"
              >
                <Trash2 size={15} />
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Creates the blocks a facility was set up with.
 *
 * The facility already exists by the time this runs, so a failure here is a
 * partial success, not a failed creation — callers should surface it as such
 * rather than telling the owner the facility could not be created.
 */
export async function createFacilityBlocks(
  facilityId: string,
  names: string[],
  createBlock: (facilityId: string, name: string) => Promise<unknown>,
) {
  const cleaned = names.map((name) => name.trim()).filter(Boolean);
  if (cleaned.length === 0) return;
  await Promise.all(cleaned.map((name) => createBlock(facilityId, name)));
}
