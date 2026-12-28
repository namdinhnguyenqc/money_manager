/**
 * TrọCare Mobile — App Background / Foreground Lifecycle Coordinator
 * Handles the full lifecycle cleanly when the user presses Home / switches apps:
 * - Tracks backgrounded timestamps to distinguish OS socket aborts from real network failures
 * - Pauses polling timers while backgrounded (useIsAppActive)
 * - Coordinates single-flight token refresh + memory cache expiry on resume
 * - Notifies only the currently focused screen to refresh silently in-place (useAppResume)
 */

import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

export type ResumeMeta = {
  awayMs: number;
  previousState: AppStateStatus;
};

type ResumeListener = (meta: ResumeMeta) => void;
type BackgroundListener = (previousState: AppStateStatus) => void;
type StateListener = (state: AppStateStatus) => void;

const resumeListeners = new Set<ResumeListener>();
const backgroundListeners = new Set<BackgroundListener>();
const stateListeners = new Set<StateListener>();

let currentAppState: AppStateStatus = AppState.currentState || 'active';
let backgroundedAt: number | null = currentAppState === 'active' ? null : Date.now();
let lastResumedAt: number | null = null;
let initialized = false;
let resumeGatePromise: Promise<void> | null = null;

export function getAppStateSnapshot() {
  return {
    state: currentAppState,
    backgroundedAt,
    lastResumedAt,
  };
}

export function isAppBackgrounded(): boolean {
  return currentAppState === 'background' || currentAppState === 'inactive';
}

/**
 * True right after returning from OS background/inactive (default 3s).
 * iOS & Android often abort sockets right as the app suspends or resumes;
 * GET requests interrupted inside this window should silently retry instead
 * of flashing a scary network error popup.
 */
export function wasRecentlyBackgrounded(withinMs = 3000, now = Date.now()): boolean {
  if (isAppBackgrounded()) return true;
  if (lastResumedAt == null) return false;
  return now - lastResumedAt <= withinMs;
}

export function subscribeAppResume(listener: ResumeListener): () => void {
  resumeListeners.add(listener);
  return () => {
    resumeListeners.delete(listener);
  };
}

export function subscribeAppBackground(listener: BackgroundListener): () => void {
  backgroundListeners.add(listener);
  return () => {
    backgroundListeners.delete(listener);
  };
}

export function subscribeAppState(listener: StateListener): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

/**
 * Pure transition processor (also directly unit-testable in Node).
 */
export function processAppStateChange(
  nextState: AppStateStatus,
  hooks?: {
    onBackground?: (previousState: AppStateStatus) => void;
    onBeforeResumeNotify?: (meta: ResumeMeta) => void | Promise<void>;
  },
  now = Date.now(),
): { transitioned: 'to_background' | 'to_active' | 'none'; awayMs: number } {
  const prevState = currentAppState;
  if (prevState === nextState) {
    return { transitioned: 'none', awayMs: 0 };
  }

  currentAppState = nextState;
  stateListeners.forEach((cb) => {
    try {
      cb(nextState);
    } catch {
      // listener errors must never break lifecycle fan-out
    }
  });

  // Entering background or inactive (Home button, App Switcher, notification shade, incoming call)
  if (prevState === 'active' && (nextState === 'background' || nextState === 'inactive')) {
    backgroundedAt = now;
    hooks?.onBackground?.(prevState);
    backgroundListeners.forEach((cb) => {
      try {
        cb(prevState);
      } catch {}
    });
    return { transitioned: 'to_background', awayMs: 0 };
  }

  // Returning to foreground ('active')
  if ((prevState === 'background' || prevState === 'inactive') && nextState === 'active') {
    const awayMs = backgroundedAt != null ? Math.max(0, now - backgroundedAt) : 0;
    backgroundedAt = null;
    lastResumedAt = now;

    const meta: ResumeMeta = { awayMs, previousState: prevState };
    const notifyAll = () => {
      resumeListeners.forEach((cb) => {
        try {
          cb(meta);
        } catch {}
      });
    };

    if (hooks?.onBeforeResumeNotify) {
      const gate = Promise.resolve(hooks.onBeforeResumeNotify(meta))
        .catch(() => undefined)
        .finally(() => {
          resumeGatePromise = null;
          notifyAll();
        });
      resumeGatePromise = gate;
    } else {
      notifyAll();
    }

    return { transitioned: 'to_active', awayMs };
  }

  // e.g. inactive -> background: keep original backgroundedAt timestamp
  if (backgroundedAt == null && nextState !== 'active') {
    backgroundedAt = now;
  }
  return { transitioned: 'none', awayMs: 0 };
}

/**
 * Initialize singleton OS AppState listener once from RootLayout.
 */
export function initAppLifecycle(hooks?: {
  onBackground?: (previousState: AppStateStatus) => void;
  onBeforeResumeNotify?: (meta: ResumeMeta) => void | Promise<void>;
}): () => void {
  if (initialized) return () => {};
  initialized = true;
  currentAppState = AppState.currentState || 'active';

  const subscription = AppState.addEventListener('change', (nextState) => {
    processAppStateChange(nextState, hooks);
  });

  return () => {
    subscription.remove();
    initialized = false;
  };
}

/** Wait if a proactive foreground token refresh is currently running. */
export async function waitForResumePreparation(): Promise<void> {
  if (resumeGatePromise) {
    await resumeGatePromise.catch(() => undefined);
  }
}

/** Reactive boolean: true only while app is actively in foreground. */
export function useIsAppActive(): boolean {
  const [active, setActive] = useState<boolean>(() => !isAppBackgrounded());

  useEffect(() => {
    setActive(!isAppBackgrounded());
    return subscribeAppState((next) => {
      setActive(next === 'active');
    });
  }, []);

  return active;
}

/**
 * Runs `onResume` quietly when the app returns from background to foreground.
 * By default ONLY fires if the current screen is focused, preventing off-screen
 * tabs or stacked screens from firing redundant network calls.
 */
export function useAppResume(
  onResume: (meta: ResumeMeta) => void,
  options?: {
    /** Minimum time away in ms before triggering refresh (default 5000ms). */
    minAwayMs?: number;
    enabled?: boolean;
    requireFocused?: boolean;
  },
) {
  const minAwayMs = options?.minAwayMs ?? 5000;
  const enabled = options?.enabled ?? true;
  const requireFocused = options?.requireFocused ?? true;

  let isFocused = true;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    isFocused = useIsFocused();
  } catch {
    // Outside a NavigationContainer (e.g. root modal)
    isFocused = true;
  }

  const callbackRef = useRef(onResume);
  callbackRef.current = onResume;

  const focusedRef = useRef(isFocused);
  focusedRef.current = isFocused;

  useEffect(() => {
    if (!enabled) return;
    return subscribeAppResume((meta) => {
      if (requireFocused && !focusedRef.current) return;
      if (meta.awayMs < minAwayMs) return;
      callbackRef.current(meta);
    });
  }, [enabled, minAwayMs, requireFocused]);
}
