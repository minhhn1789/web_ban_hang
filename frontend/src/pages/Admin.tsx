import { useEffect, useState, type FormEvent } from "react";
import { getAdminAuthState, loginAdmin, logoutAdmin, RequestError, type AdminAuthState } from "../services/api";

function AdminLogin() {
  const [auth, setAuth] = useState<AdminAuthState | null>(null);
  const [values, setValues] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void getAdminAuthState().then((state) => {
      if (!active) return;
      setAuth(state);
      if (state.user?.role === "ADMIN") window.location.replace("/admin");
    }).catch(() => {
      if (active) setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!auth) { setError("Không thể xác minh yêu cầu. Vui lòng tải lại trang."); return; }
    setSubmitting(true);
    try {
      const result = await loginAdmin(values, auth.csrfToken);
      if (result.user?.role !== "ADMIN") { setError("Email hoặc mật khẩu không đúng."); return; }
      window.location.assign("/admin");
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : "Không thể đăng nhập. Vui lòng thử lại.");
    } finally { setSubmitting(false); }
  }

  return <main className="min-h-svh bg-[#f8f5ef] px-5 py-10 text-[#253d31] sm:grid sm:place-items-center">
    <section className="mx-auto w-full max-w-lg rounded-3xl bg-white p-6 shadow-sm sm:p-10">
      <a className="text-sm underline-offset-4 hover:underline" href="/">← Nhà Hoa</a>
      <p className="mt-8 text-xs uppercase tracking-[.22em] text-[#a25360]">Khu vực quản trị</p>
      <h1 className="my-4 text-4xl">Đăng nhập</h1>
      {loading ? <p role="status" className="text-sm">Đang kiểm tra phiên đăng nhập…</p> : <form onSubmit={submit} noValidate className="space-y-5">
        <div><label className="mb-2 block text-sm font-medium" htmlFor="admin-email">Email</label>
          <input id="admin-email" name="email" type="email" autoComplete="username" required value={values.email}
            onChange={(event) => setValues((current) => ({ ...current, email: event.target.value }))}
            className="w-full rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#253d31] focus:ring-2 focus:ring-[#253d31]/15" /></div>
        <div><label className="mb-2 block text-sm font-medium" htmlFor="admin-password">Mật khẩu</label>
          <input id="admin-password" name="password" type="password" autoComplete="current-password" required value={values.password}
            onChange={(event) => setValues((current) => ({ ...current, password: event.target.value }))}
            className="w-full rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#253d31] focus:ring-2 focus:ring-[#253d31]/15" /></div>
        {error && <p role="alert" className="text-sm text-[#a25360]">{error}</p>}
        <button type="submit" disabled={submitting || loading} className="w-full rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white transition hover:bg-[#334d3f] disabled:cursor-wait disabled:opacity-60">
          {submitting ? "Đang đăng nhập…" : "Đăng nhập quản trị"}
        </button>
      </form>}
    </section>
  </main>;
}

const sections = ["Tổng quan", "Sản phẩm", "Danh mục", "Đơn hàng", "Khách hàng", "Phí giao"];

function AdminShell({ user }: { user: NonNullable<AdminAuthState["user"]> }) {
  const [auth, setAuth] = useState<AdminAuthState | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => { void getAdminAuthState().then(setAuth).catch(() => setError("Không thể xác minh phiên đăng nhập.")); }, []);
  async function logout() {
    if (!auth) return;
    try { await logoutAdmin(auth.csrfToken); window.location.replace("/admin/login"); }
    catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể đăng xuất lúc này."); }
  }
  return <div className="min-h-svh bg-[#f8f5ef] text-[#253d31] md:flex">
    <aside className={`border-b border-[#d8ddd8] bg-white p-5 md:min-h-svh md:border-b-0 md:border-r ${expanded ? "md:w-64" : "md:w-20"}`}>
      <div className="flex items-center justify-between gap-3"><a href="/admin" className="font-serif text-2xl">{expanded ? "Nhà Hoa" : "NH"}</a>
        <button type="button" aria-label={expanded ? "Thu gọn menu" : "Mở rộng menu"} onClick={() => setExpanded((value) => !value)} className="rounded-lg border px-3 py-2 text-sm">☰</button></div>
      <nav aria-label="Điều hướng quản trị" className="mt-8 grid grid-cols-2 gap-2 md:grid-cols-1">
        {sections.map((section, index) => <a key={section} href={index === 0 ? "/admin" : `/admin/${["", "products", "categories", "orders", "customers", "shipping"][index]}`}
          aria-current={index === 0 ? "page" : undefined} className="rounded-xl px-3 py-3 text-sm hover:bg-[#f8f5ef]">{expanded ? section : section.slice(0, 1)}</a>)}
      </nav>
      <div className="mt-8 border-t border-[#e7e8e2] pt-5"><p className="text-sm">{expanded ? user.fullName : "QT"}</p>
        <button onClick={() => void logout()} className="mt-3 text-sm text-[#a25360] underline">Đăng xuất</button>
      </div>
    </aside>
    <main className="flex-1 p-6 sm:p-10"><p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Khu vực quản trị</p>
      <h1 className="my-4 text-4xl">Tổng quan</h1><p className="max-w-2xl text-sm leading-6 text-[#55665d]">Bảng điều khiển sẽ hiển thị số liệu và đơn hàng gần nhất.</p>
      {error && <p role="alert" className="mt-5 text-sm text-[#a25360]">{error}</p>}
    </main>
  </div>;
}

export function AdminPage({ loginPage }: { loginPage: boolean }) {
  const [user, setUser] = useState<AdminAuthState["user"]>(null);
  const [loading, setLoading] = useState(!loginPage);
  useEffect(() => {
    if (loginPage) return;
    let active = true;
    void getAdminAuthState().then((state) => {
      if (!active) return;
      if (state.user?.role === "ADMIN") setUser(state.user);
      else window.location.replace("/admin/login");
    }).catch(() => { if (active) window.location.replace("/admin/login"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loginPage]);
  if (loginPage) return <AdminLogin />;
  if (loading || !user) return <main className="grid min-h-svh place-items-center bg-[#f8f5ef] text-sm text-[#55665d]">Đang xác minh quyền quản trị…</main>;
  return <AdminShell user={user} />;
}
