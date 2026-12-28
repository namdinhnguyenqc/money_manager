/**
 * TrọCare Mobile — Auth Helpers
 * Google OAuth login, token refresh, logout, identity check.
 * Follows 08-mobile/mobile-compatibility.md spec.
 */

import { Platform } from 'react-native';
import {
  apiPost,
  apiGet,
  setAccessToken,
  setRefreshToken,
  getRefreshToken,
  clearTokens,
  ApiClientError,
} from './api';
import { markLoginTimeline } from './telemetry/loginTimeline';
import { logPerfEvent } from './telemetry/appPerformance';

export type UserRole = 'OWNER' | 'TENANT' | 'GUEST' | 'ADMIN' | 'SUPER_ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  status?: string;
  approvalStatus?: string;
  is_profile_completed?: boolean;
  isProfileCompleted?: boolean;
  onboardingStep?: 'COMPLETE_PROFILE' | 'PENDING_APPROVAL' | 'REJECTED' | 'DONE';
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  profile?: any;
  nextStep?: 'COMPLETE_PROFILE' | 'PENDING_APPROVAL' | 'REJECTED' | 'DONE' | 'DASHBOARD';
}

export function getProfileCompleted(user?: AuthUser | null, fallback = false): boolean {
  const explicitCompleted = user?.is_profile_completed ?? user?.isProfileCompleted;
  if (typeof explicitCompleted === 'boolean') return explicitCompleted;
  if (['PENDING_APPROVAL', 'REJECTED', 'DONE'].includes(String(user?.onboardingStep || '').toUpperCase())) return true;
  return fallback;
}

export function getApprovalStatus(user?: AuthUser | null): string | null {
  const onboardingStep = String(user?.onboardingStep || '').toUpperCase();
  if (onboardingStep === 'PENDING_APPROVAL' || onboardingStep === 'REJECTED') return onboardingStep;
  if (onboardingStep === 'DONE') return String(user?.approvalStatus || user?.status || 'ACTIVE').toUpperCase();
  return user?.approvalStatus ? String(user.approvalStatus).toUpperCase() : user?.status ? String(user.status).toUpperCase() : null;
}

export function isDashboardReady(user?: AuthUser | null, nextStep?: string | null): boolean {
  const step = String(user?.onboardingStep || '').toUpperCase();
  const next = String(nextStep || 'DASHBOARD').toUpperCase();
  const status = String(user?.status || '').toUpperCase();
  const approval = getApprovalStatus(user);
  return (
    (status === 'ACTIVE' || approval === 'ACTIVE' || !status) &&
    (step === 'DONE' || !step || step === 'NONE') &&
    (next === 'DASHBOARD' || next === 'NONE' || !next)
  );
}

export function isPendingApproval(user?: AuthUser | null, nextStep?: string | null): boolean {
  return (
    String(nextStep || '').toUpperCase() === 'PENDING_APPROVAL' ||
    String(user?.onboardingStep || '').toUpperCase() === 'PENDING_APPROVAL' ||
    String(user?.approvalStatus || '').toUpperCase() === 'PENDING_APPROVAL' ||
    String(user?.status || '').toUpperCase() === 'PENDING_APPROVAL'
  );
}

/**
 * Login via Google OAuth ID token.
 * Mobile uses POST /auth/owner-google with platform, deviceId, fcmToken.
 */
export async function loginWithGoogle(
  idToken: string,
  deviceId?: string,
  fcmToken?: string
): Promise<LoginResponse> {
  const isDevBypass = idToken === 'mock-owner-google-token';
  markLoginTimeline("LOGIN_API_START", { provider: isDevBypass ? "dev_bypass" : "google" });
  let res: any;
  try {
    res = await apiPost<any>('/auth/owner-google', {
      idToken,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      deviceId: deviceId || 'unknown',
      fcmToken: fcmToken || undefined,
    }, { auth: false, retry: false });
    markLoginTimeline("LOGIN_API_DONE", { success: true, provider: isDevBypass ? "dev_bypass" : "google" });
  } catch (error: any) {
    markLoginTimeline("LOGIN_API_DONE", {
      success: false,
      provider: isDevBypass ? "dev_bypass" : "google",
      status: error?.status ?? null,
      message: String(error?.message || error),
    });
    throw error;
  }

  const data = res?.data ?? res;

  // Persist tokens
  markLoginTimeline("SAVE_TOKEN_START", {
    hasAccessToken: Boolean(data.accessToken),
    hasRefreshToken: Boolean(data.refreshToken),
  });
  await Promise.all([
    data.accessToken ? setAccessToken(data.accessToken) : Promise.resolve(),
    data.refreshToken ? setRefreshToken(data.refreshToken) : Promise.resolve(),
  ]);
  markLoginTimeline("SAVE_TOKEN_DONE", {
    hasAccessToken: Boolean(data.accessToken),
    hasRefreshToken: Boolean(data.refreshToken),
  });

  return data as LoginResponse;
}

