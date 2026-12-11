"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Button from "@/components/ui/Button";

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
};

export default function Pagination({ page, pageSize, total, onPageChange }: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(page, 1), pageCount);
  const firstItem = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastItem = Math.min(currentPage * pageSize, total);

  if (total <= pageSize) return null;

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-slate-200 pt-4 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <div>
        Hiển thị <span className="font-semibold text-slate-700">{firstItem}-{lastItem}</span> trong{" "}
        <span className="font-semibold text-slate-700">{total}</span> dòng
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Trang trước"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="w-9 px-0"
        >
          <ChevronLeft size={16} />
        </Button>
        <div className="min-w-20 text-center font-semibold text-slate-700">
          Trang {currentPage}/{pageCount}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Trang sau"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === pageCount}
          className="w-9 px-0"
        >
          <ChevronRight size={16} />
        </Button>
      </div>
    </div>
  );
}

