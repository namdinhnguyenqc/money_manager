/**
 * Optional co-tenants (người ở cùng) model and persistence helpers.
 * 100% wire-compatible with web-admin/src/lib/coTenants.ts and backend/src/routes/rental.ts.
 *
 * Design:
 * - Zero required fields: owners may enter just a name, just a phone, or full CCCD details.
 * - Encoded cleanly inside `contract.note` with a hidden marker (`<!--CO_TENANTS:[...]-->`)
 *   while also supporting native `contract.co_tenants` when present.
 */

export type CoTenant = {
  id: string;
  name?: string;
  phone?: string;
  idCard?: string;
  relationship?: string;
};

const MARKER_RE = /\n?<!--CO_TENANTS:([\s\S]*?)-->\s*$/;

export function createEmptyCoTenant(): CoTenant {
  return {
    id: `ct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    phone: '',
    idCard: '',
    relationship: '',
  };
}

/**
 * Keeps any roommate entry that has at least one non-empty field (no field is required).
 */
export function sanitizeCoTenants(list: CoTenant[] | null | undefined): CoTenant[] {
  if (!Array.isArray(list)) return [];
  const cleaned: CoTenant[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name ?? '').trim();
    const phone = String(raw.phone ?? '').trim();
    const idCard = String(raw.idCard ?? '').trim();
    const relationship = String(raw.relationship ?? '').trim();
    if (!name && !phone && !idCard && !relationship) continue;
    cleaned.push({
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `ct-${i + 1}`,
      ...(name ? { name } : {}),
      ...(phone ? { phone } : {}),
      ...(idCard ? { idCard } : {}),
      ...(relationship ? { relationship } : {}),
    });
  }
  return cleaned;
}

export function stripCoTenantsFromNote(note: string | null | undefined): string {
  if (!note) return '';
  return String(note).replace(MARKER_RE, '').trimEnd();
}

export function extractCoTenants(contract: {
  co_tenants?: unknown;
  coTenants?: unknown;
  note?: string | null;
} | null | undefined): CoTenant[] {
  if (!contract) return [];
  const direct = contract.co_tenants ?? contract.coTenants;
  if (Array.isArray(direct) && direct.length > 0) {
    return sanitizeCoTenants(direct as CoTenant[]);
  }
  const note = typeof contract.note === 'string' ? contract.note : '';
  const match = note.match(MARKER_RE);
  if (!match?.[1]) return [];
  try {
    const parsed = JSON.parse(match[1]);
    return sanitizeCoTenants(Array.isArray(parsed) ? parsed : []);
  } catch {
    return [];
  }
}

export function encodeNoteWithCoTenants(
  cleanNote: string | null | undefined,
  coTenants: CoTenant[] | null | undefined,
): string {
  const base = stripCoTenantsFromNote(cleanNote).trim();
  const sanitized = sanitizeCoTenants(coTenants);
  if (sanitized.length === 0) return base;
  const marker = `<!--CO_TENANTS:${JSON.stringify(sanitized)}-->`;
  return base ? `${base}\n${marker}` : marker;
}
