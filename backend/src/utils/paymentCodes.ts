import crypto from "crypto";
import { env } from "../config/env.js";

const DEFAULT_PREFIX = "TCINV";
const DEFAULT_DEPOSIT_PREFIX = "TCDEP";
const PAYMENT_CODE_SUFFIX_LENGTH = 10;

export const getPaymentCodePrefix = () => {
  const normalized = String(env.SEPAY_PAYMENT_PREFIX || DEFAULT_PREFIX)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return normalized || DEFAULT_PREFIX;
};

export const getDepositPaymentCodePrefix = () => {
  const normalized = String(env.SEPAY_DEPOSIT_PREFIX || DEFAULT_DEPOSIT_PREFIX)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return normalized || DEFAULT_DEPOSIT_PREFIX;
};

export const generatePaymentCode = () =>
  `${getPaymentCodePrefix()}${crypto.randomBytes(PAYMENT_CODE_SUFFIX_LENGTH / 2).toString("hex").toUpperCase()}`;

export const generateDepositPaymentCode = () =>
  `${getDepositPaymentCodePrefix()}${crypto.randomBytes(PAYMENT_CODE_SUFFIX_LENGTH / 2).toString("hex").toUpperCase()}`;

export const normalizePaymentCode = (value: unknown) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const extractWithPrefix = (value: unknown, prefix: string): string => {
  const normalizedDirect = normalizePaymentCode(value);
  const suffix = normalizedDirect.slice(prefix.length);
  if (
    normalizedDirect.startsWith(prefix) &&
    suffix.length >= 6 &&
    suffix.length <= 24 &&
    /^[A-Z0-9]+$/.test(suffix)
  ) {
    return normalizedDirect;
  }

  const content = String(value || "").toUpperCase();
  const pattern = new RegExp(`(?:^|[^A-Z0-9])(${escapeRegex(prefix)}[A-Z0-9]{6,24})(?=$|[^A-Z0-9])`);
  const bounded = content.match(pattern)?.[1];
  if (bounded) return bounded;

  // Fallback for Vietnamese IBFT strings that strip spaces around the 10-hex payment code
  // (e.g. "MBVCB123456TCDEP8F3A19C02BNGUYENVANA").
  const compact = content.replace(/[^A-Z0-9]/g, "");
  const hexPattern = new RegExp(`(${escapeRegex(prefix)}[0-9A-F]{${PAYMENT_CODE_SUFFIX_LENGTH}})`);
  return compact.match(hexPattern)?.[1] || "";
};

export const isDepositPaymentCode = (value: unknown): boolean => {
  const prefix = getDepositPaymentCodePrefix();
  const normalized = normalizePaymentCode(value);
  const suffix = normalized.slice(prefix.length);
  return (
    normalized.startsWith(prefix) &&
    suffix.length >= 6 &&
    suffix.length <= 24 &&
    /^[A-Z0-9]+$/.test(suffix)
  );
};

export const extractPaymentCodeFromText = (value: unknown) => {
  const invoicePrefix = getPaymentCodePrefix();
  const depositPrefix = getDepositPaymentCodePrefix();
  const invMatch = extractWithPrefix(value, invoicePrefix);
  if (invMatch) return invMatch;
  if (depositPrefix !== invoicePrefix) {
    const depMatch = extractWithPrefix(value, depositPrefix);
    if (depMatch) return depMatch;
  }
  return "";
};

export const extractPaymentCodeFromPayload = (payload: any) => {
  const direct = extractPaymentCodeFromText(payload?.code || payload?.paymentCode || payload?.payment_code);
  if (direct) return direct;

  return extractPaymentCodeFromText(payload?.content || payload?.description || payload?.transaction_content || "");
};
