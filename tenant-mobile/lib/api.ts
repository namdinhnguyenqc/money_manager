/**
 * TrọCare Tenant Mobile — API Client
 * Base fetch wrapper with:
 * - Bearer token injection
 * - Platform header (x-client-platform)
 * - Auto token refresh on 401 via tenant endpoints
 * - Standard error envelope parsing
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import Config from '../constants/Config';

const API_URL = Config.API_URL;
const REQUEST_TIMEOUT_MS = 60000; // 60s to handle Render.com cold starts (free tier can take 30-60s)

// ─── Token Storage Keys (unique to Tenant App) ───
const ACCESS_TOKEN_KEY = 'trocare_tenant_access_token';
const REFRESH_TOKEN_KEY = 'trocare_tenant_refresh_token';

// ─── Token Helpers ───
export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
}

export async function setAccessToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, token);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function setRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

// ─── Error Classes ───
export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: any;
  fieldErrors?: Record<string, string[]>;

  constructor(message: string, status: number, details?: any) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.details = details;
    this.code = details?.code;
    this.fieldErrors = details?.fieldErrors;
  }
}

function getTimeoutMessage(url: string): string {
  return `Request timed out after ${REQUEST_TIMEOUT_MS}ms: ${url}`;
}

function getUrlCandidates(url: string): string[] {
  if (!url.startsWith(API_URL)) return [url];

  // In production (HTTPS), don't fall back to local emulator addresses
  const isProduction = API_URL.startsWith('https://');
  if (isProduction) return [url];

  return Array.from(new Set([
    url,
    ...Config.API_FALLBACK_URLS.map((baseUrl) => `${baseUrl}${url.slice(API_URL.length)}`),
  ]));
}

async function fetchSingleUrlWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiClientError(getTimeoutMessage(url), 0, { code: 'NETWORK_TIMEOUT' });
    }
    if (err instanceof ApiClientError) {
      throw err;
    }
    throw new ApiClientError(
      err?.message || 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng.',
      0,
      { code: 'NETWORK_ERROR' }
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const candidates = getUrlCandidates(url);
  let lastError: any = null;

  for (const candidateUrl of candidates) {
    try {
      return await fetchSingleUrlWithTimeout(candidateUrl, init);
    } catch (err: any) {
      lastError = err;
      const canRetry =
        err?.status === 0 ||
        err?.name === 'TypeError' ||
        /network request failed|failed to fetch|failed to connect/i.test(String(err?.message || ''));

      if (!canRetry) throw err;
      if (__DEV__) {
        console.warn('[API] Network request failed, trying fallback URL if available:', candidateUrl, err?.message);
      }
    }
  }

  throw lastError;
}

// ─── Event for auth state changes ───
type AuthEventListener = (event: 'logout') => void;
let authEventListener: AuthEventListener | null = null;

export function setAuthEventListener(listener: AuthEventListener) {
  authEventListener = listener;
}

// ─── Token Refresh ───
type RefreshResult = 'ok' | 'auth_failed' | 'network_error';
let refreshPromise: Promise<RefreshResult> | null = null;

async function tryRefreshToken(): Promise<RefreshResult> {
  if (refreshPromise) {
    if (__DEV__) console.log('[Token Refresh] Reusing existing refresh promise');
    return refreshPromise;
  }

  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      if (__DEV__) console.log('[Token Refresh] Starting tenant token refresh flow...');
      const rt = await getRefreshToken();
      if (!rt) {
        if (__DEV__) console.warn('[Token Refresh] No refresh token found in SecureStore');
        return 'auth_failed';
      }

      // Use /tenant-auth/refresh for tenant app
      const res = await fetchWithTimeout(`${API_URL}/tenant-auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-platform': Platform.OS === 'ios' ? 'ios' : 'android',
        },
        body: JSON.stringify({ refreshToken: rt }),
      });

      if (__DEV__) console.log(`[Token Refresh] Tenant Refresh API response status: ${res.status}`);

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        if (__DEV__) console.error('[Token Refresh] Tenant refresh request failed:', errorData);
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          return 'auth_failed';
        }
        return 'network_error';
      }

      const data = await res.json();
      if (data?.accessToken) {
        if (__DEV__) console.log('[Token Refresh] Tenant token refreshed successfully!');
        await Promise.all([
          setAccessToken(data.accessToken),
          data?.refreshToken ? setRefreshToken(data.refreshToken) : Promise.resolve(),
        ]);
        if (__DEV__ && data?.refreshToken) console.log('[Token Refresh] New tenant refresh token saved.');
        return 'ok';
      }
      if (__DEV__) console.error('[Token Refresh] Response did not contain accessToken:', data);
      return 'network_error';
    } catch (err) {
      if (__DEV__) console.error('[Token Refresh] Exception during tenant token refresh:', err);
      return 'network_error';
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ─── Core Request Function ───
type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
type RequestOptions = {
  auth?: boolean;
  retry?: boolean;
};

function buildUrl(path: string): string {
  if (path.startsWith('http')) return path;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${API_URL}${p}`;
}

async function request<T>(path: string, method: HttpMethod, body?: any, options: RequestOptions = {}): Promise<T> {
  const url = buildUrl(path);
  const retry = options.retry !== false;
  const accessToken = options.auth === false ? null : await getAccessToken();

  const headers: Record<string, string> = {
    'x-client-platform': Platform.OS === 'ios' ? 'ios' : 'android',
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetchWithTimeout(url, {
    method,
    headers,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  // Handle 401 — try token refresh once
  if (res.status === 401 && retry) {
    const refreshResult = await tryRefreshToken();
    if (refreshResult === 'ok') {
      return request<T>(path, method, body, { ...options, retry: false });
    }
    if (refreshResult === 'network_error') {
      throw new ApiClientError('Không thể kết nối máy chủ để làm mới phiên đăng nhập.', 0, {
        code: 'NETWORK_ERROR',
      });
    }
    authEventListener?.('logout');
    throw new ApiClientError('Unauthorized', 401);
  }

  if (res.status === 401 && options.auth !== false) {
    authEventListener?.('logout');
    throw new ApiClientError('Unauthorized', res.status);
  }

  if (!res.ok) {
    const fieldErrors = data?.details?.fieldErrors;
    const firstFieldError = fieldErrors
      ? Object.values(fieldErrors).flat().find(Boolean)
      : null;
    throw new ApiClientError(
      String(firstFieldError || data?.message || data?.error || 'Yêu cầu không thành công'),
      res.status,
      { ...data?.details, code: data?.code }
    );
  }

  return data as T;
}

// ─── Public API Methods ───
export async function apiGet<T>(path: string, options?: RequestOptions): Promise<T> {
  return request<T>(path, 'GET', undefined, options);
}

export async function apiPost<T>(path: string, body: any, options?: RequestOptions): Promise<T> {
  return request<T>(path, 'POST', body, options);
}

export async function apiPatch<T>(path: string, body: any, options?: RequestOptions): Promise<T> {
  return request<T>(path, 'PATCH', body, options);
}

export async function apiPut<T>(path: string, body: any, options?: RequestOptions): Promise<T> {
  return request<T>(path, 'PUT', body, options);
}

export async function apiDelete<T>(path: string, options?: RequestOptions): Promise<T> {
  return request<T>(path, 'DELETE', undefined, options);
}
