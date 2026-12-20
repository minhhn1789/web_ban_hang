import { useEffect, useState, type FormEvent } from "react";
import { getAdminAuthState, loginAdmin, RequestError, type AdminAuthState } from "../services/api";
import { AdminShell } from "../layouts/AdminShell";
import { AdminCategories } from "./AdminCategories";
import { AdminProducts } from "./AdminProducts";
import { AdminOrders } from "./AdminOrders";
import { AdminCustomers } from "./AdminCustomers";
import { AdminShipping } from "./AdminShipping";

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

export function AdminPage({ loginPage, categoriesPage = false, productsPage = false, productCreatePage = false, productEditId, ordersPage = false, orderId, customersPage = false, customerId, shippingPage = false }: { loginPage: boolean; categoriesPage?: boolean; productsPage?: boolean; productCreatePage?: boolean; productEditId?: number; ordersPage?: boolean; orderId?: number; customersPage?: boolean; customerId?: number; shippingPage?: boolean }) {
  const [auth, setAuth] = useState<AdminAuthState | null>(null);
  const [loading, setLoading] = useState(!loginPage);
  useEffect(() => {
    if (loginPage) return;
    let active = true;
    void getAdminAuthState().then((state) => {
      if (!active) return;
      if (state.user?.role === "ADMIN") setAuth(state);
      else window.location.replace("/admin/login");
    }).catch(() => { if (active) window.location.replace("/admin/login"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loginPage]);
  if (loginPage) return <AdminLogin />;
  if (loading || !auth?.user) return <main className="grid min-h-svh place-items-center bg-[#f8f5ef] text-sm text-[#55665d]">Đang xác minh quyền quản trị…</main>;
  return <AdminShell user={auth.user} csrfToken={auth.csrfToken}>
    {categoriesPage ? <AdminCategories auth={auth} /> : customersPage || customerId ? <AdminCustomers customerId={customerId} /> : shippingPage ? <AdminShipping auth={auth} /> : ordersPage || orderId ? <AdminOrders orderId={orderId} csrfToken={auth.csrfToken} /> : productsPage || productCreatePage || productEditId ? <AdminProducts auth={auth} createPage={productCreatePage} editPage={productEditId !== undefined} productId={productEditId} /> : <><p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Khu vực quản trị</p>
      <h1 className="my-4 text-4xl">Tổng quan</h1><p className="max-w-2xl text-sm leading-6 text-[#55665d]">Bảng điều khiển sẽ hiển thị số liệu và đơn hàng gần nhất.</p></>}
  </AdminShell>;
}
