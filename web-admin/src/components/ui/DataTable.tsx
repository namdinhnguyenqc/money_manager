"use client";

import React from "react";

type DataTableProps = {
  headers: string[];
  children: React.ReactNode;
  checkbox?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
};

/**
 * Unified flat-by-default table wrapper with sentence-case headers.
 */
export default function DataTable({
  headers,
  children,
  checkbox,
  footer,
  className = "",
}: DataTableProps) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-slate-200/90 bg-white ${className}`}
    >
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[#E7E9E6] bg-[#F8F9F8]">
            <tr>
              {checkbox && (
                <th className="w-10 px-3.5 py-2.5 text-xs font-medium text-slate-500">
                  {checkbox}
                </th>
              )}
              {headers.map((header) => (
                <th
                  key={header}
                  className="px-3.5 py-2.5 text-xs font-medium text-slate-500 whitespace-nowrap"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFEFED]">{children}</tbody>
        </table>
      </div>
      {footer && (
        <div className="border-t border-[#E7E9E6] bg-[#F8F9F8] px-3.5 py-2.5">
          {footer}
        </div>
      )}
    </div>
  );
}
