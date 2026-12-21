import { useEffect, useState, type FormEvent } from "react";
import { getAuthState, loginCustomer, RequestError, safeInternalDestination, type AuthState } from "../services/api";
import { logoutAndClearAuth } from "../services/logout";
import { mergeGuestCartIntoUser } from "../services/cart";
import flowers from "../flowers.png";

export function Login() {
  const destination = safeInternalDestination(new URLSearchParams(window.location.search).get("next"));
  const registered = new URLSearchParams(window.location.search).get("registered") === "1"
    || sessionStorage.getItem("nh-registration-success") === "1";
  if (registered) sessionStorage.removeItem("nh-registration-success");

  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [invalidFields, setInvalidFields] = useState({ email: false, password: false });
  const [submitting, setSubmitting] = useState(false);
  const [mergeFailed, setMergeFailed] = useState(false);
  const [mergeSucceeded, setMergeSucceeded] = useState(false);

  useEffect(() => {
    let active = true;
    void getAuthState().then((state) => {
      if (active) setAuth(state);
    }).catch(() => {
      if (active) setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!mergeSucceeded) return;
    const timeout = window.setTimeout(() => window.location.assign(destination), 1200);
    return () => window.clearTimeout(timeout);
  }, [destination, mergeSucceeded]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setInvalidFields({ email: false, password: false });
    if (!auth) {
      setError("Không thể xác minh yêu cầu. Vui lòng tải lại trang.");
      return;
    }
    setSubmitting(true);
    try {
      const signedIn = await loginCustomer(values, auth.csrfToken);
      if (signedIn.user?.role === "CUSTOMER" && !mergeGuestCartIntoUser(signedIn.user.id)) {
        setAuth(signedIn);
        setMergeFailed(true);
        setMergeSucceeded(false);
        setError("Đăng nhập thành công nhưng chưa thể gộp giỏ hàng. Vui lòng thử lại.");
        window.dispatchEvent(new CustomEvent("nha-hoa:auth-change", { detail: signedIn }));
        return;
      }
      setAuth(signedIn);
      setMergeSucceeded(true);
      window.dispatchEvent(new CustomEvent("nha-hoa:auth-change", { detail: signedIn }));
    } catch (cause) {
      setMergeSucceeded(false);
      setInvalidFields(cause instanceof RequestError && cause.apiError.code === "INVALID_CREDENTIALS"
        ? { email: true, password: true }
        : cause instanceof RequestError && cause.apiError.code === "VALIDATION_ERROR"
          ? {
              email: Boolean(cause.apiError.fields?.email),
              password: Boolean(cause.apiError.fields?.password),
            }
          : { email: false, password: false });
      setError(cause instanceof RequestError ? cause.message : "Không thể đăng nhập. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  function retryCartMerge() {
    if (auth?.user?.role !== "CUSTOMER") return;
    setError("");
    if (!mergeGuestCartIntoUser(auth.user.id)) {
      setError("Chưa thể gộp giỏ hàng. Vui lòng thử lại.");
      return;
    }
    setMergeFailed(false);
    setMergeSucceeded(true);
  }

  async function logout() {
    if (!auth) return;
    setError("");
    setSubmitting(true);
    try {
      await logoutAndClearAuth(auth, (value) => {
        setAuth(value);
        window.dispatchEvent(new CustomEvent("nha-hoa:auth-change", { detail: value }));
      }, setError, "Không thể đăng xuất. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page min-h-svh px-5 py-8 sm:px-8 sm:py-12">
      <div className="auth-layout mx-auto grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[1.04fr_.96fr] lg:gap-8">
      <aside className="auth-art" aria-label="Không gian hoa Nhà Hoa">
        <img src={flowers} alt="Bó hoa hồng phấn và lá xanh được gói giấy" />
        <div className="auth-art-copy">
          <p className="auth-eyebrow">Nhà Hoa · gửi điều dịu dàng</p>
          <h2 className="art-title">Có những lời<br />được gửi bằng hoa.</h2>
          <p>Mỗi lần trở lại, bạn có thể tiếp tục chọn món quà nhỏ dành riêng cho một người thương.</p>
        </div>
      </aside>
      <section className="auth-card">
        <a className="text-sm text-[#716b64] underline-offset-4 hover:underline" href="/">← Nhà Hoa</a>
        <p className="mt-8 text-xs uppercase tracking-[.22em] text-[#955b61]">Tài khoản khách hàng</p>
        <h1 className="section-title my-4 text-4xl">Đăng nhập</h1>
        {registered && <p role="status" className="mb-5 text-sm text-[#31764e]">Tài khoản của bạn đã được tạo thành công.</p>}
        {loading ? <p role="status" className="text-sm text-[#716b64]">Đang kiểm tra phiên đăng nhập…</p> : auth?.user ? (
          <div>
            <p className="text-sm">Xin chào, {auth.user.fullName}</p>
            {mergeSucceeded && <p role="status" className="mt-3 text-sm text-[#31764e]">Đăng nhập thành công. Bạn có thể tiếp tục mua sắm.</p>}
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <a className="rounded-xl bg-[#344b3c] px-5 py-3 text-sm font-medium text-white" href={destination}>Tiếp tục</a>
              {mergeFailed && <button type="button" onClick={retryCartMerge} className="text-sm underline">Thử gộp giỏ hàng lại</button>}
              <button type="button" onClick={() => void logout()} disabled={submitting} className="text-sm underline disabled:opacity-60">Đăng xuất</button>
            </div>
          </div>
        ) : (
          <form aria-label="Đăng nhập khách hàng" onSubmit={submit} noValidate className="space-y-5">
            <div>
              <label className="mb-2 block text-sm font-medium" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="username" required value={values.email}
                onChange={(event) => {
                  setValues((current) => ({ ...current, email: event.target.value }));
                  setInvalidFields((current) => ({ ...current, email: false }));
                }}
                aria-invalid={invalidFields.email} aria-describedby={error ? "login-error" : undefined}
                className="w-full rounded-xl border border-[#d9d4cc] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium" htmlFor="password">Mật khẩu</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required value={values.password}
                onChange={(event) => {
                  setValues((current) => ({ ...current, password: event.target.value }));
                  setInvalidFields((current) => ({ ...current, password: false }));
                }}
                aria-invalid={invalidFields.password} aria-describedby={error ? "login-error" : undefined}
                className="w-full rounded-xl border border-[#d9d4cc] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" />
            </div>
            {error && <p id="login-error" role="alert" className="text-sm text-[#955b61]">{error}</p>}
            <button type="submit" disabled={submitting || loading} className="w-full rounded-xl bg-[#344b3c] px-5 py-3 font-medium text-white transition hover:bg-[#425a49] disabled:cursor-wait disabled:opacity-60">
              {submitting ? "Đang đăng nhập…" : "Đăng nhập"}
            </button>
          </form>
        )}
        {!auth?.user && <p className="mt-6 text-center text-sm text-[#716b64]">Chưa có tài khoản? <a className="font-medium text-[#344b3c] underline" href="/register">Tạo tài khoản</a></p>}
        {error && auth?.user && <p role="alert" className="mt-5 text-sm text-[#955b61]">{error}</p>}
      </section>
      </div>
    </main>
  );
}