/**
 * Login via Email + Password.
 * Uses POST /auth/owner-login (shared with web-admin).
 */
export async function loginWithPassword(
  email: string,
  password: string,
): Promise<LoginResponse> {
  markLoginTimeline('LOGIN_API_START', { provider: 'email' });
  let res: any;
  try {
    res = await apiPost<any>(
      '/auth/owner-login',
      {
        email: email.trim().toLowerCase(),
        password,
      },
      { auth: false, retry: false, silentError: true },
    );
    markLoginTimeline('LOGIN_API_DONE', { success: true, provider: 'email' });
  } catch (error: any) {
    markLoginTimeline('LOGIN_API_DONE', {
      success: false,
      provider: 'email',
      status: error?.status ?? null,
      message: String(error?.message || error),
    });
    throw error;
  }

  const data = res?.data ?? res;
  await Promise.all([
    data.accessToken ? setAccessToken(data.accessToken) : Promise.resolve(),
    data.refreshToken ? setRefreshToken(data.refreshToken) : Promise.resolve(),
  ]);
  return data as LoginResponse;
}

/**
 * Register a new owner account via Name + Email + Password (min 8 chars).
 * Uses POST /auth/owner-register (shared with web-admin).
 */
export async function registerWithPassword(
  input: {
    name: string;
    email: string;
    password: string;
  },
  options?: { autoSaveTokens?: boolean },
): Promise<LoginResponse> {
  markLoginTimeline('LOGIN_API_START', { provider: 'email_register' });
  let res: any;
  try {
    res = await apiPost<any>(
      '/auth/owner-register',
      {
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        password: input.password,
      },
      { auth: false, retry: false, silentError: true },
    );
    markLoginTimeline('LOGIN_API_DONE', { success: true, provider: 'email_register' });
  } catch (error: any) {
    markLoginTimeline('LOGIN_API_DONE', {
      success: false,
      provider: 'email_register',
      status: error?.status ?? null,
      message: String(error?.message || error),
    });
    throw error;
  }

  const data = res?.data ?? res;
  if (options?.autoSaveTokens !== false) {
    await Promise.all([
      data.accessToken ? setAccessToken(data.accessToken) : Promise.resolve(),
      data.refreshToken ? setRefreshToken(data.refreshToken) : Promise.resolve(),
    ]);
  }
  return data as LoginResponse;
}

/**
 * Check current authentication status.
 */
export async function checkAuth(): Promise<AuthUser | null> {
  markLoginTimeline("AUTH_ME_START");
  logPerfEvent("AUTH_ME_START");
  try {
    const res = await apiGet<any>('/auth/me', { silentError: true });
    const data = res?.data ?? res;
    markLoginTimeline("AUTH_ME_DONE", { success: true });
    logPerfEvent("AUTH_ME_DONE", { success: true });
    return (data?.user ?? data) as AuthUser;
  } catch (error) {
    markLoginTimeline("AUTH_ME_DONE", {
      success: false,
      status: error instanceof ApiClientError ? error.status : null,
    });
    logPerfEvent("AUTH_ME_DONE", {
      success: false,
      status: error instanceof ApiClientError ? error.status : null,
    });
    // Only an explicit 401 (after refresh already failed) proves the session is dead.
    // 403/400/5xx/network errors must NOT wipe stored tokens on app boot.
    if (error instanceof ApiClientError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

/**
 * Logout — clears tokens, signs out Google session, and deregisters push token.
 */
export async function logout(fcmToken?: string): Promise<void> {
  try {
    const [{ getStoredPushToken, unregisterPushNotifications }, apiMod] = await Promise.all([
      import('./pushNotifications'),
      import('./api'),
    ]);
    const [accessToken, refreshToken, storedPush] = await Promise.all([
      apiMod.getAccessToken(),
      getRefreshToken(),
      fcmToken ? Promise.resolve(fcmToken) : getStoredPushToken(),
    ]);
    if (accessToken || refreshToken) {
      await apiPost<any>(
        '/auth/logout',
        {
          refreshToken,
          fcmToken: storedPush || undefined,
        },
        { retry: false },
      ).catch(() => {});
    }
    await unregisterPushNotifications().catch(() => {});
    await apiMod.clearApiCache().catch(() => {});
  } catch {
    // Silently fail — still clear local tokens
  } finally {
    try {
      const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
      await GoogleSignin.signOut().catch(() => {});
    } catch {}
    await clearTokens();
  }
}

/**
 * Self-service account deletion (App Store 5.1.1(v) & Google Play compliance).
 */
export async function deleteMyAccount(): Promise<void> {
  const { apiDelete, clearApiCache } = await import('./api');
  const { unregisterPushNotifications } = await import('./pushNotifications');
  await apiDelete<any>('/auth/me', { retry: false });
  await unregisterPushNotifications().catch(() => {});
  await clearApiCache().catch(() => {});
  try {
    const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
    await GoogleSignin.signOut().catch(() => {});
  } catch {}
  await clearTokens();
}
