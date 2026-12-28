/**
 * Bounded external fetch helper to prevent hung sockets from stalling
 * serverless API invocations until platform timeout.
 */
export async function fetchWithTimeout(
  url: string | URL,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;

  return fetch(url, {
    ...init,
    signal,
  });
}
