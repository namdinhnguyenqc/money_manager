"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import Logo from "@/components/ui/Logo";
import { API_URL } from "@/lib/api";
import { clearClientSession, getStoredAccessToken, setClientSession } from "@/utils/session";
import { isDemoMode, isLocalBrowserHost, startDemoSession } from "@/utils/demoSession";
import Input, { Label } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import OwnerGoogleLoginButton from "@/components/OwnerGoogleLoginButton";

type AuthMode = "login" | "register";
const MIN_PASSWORD_LENGTH = 8;

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [mounted, setMounted] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSuccess, setAuthSuccess] = useState("");
  const [isLocalHost, setIsLocalHost] = useState(false);
  const [localUser, setLocalUser] = useState("admin");
  const [localPass, setLocalPass] = useState("123123");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    setMounted(true);
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "register") {
      setMode("register");
    }
    const local = isLocalBrowserHost();
    setIsLocalHost(local);
    const token = getStoredAccessToken();
    if (token) {
      if (local && !isDemoMode()) {
        clearClientSession({ broadcast: false });
        return;
      }
      setRedirecting(true);
      const isProfileCompleted = localStorage.getItem("isProfileCompleted") === "true";
      const approvalStatus = localStorage.getItem("approvalStatus") || localStorage.getItem("userStatus");
      router.replace(!isProfileCompleted ? "/complete-profile" : approvalStatus === "PENDING_APPROVAL" ? "/pending-approval" : "/owner/dashboard");
    }
  }, [router]);

  const handlePasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthSuccess("");

    const trimmedName = name.trim();
    const trimmedUsername = username.trim().toLowerCase();

    if (mode === "register" && trimmedName.length < 2) {
      setAuthError("Vui lòng nhập họ và tên (tối thiểu 2 ký tự).");
      return;
    }
    if (!/^[a-zA-Z0-9._@-]{3,60}$/.test(trimmedUsername)) {
      setAuthError("Tên đăng nhập phải từ 3–60 ký tự (chỉ gồm chữ, số, ., _, -, @ và không có khoảng trắng).");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setAuthError(`Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`);
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      setAuthError("Mật khẩu xác nhận không khớp.");
      return;
    }
    if (mode === "register" && !agreed) {
      setAuthError("Vui lòng đồng ý với điều khoản sử dụng trước khi đăng ký.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === "register" ? "/auth/owner-register" : "/auth/owner-login";
      const payload =
        mode === "register"
          ? { name: trimmedName, username: trimmedUsername, password }
          : { username: trimmedUsername, password };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
        cache: "no-store",
      });
      const authData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(authData?.message || authData?.error || `Lỗi máy chủ (${res.status})`);
      }

      if (mode === "register") {
        clearClientSession({ broadcast: false });
        setMode("login");
        setName("");
        setPassword("");
        setConfirmPassword("");
        setAuthSuccess("Đăng ký tài khoản thành công! Vui lòng đăng nhập bằng tài khoản vừa tạo.");
        setSubmitting(false);
        return;
      }

      const accessToken = authData?.accessToken || authData?.session?.access_token;
      if (!accessToken) {
        throw new Error("Không nhận được phiên đăng nhập từ máy chủ.");
      }

      const role = authData?.user?.role || "OWNER";
      const isProfileCompleted = authData?.user?.isProfileCompleted ?? false;
      const onboardingStep = authData?.user?.onboardingStep ?? "COMPLETE_PROFILE";
      const approvalStatus = authData?.user?.approvalStatus || authData?.user?.status;

      queryClient.clear();
      setClientSession({
        accessToken,
        role,
        name: authData?.user?.name,
        email: authData?.user?.email,
        status: authData?.user?.status,
        approvalStatus,
        isProfileCompleted,
        onboardingStep,
      });
      sessionStorage.setItem("justLoggedIn", "true");
      setRedirecting(true);
      router.replace(!isProfileCompleted ? "/complete-profile" : approvalStatus === "PENDING_APPROVAL" ? "/pending-approval" : "/owner/dashboard");
    } catch (err: any) {
      setAuthError(err?.message || (mode === "register" ? "Đăng ký chưa thành công." : "Đăng nhập thất bại."));
      setSubmitting(false);
    }
  };

  const handleLocalLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    if (localUser.trim().toLowerCase() !== "admin" || localPass !== "123123") {
      setLocalError("Tài khoản local mẫu là admin / 123123.");
      return;
    }
    queryClient.clear();
    startDemoSession({ name: "Admin Local", email: "admin@trocare.local" });
    setRedirecting(true);
    router.replace("/owner/dashboard");
  };

  if (!mounted || redirecting) {
    return (
      <main className="flex h-screen w-full items-center justify-center bg-[#F8FAFC]">
        <div className="flex flex-col items-center gap-4">
          <Logo />
          <div className="h-1 w-40 rounded-full bg-blue-100 animate-pulse" />
        </div>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen w-full overflow-x-hidden bg-[#F8FAFC] font-sans text-[#0F172A] p-3 sm:p-6 lg:p-10 flex items-center justify-center">
      <div
        className="fixed inset-0 pointer-events-none opacity-[0.35]"
        style={{
          backgroundImage: `radial-gradient(rgba(15, 23, 42, .08) 1px, transparent 1px)`,
          backgroundSize: "28px 28px",
          maskImage: "linear-gradient(to bottom, black, transparent 78%)",
        }}
      />
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background: `
            radial-gradient(circle at 8% 0%, rgba(37, 99, 235, .12), transparent 30%),
            radial-gradient(circle at 100% 20%, rgba(6, 182, 212, .16), transparent 34%),
            linear-gradient(135deg, #F8FAFC 0%, #F3F8FF 48%, #F8FAFC 100%)
          `,
        }}
      />

      <section className="relative w-full max-w-[1360px] lg:min-h-[760px] grid grid-cols-1 lg:grid-cols-[1.12fr_.78fr] gap-8 items-stretch z-10">
        {/* Left Hero Card */}
        <aside
          className="relative hidden lg:flex flex-col justify-between overflow-hidden rounded-[32px] p-10 text-white shadow-[0_32px_100px_rgba(15,23,42,0.24)]"
          style={{
            background: `
              radial-gradient(circle at 85% 10%, rgba(6, 182, 212, .88), transparent 34%),
              radial-gradient(circle at 65% 35%, rgba(37, 99, 235, .8), transparent 36%),
              linear-gradient(135deg, #06152B 0%, #0B1E3B 46%, #0F172A 100%)
            `,
          }}
        >
          <div className="relative z-10 max-w-[650px]">
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full border border-white/16 bg-white/12 backdrop-blur-xl text-white/92 text-[10px] font-bold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
              Nền tảng quản lý phòng trọ cho chủ nhà hiện đại
            </div>
            <h1 className="mt-4 text-[clamp(28px,4vh,48px)] leading-[1.1] font-[800] tracking-[-0.04em]">
              Quản lý trọ thông minh<br />Vận hành an tâm
            </h1>
            <p className="mt-3 max-w-[500px] text-slate-200/86 text-sm leading-relaxed font-medium">
              TrọCare giúp chủ trọ quản lý phòng, khách thuê, thu chi và hợp đồng dễ dàng — mọi lúc, mọi nơi.
            </p>
          </div>

          <div className="relative z-10 mt-6 rounded-2xl overflow-hidden border border-white/14 bg-white/8 shadow-[0_30px_80px_rgba(0,0,0,0.22)] flex-1 min-h-0">
            <div className="grid grid-cols-[170px_1fr] h-full bg-white text-[#0F172A]">
              <nav className="bg-gradient-to-b from-[#071C39] to-[#0B1E3B] p-4 text-white">
                <div className="flex items-center gap-2 mb-6 font-extrabold tracking-tight">
                  <span className="text-lg font-extrabold tracking-[-0.04em] text-white">
                    Trọ<span className="text-[#45A3FF]">Care</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 h-8 px-3 rounded-lg text-[10px] font-bold bg-[#2563EB] mb-1.5">Tổng quan</div>
                <div className="flex items-center gap-2 h-8 px-3 rounded-lg text-[10px] font-bold text-white/60 mb-1.5">Phòng trọ</div>
                <div className="flex items-center gap-2 h-8 px-3 rounded-lg text-[10px] font-bold text-white/60 mb-1.5">Khách thuê</div>
                <div className="flex items-center gap-2 h-8 px-3 rounded-lg text-[10px] font-bold text-white/60 mb-1.5">Hợp đồng</div>
              </nav>
              <div className="p-4 bg-slate-50 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-[10px] text-slate-500 font-bold">Xin chào, <strong className="text-slate-900 ml-1">Chủ trọ</strong></div>
                  <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#FDBA74] to-[#0F172A] border border-white" />
                </div>
                <div className="grid grid-cols-4 gap-2 mb-3">
                  {[
                    { l: "Phòng", v: "128" },
                    { l: "Thuê", v: "96" },
                    { l: "Trống", v: "32" },
                    { l: "Doanh thu", v: "128M" },
                  ].map((s, i) => (
                    <div key={i} className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-sm">
                      <small className="block text-slate-400 text-[8px] font-bold mb-0.5 uppercase">{s.l}</small>
                      <strong className="block text-sm font-black text-[#0F172A]">{s.v}</strong>
                    </div>
                  ))}
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-100 shadow-sm flex-1">
                  <div className="text-[10px] font-black mb-2">Chưa thanh toán</div>
                  <div className="space-y-1">
                    {[1, 2, 3].map((r) => (
                      <div key={r} className="flex justify-between py-1.5 border-b border-slate-50 text-[9px] font-bold last:border-0">
                        <span className="text-slate-600">Nguyễn Văn A</span>
                        <span className="text-red-500 font-black">2.8TR</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 grid grid-cols-4 gap-4 mt-6">
            {[
              { t: "Quản lý phòng", d: "Theo dõi dễ dàng" },
              { t: "Công nợ", d: "Tự động nhắc hạn" },
              { t: "Báo cáo", d: "Trực quan hơn" },
              { t: "Nhắc việc", d: "Tiện ích thông minh" },
            ].map((f, i) => (
              <div key={i} className="text-white/80">
                <h3 className="text-white text-[11px] font-bold leading-tight mb-1">{f.t}</h3>
                <p className="text-[10px] leading-snug opacity-70">{f.d}</p>
              </div>
            ))}
          </div>
        </aside>

        {/* Right Username & Password Auth Card */}
        <section className="relative overflow-hidden rounded-[24px] sm:rounded-[28px] p-6 sm:p-8 md:p-10 border border-slate-200/80 bg-white shadow-[0_20px_60px_rgba(15,23,42,0.08)] flex flex-col justify-between min-h-[680px] lg:min-h-[760px]">
          <div className="flex flex-col">
            <header className="relative flex flex-col items-center gap-3 mb-6">
              <Logo />
              <div className="text-center min-h-[56px] flex flex-col justify-center">
                <h2 className="text-[24px] leading-[32px] font-extrabold tracking-[-0.03em] text-[#0F172A]">
                  {mode === "login" ? "Đăng nhập" : "Đăng ký tài khoản"}
                </h2>
                <p className="mt-1 text-slate-500 text-sm leading-5 font-medium">
                  {mode === "login" ? "Dành cho chủ trọ quản lý trên TrọCare" : "Tạo tài khoản mới với mật khẩu từ 8 ký tự"}
                </p>
              </div>
            </header>

            {/* Mode Tabs */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setAuthError("");
                }}
                className={`h-9 rounded-lg text-sm leading-none font-semibold transition-colors ${
                  mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setAuthError("");
                  setAuthSuccess("");
                }}
                className={`h-9 rounded-lg text-sm leading-none font-semibold transition-colors ${
                  mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Đăng ký
              </button>
            </div>

          <form onSubmit={handlePasswordAuth} className="space-y-3 min-h-[430px] flex flex-col">
            {mode === "register" && (
              <div>
                <Label htmlFor="owner-name">Họ và tên</Label>
                <Input
                  id="owner-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn An"
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div>
              <Label htmlFor="owner-username">Tên đăng nhập (Username)</Label>
              <Input
                id="owner-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ví dụ: chutro01"
                autoComplete="username"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="owner-password">Mật khẩu</Label>
                <span className="text-[11px] font-medium text-slate-500">Tối thiểu 8 ký tự</span>
              </div>
              <div className="relative">
                <Input
                  id="owner-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập ít nhất 8 ký tự"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  minLength={MIN_PASSWORD_LENGTH}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {mode === "register" && (
              <>
                <div>
                  <Label htmlFor="owner-confirm-password">Xác nhận mật khẩu</Label>
                  <Input
                    id="owner-confirm-password"
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                  />
                </div>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left text-[12.5px] leading-relaxed text-slate-600">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-[#2563EB]"
                  />
                  <span>
                    Tôi đồng ý với{" "}
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#2563EB] hover:underline">
                      Điều khoản sử dụng
                    </a>{" "}
                    và{" "}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#2563EB] hover:underline">
                      Chính sách bảo mật
                    </a>
                    .
                  </span>
                </label>
              </>
            )}

            {authSuccess && (
              <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
                {authSuccess}
              </div>
            )}

            {authError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            <Button type="submit" variant="primary" size="md" className="w-full mt-auto" disabled={submitting}>
              {submitting ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 size={16} className="animate-spin" />
                  Đang xử lý...
                </span>
              ) : mode === "login" ? (
                "Đăng nhập"
              ) : (
                "Tạo tài khoản chủ trọ"
              )}
            </Button>
          </form>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">hoặc</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <OwnerGoogleLoginButton
            disabled={mode === "register" && !agreed}
            onBlockedClick={() => setAuthError("Vui lòng đồng ý với điều khoản sử dụng trước khi đăng ký.")}
          />

          {isLocalHost && (
            <form
              onSubmit={handleLocalLogin}
              className="mt-5 space-y-3 rounded-2xl border border-[#DFDFDB] bg-[#F8F9F8] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0B1220]">
                  Đăng nhập nhanh môi trường Local (Dữ liệu mẫu)
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-800">
                  admin / 123123
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label htmlFor="local-username">Tài khoản</Label>
                  <Input
                    id="local-username"
                    value={localUser}
                    onChange={(e) => setLocalUser(e.target.value)}
                    placeholder="admin"
                    autoComplete="username"
                  />
                </div>
                <div>
                  <Label htmlFor="local-password">Mật khẩu</Label>
                  <Input
                    id="local-password"
                    type="password"
                    value={localPass}
                    onChange={(e) => setLocalPass(e.target.value)}
                    placeholder="123123"
                    autoComplete="current-password"
                  />
                </div>
              </div>
              {localError && <p className="text-xs font-medium text-rose-700">{localError}</p>}
              <Button type="submit" variant="secondary" size="md" className="w-full">
                Vào ngay với dữ liệu mẫu (3 cơ sở · 12 phòng)
              </Button>
            </form>
          )}

          </div>

          <footer className="mt-auto pt-6 text-center text-slate-500 text-[11px] font-medium">
            © {new Date().getFullYear()} TrọCare Platform ·{" "}
            <a href="/terms" className="text-[#2563EB] font-semibold hover:underline">
              Điều khoản
            </a>{" "}
            &{" "}
            <a href="/privacy" className="text-[#2563EB] font-semibold hover:underline">
              Bảo mật
            </a>
          </footer>
        </section>
      </section>
    </main>
  );
}
