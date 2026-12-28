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

type AuthMode = "login" | "register";
const MIN_PASSWORD_LENGTH = 8;

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [mounted, setMounted] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [isLocalHost, setIsLocalHost] = useState(false);
  const [localUser, setLocalUser] = useState("admin");
  const [localPass, setLocalPass] = useState("123123");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    setMounted(true);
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

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (mode === "register" && trimmedName.length < 2) {
      setAuthError("Vui lòng nhập họ và tên (tối thiểu 2 ký tự).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setAuthError("Vui lòng nhập địa chỉ email hợp lệ.");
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
          ? { name: trimmedName, email: trimmedEmail, password }
          : { email: trimmedEmail, password };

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

  const passwordRemaining = Math.max(0, MIN_PASSWORD_LENGTH - password.length);

  return (
    <main className="min-h-screen w-full bg-white text-[#071633] grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
      {/* Left Private Navy Brand Panel */}
      <aside className="hidden lg:flex flex-col justify-between bg-[#071633] px-14 py-12 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0057FF] text-sm font-extrabold tracking-tight text-white">
            TC
          </div>
          <span className="text-lg font-bold tracking-[-0.03em] text-white">TrọCare</span>
        </div>

        <div className="max-w-[440px]">
          <h1 className="text-[36px] leading-[1.16] font-bold tracking-[-0.03em] text-white">
            Quản lý nhà trọ rõ ràng từng khoản thu chi.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-300">
            Theo dõi phòng, hợp đồng, hóa đơn điện nước và đối soát VietQR tập trung trên web và điện thoại.
          </p>

          <div className="mt-10 space-y-5 border-t border-white/12 pt-8">
            {[
              {
                title: "Hóa đơn & VietQR tự đối soát",
                desc: "Lập hóa đơn hàng loạt theo kỳ, gửi Zalo và tự động gạch nợ khi khách chuyển khoản.",
              },
              {
                title: "Sổ quỹ tách biệt tiền cọc",
                desc: "Phân tách rõ tiền cọc đang giữ với doanh thu vận hành thực tế mỗi tháng.",
              },
              {
                title: "Đồng bộ Web & Mobile",
                desc: "Chốt điện nước tại dãy trọ bằng điện thoại, xuất báo cáo tổng hợp trên máy tính.",
              },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#16E0CC]" />
                <div>
                  <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-slate-400">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-400">
          © {new Date().getFullYear()} TrọCare Platform
        </p>
      </aside>

      {/* Right Clean Auth Canvas */}
      <section className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
        <div className="lg:hidden">
          <Logo />
        </div>

        <div className="mx-auto my-auto w-full max-w-[388px] py-8">
          <div className="hidden lg:block mb-8">
            <Logo />
          </div>

          <h2 className="text-[26px] leading-tight font-bold tracking-[-0.03em] text-[#071633]">
            {mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            {mode === "login"
              ? "Nhập email và mật khẩu để truy cập sổ quản lý trọ."
              : "Đăng ký miễn phí cho chủ trọ · Mật khẩu từ 8 ký tự."}
          </p>

          {/* Clean Underline Tabs */}
          <div className="mt-7 mb-6 flex gap-6 border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setAuthError("");
              }}
              className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold transition ${
                mode === "login"
                  ? "border-[#0057FF] text-[#071633]"
                  : "border-transparent text-slate-400 hover:text-slate-600"
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setAuthError("");
              }}
              className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold transition ${
                mode === "register"
                  ? "border-[#0057FF] text-[#071633]"
                  : "border-transparent text-slate-400 hover:text-slate-600"
              }`}
            >
              Đăng ký
            </button>
          </div>

          <form onSubmit={handlePasswordAuth} className="space-y-4">
            {mode === "register" && (
              <div>
                <Label htmlFor="owner-name">Họ và tên</Label>
                <Input
                  id="owner-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nguyễn Văn An"
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div>
              <Label htmlFor="owner-email">Email</Label>
              <Input
                id="owner-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="owner-password">Mật khẩu</Label>
                <span
                  className={`text-xs font-medium ${
                    password.length === 0
                      ? "text-slate-400"
                      : passwordRemaining === 0
                      ? "text-emerald-600"
                      : "text-amber-600"
                  }`}
                >
                  {password.length === 0
                    ? "Tối thiểu 8 ký tự"
                    : passwordRemaining === 0
                    ? "Đủ 8 ký tự"
                    : `Thiếu ${passwordRemaining} ký tự`}
                </span>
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
                <label className="flex cursor-pointer items-start gap-2.5 text-left text-xs leading-relaxed text-slate-600">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-[#071633]"
                  />
                  <span>
                    Tôi đồng ý với{" "}
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0057FF] hover:underline">
                      Điều khoản sử dụng
                    </a>{" "}
                    và{" "}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#0057FF] hover:underline">
                      Chính sách bảo mật
                    </a>
                    .
                  </span>
                </label>
              </>
            )}

            {authError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {authError}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              className="w-full !h-11 !rounded-xl !bg-[#071633] hover:!bg-[#0D234D]"
              disabled={submitting}
            >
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

          {isLocalHost && (
            <form
              onSubmit={handleLocalLogin}
              className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#071633]">
                  Môi trường Local (Dữ liệu mẫu)
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600 border border-slate-200">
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
                Vào nhanh với dữ liệu mẫu
              </Button>
            </form>
          )}
        </div>

        <footer className="text-center text-xs text-slate-400">
          <a href="/terms" className="font-medium text-slate-500 hover:text-[#071633] hover:underline">
            Điều khoản sử dụng
          </a>
          {" · "}
          <a href="/privacy" className="font-medium text-slate-500 hover:text-[#071633] hover:underline">
            Chính sách bảo mật
          </a>
        </footer>
      </section>
    </main>
  );
}
