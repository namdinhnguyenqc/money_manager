/**
 * Safe numeric & VND currency parsers for Vietnamese mobile keyboards.
 * - Accepts odd amounts without rounding or step restrictions (e.g. 1.254.321, 350500).
 * - Safely parses pasted formatted currency ("3.500.000", "3,500,000", "3 500 000").
 * - Normalizes Vietnamese decimal comma ("12,5" -> 12.5) for meter readings & areas.
 */

/**
 * Parses a VND currency input string (integer) safely.
 * Strips spaces, dots, commas, and currency symbols so "3.500.000" -> 3500000
 * and "1254321" -> 1254321. Supports optional leading negative sign when `allowNegative` is true.
 */
export function parseCurrencyVnd(raw: string | number | null | undefined, options?: { allowNegative?: boolean }): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return options?.allowNegative ? Math.round(raw) : Math.max(0, Math.round(raw));
  }
  const str = String(raw ?? '').trim();
  if (!str) return 0;

  const isNegative = Boolean(options?.allowNegative) && str.startsWith('-');
  const digitsOnly = str.replace(/[^\d]/g, '');
  if (!digitsOnly) return 0;

  const value = Number(digitsOnly);
  if (!Number.isFinite(value)) return 0;
  return isNegative ? -value : value;
}

/**
 * Formats an editable VND currency input string with Vietnamese dot thousands separators.
 * Keeps empty string empty so placeholders remain visible.
 */
export function formatCurrencyInput(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).trim();
  if (!str) return '';
  const digitsOnly = str.replace(/[^\d]/g, '');
  if (!digitsOnly) return '';
  const value = Number(digitsOnly);
  if (!Number.isFinite(value)) return '';
  return value.toLocaleString('vi-VN');
}

/**
 * Parses decimal numbers entered on Vietnamese keyboards where `,` is often used as decimal point
 * (e.g. meter readings "1245,5" or room area "22,5").
 * Returns `fallback` (default 0) if empty or invalid.
 */
export function parseDecimalNumber(
  raw: string | number | null | undefined,
  fallback = 0,
): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.');
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Normalizes a Vietnamese phone number string to digits only.
 */
export function onlyDigits(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D/g, '');
}
