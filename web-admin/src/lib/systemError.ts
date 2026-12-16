export const SYSTEM_ERROR_EVENT = "trocare:system-error";

export type SystemErrorKind =
  | "offline"
  | "network"
  | "timeout"
  | "server"
  | "rate_limit"
  | "forbidden"
  | "runtime";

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

function cleanEndpoint(input?: string): string | undefined {
  if (!input) return undefined;
  try {
    const u = new URL(input, "http://localhost");
    return u.pathname;
  } catch {
    return input.slice(0, 120);
  }
}

/**
 * Classifies an HTTP status code into a standardized user-facing system error.
 * Returns null for normal domain/validation errors (400, 401, 404, 409, 422)
 * so inline form errors keep working without opening a system popup.
 */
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
      kind: "server",
      title: isGateway ? "Máy chủ tạm thời gián đoạn" : "Hệ thống đang gặp sự cố máy chủ",
      message: isGateway
        ? "Máy chủ đang khởi động lại hoặc quá tải tạm thời. Dữ liệu của bạn vẫn an toàn — vui lòng thử lại sau vài giây."
        : "Đã xảy ra lỗi xử lý từ phía máy chủ. Dữ liệu của bạn không bị ảnh hưởng — vui lòng thử lại hoặc gửi mã lỗi cho kỹ thuật.",
      code: code || `HTTP_${status}`,
      status,
      endpoint: safePath,
      detail,
      timestamp,
    };
  }

  if (status === 429) {
    return {
      kind: "rate_limit",
      title: "Thao tác quá nhanh",
      message: "Bạn đang gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng đợi vài giây rồi thử lại.",
      code: code || "HTTP_429",
      status,
      endpoint: safePath,
      detail,
      timestamp,
    };
  }

  if (
    status === 403 &&
    code !== "PROFILE_REQUIRED" &&
    code !== "ACCOUNT_PENDING_APPROVAL"
  ) {
    return {
      kind: "forbidden",
      title: "Không có quyền thực hiện thao tác",
      message: detail || "Tài khoản của bạn hiện không có quyền truy cập chức năng này.",
      code: code || "HTTP_403",
      status,
      endpoint: safePath,
      detail,
      timestamp,
    };
  }

  return null;
}

/**
 * Classifies a thrown fetch / network / timeout error into a standardized system error.
 */
export function classifyThrownSystemError(
  error: unknown,
  endpoint?: string,
): SystemErrorPayload | null {
  const timestamp = new Date().toISOString();
  const safePath = cleanEndpoint(endpoint);
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  const rawMessage = error instanceof Error ? error.message : String(error ?? "");
  const name = error instanceof Error ? error.name : "";

  if (isOffline) {
    return {
      kind: "offline",
      title: "Mất kết nối Internet",
      message: "Thiết bị hiện đang ngoại tuyến. Vui lòng kiểm tra Wi-Fi hoặc mạng di động 4G/5G rồi nhấn Thử lại.",
      code: "ERR_OFFLINE",
      endpoint: safePath,
      detail: rawMessage || "Browser reported offline status",
      timestamp,
    };
  }

  if (name === "AbortError" || /timed out|timeout/i.test(rawMessage)) {
    return {
      kind: "timeout",
      title: "Kết nối quá thời gian chờ",
      message: "Máy chủ phản hồi chậm hơn bình thường (có thể đang khởi động lại). Vui lòng nhấn Thử lại sau vài giây.",
      code: "ERR_TIMEOUT",
      endpoint: safePath,
      detail: rawMessage,
      timestamp,
    };
  }

  if (/failed to fetch|load failed|networkerror|fetch failed|err_network/i.test(rawMessage)) {
    return {
      kind: "network",
      title: "Không thể kết nối tới máy chủ",
      message: "Đường truyền mạng bị gián đoạn hoặc máy chủ tạm thời không phản hồi. Vui lòng kiểm tra mạng và thử lại.",
      code: "ERR_NETWORK",
      endpoint: safePath,
      detail: rawMessage,
      timestamp,
    };
  }

  return null;
}

export function reportSystemError(payload: SystemErrorPayload) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<SystemErrorPayload>(SYSTEM_ERROR_EVENT, { detail: payload }));
}

export function reportHttpSystemError(
  status: number,
  detail?: string,
  endpoint?: string,
  code?: string,
) {
  const payload = classifyHttpSystemError(status, detail, endpoint, code);
  if (payload) reportSystemError(payload);
}

export function reportThrownSystemError(error: unknown, endpoint?: string) {
  const payload = classifyThrownSystemError(error, endpoint);
  if (payload) reportSystemError(payload);
}
