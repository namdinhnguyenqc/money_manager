"use client";

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

import { API_URL } from '@/lib/api'
import { authFetch, handleUnauthorizedLogout } from '@/utils/authFetch'
import { reportHttpSystemError } from '@/lib/systemError'

export class ApiClientError extends Error {
  status: number
  code?: string
  details?: any
  fieldErrors?: Record<string, string[]>

  constructor(message: string, status: number, details?: any) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.details = details
    this.code = details?.code
    this.fieldErrors = details?.fieldErrors
  }
}

export const toURL = (path: string) => {
  if (path.startsWith('http')) return path
  const p = path.startsWith('/') ? path : `/${path}`
  return `${API_URL}${p}`
}

// Expose for manual integration tests to verify URL mapping
export function buildUrl(path: string): string {
  return toURL(path)
}

async function request<T>(path: string, method: HttpMethod, body?: any): Promise<T> {
  const url = toURL(path)
  const res = await authFetch(url, {
    method,
    headers: body !== undefined && body !== null ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined && body !== null && typeof body !== 'string' ? JSON.stringify(body) : body,
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 403 && data?.code === 'PROFILE_REQUIRED') {
    if (typeof window !== 'undefined' && window.location.pathname !== '/complete-profile') {
      sessionStorage.setItem('profileRequiredMessage', data?.message || 'Vui lòng hoàn tất hồ sơ để tiếp tục sử dụng hệ thống.')
      window.location.href = '/complete-profile'
    }
    throw new ApiClientError(data?.message || 'Profile required', res.status, { ...data, code: data?.code })
  }
  if (res.status === 403 && data?.code === 'ACCOUNT_PENDING_APPROVAL') {
    if (typeof window !== 'undefined' && window.location.pathname !== '/pending-approval') {
      sessionStorage.setItem('pendingApprovalMessage', data?.message || 'Hồ sơ của bạn đang chờ admin duyệt.')
      window.location.href = '/pending-approval'
    }
    throw new ApiClientError(data?.message || 'Account pending approval', res.status, { ...data, code: data?.code })
  }

  const shouldEndSession =
    res.status === 401 ||
    data?.code === 'TOKEN_REVOKED' ||
    data?.code === 'SESSION_REVOKED' ||
    data?.code === 'ACCOUNT_BLOCKED' ||
    data?.code === 'ACCOUNT_REJECTED' ||
    data?.code === 'ACCOUNT_DELETED'

  if (shouldEndSession) {
    if (typeof window !== 'undefined') {
      handleUnauthorizedLogout({
        status: res.status,
        code: data?.code,
        message: data?.message || data?.error,
        path,
      })
    }
    throw new Error('Unauthorized')
  }
  if (!res.ok) {
    const fieldErrors = data?.details?.fieldErrors
    const firstFieldError = fieldErrors
      ? Object.values(fieldErrors).flat().find(Boolean)
      : null
    const errMsg = String(firstFieldError || data?.message || data?.error || 'Request failed')
    if (res.status >= 500 || res.status === 429 || res.status === 403) {
      reportHttpSystemError(res.status, errMsg, path, data?.code)
    }
    throw new ApiClientError(errMsg, res.status, { ...data?.details, code: data?.code })
  }
  // Try to parse JSON, otherwise return raw
  return data as T
}

export async function apiGet<T>(path: string): Promise<T> {
  return await request<T>(path, 'GET')
}

export async function apiPost<T>(path: string, body: any): Promise<T> {
  return await request<T>(path, 'POST', body)
}

export async function apiPatch<T>(path: string, body: any): Promise<T> {
  return await request<T>(path, 'PATCH', body)
}

export async function apiPut<T>(path: string, body: any): Promise<T> {
  return await request<T>(path, 'PUT', body)
}

export async function apiDelete<T>(path: string): Promise<T> {
  return await request<T>(path, 'DELETE')
}
