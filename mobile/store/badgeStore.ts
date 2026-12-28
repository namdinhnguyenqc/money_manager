/**
 * TrọCare Mobile — Lightweight Operational Badge Store (PO P0 Spec)
 * Syncs live overdue invoice counts so the Bottom Tab Bar displays an actionable badge.
 */

import { create } from 'zustand';

interface BadgeState {
  overdueInvoiceCount: number;
  setOverdueInvoiceCount: (count: number) => void;
}

export const useBadgeStore = create<BadgeState>((set) => ({
  overdueInvoiceCount: 0,
  setOverdueInvoiceCount: (count) =>
    set({ overdueInvoiceCount: Math.max(0, Math.round(Number(count) || 0)) }),
}));
