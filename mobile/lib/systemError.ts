/**
 * TrọCare Mobile — Standardized System Error Classifier & Pub/Sub Bus
 * Matches web-admin/src/lib/systemError.ts:
 * - Classifies network/offline, timeout, 5xx server, 429 rate-limit, general 403, and UI crashes.
 * - Ignores normal validation / auth-flow codes (400, 401, 404, 409, 422, onboarding 403)
 *   so inline form errors and auth redirects continue working seamlessly.
 */

export type SystemErrorKind =
  | 'offline'
  | 'network'
  | 'timeout'
  | 'server'
  | 'rate_limit'
  | 'forbidden'
  | 'runtime';

export type SystemErrorPayload = {
  kind: SystemErrorKind;
  title: string;
  message: string;
  code: string;
  status?: number;
  endpoint?: string;
  detail?: string;
  timestamp: string;
  fatal?: boolean;
};

type Listener = (payload: SystemErrorPayload) => void;
const listeners = new Set<Listener>();

const IGNORED_403_CODES = new Set([
  'PROFILE_REQUIRED',
  'ACCOUNT_PENDING_APPROVAL',
  'ACCOUNT_REJECTED',
  'ACCOUNT_BLOCKED',
  'ACCOUNT_DELETED',
]);

function cleanEndpoint(input?: string): string | undefined {
  if (!input) return undefined;
  const trimmed = String(input).trim();
  if (!trimmed) return undefined;
  const match = trimmed.match(/^https?:\/\/[^/]+(\/[^?]*)/i);
  if (match?.[1]) return match[1];
  return trimmed.split('?')[0].slice(0, 120);
}

export function classifyHttpSystemError(
  status: number,
  detail?: string,
  endpoint?: string,
  code?: string,
): SystemErrorPayload | null {
  const timestamp = new Date().toISOString();
  const safePath = cleanEndpoint(endpoint);

  if (status >= 500) {
    const isGateway = status === 502 || status === 503 || status === 504;
    return {
      kind: 'server',
      title: isGateway ? 'Máy chủ tạm thời gián đoạn' : 'Hệ thống đang gặp sự cố máy chủ',
      message: isGateway
        ? 'Máy chủ đang khởi động lại hoặc quá tải tạm thời. Dữ liệu của bạn vẫn an toàn — vui lòng thử lại sau vài giây.'
        : 'Đã xảy ra lỗi xử lý từ phía máy chủ. Dữ liệu của bạn không bị ảnh hưởng — vui lòng thử lại hoặc gửi mã lỗi cho kỹ thuật.',
      code: code || `HTTP_${status}`,
      status,
      endpoint: safePath,
      detail,
      timestamp,
    };
  }

  if (status === 429) {
    return {
      kind: 'rate_limit',
      title: 'Thao tác quá nhanh',
      message: 'Bạn đang gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng đợi vài giây rồi thử lại.',
      code: code || 'HTTP_429',
      status,
      endpoint: safePath,
      detail,
      timestamp,
    };
  }

  if (status === 403 && !IGNORED_403_CODES.has(String(code || ''))) {
    return {
      kind: 'forbidden',
      title: 'Không có quyền thực hiện thao tác',
      message: detail || 'Tài khoản của bạn hiện không có quyền truy cập chức năng này.',
      code: code || 'HTTP_403',
      status,
      endpoint: safePath,
      detail,
      timestamp,
    };
  }

  return null;
}

export function classifyThrownSystemError(
  error: unknown,
  endpoint?: string,
): SystemErrorPayload | null {
  const timestamp = new Date().toISOString();
  const safePath = cleanEndpoint(endpoint);
  const errObj = error as { name?: string; code?: string; status?: number; message?: string } | null;
  const rawMessage = errObj?.message ? String(errObj.message) : String(error ?? '');
  const code = String(errObj?.code || '');
  const name = String(errObj?.name || '');

  if (
    code === 'ERR_OFFLINE' ||
    /offline|internet connection appears to be offline|no internet/i.test(rawMessage)
  ) {
    return {
      kind: 'offline',
      title: 'Mất kết nối Internet',
      message: 'Thiết bị hiện đang ngoại tuyến. Vui lòng kiểm tra Wi-Fi hoặc 4G/5G rồi nhấn Thử lại.',
      code: 'ERR_OFFLINE',
      endpoint: safePath,
      detail: rawMessage || 'Device offline',
      timestamp,
    };
  }

  if (
    code === 'NETWORK_TIMEOUT' ||
    name === 'AbortError' ||
    /timed out|timeout|quá thời gian/i.test(rawMessage)
  ) {
    return {
      kind: 'timeout',
      title: 'Kết nối quá thời gian chờ',
      message: 'Máy chủ phản hồi chậm hơn bình thường (có thể đang khởi động lại). Vui lòng thử lại sau vài giây.',
      code: 'ERR_TIMEOUT',
      endpoint: safePath,
      detail: rawMessage,
      timestamp,
    };
  }

  if (
    code === 'NETWORK_ERROR' ||
    errObj?.status === 0 ||
    /network request failed|failed to fetch|load failed|networkerror|fetch failed|kết nối mạng/i.test(rawMessage)
  ) {
    return {
      kind: 'network',
      title: 'Không thể kết nối tới máy chủ',
      message: 'Đường truyền mạng bị gián đoạn hoặc máy chủ tạm thời không phản hồi. Vui lòng kiểm tra mạng và thử lại.',
      code: 'ERR_NETWORK',
      endpoint: safePath,
      detail: rawMessage,
      timestamp,
    };
  }

  return null;
}

export function subscribeSystemError(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportSystemError(payload: SystemErrorPayload): void {
  listeners.forEach((listener) => {
    try {
      listener(payload);
    } catch {
      // Never let a listener exception break the error reporting path
    }
  });
}

export function reportHttpSystemError(
  status: number,
  detail?: string,
  endpoint?: string,
  code?: string,
): void {
  const payload = classifyHttpSystemError(status, detail, endpoint, code);
  if (payload) reportSystemError(payload);
}

export function reportThrownSystemError(error: unknown, endpoint?: string): void {
  const payload = classifyThrownSystemError(error, endpoint);
  if (payload) reportSystemError(payload);
}
