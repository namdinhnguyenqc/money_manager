export type CoTenant = {
  id: string;
  name: string;
  phone?: string;
  idCard?: string;
  relationship?: string;
};

const MARKER_START = "<!--CO_TENANTS:";
const MARKER_END = "-->";

/**
 * Normalizes optional co-tenants:
 * - Zero required fields: keeps any entry where the landlord typed at least one detail
 *   (name, phone, CCCD, or relationship), dropping only completely empty blank rows.
 */
export function sanitizeCoTenants(list?: Array<Partial<CoTenant>> | null): CoTenant[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((item, idx) => {
      const name = String(item?.name ?? "").trim();
      const phone = String(item?.phone ?? "").replace(/\D/g, "").slice(0, 11);
      const idCard = String(item?.idCard ?? "").replace(/\D/g, "").slice(0, 12);
      const relationship = String(item?.relationship ?? "").trim();
      return {
        id: String(item?.id || `ct-${idx + 1}-${Date.now()}`),
        name,
        phone: phone || undefined,
        idCard: idCard || undefined,
        relationship: relationship || undefined,
      };
    })
    .filter((item) => Boolean(item.name || item.phone || item.idCard || item.relationship));
}

export function stripCoTenantsFromNote(rawNote?: string | null): string {
  const text = String(rawNote || "");
  const start = text.indexOf(MARKER_START);
  if (start === -1) return text.trim();
  const end = text.indexOf(MARKER_END, start + MARKER_START.length);
  if (end === -1) return text.slice(0, start).trim();
  return `${text.slice(0, start)}${text.slice(end + MARKER_END.length)}`.trim();
}

export function extractCoTenantsFromNote(rawNote?: string | null): CoTenant[] {
  const text = String(rawNote || "");
  const start = text.indexOf(MARKER_START);
  if (start === -1) return [];
  const end = text.indexOf(MARKER_END, start + MARKER_START.length);
  if (end === -1) return [];
  const json = text.slice(start + MARKER_START.length, end).trim();
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return sanitizeCoTenants(parsed);
  } catch {
    return [];
  }
}

export function extractCoTenants(contract: {
  co_tenants?: unknown;
  coTenants?: unknown;
  note?: string | null;
} | null | undefined): CoTenant[] {
  if (!contract) return [];
  const direct = contract.co_tenants ?? contract.coTenants;
  if (Array.isArray(direct) && direct.length > 0) {
    return sanitizeCoTenants(direct as Array<Partial<CoTenant>>);
  }
  return extractCoTenantsFromNote(contract.note);
}

/**
 * Encodes optional co-tenants alongside a plain-text contract note so roommates
 * persist cleanly on both databases with a native co_tenants column and existing
 * databases without requiring a blocking schema migration.
 */
export function encodeNoteWithCoTenants(cleanNote?: string | null, coTenants?: CoTenant[] | null): string {
  const base = stripCoTenantsFromNote(cleanNote);
  const cleaned = sanitizeCoTenants(coTenants);
  if (cleaned.length === 0) return base;
  const marker = `${MARKER_START}${JSON.stringify(cleaned)}${MARKER_END}`;
  return base ? `${base}\n${marker}` : marker;
}
