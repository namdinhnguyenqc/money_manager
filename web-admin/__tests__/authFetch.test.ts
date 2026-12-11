import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authFetch } from "@/utils/authFetch";
import { clearClientSession, getStoredAccessToken, setClientSession } from "@/utils/session";

function makeJwt(expOffsetSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(
    JSON.stringify({
      sub: "user-1",
      exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
    })
  );
  return `${header}.${payload}.sig`;
}

describe("authFetch", () => {
  const originalFetch = global.fetch;
  const originalLocation = window.location;
  let fetchMock: ReturnType<typeof vi.fn>;
  let replaceMock: ReturnType<typeof vi.fn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.clear();
    sessionStorage.clear();
    clearClientSession({ broadcast: false });

    fetchMock = vi.fn();
    global.fetch = fetchMock as any;

    replaceMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        pathname: "/owner/dashboard",
        protocol: "https:",
        replace: replaceMock,
      },
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
    warnSpy.mockRestore();
  });

  it("attaches Bearer token and JSON content-type for JSON POST payloads", async () => {
    const token = makeJwt(3600);
    setClientSession({ accessToken: token, role: "OWNER" });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const res = await authFetch("https://api.test/rooms", {
      method: "POST",
      body: JSON.stringify({ name: "P101" }),
    });

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Headers;
    expect(headers.get("Authorization")).toBe(`Bearer ${token}`);
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("preserves FormData uploads without forcing application/json Content-Type", async () => {
    const token = makeJwt(3600);
    setClientSession({ accessToken: token, role: "OWNER" });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    const form = new FormData();
    form.append("file", new Blob(["img"], { type: "image/jpeg" }), "cccd.jpg");

    await authFetch("https://api.test/owner/ocr-cccd", {
      method: "POST",
      body: form,
    });

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Headers;
    expect(headers.get("Authorization")).toBe(`Bearer ${token}`);
    expect(headers.has("Content-Type")).toBe(false);
  });

  it("omits Authorization header when auth is explicitly false", async () => {
    setClientSession({ accessToken: makeJwt(3600), role: "OWNER" });
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));

    await authFetch("https://api.test/public/news", { auth: false });

    const [, init] = fetchMock.mock.calls[0];
    const headers = init.headers as Headers;
    expect(headers.has("Authorization")).toBe(false);
  });

  it("deduplicates concurrent GET requests and returns cloneable responses", async () => {
    setClientSession({ accessToken: makeJwt(3600), role: "OWNER" });
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve(new Response(JSON.stringify({ count: 9 }), { status: 200 })),
            20
          )
        )
    );

    const url = "https://api.test/owner/rooms?dedupe=1";
    const [r1, r2] = await Promise.all([authFetch(url), authFetch(url)]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await r1.json()).toEqual({ count: 9 });
    expect(await r2.json()).toEqual({ count: 9 });
  });

  it("evicts rejected GET requests immediately so the next retry calls fetch again", async () => {
    setClientSession({ accessToken: makeJwt(3600), role: "OWNER" });
    fetchMock
      .mockRejectedValueOnce(new Error("Temporary failure"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ recovered: true }), { status: 200 }));

    const url = "https://api.test/owner/rooms?evict=1";
    await expect(authFetch(url)).rejects.toThrow("Temporary failure");

    const retryRes = await authFetch(url);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await retryRes.json()).toEqual({ recovered: true });
  });

  it("deduplicates concurrent 401 refresh calls and retries both requests with the new token", async () => {
    const staleToken = makeJwt(3600);
    const freshToken = makeJwt(7200);
    setClientSession({ accessToken: staleToken, role: "OWNER" });

    let refreshCalls = 0;
    fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({ session: { access_token: freshToken }, user: { role: "OWNER" } }),
          { status: 200 }
        );
      }

      const authHeader = (init?.headers as Headers | undefined)?.get("Authorization");
      if (authHeader === `Bearer ${freshToken}`) {
        return new Response(JSON.stringify({ url, retried: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: "expired" }), { status: 401 });
    });

    const [a, b] = await Promise.all([
      authFetch("https://api.test/invoices?req=a"),
      authFetch("https://api.test/invoices?req=b"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(getStoredAccessToken()).toBe(freshToken);
  });

  it("clears session and redirects to login when refresh fails with 401", async () => {
    setClientSession({ accessToken: makeJwt(3600), role: "OWNER" });

    fetchMock.mockImplementation(async (input: string) => {
      if (String(input).endsWith("/auth/refresh")) {
        return new Response(JSON.stringify({ code: "SESSION_REVOKED" }), { status: 401 });
      }
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
    });

    const res = await authFetch("https://api.test/owner/settings?fail=1");
    expect(res.status).toBe(401);
    expect(getStoredAccessToken()).toBeNull();
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });

  it("preemptively refreshes an expired JWT before firing the API request", async () => {
    const expiredToken = makeJwt(-60);
    const freshToken = makeJwt(3600);
    setClientSession({ accessToken: expiredToken, role: "OWNER" });

    fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
      if (String(input).endsWith("/auth/refresh")) {
        return new Response(
          JSON.stringify({ session: { access_token: freshToken } }),
          { status: 200 }
        );
      }
      const authHeader = (init?.headers as Headers | undefined)?.get("Authorization");
      expect(authHeader).toBe(`Bearer ${freshToken}`);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const res = await authFetch("https://api.test/owner/dashboard-summary?preempt=1");
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
